-- Prepared GDPR integration only. No settings or purge flags are enabled here.
-- Keep a non-reversible call-link digest to reject reuse after the raw private
-- URL and its family association have been erased. No phone or message import.
alter table naitea_private.whatsapp_links add column url_hash text;
update naitea_private.whatsapp_links set url_hash=encode(sha256(convert_to(url,'UTF8')),'hex');
alter table naitea_private.whatsapp_links alter column url_hash set not null;
alter table naitea_private.whatsapp_links add constraint whatsapp_links_hash_unique unique(url_hash);
alter table naitea_private.whatsapp_links add constraint whatsapp_links_hash_format check(url_hash~'^[a-f0-9]{64}$');
alter table naitea_private.whatsapp_links alter column url drop not null;
alter table naitea_private.whatsapp_links add constraint whatsapp_links_scrubbed check(url is not null or (withdrawn_at is not null and appointment_id is null));
create function naitea_private.whatsapp_link_identity() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' and new.url is null then raise exception 'WHATSAPP_INVALID';end if;
 if tg_op='UPDATE' and (new.url_hash is distinct from old.url_hash or new.url is not null and new.url is distinct from old.url) then raise exception 'WHATSAPP_LINK_UNAVAILABLE';end if;
 if new.url is not null then new.url_hash:=encode(sha256(convert_to(new.url,'UTF8')),'hex');end if;
 return new;
end$$;
revoke all on function naitea_private.whatsapp_link_identity() from public,anon,authenticated,service_role;
create trigger naitea_whatsapp_link_identity before insert or update on naitea_private.whatsapp_links for each row execute function naitea_private.whatsapp_link_identity();

create or replace function naitea_privacy_private.family_gateway(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r naitea_privacy_private.requests;f public.naitea_families;owner uuid;mail text;v_kind text;key uuid;v_hash text;controller text;d naitea_privacy_private.documents;outcome jsonb;begin
 perform naitea_privacy_private.require_enabled();
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
 if p_action='start' then
  mail:=lower(btrim(p_data->>'email'));v_kind:=p_data->>'kind';key:=(p_data->>'requestKey')::uuid;v_hash:=p_data->>'hash';
  if key is null or coalesce(v_hash,'') !~ '^[a-f0-9]{64}$' or mail is null or length(mail)>254 or mail !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$' or mail ~ '[[:cntrl:]]' or coalesce(v_kind,'') not in ('access','rectification','portability','erasure','restriction','objection','marketing') or coalesce(p_data->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_data->>'slug')>260 then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select p.id,coalesce(nullif(p.business_name,''),'Votre professionnelle') into owner,controller from public.naitea_profiles p where p.workshop_catalog_slug=p_data->>'slug' or p.public_profile_path='/professionnelle/'||(p_data->>'slug') or exists(select 1 from naitea_private.professional_routes a where a.professional_id=p.id and a.route=p_data->>'slug') limit 1;
  if owner is null then return jsonb_build_object('code','RECEIVED','send',false);end if;
  perform 1 from public.naitea_profiles where id=owner for update;
  select * into r from naitea_privacy_private.requests where controller_id=owner and contact_email=mail and request_key=key;
  if found then return jsonb_build_object('code','RECEIVED','send',false);end if;
  if(select count(*) from naitea_privacy_private.requests where controller_id=owner and contact_email=mail and received_at>now()-interval '1 hour')>=3 then return jsonb_build_object('code','RECEIVED','send',false);end if;
  select * into f from public.naitea_families x where x.professional_id=owner and x.email=mail;
  insert into naitea_privacy_private.requests(controller_id,family_id,contact_email,kind,due_at,verification_hash,verification_expires_at,request_key)
  values(owner,f.id,mail,v_kind,naitea_privacy_private.deadline(now()),v_hash,now()+interval '2 days',key) returning * into r;
  perform naitea_privacy_private.record_event('family.link_requested',owner,r.id);
  return jsonb_build_object('code','RECEIVED','send',true,'id',r.id,'recipient',mail,'controllerName',controller);
 end if;
 if p_action='verify' then
  select * into r from naitea_privacy_private.requests where id=(p_data->>'id')::uuid for update;
  if not found or r.controller_id is null or r.verification_hash is null or r.verification_hash is distinct from p_data->>'hash' or r.verification_consumed_at is not null or r.verification_expires_at is null or r.verification_expires_at<=now() or coalesce(p_data->>'sessionHash','') !~ '^[a-f0-9]{64}$' then raise exception 'PRIVACY_LINK_INVALID' using errcode='42501';end if;
  update naitea_privacy_private.requests set verification_hash=null,verification_consumed_at=now(),verified_at=now(),state='open',session_hash=p_data->>'sessionHash',session_expires_at=now()+interval '15 minutes',version=gen_random_uuid() where id=r.id returning * into r;
  insert into naitea_privacy_private.jobs(request_id,kind) values(r.id,'request_opened') on conflict do nothing;
  perform naitea_privacy_private.record_event('family.identity_verified',r.controller_id,r.id);
 else
  select * into r from naitea_privacy_private.requests where id=(p_data->>'id')::uuid for update;
  if not found or r.controller_id is null or r.verified_at is null or r.session_hash is null or r.session_hash is distinct from p_data->>'sessionHash' or r.session_expires_at is null or r.session_expires_at<=now() or coalesce(p_data->>'sessionHash','') !~ '^[a-f0-9]{64}$' then raise exception 'PRIVACY_SESSION_INVALID' using errcode='42501';end if;
 end if;
 select coalesce(nullif(p.business_name,''),'Votre professionnelle') into controller from public.naitea_profiles p where p.id=r.controller_id;
 select * into f from public.naitea_families x where x.id=r.family_id and x.professional_id=r.controller_id and x.email=r.contact_email for update;
 if p_action in ('verify','read') then
  return naitea_privacy_private.case_view(r,false)||jsonb_build_object('controllerName',controller,'decisionNote',r.decision_note,'responseReference',r.response_reference,'recordAvailable',f.id is not null,'sessionExpiresAt',r.session_expires_at,'marketingAllowed',exists(select 1 from naitea_privacy_private.consents c where c.professional_id=r.controller_id and c.family_id=f.id and c.withdrawn_at is null),'marketingNotice',(select jsonb_build_object('id',id,'version',version,'hash',content_hash,'body',body) from naitea_privacy_private.documents where kind='marketing' and published_at is not null order by published_at desc limit 1));
 elsif p_action='export' then
  if f.id is null then return jsonb_build_object('code','NO_MATCHING_RECORD','requestId',r.id);end if;
  if (select count(*) from public.naitea_appointments a where a.family_id=f.id and a.professional_id=r.controller_id)>2000 or (select count(*) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=r.controller_id)>2000 then raise exception 'PRIVACY_EXPORT_LARGE' using errcode='54000';end if;
  perform naitea_privacy_private.record_event('family.export_downloaded',r.controller_id,r.id);
  select jsonb_build_object('format','naitea-family-rights','version',1,'exportedAt',now(),'requestId',r.id,
   'contact',jsonb_build_object('firstName',f.first_name,'lastName',f.last_name,'email',f.email,'phone',f.phone),
   'appointments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.service_title,'startsAt',a.starts_at,'endsAt',a.ends_at,'status',a.status,'modality',a.modality,'priceCents',a.price_cents,'paymentStatus',a.payment_status)) from public.naitea_appointments a where a.family_id=f.id and a.professional_id=r.controller_id),'[]'),
   'meetings',coalesce((select jsonb_agg(jsonb_build_object('appointmentId',m.appointment_id,'provider',m.provider,'state',m.state,'url',m.url,'updatedAt',m.updated_at)) from naitea_private.appointment_meetings m join public.naitea_appointments a on a.id=m.appointment_id and a.professional_id=m.professional_id where a.family_id=f.id and a.professional_id=r.controller_id),'[]'),
   'workshops',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',w.title,'startsAt',w.starts_at,'seats',b.seats,'status',b.status,'priceCents',w.price_cents,'paymentStatus',b.payment_status)) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=r.controller_id),'[]'),
   'preferences',coalesce((select jsonb_agg(jsonb_build_object('purpose',c.purpose,'grantedAt',c.granted_at,'withdrawnAt',c.withdrawn_at,'documentId',c.document_id,'hash',c.content_hash)) from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=r.controller_id),'[]'),
   'scope','Données de contact et réservations liées à votre adresse vérifiée. Les données concernant les autres participants et les éventuelles notes historiques nécessitent un examen des droits des tiers par la professionnelle. Ce téléchargement ne clôture pas automatiquement votre demande.') into outcome;
  return outcome;
 elsif p_action='consent' then
  if jsonb_typeof(p_data->'granted') is distinct from 'boolean' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  if f.id is null then return jsonb_build_object('code','NO_MATCHING_RECORD','requestId',r.id);end if;
  if(p_data->>'granted')::boolean then
   if exists(select 1 from naitea_privacy_private.restrictions z where z.family_id=f.id and z.professional_id=r.controller_id and z.released_at is null) then raise exception 'PRIVACY_RESTRICTED' using errcode='42501';end if;
   select * into d from naitea_privacy_private.documents where id=(p_data->>'documentId')::uuid and content_hash=p_data->>'hash' and kind='marketing' and published_at is not null;
   if not found or exists(select 1 from naitea_privacy_private.documents n where n.kind='marketing' and n.published_at>d.published_at) then raise exception 'PRIVACY_DOCUMENT_CHANGED' using errcode='22023';end if;
   insert into naitea_privacy_private.consents(professional_id,family_id,purpose,document_id,content_hash,proof_request_id) values(r.controller_id,f.id,'professional_newsletter',d.id,d.content_hash,r.id) on conflict do nothing;
   perform naitea_privacy_private.record_event('consent.granted',r.controller_id,r.id);
  else
   update naitea_privacy_private.consents set withdrawn_at=now() where professional_id=r.controller_id and family_id=f.id and withdrawn_at is null;
   update public.naitea_families set newsletter_opt_out=true where id=f.id and professional_id=r.controller_id;
   perform naitea_privacy_private.record_event('consent.withdrawn',r.controller_id,r.id);
  end if;
  return jsonb_build_object('code','PREFERENCE_SAVED','granted',(p_data->>'granted')::boolean);
 elsif p_action='withdraw_request' then
  if r.state in ('completed','refused','withdrawn') then return jsonb_build_object('code','ALREADY_CLOSED');end if;
  update naitea_privacy_private.requests set state='withdrawn',resolved_at=now(),session_hash=null,session_expires_at=null,version=gen_random_uuid() where id=r.id;
  perform naitea_privacy_private.record_event('family.request_withdrawn',r.controller_id,r.id);return jsonb_build_object('code','WITHDRAWN');
 end if;
 raise exception 'PRIVACY_INVALID' using errcode='22023';end$$;

create or replace function naitea_privacy_private.marketing_audience() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);result jsonb;begin
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'email',f.email,'firstName',f.first_name,'proofId',c.id)),'[]') into result from naitea_privacy_private.consents c join public.naitea_families f on f.id=c.family_id and f.professional_id=c.professional_id join naitea_privacy_private.documents d on d.id=c.document_id where c.professional_id=uid and c.withdrawn_at is null and d.published_at is not null and not exists(select 1 from naitea_privacy_private.restrictions z where z.family_id=f.id and z.professional_id=uid and z.released_at is null);
 perform naitea_privacy_private.record_event('marketing.audience_read',uid,null,uid);return jsonb_build_object('ownerId',uid,'contacts',result,'legacyDeclarationsAccepted',false);
end$$;

create or replace function naitea_privacy_private.export_tenant() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);result jsonb;begin
 if (select count(*) from public.naitea_families where professional_id=uid)>2000 or (select count(*) from public.naitea_appointments where professional_id=uid)>5000 or (select count(*) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=uid)>5000 then raise exception 'PRIVACY_EXPORT_LARGE' using errcode='54000';end if;
 perform naitea_privacy_private.record_event('tenant.export_downloaded',uid,null,uid);
 select jsonb_build_object('format','naitea-controller-portability','version',1,'ownerId',uid,'exportedAt',now(),
 'families',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'firstName',f.first_name,'lastName',f.last_name,'email',f.email,'phone',f.phone,'coparent',f.coparent,'children',case when naitea_privacy_private.safe_children(f.children) then f.children else null end,'notes',case when naitea_privacy_private.safe_notes(f.notes) then f.notes else null end,'legacyReviewRequired',not naitea_privacy_private.safe_children(f.children) or not naitea_privacy_private.safe_notes(f.notes),'createdAt',f.created_at,'legacyMarketingOptOutDeclared',f.newsletter_opt_out,'marketingConsentVerified',exists(select 1 from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=uid and c.withdrawn_at is null))) from public.naitea_families f where f.professional_id=uid),'[]'),
 'appointments',coalesce((select jsonb_agg(to_jsonb(a)-'request_id'-'rule_id'-'professional_id') from public.naitea_appointments a where a.professional_id=uid),'[]'),
 'meetings',coalesce((select jsonb_agg(jsonb_build_object('appointmentId',m.appointment_id,'provider',m.provider,'state',m.state,'url',m.url,'updatedAt',m.updated_at)) from naitea_private.appointment_meetings m where m.professional_id=uid),'[]'),
 'workshopBookings',coalesce((select jsonb_agg(to_jsonb(b)-'confirmation_hash'-'request_key') from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=uid),'[]'),
 'waitlist',coalesce((select jsonb_agg(to_jsonb(b)-'request_key') from public.naitea_workshop_waitlist b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=uid),'[]'),
 'billingAddresses',coalesce((select jsonb_agg(jsonb_build_object('familyId',b.family_id,'details',b.details)) from public.naitea_family_billing_addresses b where b.professional_id=uid),'[]'),
 'invoices',coalesce((select jsonb_agg(to_jsonb(i)-'request_id'-'request_payload'-'created_by'-'professional_id') from public.naitea_test_invoices i where i.professional_id=uid),'[]'),
 'consents',coalesce((select jsonb_agg(to_jsonb(c)-'professional_id') from naitea_privacy_private.consents c where c.professional_id=uid),'[]'),
 'bookingAcceptances',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id') from naitea_privacy_private.booking_acceptances a where a.professional_id=uid),'[]'),
 'accountAcceptances',coalesce((select jsonb_agg(to_jsonb(a)-'user_id') from naitea_privacy_private.acceptances a where a.user_id=uid),'[]'),
 'privacyRequests',coalesce((select jsonb_agg(naitea_privacy_private.case_view(r,true)) from naitea_privacy_private.requests r where r.controller_id=uid and r.verified_at is not null),'[]'),
 'restrictions',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id') from naitea_privacy_private.restrictions a where a.professional_id=uid),'[]'),
 'legalHolds',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id'-'created_by') from naitea_privacy_private.holds a where a.professional_id=uid),'[]'),
 'contactProvenance',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id'-'declaration_by') from naitea_privacy_private.contact_provenance a where a.professional_id=uid),'[]'),
 'note','Export confidentiel réservé au responsable du traitement. Les sauvegardes fournisseur, pièces externes et données Stripe/Google sont à traiter séparément. La configuration et les photos se restituent par leurs exports dédiés.') into result;
 return result;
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
 update naitea_private.whatsapp_links w set url=null,appointment_id=null,withdrawn_at=coalesce(w.withdrawn_at,now()) where w.professional_id=p_owner and w.appointment_id in(select id from public.naitea_appointments where family_id=f.id and professional_id=p_owner);
 delete from naitea_private.appointment_meetings m where m.professional_id=p_owner and m.appointment_id in(select id from public.naitea_appointments where family_id=f.id and professional_id=p_owner);
 delete from naitea_family_private.mail_jobs where professional_id=p_owner and email=f.email;
 delete from public.naitea_family_billing_addresses where professional_id=p_owner and family_id=f.id;
 update naitea_privacy_private.consents set withdrawn_at=coalesce(withdrawn_at,now()) where professional_id=p_owner and family_id=f.id;
 update public.naitea_families set email='efface+'||f.id||'@anonymized.invalid',first_name='Personne',last_name='effacée',phone=null,coparent=null,children=null,notes=null,newsletter_requested_at=null,newsletter_opt_out=true where id=f.id and professional_id=p_owner;
 select backup_max_days+30 into days from naitea_privacy_private.settings where singleton;
 insert into naitea_privacy_private.erasure_tombstones(professional_id,family_id,request_id,expires_at) values(p_owner,f.id,p_request,now()+make_interval(days=>days)) on conflict(professional_id,family_id) do update set expires_at=greatest(naitea_privacy_private.erasure_tombstones.expires_at,excluded.expires_at);
 perform naitea_privacy_private.record_event('family.operational_data_erased',p_owner,p_request,naitea_access_private.actor());return plan||jsonb_build_object('code','OPERATIONAL_DATA_ERASED','erasedAt',now());
end$$;

-- Bounded retention; executed only by the already gated maintenance operation.
create function naitea_privacy_private.conference_cleanup(p_apply boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare days integer;meeting_ids uuid[];link_ids uuid[];meetings integer:=0;links integer:=0;
begin
 perform naitea_privacy_private.require_enabled();
 select technical_days into days from naitea_privacy_private.settings where singleton;
 select coalesce(array_agg(id),array[]::uuid[]) into meeting_ids from (
  select m.appointment_id id from naitea_private.appointment_meetings m
  join public.naitea_appointments a on a.id=m.appointment_id and a.professional_id=m.professional_id
  where a.ends_at<now()-make_interval(days=>days) and not exists(
   select 1 from naitea_privacy_private.holds h where h.family_id=a.family_id and h.professional_id=a.professional_id and h.released_at is null)
  order by a.ends_at,m.appointment_id limit 100) x;
 select coalesce(array_agg(id),array[]::uuid[]) into link_ids from (
  select w.id from naitea_private.whatsapp_links w where w.url is not null and w.valid_until<now()-make_interval(days=>days)
  and (w.appointment_id is null or exists(select 1 from public.naitea_appointments a where a.id=w.appointment_id and a.professional_id=w.professional_id and a.ends_at<now()-make_interval(days=>days) and not exists(
   select 1 from naitea_privacy_private.holds h where h.family_id=a.family_id and h.professional_id=a.professional_id and h.released_at is null)))
  order by w.valid_until,w.id limit 100) x;
 if p_apply is distinct from true then return jsonb_build_object('mode','simulation','meetingLinks',cardinality(meeting_ids),'whatsappLinks',cardinality(link_ids),'limit',100);end if;
 if not(select purges_enabled and destructive_enabled and backup_policy_verified_at is not null from naitea_privacy_private.settings where singleton) then raise exception 'PRIVACY_PURGE_DISABLED' using errcode='42501';end if;
 -- Holds acquire the family row too. Lock before rechecking, and lock the
 -- appointments to serialize a concurrent reschedule with link cleanup.
 perform f.id from public.naitea_families f where f.id in(select a.family_id from public.naitea_appointments a where a.id=any(meeting_ids) or a.id in(select w.appointment_id from naitea_private.whatsapp_links w where w.id=any(link_ids))) order by f.id for update;
 perform a.id from public.naitea_appointments a where a.id=any(meeting_ids) or a.id in(select w.appointment_id from naitea_private.whatsapp_links w where w.id=any(link_ids)) order by a.id for update;
 update naitea_private.whatsapp_links w set url=null,appointment_id=null,withdrawn_at=coalesce(w.withdrawn_at,now()) where w.id=any(link_ids)
 and (w.appointment_id is null or exists(select 1 from public.naitea_appointments a where a.id=w.appointment_id and a.professional_id=w.professional_id and a.ends_at<now()-make_interval(days=>days) and not exists(select 1 from naitea_privacy_private.holds h where h.family_id=a.family_id and h.professional_id=a.professional_id and h.released_at is null)));get diagnostics links=row_count;
 delete from naitea_private.appointment_meetings m using public.naitea_appointments a where m.appointment_id=any(meeting_ids) and a.id=m.appointment_id and a.professional_id=m.professional_id and a.ends_at<now()-make_interval(days=>days) and not exists(select 1 from naitea_privacy_private.holds h where h.family_id=a.family_id and h.professional_id=a.professional_id and h.released_at is null);get diagnostics meetings=row_count;
 return jsonb_build_object('mode','applied','meetingLinks',meetings,'whatsappLinks',links,'limit',100);
end$$;
revoke all on function naitea_privacy_private.conference_cleanup(boolean) from public,anon,authenticated,service_role;

create or replace function naitea_privacy_private.maintenance(p_apply boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare candidates jsonb;expired integer;cleared integer:=0;uid uuid;item record;result jsonb;processed integer:=0;begin
 perform naitea_privacy_private.require_enabled();
 select coalesce(jsonb_agg(jsonb_build_object('ownerId',x.professional_id,'familyId',x.id,'plan',naitea_privacy_private.erasure_plan(x.professional_id,x.id))),'[]') into candidates from (
  select f.id,f.professional_id from public.naitea_families f left join naitea_privacy_private.tenant_settings s on s.professional_id=f.professional_id where f.email not like '%@anonymized.invalid' and greatest(f.updated_at,coalesce((select max(a.ends_at) from public.naitea_appointments a where a.family_id=f.id and a.professional_id=f.professional_id),f.created_at),coalesce((select max(w.starts_at) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=f.professional_id),f.created_at))<now()-make_interval(days=>coalesce(s.family_retention_days,365)) order by f.updated_at,f.id limit 25) x;
 select count(*) into expired from naitea_privacy_private.requests where (session_hash is not null and session_expires_at<=now()) or (verification_hash is not null and verification_expires_at<=now());
 if p_apply is distinct from true then return jsonb_build_object('mode','simulation','candidates',candidates,'expiredTokens',expired,'familyLimit',25,'conferenceLinks',naitea_privacy_private.conference_cleanup(false));end if;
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
 perform naitea_privacy_private.record_event('maintenance.applied');return jsonb_build_object('mode','applied','familiesErased',processed,'sessionsCleared',cleared,'familyLimit',25,'conferenceLinks',naitea_privacy_private.conference_cleanup(true));
end$$;
