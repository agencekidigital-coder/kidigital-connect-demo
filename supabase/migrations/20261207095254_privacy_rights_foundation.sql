-- Staged privacy foundation. No existing row is deleted or rewritten by this migration.
-- Activation and destructive maintenance remain false until a reviewed release.
create schema if not exists naitea_privacy_private;
revoke all on schema naitea_privacy_private from public,anon,authenticated,service_role;
grant usage on schema naitea_privacy_private to authenticated,service_role;

create table if not exists naitea_privacy_private.settings(
 singleton boolean primary key default true check(singleton),enabled boolean not null default false,
 destructive_enabled boolean not null default false,purges_enabled boolean not null default false,
 medical_processing_enabled boolean not null default false check(not medical_processing_enabled),
 technical_days integer not null default 30 check(technical_days between 7 and 90),
 audit_days integer not null default 365 check(audit_days between 90 and 1095),
 requests_days integer not null default 1095 check(requests_days between 365 and 1826),
 backup_max_days integer check(backup_max_days between 1 and 365),backup_policy_verified_at timestamptz,
 updated_at timestamptz not null default now()
);
insert into naitea_privacy_private.settings default values on conflict do nothing;
create table if not exists naitea_privacy_private.tenant_settings(
 professional_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 family_retention_days integer not null default 365 check(family_retention_days between 30 and 1095),
 notice_details jsonb not null default '{}' check(jsonb_typeof(notice_details)='object'),
 embed_origins text[] not null default '{}',nonmedical_confirmed_at timestamptz,
 version uuid not null default gen_random_uuid(),updated_at timestamptz not null default now()
);
create table if not exists naitea_privacy_private.documents(
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('cgu_pro','cgu_famille','cgv_pro','dpa','privacy','cookies','mentions_legales','marketing')),
 version text not null check(length(version) between 1 and 80),title text not null check(length(title) between 1 and 180),
 body text not null check(length(body) between 20 and 60000),
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'),
 published_at timestamptz,published_by uuid references public.naitea_profiles(id),review_reference text,
 created_at timestamptz not null default now(),unique(kind,version),
 check(published_at is null or (published_by is not null and length(review_reference) between 12 and 200))
);
create table if not exists naitea_privacy_private.acceptances(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.naitea_profiles(id),
 document_id uuid not null references naitea_privacy_private.documents(id),content_hash text not null,
 acknowledgement text not null check(acknowledgement in ('contract_accepted','notice_read')),
 accepted_at timestamptz not null default now(),unique(user_id,document_id)
);
create table if not exists naitea_privacy_private.requests(
 id uuid primary key default gen_random_uuid(),controller_id uuid references public.naitea_profiles(id),
 subject_user_id uuid references public.naitea_profiles(id),family_id uuid references public.naitea_families(id) on delete set null,
 contact_email text not null check(length(contact_email)<=254 and contact_email=lower(btrim(contact_email)) and contact_email !~ '[[:cntrl:]]' and contact_email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$'),
 kind text not null check(kind in ('access','rectification','portability','erasure','restriction','objection','marketing')),
 state text not null default 'unverified' check(state in ('unverified','open','processing','completed','refused','withdrawn')),
 received_at timestamptz not null default now(),verified_at timestamptz,due_at timestamptz not null,
 extension_until timestamptz,extension_reason text check(extension_reason in ('complexity','multiple_requests')),
 extension_notified_at timestamptz,resolution_code text,resolved_at timestamptz,decision_note text check(length(decision_note)<=1000),response_reference text check(length(response_reference)<=200),
 verification_hash text check(verification_hash ~ '^[a-f0-9]{64}$'),verification_expires_at timestamptz,
 verification_consumed_at timestamptz,session_hash text check(session_hash ~ '^[a-f0-9]{64}$'),session_expires_at timestamptz,
 request_key uuid not null,version uuid not null default gen_random_uuid(),
 check((controller_id is not null)<>(subject_user_id is not null)),
 check(extension_until is null or (extension_until>due_at and extension_until<=((received_at at time zone 'Europe/Paris')+interval '3 months') at time zone 'Europe/Paris'))
);
create unique index if not exists privacy_request_idempotency on naitea_privacy_private.requests(coalesce(controller_id,subject_user_id),contact_email,request_key);
create index if not exists privacy_request_owner_due on naitea_privacy_private.requests(controller_id,state,due_at);
create index if not exists privacy_request_subject on naitea_privacy_private.requests(subject_user_id,received_at);
create table if not exists naitea_privacy_private.consents(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references public.naitea_profiles(id),
 family_id uuid not null references public.naitea_families(id) on delete restrict,
 purpose text not null check(purpose='professional_newsletter'),document_id uuid not null references naitea_privacy_private.documents(id),
 content_hash text not null,granted_at timestamptz not null default now(),withdrawn_at timestamptz,
 proof_request_id uuid not null references naitea_privacy_private.requests(id),source text not null default 'verified_email_portal' check(source='verified_email_portal')
);
create unique index if not exists privacy_active_consent on naitea_privacy_private.consents(professional_id,family_id,purpose) where withdrawn_at is null;
create table if not exists naitea_privacy_private.holds(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references public.naitea_profiles(id),
 family_id uuid not null references public.naitea_families(id) on delete restrict,
 reason text not null check(reason in ('legal_claim','accounting_obligation','active_dispute')),
 review_on date not null,created_at timestamptz not null default now(),created_by uuid not null references public.naitea_profiles(id),released_at timestamptz
);
create index if not exists privacy_holds_family on naitea_privacy_private.holds(professional_id,family_id) where released_at is null;
create table if not exists naitea_privacy_private.audit(
 id uuid primary key default gen_random_uuid(),actor uuid,professional_id uuid,request_id uuid,
 event text not null check(length(event) between 1 and 80),created_at timestamptz not null default now()
);
create index if not exists privacy_audit_owner on naitea_privacy_private.audit(professional_id,created_at);
create table if not exists naitea_privacy_private.incidents(
 id uuid primary key default gen_random_uuid(),professional_id uuid references public.naitea_profiles(id),
 discovered_at timestamptz not null,category text not null check(category in ('confidentiality','integrity','availability')),
 severity text not null check(severity in ('under_assessment','low','high')),state text not null default 'open' check(state in ('open','contained','closed')),
 affected_categories text[] not null default '{}',estimated_people integer check(estimated_people between 0 and 100000000),
 cnil_due_at timestamptz not null,cnil_notified_at timestamptz,controller_notified_at timestamptz,subjects_notified_at timestamptz,
 decision_reason text check(length(decision_reason)<=400),created_by uuid not null,created_at timestamptz not null default now()
);
create table if not exists naitea_privacy_private.jobs(
 id uuid primary key default gen_random_uuid(),request_id uuid references naitea_privacy_private.requests(id),
 kind text not null check(kind in ('request_opened','request_resolved','extension','deadline_reminder')),
 state text not null default 'pending' check(state in ('pending','claimed','accepted','failed','uncertain')),
 claim uuid,claimed_at timestamptz,created_at timestamptz not null default now(),unique(request_id,kind)
);
create index if not exists privacy_jobs_pending on naitea_privacy_private.jobs(created_at) where state='pending';
do $$declare t record;begin
 for t in select tablename from pg_tables where schemaname='naitea_privacy_private' loop
  execute format('alter table naitea_privacy_private.%I enable row level security',t.tablename);
  execute format('alter table naitea_privacy_private.%I force row level security',t.tablename);
  execute format('revoke all on naitea_privacy_private.%I from public,anon,authenticated,service_role',t.tablename);
 end loop;
end$$;

create or replace function naitea_privacy_private.require_enabled() returns void language plpgsql security definer set search_path='' as $$begin
 if not(select enabled from naitea_privacy_private.settings where singleton) then raise exception 'PRIVACY_DISABLED' using errcode='42501';end if;
end$$;
create or replace function naitea_privacy_private.actor(p_member boolean default false) returns uuid language plpgsql security definer set search_path='' as $$declare uid uuid:=naitea_access_private.actor();begin
 perform naitea_privacy_private.require_enabled();if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_member then perform naitea_access_private.require_member();end if;return uid;
end$$;
create or replace function naitea_privacy_private.deadline(p_time timestamptz,p_months integer default 1) returns timestamptz language sql immutable set search_path='' as $$select ((p_time at time zone 'Europe/Paris')+make_interval(months=>p_months)) at time zone 'Europe/Paris'$$;
create or replace function naitea_privacy_private.record_event(p_event text,p_owner uuid default null,p_request uuid default null,p_actor uuid default null) returns void language sql security definer set search_path='' as $$insert into naitea_privacy_private.audit(actor,professional_id,request_id,event) values(p_actor,p_owner,p_request,p_event)$$;
create or replace function naitea_privacy_private.immutable_record() returns trigger language plpgsql security definer set search_path='' as $$begin
 raise exception 'PRIVACY_PROOF_IMMUTABLE' using errcode='42501';end$$;
drop trigger if exists privacy_acceptance_immutable on naitea_privacy_private.acceptances;
create trigger privacy_acceptance_immutable before update or delete on naitea_privacy_private.acceptances for each row execute function naitea_privacy_private.immutable_record();
create or replace function naitea_privacy_private.protect_document() returns trigger language plpgsql security definer set search_path='' as $$begin
 if old.published_at is not null then raise exception 'PRIVACY_PROOF_IMMUTABLE' using errcode='42501';end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
create or replace function naitea_privacy_private.hash_document() returns trigger language plpgsql security definer set search_path='' as $$begin
 new.content_hash:=encode(sha256(convert_to(new.body,'UTF8')),'hex');return new;
end$$;
drop trigger if exists privacy_document_hash on naitea_privacy_private.documents;
create trigger privacy_document_hash before insert or update on naitea_privacy_private.documents for each row execute function naitea_privacy_private.hash_document();
drop trigger if exists privacy_document_immutable on naitea_privacy_private.documents;
create trigger privacy_document_immutable before update or delete on naitea_privacy_private.documents for each row execute function naitea_privacy_private.protect_document();

create or replace function naitea_privacy_private.case_view(r naitea_privacy_private.requests,p_contact boolean default false) returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object('id',r.id,'controllerId',r.controller_id,'kind',r.kind,'state',r.state,'receivedAt',r.received_at,'verifiedAt',r.verified_at,'dueAt',case when r.extension_notified_at is not null then r.extension_until else r.due_at end,'initialDueAt',r.due_at,'extensionPending',r.extension_until is not null and r.extension_notified_at is null,'resolutionCode',r.resolution_code,'resolvedAt',r.resolved_at,'decisionNote',case when p_contact then r.decision_note else null end,'responseReference',case when p_contact then r.response_reference else null end,'version',r.version,'contactEmail',case when p_contact and r.verified_at is not null then r.contact_email else null end)$$;
create or replace function naitea_privacy_private.authorize_case(p_id uuid,p_support uuid default null) returns naitea_privacy_private.requests language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor();r naitea_privacy_private.requests;begin
 select * into r from naitea_privacy_private.requests where id=p_id;
 if not found then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 if r.subject_user_id=uid then return r;end if;
 if r.controller_id=uid then perform naitea_access_private.require_member();if r.verified_at is null then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;return r;end if;
 perform naitea_access_private.require_founder(true);
 if r.controller_id is not null and not exists(select 1 from naitea_access_private.support_grants g where g.id=p_support and g.actor=uid and g.owner_id=r.controller_id and g.session_id=(auth.jwt()->>'session_id')::uuid and g.expires_at>now() and g.ended_at is null) then raise exception 'PRIVACY_SUPPORT_REQUIRED' using errcode='42501';end if;
 perform naitea_privacy_private.record_event('support.case_read',r.controller_id,r.id,uid);return r;
end$$;

create or replace function naitea_privacy_private.overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor();member boolean;items jsonb;docs jsonb;settings jsonb;begin
 member:=naitea_access_private.owner_allowed(uid);
 select coalesce(jsonb_agg(naitea_privacy_private.case_view(r,true) order by r.received_at desc),'[]') into items from (select * from naitea_privacy_private.requests where subject_user_id=uid or member and controller_id=uid and verified_at is not null order by received_at desc limit 200) r;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'title',d.title,'version',d.version,'hash',d.content_hash,'published',d.published_at is not null,'accepted',exists(select 1 from naitea_privacy_private.acceptances a where a.user_id=uid and a.document_id=d.id)) order by d.kind),'[]') into docs from (select distinct on(kind) * from naitea_privacy_private.documents order by kind,published_at desc nulls last,created_at desc) d;
 select jsonb_build_object('retentionDays',s.family_retention_days,'version',s.version,'notice',s.notice_details,'embedOrigins',s.embed_origins,'nonmedicalConfirmed',s.nonmedical_confirmed_at is not null) into settings from naitea_privacy_private.tenant_settings s where s.professional_id=uid;
 return jsonb_build_object('ownerId',uid,'controllerAccess',member,'isFounder',exists(select 1 from naitea_access_private.founders where user_id=uid and revoked_at is null),'requests',items,'documents',docs,'settings',coalesce(settings,jsonb_build_object('retentionDays',365,'version',null,'notice','{}'::jsonb,'embedOrigins','[]'::jsonb,'nonmedicalConfirmed',false)),'medicalProcessing',false,'destructiveEnabled',(select destructive_enabled from naitea_privacy_private.settings where singleton));
end$$;

create or replace function naitea_privacy_private.command(p_action text,p_data jsonb,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor();r naitea_privacy_private.requests;d naitea_privacy_private.documents;s naitea_privacy_private.tenant_settings;mail text;v_id uuid;v_days integer;target_state text;reason text;begin
 if p_key is null or p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
 perform 1 from public.naitea_profiles where id=uid for update;
 if p_action='create_request' then
  if coalesce(p_data->>'kind','') not in ('access','rectification','portability','erasure','restriction','objection') or (select count(*) from jsonb_object_keys(p_data))<>1 then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select lower(email) into mail from auth.users where id=uid;
  select * into r from naitea_privacy_private.requests where subject_user_id=uid and request_key=p_key;
  if found then return naitea_privacy_private.case_view(r,true);end if;
  if(select count(*) from naitea_privacy_private.requests where subject_user_id=uid and received_at>now()-interval '1 day')>=10 then raise exception 'PRIVACY_RATE_LIMIT' using errcode='P0001';end if;
  insert into naitea_privacy_private.requests(subject_user_id,contact_email,kind,state,verified_at,due_at,request_key) values(uid,mail,p_data->>'kind','open',now(),naitea_privacy_private.deadline(now()),p_key) returning * into r;
  perform naitea_privacy_private.record_event('request.created',null,r.id,uid);return naitea_privacy_private.case_view(r,true);
 elsif p_action='accept_document' then
  if (select count(*) from jsonb_object_keys(p_data))<>2 then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select * into d from naitea_privacy_private.documents where id=(p_data->>'id')::uuid and content_hash=p_data->>'hash' and published_at is not null and kind not in ('marketing','cgu_famille');
  if not found or exists(select 1 from naitea_privacy_private.documents n where n.kind=d.kind and n.published_at>d.published_at) then raise exception 'PRIVACY_DOCUMENT_CHANGED' using errcode='22023';end if;
  insert into naitea_privacy_private.acceptances(user_id,document_id,content_hash,acknowledgement) values(uid,d.id,d.content_hash,case when d.kind in ('privacy','cookies','mentions_legales') then 'notice_read' else 'contract_accepted' end) on conflict do nothing;
  perform naitea_privacy_private.record_event('document.accepted',uid,null,uid);return jsonb_build_object('code','ACCEPTED','ownerId',uid,'documentId',d.id,'hash',d.content_hash);
 elsif p_action='save_settings' then
  perform naitea_access_private.require_member();
  if coalesce(p_data->>'retentionDays','') !~ '^[0-9]{1,4}$' or (p_data->>'retentionDays')::integer not between 30 and 1095 or jsonb_typeof(p_data->'nonmedical') is distinct from 'boolean' or p_data->>'nonmedical'<>'true' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select * into s from naitea_privacy_private.tenant_settings where professional_id=uid for update;
  if found and s.version::text is distinct from p_data->>'version' or not found and nullif(p_data->>'version','') is not null then raise exception 'PRIVACY_CHANGED' using errcode='40001';end if;
  if p_data?'notice' and (jsonb_typeof(p_data->'notice') is distinct from 'string' or length(p_data->>'notice')>1500) then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  v_days:=(p_data->>'retentionDays')::integer;
  insert into naitea_privacy_private.tenant_settings(professional_id,family_retention_days,nonmedical_confirmed_at,notice_details) values(uid,v_days,now(),case when p_data?'notice' then jsonb_build_object('additionalInformation',p_data->>'notice') else '{}'::jsonb end) on conflict(professional_id) do update set family_retention_days=excluded.family_retention_days,notice_details=case when p_data?'notice' then excluded.notice_details else naitea_privacy_private.tenant_settings.notice_details end,nonmedical_confirmed_at=coalesce(naitea_privacy_private.tenant_settings.nonmedical_confirmed_at,now()),version=gen_random_uuid(),updated_at=now() returning * into s;
  perform naitea_privacy_private.record_event('settings.updated',uid,null,uid);return jsonb_build_object('code','SAVED','ownerId',uid,'version',s.version);
 elsif p_action in ('process','withdraw','resolve','extend') then
  r:=naitea_privacy_private.authorize_case((p_data->>'id')::uuid,nullif(p_data->>'supportGrant','')::uuid);
  select * into r from naitea_privacy_private.requests x where x.id=r.id for update;
  if r.version::text is distinct from p_data->>'version' then raise exception 'PRIVACY_CHANGED' using errcode='40001';end if;
  if r.state in ('completed','refused','withdrawn') then raise exception 'PRIVACY_CLOSED' using errcode='22023';end if;
  if p_action='withdraw' then
   if r.subject_user_id is distinct from uid then raise exception 'PRIVACY_FORBIDDEN' using errcode='42501';end if;
   update naitea_privacy_private.requests set state='withdrawn',resolved_at=now(),version=gen_random_uuid() where id=r.id;
  else
   if r.subject_user_id=uid then raise exception 'PRIVACY_FORBIDDEN' using errcode='42501';end if;
   if p_action='process' then update naitea_privacy_private.requests set state='processing',version=gen_random_uuid() where id=r.id;
   elsif p_action='extend' then
    reason:=p_data->>'reason';if coalesce(reason,'') not in ('complexity','multiple_requests') or now()>=r.due_at or r.extension_until is not null then raise exception 'PRIVACY_EXTENSION_INVALID' using errcode='22023';end if;
    update naitea_privacy_private.requests set extension_until=naitea_privacy_private.deadline(received_at,3),extension_reason=reason,version=gen_random_uuid() where id=r.id;
    insert into naitea_privacy_private.jobs(request_id,kind) values(r.id,'extension') on conflict do nothing;
   else
    if length(coalesce(p_data->>'decision','')) not between 20 and 1000 or length(coalesce(p_data->>'responseReference','')) not between 6 and 200 then raise exception 'PRIVACY_RESPONSE_REQUIRED' using errcode='22023';end if;
    reason:=p_data->>'reason';target_state:=p_data->>'state';
    if coalesce(target_state,'') not in ('completed','refused') or coalesce(reason,'') not in ('provided','rectified','erased','restricted','opposition_recorded','legal_obligation','identity_unconfirmed','third_party_rights','request_unfounded') then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
    if r.kind='erasure' and target_state='completed' and r.resolution_code is distinct from 'operational_erasure' then raise exception 'PRIVACY_ERASURE_REQUIRED' using errcode='42501';end if;
    if target_state='completed' and reason not in ('provided','rectified','restricted','opposition_recorded') then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
    if target_state='refused' and reason in ('provided','rectified','erased','restricted','opposition_recorded') then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
    update naitea_privacy_private.requests set state=target_state,resolution_code=reason,decision_note=p_data->>'decision',response_reference=p_data->>'responseReference',resolved_at=now(),version=gen_random_uuid() where id=r.id;
    insert into naitea_privacy_private.jobs(request_id,kind) values(r.id,'request_resolved') on conflict do nothing;
   end if;
  end if;
  perform naitea_privacy_private.record_event('request.'||p_action,r.controller_id,r.id,uid);select * into r from naitea_privacy_private.requests where id=r.id;return naitea_privacy_private.case_view(r,true);
 end if;
 raise exception 'PRIVACY_INVALID' using errcode='22023';end$$;

create or replace function naitea_privacy_private.admin_overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;items jsonb;incidents jsonb;begin
 perform naitea_privacy_private.require_enabled();uid:=naitea_access_private.require_founder(true);
 select coalesce(jsonb_agg(naitea_privacy_private.case_view(r,false) order by r.due_at),'[]') into items from (select * from naitea_privacy_private.requests where verified_at is not null and state not in ('completed','refused','withdrawn') order by due_at limit 300) r;
 select coalesce(jsonb_agg(to_jsonb(i)-'created_by' order by i.discovered_at desc),'[]') into incidents from (select * from naitea_privacy_private.incidents order by discovered_at desc limit 100) i;
 perform naitea_privacy_private.record_event('admin.overview',null,null,uid);
 return jsonb_build_object('ownerId',uid,'requests',items,'incidents',incidents,'mailStatus',(select coalesce(jsonb_object_agg(state,n),'{}'::jsonb) from (select state,count(*) n from naitea_privacy_private.jobs group by state) counts),'settings',(select to_jsonb(s) from naitea_privacy_private.settings s where singleton));
end$$;
create or replace function naitea_privacy_private.document(p_kind text,p_public boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;d naitea_privacy_private.documents;begin
 perform naitea_privacy_private.require_enabled();if not p_public then uid:=naitea_privacy_private.actor();end if;
 select * into d from naitea_privacy_private.documents where kind=p_kind and (not p_public or published_at is not null) order by published_at desc nulls last,created_at desc limit 1;
 if not found then return null;end if;
 if uid is not null then perform naitea_privacy_private.record_event('document.download',uid,null,uid);end if;
 return jsonb_build_object('id',d.id,'kind',d.kind,'title',d.title,'version',d.version,'body',d.body,'hash',d.content_hash,'published',d.published_at is not null,'reviewReference',d.review_reference,'publishedAt',d.published_at);
end$$;

create or replace function public.naitea_privacy_overview() returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.overview()$$;
create or replace function public.naitea_privacy_command(p_action text,p_data jsonb,p_key uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.command(p_action,p_data,p_key)$$;
create or replace function public.naitea_privacy_admin_overview() returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.admin_overview()$$;
create or replace function public.naitea_privacy_document(p_kind text) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.document(p_kind,false)$$;
create or replace function public.naitea_privacy_public_document(p_kind text) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.document(p_kind,true)$$;
revoke all on all functions in schema naitea_privacy_private from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.overview(),naitea_privacy_private.command(text,jsonb,uuid),naitea_privacy_private.admin_overview(),naitea_privacy_private.document(text,boolean) to authenticated;
grant execute on function naitea_privacy_private.document(text,boolean) to service_role;
revoke all on function public.naitea_privacy_overview(),public.naitea_privacy_command(text,jsonb,uuid),public.naitea_privacy_admin_overview(),public.naitea_privacy_document(text),public.naitea_privacy_public_document(text) from public,anon,authenticated,service_role;
grant execute on function public.naitea_privacy_overview(),public.naitea_privacy_command(text,jsonb,uuid),public.naitea_privacy_admin_overview(),public.naitea_privacy_document(text) to authenticated;
grant execute on function public.naitea_privacy_public_document(text) to service_role;
