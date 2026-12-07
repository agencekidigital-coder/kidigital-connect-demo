-- Non-medical data controls, retention plans, supervised erasure and bounded jobs.
create table if not exists naitea_privacy_private.restrictions(
 professional_id uuid not null references public.naitea_profiles(id),family_id uuid not null references public.naitea_families(id),
 request_id uuid references naitea_privacy_private.requests(id),restricted_at timestamptz not null default now(),released_at timestamptz,
 primary key(professional_id,family_id)
);
create table if not exists naitea_privacy_private.erasure_tombstones(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null,family_id uuid not null,
 request_id uuid,erased_at timestamptz not null default now(),expires_at timestamptz not null,
 unique(professional_id,family_id)
);
create table if not exists naitea_privacy_private.contact_provenance(
 family_id uuid primary key references public.naitea_families(id),professional_id uuid not null references public.naitea_profiles(id),
 source text not null check(source in ('manual','import','booking','legacy')),
 basis text check(basis in ('contract','legitimate_interest','consent','legal_obligation')),
 information_declared_at timestamptz,information_due_at timestamptz,notice_version text,
 declaration_by uuid,created_at timestamptz not null default now()
);
do $$declare t text;begin foreach t in array array['restrictions','erasure_tombstones','contact_provenance'] loop
 execute format('alter table naitea_privacy_private.%I enable row level security',t);
 execute format('alter table naitea_privacy_private.%I force row level security',t);
 execute format('revoke all on naitea_privacy_private.%I from public,anon,authenticated,service_role',t);
end loop;end$$;

create or replace function naitea_privacy_private.safe_notes(p_text text) returns boolean language sql immutable set search_path='' as $$select p_text is null or p_text='' or not exists(select 1 from unnest(string_to_array(p_text,' · ')) v where v not in ('Contact par email','Contact par téléphone','Prévenir avant l’arrivée','Rappel logistique à prévoir'))$$;
create or replace function naitea_privacy_private.safe_children(p_text text) returns boolean language sql immutable set search_path='' as $$select p_text is null or p_text='' or (length(p_text)<=300 and p_text ~ '^[[:alpha:] ''.’;·–-]+([0-9]{1,2} (mois|ans))?$' and p_text !~* '(diagnosti|traitement|allerg|patholog|hospital|médic|medic|asthm|maladie|ordonnance)')$$;
create or replace function naitea_privacy_private.guard_contact() returns trigger language plpgsql security definer set search_path='' as $$begin
 if not(select enabled from naitea_privacy_private.settings where singleton) then return new;end if;
 if (tg_op='INSERT' or new.notes is distinct from old.notes) and not naitea_privacy_private.safe_notes(new.notes) then raise exception 'PRIVACY_CONTROLLED_NOTES_ONLY' using errcode='23514';end if;
 if (tg_op='INSERT' or new.children is distinct from old.children) and not naitea_privacy_private.safe_children(new.children) then raise exception 'PRIVACY_CHILD_NAMES_ONLY' using errcode='23514';end if;
 if (tg_op='INSERT' or new.coparent is distinct from old.coparent) and new.coparent is not null and (length(new.coparent)>160 or new.coparent !~ '^[[:alpha:] ''.’-]*$') then raise exception 'PRIVACY_CONTACT_INVALID' using errcode='23514';end if;
 return new;
end$$;
drop trigger if exists zz_privacy_contact_guard on public.naitea_families;
create trigger zz_privacy_contact_guard before insert or update on public.naitea_families for each row execute function naitea_privacy_private.guard_contact();
create or replace function naitea_privacy_private.revoke_changed_contact() returns trigger language plpgsql security definer set search_path='' as $$begin
 if (select enabled from naitea_privacy_private.settings where singleton) and (new.email is distinct from old.email or not old.newsletter_opt_out and new.newsletter_opt_out) then
  update naitea_privacy_private.consents set withdrawn_at=now() where family_id=new.id and professional_id=new.professional_id and withdrawn_at is null;
  perform naitea_privacy_private.record_event('consent.contact_changed',new.professional_id,null,naitea_access_private.actor());
 end if;return new;
end$$;
drop trigger if exists zz_privacy_contact_changed on public.naitea_families;
create trigger zz_privacy_contact_changed after update on public.naitea_families for each row execute function naitea_privacy_private.revoke_changed_contact();

create or replace function naitea_privacy_private.contacts() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);result jsonb;begin
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'professional_id',f.professional_id,'email',f.email,'first_name',f.first_name,'last_name',f.last_name,'phone',f.phone,'coparent',f.coparent,'children',case when naitea_privacy_private.safe_children(f.children) then f.children else null end,'notes',case when naitea_privacy_private.safe_notes(f.notes) then f.notes else null end,'legacy_review',not naitea_privacy_private.safe_notes(f.notes) or not naitea_privacy_private.safe_children(f.children),'newsletter_requested_at',f.newsletter_requested_at,'newsletter_opt_out',case when exists(select 1 from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=uid and c.withdrawn_at is null) then false else f.newsletter_opt_out or exists(select 1 from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=uid and c.withdrawn_at is not null) end,'marketing_verified',exists(select 1 from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=uid and c.withdrawn_at is null),'restricted',exists(select 1 from naitea_privacy_private.restrictions r where r.family_id=f.id and r.professional_id=uid and r.released_at is null),'created_at',f.created_at,'updated_at',f.updated_at) order by f.last_name,f.first_name,f.id),'[]') into result from (select * from public.naitea_families where professional_id=uid order by last_name,first_name,id limit 500) f;
 perform naitea_privacy_private.record_event('contacts.list_read',uid,null,uid);return jsonb_build_object('ownerId',uid,'families',result,'count',(select count(*) from public.naitea_families where professional_id=uid));
end$$;
create or replace function naitea_privacy_private.save_contact(p_id uuid,p_data jsonb,p_basis text,p_informed boolean,p_source text default 'manual') returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);f public.naitea_families;mail text;begin
 if coalesce(p_basis,'') not in ('contract','legitimate_interest','consent','legal_obligation') or coalesce(p_source,'') not in ('manual','import') or jsonb_typeof(p_data) is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_data) k where k not in ('email','first_name','last_name','phone','coparent','children','notes')) then raise exception 'PRIVACY_CONTACT_INVALID' using errcode='22023';end if;
 if p_informed is null then raise exception 'PRIVACY_CONTACT_INVALID' using errcode='22023';end if;
 mail:=lower(btrim(p_data->>'email'));
 if mail is null or length(mail)>254 or mail !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$' or length(coalesce(p_data->>'first_name',''))>120 or length(coalesce(p_data->>'last_name',''))>120 or coalesce(p_data->>'first_name','')||coalesce(p_data->>'last_name','')='' or coalesce(p_data->>'first_name','') !~ '^[[:alpha:] ''.’-]*$' or coalesce(p_data->>'last_name','') !~ '^[[:alpha:] ''.’-]*$' or (nullif(p_data->>'phone','') is not null and p_data->>'phone' !~ '^\+[1-9][0-9]{7,14}$') then raise exception 'PRIVACY_CONTACT_INVALID' using errcode='22023';end if;
 if p_id is null then
  insert into public.naitea_families(professional_id,email,first_name,last_name,phone,coparent,children,notes) values(uid,mail,nullif(p_data->>'first_name',''),nullif(p_data->>'last_name',''),nullif(p_data->>'phone',''),nullif(p_data->>'coparent',''),nullif(p_data->>'children',''),nullif(p_data->>'notes','')) returning * into f;
 else
  select * into f from public.naitea_families where id=p_id and professional_id=uid for update;if not found then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
  update public.naitea_families set email=mail,first_name=nullif(p_data->>'first_name',''),last_name=nullif(p_data->>'last_name',''),phone=nullif(p_data->>'phone',''),coparent=case when p_data?'coparent' then nullif(p_data->>'coparent','') else coparent end,children=case when p_data?'children' then nullif(p_data->>'children','') else children end,notes=case when p_data?'notes' then nullif(p_data->>'notes','') else notes end where id=f.id and professional_id=uid returning * into f;
 end if;
 insert into naitea_privacy_private.contact_provenance(family_id,professional_id,source,basis,information_declared_at,information_due_at,declaration_by) values(f.id,uid,p_source,p_basis,case when p_informed then now() else null end,case when not p_informed then naitea_privacy_private.deadline(now()) else null end,uid) on conflict(family_id) do update set basis=excluded.basis,information_declared_at=coalesce(naitea_privacy_private.contact_provenance.information_declared_at,excluded.information_declared_at),declaration_by=uid;
 perform naitea_privacy_private.record_event('contact.saved',uid,null,uid);return jsonb_build_object('ownerId',uid,'id',f.id,'code','SAVED');
end$$;

create or replace function naitea_privacy_private.erasure_plan(p_owner uuid,p_family uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.naitea_families;future integer;financial integer;external integer;holds integer;deliveries integer;queued_financial integer;begin
 select * into f from public.naitea_families where id=p_family and professional_id=p_owner;if not found then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 select (select count(*) from public.naitea_appointments a where a.professional_id=p_owner and a.family_id=f.id and a.status in ('confirmed','pending') and a.ends_at>now())+(select count(*) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=p_owner and b.family_id=f.id and b.status in ('confirmed','pending') and w.starts_at>now()) into future;
 select count(*) into financial from public.naitea_test_invoices i where i.professional_id=p_owner and (i.snapshot->'buyer'->>'email'=f.email or i.source_id in(select id from public.naitea_appointments where family_id=f.id and professional_id=p_owner) or i.source_id in(select b.id from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=p_owner));
 select (select count(*) from public.naitea_appointment_test_payments p join public.naitea_appointments a on a.id=p.appointment_id where a.family_id=f.id and a.professional_id=p_owner)+(select count(*) from public.naitea_workshop_test_payments p join public.naitea_bookings b on b.id=p.booking_id join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=p_owner) into external;
 select count(*) into holds from naitea_privacy_private.holds h where h.family_id=f.id and h.professional_id=p_owner and h.released_at is null;
 select count(*) into deliveries from naitea_family_private.mail_jobs j where j.professional_id=p_owner and j.email=f.email and j.state in ('claimed','uncertain');
 select count(*) into queued_financial from naitea_invoice_private.delivery_jobs j where j.professional_id=p_owner and (j.source_id in(select id from public.naitea_appointments where family_id=f.id and professional_id=p_owner) or j.source_id in(select b.id from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=p_owner));
 return jsonb_build_object('familyId',f.id,'futureBookings',future,'financialDocuments',financial,'externalPaymentRecords',external,'legalHolds',holds,'deliveriesInProgress',deliveries,'invoiceJobs',queued_financial,'canErase',future=0 and financial=0 and external=0 and holds=0 and deliveries=0 and queued_financial=0,'operation','operational_contact_erasure','anonymous',false,'retained','Identifiants techniques, suivi des droits et marqueur de non-restauration. Les factures, paiements externes et litiges imposent un examen distinct.');
end$$;
create or replace function naitea_privacy_private.erase_operational(p_owner uuid,p_family uuid,p_request uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare plan jsonb;f public.naitea_families;days integer;begin
 if not(select destructive_enabled and backup_policy_verified_at is not null and backup_max_days is not null from naitea_privacy_private.settings where singleton) then raise exception 'PRIVACY_ERASURE_DISABLED' using errcode='42501';end if;
 select * into f from public.naitea_families where id=p_family and professional_id=p_owner for update;
 perform 1 from naitea_family_private.mail_jobs j where j.professional_id=p_owner and j.email=f.email for update;
 plan:=naitea_privacy_private.erasure_plan(p_owner,p_family);
 if not(plan->>'canErase')::boolean then return plan||jsonb_build_object('code','REVIEW_REQUIRED');end if;
 update public.naitea_bookings b set parent_name='Personne effacée',parent_email='efface+'||b.id||'@anonymized.invalid',parent_first_name=null,parent_last_name=null,parent_phone=null,coparent_first_name=null,coparent_last_name=null,child_first_name=null,child_age=null,newsletter_requested_at=null,cancellation_reason=null,confirmation_hash=null where b.family_id=f.id and exists(select 1 from public.naitea_workshops w where w.id=b.workshop_id and w.professional_id=p_owner);
 update public.naitea_appointments set family_visit_address=null,cancellation_reason=null where family_id=f.id and professional_id=p_owner;
 update public.naitea_workshop_waitlist b set parent_email='efface+'||b.id||'@anonymized.invalid',parent_first_name=null,parent_last_name=null,parent_phone=null,details='{}',cancellation_reason=null where parent_email=f.email and exists(select 1 from public.naitea_workshops w where w.id=b.workshop_id and w.professional_id=p_owner);
 delete from naitea_family_private.mail_jobs where professional_id=p_owner and email=f.email;
 delete from public.naitea_family_billing_addresses where professional_id=p_owner and family_id=f.id;
 update naitea_privacy_private.consents set withdrawn_at=coalesce(withdrawn_at,now()) where professional_id=p_owner and family_id=f.id;
 update public.naitea_families set email='efface+'||f.id||'@anonymized.invalid',first_name='Personne',last_name='effacée',phone=null,coparent=null,children=null,notes=null,newsletter_requested_at=null,newsletter_opt_out=true where id=f.id and professional_id=p_owner;
 select backup_max_days+30 into days from naitea_privacy_private.settings where singleton;
 insert into naitea_privacy_private.erasure_tombstones(professional_id,family_id,request_id,expires_at) values(p_owner,f.id,p_request,now()+make_interval(days=>days)) on conflict(professional_id,family_id) do update set expires_at=greatest(naitea_privacy_private.erasure_tombstones.expires_at,excluded.expires_at);
 perform naitea_privacy_private.record_event('family.operational_data_erased',p_owner,p_request,naitea_access_private.actor());return plan||jsonb_build_object('code','OPERATIONAL_DATA_ERASED','erasedAt',now());
end$$;
create or replace function naitea_privacy_private.family_action(p_id uuid,p_version uuid,p_action text,p_changes jsonb default '{}',p_support uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor();r naitea_privacy_private.requests;f public.naitea_families;result jsonb;begin
 r:=naitea_privacy_private.authorize_case(p_id,p_support);select * into r from naitea_privacy_private.requests x where x.id=p_id for update;
 if r.controller_id is null or r.subject_user_id=uid or r.verified_at is null or r.version is distinct from p_version or r.state in ('completed','refused','withdrawn') then raise exception 'PRIVACY_CHANGED' using errcode='40001';end if;
 select * into f from public.naitea_families where id=r.family_id and professional_id=r.controller_id for update;if not found then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 if p_action='erasure_preview' then return naitea_privacy_private.erasure_plan(r.controller_id,f.id);end if;
 if p_action='erase' then
  if r.kind<>'erasure' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  result:=naitea_privacy_private.erase_operational(r.controller_id,f.id,r.id);if result->>'code'<>'OPERATIONAL_DATA_ERASED' then return result;end if;
 elsif p_action='restrict' then
  if r.kind not in ('restriction','objection') then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  insert into naitea_privacy_private.restrictions(professional_id,family_id,request_id) values(r.controller_id,f.id,r.id) on conflict(professional_id,family_id) do update set restricted_at=now(),released_at=null,request_id=r.id;
  update naitea_privacy_private.consents set withdrawn_at=coalesce(withdrawn_at,now()) where professional_id=r.controller_id and family_id=f.id;
  result:=jsonb_build_object('code','PROCESSING_RESTRICTED');
 elsif p_action='rectify' then
  if r.kind<>'rectification' or jsonb_typeof(p_changes) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_changes)) not between 1 and 4 or exists(select 1 from jsonb_object_keys(p_changes) k where k not in ('first_name','last_name','phone','email')) then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  if p_changes?'email' and (length(p_changes->>'email')>254 or p_changes->>'email' !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$') or p_changes?'phone' and coalesce(p_changes->>'phone','') !~ '^(\+[1-9][0-9]{7,14})?$' or p_changes?'first_name' and (length(p_changes->>'first_name')>120 or p_changes->>'first_name' !~ '^[[:alpha:] ''.’-]+$') or p_changes?'last_name' and (length(p_changes->>'last_name')>120 or p_changes->>'last_name' !~ '^[[:alpha:] ''.’-]+$') then raise exception 'PRIVACY_CONTACT_INVALID' using errcode='22023';end if;
  update public.naitea_families set first_name=case when p_changes?'first_name' then p_changes->>'first_name' else first_name end,last_name=case when p_changes?'last_name' then p_changes->>'last_name' else last_name end,phone=case when p_changes?'phone' then nullif(p_changes->>'phone','') else phone end,email=case when p_changes?'email' then lower(p_changes->>'email') else email end where id=f.id and professional_id=r.controller_id;
  result:=jsonb_build_object('code','RECTIFIED');
 else raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
 update naitea_privacy_private.requests set state=case when p_action='erase' then 'processing' else 'completed' end,resolution_code=case p_action when 'erase' then 'operational_erasure' when 'restrict' then 'restricted' else 'rectified' end,resolved_at=case when p_action='erase' then null else now() end,version=gen_random_uuid() where id=r.id;
 if p_action<>'erase' then insert into naitea_privacy_private.jobs(request_id,kind) values(r.id,'request_resolved') on conflict do nothing;end if;
 perform naitea_privacy_private.record_event('request.'||p_action,r.controller_id,r.id,uid);return result||jsonb_build_object('requestId',r.id);
end$$;

create or replace function naitea_privacy_private.maintenance(p_apply boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare candidates jsonb;expired integer;cleared integer:=0;uid uuid;item record;result jsonb;processed integer:=0;begin
 perform naitea_privacy_private.require_enabled();
 select coalesce(jsonb_agg(jsonb_build_object('ownerId',x.professional_id,'familyId',x.id,'plan',naitea_privacy_private.erasure_plan(x.professional_id,x.id))),'[]') into candidates from (
  select f.id,f.professional_id from public.naitea_families f left join naitea_privacy_private.tenant_settings s on s.professional_id=f.professional_id where f.email not like '%@anonymized.invalid' and greatest(f.updated_at,coalesce((select max(a.ends_at) from public.naitea_appointments a where a.family_id=f.id and a.professional_id=f.professional_id),f.created_at),coalesce((select max(w.starts_at) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=f.professional_id),f.created_at))<now()-make_interval(days=>coalesce(s.family_retention_days,365)) order by f.updated_at,f.id limit 25) x;
 select count(*) into expired from naitea_privacy_private.requests where (session_hash is not null and session_expires_at<=now()) or (verification_hash is not null and verification_expires_at<=now());
 if p_apply is distinct from true then return jsonb_build_object('mode','simulation','candidates',candidates,'expiredTokens',expired,'familyLimit',25);end if;
 if not(select purges_enabled and destructive_enabled and backup_policy_verified_at is not null from naitea_privacy_private.settings where singleton) then raise exception 'PRIVACY_PURGE_DISABLED' using errcode='42501';end if;
 update naitea_privacy_private.requests set session_hash=null,session_expires_at=null where id in(select id from naitea_privacy_private.requests where session_expires_at<=now() order by session_expires_at limit 100);get diagnostics cleared=row_count;
 update naitea_privacy_private.requests set verification_hash=null where id in(select id from naitea_privacy_private.requests where verification_hash is not null and verification_expires_at<=now() order by verification_expires_at limit 100);
 for item in select value from jsonb_array_elements(candidates) loop
  if(item.value->'plan'->>'canErase')::boolean then result:=naitea_privacy_private.erase_operational((item.value->>'ownerId')::uuid,(item.value->>'familyId')::uuid);if result->>'code'='OPERATIONAL_DATA_ERASED' then processed:=processed+1;end if;end if;
 end loop;
 -- Keep statutory evidence; shorten contact retention after a recorded response.
 update naitea_privacy_private.requests r set contact_email='cloture+'||r.id||'@anonymized.invalid',session_hash=null,verification_hash=null where r.id in(select id from naitea_privacy_private.requests where resolved_at<now()-make_interval(days=>(select technical_days from naitea_privacy_private.settings where singleton)) and contact_email not like '%@anonymized.invalid' order by resolved_at limit 100) and r.resolved_at<now()-make_interval(days=>(select technical_days from naitea_privacy_private.settings where singleton)) and r.state in ('completed','refused','withdrawn') and not exists(select 1 from naitea_privacy_private.jobs j where j.request_id=r.id and j.state<>'accepted') and r.contact_email not like '%@anonymized.invalid';
 delete from naitea_privacy_private.requests r where r.id in(select id from naitea_privacy_private.requests where state='unverified' and received_at<now()-make_interval(days=>(select technical_days+15 from naitea_privacy_private.settings where singleton)) order by received_at limit 100);
 delete from naitea_privacy_private.audit a where a.id in(select id from naitea_privacy_private.audit where created_at<now()-make_interval(days=>(select audit_days from naitea_privacy_private.settings where singleton)) order by created_at limit 100);
 delete from naitea_privacy_private.erasure_tombstones where expires_at<now();
 perform naitea_privacy_private.record_event('maintenance.applied');return jsonb_build_object('mode','applied','familiesErased',processed,'sessionsCleared',cleared,'familyLimit',25);
end$$;

create or replace function public.naitea_privacy_contacts() returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.contacts()$$;
create or replace function public.naitea_privacy_save_contact(p_id uuid,p_data jsonb,p_basis text,p_informed boolean,p_source text default 'manual') returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.save_contact(p_id,p_data,p_basis,p_informed,p_source)$$;
create or replace function public.naitea_privacy_family_action(p_id uuid,p_version uuid,p_action text,p_changes jsonb default '{}',p_support uuid default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.family_action(p_id,p_version,p_action,p_changes,p_support)$$;
create or replace function public.naitea_privacy_maintenance(p_apply boolean default false) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.maintenance(p_apply)$$;
revoke all on function naitea_privacy_private.safe_notes(text),naitea_privacy_private.safe_children(text),naitea_privacy_private.guard_contact(),naitea_privacy_private.revoke_changed_contact(),naitea_privacy_private.contacts(),naitea_privacy_private.save_contact(uuid,jsonb,text,boolean,text),naitea_privacy_private.erasure_plan(uuid,uuid),naitea_privacy_private.erase_operational(uuid,uuid,uuid),naitea_privacy_private.family_action(uuid,uuid,text,jsonb,uuid),naitea_privacy_private.maintenance(boolean) from public,anon,authenticated,service_role;
revoke all on function public.naitea_privacy_contacts(),public.naitea_privacy_save_contact(uuid,jsonb,text,boolean,text),public.naitea_privacy_family_action(uuid,uuid,text,jsonb,uuid),public.naitea_privacy_maintenance(boolean) from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.contacts(),naitea_privacy_private.save_contact(uuid,jsonb,text,boolean,text),naitea_privacy_private.family_action(uuid,uuid,text,jsonb,uuid),public.naitea_privacy_contacts(),public.naitea_privacy_save_contact(uuid,jsonb,text,boolean,text),public.naitea_privacy_family_action(uuid,uuid,text,jsonb,uuid) to authenticated;
grant execute on function naitea_privacy_private.maintenance(boolean),public.naitea_privacy_maintenance(boolean) to service_role;
