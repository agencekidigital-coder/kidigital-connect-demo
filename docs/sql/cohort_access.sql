-- Closed beta admission and founder assistance. Staged: existing access remains
-- unchanged until the founder explicitly enables enforcement with verified MFA.
create schema naitea_access_private;
revoke all on schema naitea_access_private from public,anon,authenticated,service_role;
grant usage on schema naitea_access_private to authenticated,service_role;
create table naitea_access_private.settings(singleton boolean primary key default true check(singleton),enforced boolean not null default false,capacity integer not null default 5 check(capacity between 1 and 50));
insert into naitea_access_private.settings default values;
create table naitea_access_private.members(
 professional_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 status text not null check(status in ('active','suspended')),version uuid not null default gen_random_uuid(),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table naitea_access_private.founders(
 user_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 created_at timestamptz not null default now(),revoked_at timestamptz
);
-- Filled once through an authenticated project-owner operation, never from a browser.
create table naitea_access_private.founder_reservation(
 singleton boolean primary key default true check(singleton),email text not null unique check(email=lower(btrim(email)) and length(email)<=254),
 expires_at timestamptz not null,claimed_by uuid unique references public.naitea_profiles(id),claimed_at timestamptz
);
create table naitea_access_private.invitations(
 id uuid primary key default gen_random_uuid(),email text not null check(email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$'),
 state text not null default 'pending' check(state in ('pending','accepted','revoked')),
 created_by uuid not null references public.naitea_profiles(id),created_at timestamptz not null default now(),expires_at timestamptz not null,
 accepted_by uuid references public.naitea_profiles(id),accepted_at timestamptz,version uuid not null default gen_random_uuid(),
 check(expires_at>created_at and expires_at<=created_at+interval '7 days')
);
create unique index naitea_one_pending_invitation on naitea_access_private.invitations(email) where state='pending';
create table naitea_access_private.support_grants(
 id uuid primary key default gen_random_uuid(),actor uuid not null references public.naitea_profiles(id),session_id uuid not null,owner_id uuid not null references public.naitea_profiles(id),
 reason text not null check(length(btrim(reason)) between 12 and 400 and reason !~ '[[:cntrl:]]'),created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '20 minutes',ended_at timestamptz,
 check(expires_at>created_at and expires_at<=created_at+interval '20 minutes')
);
create table naitea_access_private.audit(
 id uuid primary key default gen_random_uuid(),actor uuid references public.naitea_profiles(id),owner_id uuid references public.naitea_profiles(id),
 action text not null,resource_id uuid,grant_id uuid references naitea_access_private.support_grants(id),
 reason text,fields text[],created_at timestamptz not null default now()
);
create index naitea_access_audit_recent on naitea_access_private.audit(created_at desc,id);
create table naitea_access_private.commands(
 actor uuid not null references public.naitea_profiles(id),request_id uuid not null,action text not null,payload_hash text not null,
 result jsonb not null,created_at timestamptz not null default now(),primary key(actor,request_id)
);
-- Preserve the exact guarded definitions for review and recovery. No browser access.
create table naitea_access_private.guarded_functions(signature text primary key,original_definition text not null);
do $$declare t record;begin
 for t in select tablename from pg_tables where schemaname='naitea_access_private' loop
  execute format('alter table naitea_access_private.%I enable row level security',t.tablename);
  execute format('alter table naitea_access_private.%I force row level security',t.tablename);
 end loop;
end$$;
revoke all on all tables in schema naitea_access_private from public,anon,authenticated,service_role;

create function naitea_access_private.actor() returns uuid language sql stable security definer set search_path='' as $$
 select u.id from auth.users u join auth.sessions s on s.user_id=u.id
 where u.id=auth.uid() and auth.jwt()->>'role'='authenticated'
 and coalesce(auth.jwt()->>'is_anonymous','false')='false' and u.email_confirmed_at is not null
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())
 and s.id=case when auth.jwt()->>'session_id' ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then (auth.jwt()->>'session_id')::uuid end
 and (s.not_after is null or s.not_after>statement_timestamp())
$$;
create function naitea_access_private.owner_allowed(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_owner is not null and exists(select 1 from auth.users u where u.id=p_owner and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())) and not exists(select 1 from naitea_access_private.members m where m.professional_id=p_owner and m.status='suspended') and (not (select enforced from naitea_access_private.settings where singleton)
 or exists(select 1 from naitea_access_private.members m join auth.users u on u.id=m.professional_id where m.professional_id=p_owner and m.status='active' and u.deleted_at is null and (u.banned_until is null or u.banned_until<=statement_timestamp())))
$$;
create function naitea_access_private.current_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select naitea_access_private.actor() is not null and naitea_access_private.owner_allowed(naitea_access_private.actor())
$$;
create function naitea_access_private.require_member() returns void language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if exists(select 1 from naitea_access_private.members where professional_id=uid and status='suspended') then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 if (select enforced from naitea_access_private.settings where singleton) then
  perform 1 from naitea_access_private.members where professional_id=uid and status='active' for share;
  if not found then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 end if;
 end;$$;
create function naitea_access_private.require_owner(p_owner uuid) returns void language plpgsql security definer set search_path='' as $$
 begin
 if not naitea_access_private.owner_allowed(p_owner) then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 if (select enforced from naitea_access_private.settings where singleton) then
  perform 1 from naitea_access_private.members where professional_id=p_owner and status='active' for share;
  if not found then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 end if;
 end;$$;
create function naitea_access_private.require_founder(p_mfa boolean default true) returns uuid language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();sid uuid;begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if not exists(select 1 from naitea_access_private.founders where user_id=uid and revoked_at is null)
 or not exists(select 1 from naitea_access_private.members where professional_id=uid and status='active') then raise exception 'ADMIN_FORBIDDEN' using errcode='42501';end if;
 sid:=(auth.jwt()->>'session_id')::uuid;
 if p_mfa and (auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=uid and s.aal::text='aal2') or not exists(select 1 from auth.mfa_factors f where f.user_id=uid and f.status::text='verified' and f.factor_type::text='totp')) then raise exception 'MFA_REQUIRED' using errcode='42501';end if;
 return uid;
 end;$$;
create function naitea_access_private.state() returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();mail text;v_state text;expires timestamptz;founder boolean;begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select lower(email) into mail from auth.users where id=uid;
 select status into v_state from naitea_access_private.members where professional_id=uid;
 founder:=exists(select 1 from naitea_access_private.founders where user_id=uid and revoked_at is null);
 if v_state is null then
  select expires_at into expires from naitea_access_private.invitations where email=mail and state='pending' and expires_at>statement_timestamp();
  if expires is null then select expires_at into expires from naitea_access_private.founder_reservation where email=mail and claimed_by is null and expires_at>statement_timestamp();end if;
  v_state:=case when expires is not null then 'invited' else 'not_invited' end;
 end if;
 return jsonb_build_object('ownerId',uid,'status',v_state,'enforced',(select enforced from naitea_access_private.settings where singleton),'isFounder',founder,'expiresAt',expires,'mfaRequired',founder and (auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.user_id=uid and s.id=(auth.jwt()->>'session_id')::uuid and s.aal::text='aal2') or not exists(select 1 from auth.mfa_factors f where f.user_id=uid and f.factor_type::text='totp' and f.status::text='verified')));
 end;$$;
create function naitea_access_private.accept_invitation() returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();mail text;iv naitea_access_private.invitations%rowtype;r naitea_access_private.founder_reservation%rowtype;begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 perform 1 from naitea_access_private.settings where singleton for update;
 select lower(email) into mail from auth.users where id=uid;
 if exists(select 1 from naitea_access_private.members where professional_id=uid and status='active') then return naitea_access_private.state();end if;
 select * into r from naitea_access_private.founder_reservation where singleton for update;
 if r.email=mail and r.claimed_by is null and r.expires_at>clock_timestamp() and not exists(select 1 from naitea_access_private.founders) then
  insert into naitea_access_private.members(professional_id,status) values(uid,'active');
  insert into naitea_access_private.founders(user_id) values(uid);
  update naitea_access_private.founder_reservation set claimed_by=uid,claimed_at=now() where singleton;
  insert into naitea_access_private.audit(actor,owner_id,action) values(uid,uid,'founder_activated');
  return naitea_access_private.state();
 end if;
 select * into iv from naitea_access_private.invitations where email=mail and state='pending' and expires_at>clock_timestamp() for update;
 if not found then raise exception 'INVITATION_UNAVAILABLE' using errcode='42501';end if;
 insert into naitea_access_private.members(professional_id,status) values(uid,'active') on conflict(professional_id) do update set status='active',version=gen_random_uuid(),updated_at=now();
 update naitea_access_private.invitations set state='accepted',accepted_by=uid,accepted_at=now(),version=gen_random_uuid() where id=iv.id;
 insert into naitea_access_private.audit(actor,owner_id,action,resource_id) values(uid,uid,'invitation_accepted',iv.id);
 return naitea_access_private.state();
 end;$$;
create function public.naitea_has_beta_access() returns boolean language sql stable security invoker set search_path='' as $$select naitea_access_private.current_allowed()$$;
create function public.naitea_access_state() returns jsonb language sql security invoker set search_path='' as $$select naitea_access_private.state()$$;
create function public.naitea_access_accept() returns jsonb language sql security invoker set search_path='' as $$select naitea_access_private.accept_invitation()$$;

create function naitea_access_private.overview() returns jsonb language plpgsql security definer set search_path='' as $$
 declare v_actor uuid:=naitea_access_private.require_founder();v_result jsonb;begin
 insert into naitea_access_private.audit(actor,action) values(v_actor,'admin_overview');
 select jsonb_build_object('ownerId',v_actor,'enforced',(select enforced from naitea_access_private.settings where singleton),'capacity',(select capacity from naitea_access_private.settings where singleton),
 'members',coalesce((select jsonb_agg(x.item order by x.created_at desc,x.id) from (select p.id,p.created_at,jsonb_build_object('id',p.id,'email',u.email,'name',p.full_name,'business',p.business_name,'status',coalesce(m.status,'not_invited'),'version',m.version,'isFounder',exists(select 1 from naitea_access_private.founders f where f.user_id=p.id and f.revoked_at is null)) item from public.naitea_profiles p join auth.users u on u.id=p.id left join naitea_access_private.members m on m.professional_id=p.id where u.deleted_at is null and u.email_confirmed_at is not null order by p.created_at desc,p.id limit 100) x),'[]'::jsonb),
 'invitations',coalesce((select jsonb_agg(x.item order by x.created_at desc) from (select i.created_at,jsonb_build_object('id',i.id,'email',i.email,'state',case when i.state='pending' and i.expires_at<=clock_timestamp() then 'expired' else i.state end,'expiresAt',i.expires_at,'version',i.version) item from naitea_access_private.invitations i order by i.created_at desc,i.id limit 100) x),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id) from (select id,actor,owner_id,action,resource_id,grant_id,reason,fields,created_at from naitea_access_private.audit order by created_at desc,id limit 50) x),'[]'::jsonb)) into v_result;
 return v_result;
 end;$$;
create function naitea_access_private.command(p_action text,p_payload jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
 declare v_actor uuid:=naitea_access_private.require_founder();v_previous naitea_access_private.commands%rowtype;v_hash text:=encode(sha256(convert_to(p_payload::text,'UTF8')),'hex');v_email text;v_owner uuid;v_id uuid;v_version uuid;v_reason text;v_result jsonb;v_used integer;v_capacity integer;v_invite naitea_access_private.invitations%rowtype;v_member naitea_access_private.members%rowtype;begin
 if p_request is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>2048 then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 -- A single row serializes quota, invite acceptance and revocation transitions.
 select capacity into v_capacity from naitea_access_private.settings where singleton for update;
 select * into v_previous from naitea_access_private.commands where actor=v_actor and request_id=p_request;
 if found then
  if v_previous.action is distinct from p_action or v_previous.payload_hash is distinct from v_hash then raise exception 'ACCESS_REQUEST_CHANGED' using errcode='22023';end if;
  return v_previous.result;
 end if;
 if (select count(*) from naitea_access_private.commands where actor=v_actor and created_at>clock_timestamp()-interval '1 day')>=100 then raise exception 'ACCESS_RATE_LIMIT' using errcode='54000';end if;
 if p_action='invite' then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not p_payload?'email' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  v_email:=lower(btrim(p_payload->>'email'));
  if v_email is null or length(v_email)>254 or v_email !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if exists(select 1 from auth.users u join naitea_access_private.members m on m.professional_id=u.id where lower(u.email)=v_email and m.status='active') then raise exception 'ACCESS_ALREADY_ACTIVE' using errcode='22023';end if;
  select * into v_invite from naitea_access_private.invitations where email=v_email and state='pending' and expires_at>clock_timestamp();
  if not found then
   select count(*) into v_used from naitea_access_private.members m where m.status='active' and not exists(select 1 from naitea_access_private.founders f where f.user_id=m.professional_id and f.revoked_at is null);
   v_used:=v_used+(select count(*) from naitea_access_private.invitations where state='pending' and expires_at>clock_timestamp());
   if v_used>=v_capacity then raise exception 'ACCESS_CAPACITY' using errcode='54000';end if;
   update naitea_access_private.invitations set state='revoked',version=gen_random_uuid() where email=v_email and state='pending';
   insert into naitea_access_private.invitations(email,created_by,expires_at) values(v_email,v_actor,now()+interval '7 days') returning * into v_invite;
   insert into naitea_access_private.audit(actor,action,resource_id) values(v_actor,'invitation_created',v_invite.id);
  end if;
  v_result:=jsonb_build_object('code','INVITED','id',v_invite.id,'expiresAt',v_invite.expires_at);
 elsif p_action='revoke_invitation' then
  if (select count(*) from jsonb_object_keys(p_payload))<>2 or not (p_payload?'id' and p_payload?'version') then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  v_id:=(p_payload->>'id')::uuid;v_version:=(p_payload->>'version')::uuid;
  select * into v_invite from naitea_access_private.invitations where id=v_id for update;
  if not found or v_invite.version is distinct from v_version or v_invite.state<>'pending' then raise exception 'ACCESS_CHANGED' using errcode='40001';end if;
  update naitea_access_private.invitations set state='revoked',version=gen_random_uuid() where id=v_id;
  insert into naitea_access_private.audit(actor,action,resource_id) values(v_actor,'invitation_revoked',v_id);v_result:=jsonb_build_object('code','REVOKED');
 elsif p_action='suspend' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not (p_payload?'ownerId' and p_payload?'version' and p_payload?'reason') then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  v_owner:=(p_payload->>'ownerId')::uuid;v_version:=(p_payload->>'version')::uuid;v_reason:=btrim(p_payload->>'reason');
  if v_reason is null or length(v_reason) not between 12 and 400 or v_reason ~ '[[:cntrl:]]' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if exists(select 1 from naitea_access_private.founders where user_id=v_owner and revoked_at is null) then raise exception 'FOUNDER_PROTECTED' using errcode='42501';end if;
  select * into v_member from naitea_access_private.members where professional_id=v_owner for update;
  if not found or v_member.version is distinct from v_version or v_member.status<>'active' then raise exception 'ACCESS_CHANGED' using errcode='40001';end if;
  update naitea_access_private.members set status='suspended',version=gen_random_uuid(),updated_at=now() where professional_id=v_owner;
  update naitea_access_private.invitations i set state='revoked',version=gen_random_uuid() where i.state='pending' and i.email=(select lower(email) from auth.users where id=v_owner);
  update naitea_access_private.support_grants set ended_at=now() where owner_id=v_owner and ended_at is null;
  insert into naitea_access_private.audit(actor,owner_id,action,reason) values(v_actor,v_owner,'member_suspended',v_reason);v_result:=jsonb_build_object('code','SUSPENDED');
 elsif p_action='begin_support' then
  if (select count(*) from jsonb_object_keys(p_payload))<>2 or not (p_payload?'ownerId' and p_payload?'reason') then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  v_owner:=(p_payload->>'ownerId')::uuid;v_reason:=btrim(p_payload->>'reason');
  if v_reason is null or length(v_reason) not between 12 and 400 or v_reason ~ '[[:cntrl:]]' or not exists(select 1 from public.naitea_profiles where id=v_owner) then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  update naitea_access_private.support_grants set ended_at=now() where actor=v_actor and ended_at is null;
  insert into naitea_access_private.support_grants(actor,session_id,owner_id,reason) values(v_actor,(auth.jwt()->>'session_id')::uuid,v_owner,v_reason) returning id into v_id;
  insert into naitea_access_private.audit(actor,owner_id,action,grant_id,reason) values(v_actor,v_owner,'support_started',v_id,v_reason);
  v_result:=jsonb_build_object('code','SUPPORT_STARTED','grantId',v_id,'ownerId',v_actor,'subjectId',v_owner,'expiresAt',(select expires_at from naitea_access_private.support_grants where id=v_id));
 elsif p_action='end_support' then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not p_payload?'grantId' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  v_id:=(p_payload->>'grantId')::uuid;
  update naitea_access_private.support_grants set ended_at=coalesce(ended_at,now()) where id=v_id and actor=v_actor returning owner_id into v_owner;
  if not found then raise exception 'SUPPORT_UNAVAILABLE' using errcode='42501';end if;
  insert into naitea_access_private.audit(actor,owner_id,action,grant_id) values(v_actor,v_owner,'support_ended',v_id);v_result:=jsonb_build_object('code','SUPPORT_ENDED');
 elsif p_action='enable_gate' then
  if p_payload is distinct from '{"confirmed":true}'::jsonb then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  update naitea_access_private.settings set enforced=true where singleton;
  insert into naitea_access_private.audit(actor,action) values(v_actor,'admission_enforced');v_result:=jsonb_build_object('code','ADMISSION_ENFORCED');
 else raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 insert into naitea_access_private.commands(actor,request_id,action,payload_hash,result) values(v_actor,p_request,p_action,v_hash,v_result);
 return v_result;
 end;$$;
create function naitea_access_private.support_owner(p_grant uuid) returns uuid language plpgsql security definer set search_path='' as $$
 declare v_actor uuid:=naitea_access_private.require_founder();v_owner uuid;begin
 select owner_id into v_owner from naitea_access_private.support_grants where id=p_grant and actor=v_actor and session_id=(auth.jwt()->>'session_id')::uuid and ended_at is null and expires_at>clock_timestamp() for share;
 if v_owner is null then raise exception 'SUPPORT_EXPIRED' using errcode='42501';end if;
 return v_owner;
 end;$$;
create function naitea_access_private.support_read(p_grant uuid,p_section text) returns jsonb language plpgsql security definer set search_path='' as $$
 declare v_owner uuid:=naitea_access_private.support_owner(p_grant);v_actor uuid:=auth.uid();v_rows jsonb;begin
 if p_section='profile' then
  select jsonb_build_array(jsonb_build_object('id',p.id,'full_name',p.full_name,'business_name',p.business_name,'public_email',p.public_email,'public_phone',p.public_phone,'public_website',p.public_website,'revision',p.xmin::text)) into v_rows from public.naitea_profiles p where p.id=v_owner;
 elsif p_section='families' then
  select coalesce(jsonb_agg(x.item order by x.last_name,x.id),'[]'::jsonb) into v_rows from (select f.id,f.last_name,jsonb_build_object('id',f.id,'first_name',f.first_name,'last_name',f.last_name,'email',f.email,'phone',f.phone,'revision',f.xmin::text) item from public.naitea_families f where f.professional_id=v_owner order by f.last_name,f.id limit 100) x;
 elsif p_section='services' then
  select coalesce(jsonb_agg(x.item order by x.created_at desc,x.id),'[]'::jsonb) into v_rows from (select s.id,s.created_at,jsonb_build_object('id',s.id,'title',s.title,'description',s.description,'status',s.status,'price_cents',s.price_cents,'duration_minutes',s.duration_minutes,'revision',s.xmin::text) item from public.naitea_services s where s.professional_id=v_owner order by s.created_at desc,s.id limit 100) x;
 elsif p_section='workshops' then
  select coalesce(jsonb_agg(x.item order by x.starts_at desc,x.id),'[]'::jsonb) into v_rows from (select w.id,w.starts_at,jsonb_build_object('id',w.id,'title',w.title,'description',w.description,'status',w.status,'starts_at',w.starts_at,'price_cents',w.price_cents,'capacity',w.capacity,'revision',w.xmin::text) item from public.naitea_workshops w where w.professional_id=v_owner order by w.starts_at desc,w.id limit 100) x;
 elsif p_section='appointments' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at desc,x.id),'[]'::jsonb) into v_rows from (select a.id,a.service_title,a.starts_at,a.ends_at,a.status,a.payment_status,a.amount_paid_cents from public.naitea_appointments a where a.professional_id=v_owner order by a.starts_at desc,a.id limit 100) x;
 elsif p_section='invoices' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]'::jsonb) into v_rows from (select i.id,i.number,i.document_type,i.amount_cents,i.created_at,i.is_test from public.naitea_test_invoices i where i.professional_id=v_owner order by i.created_at desc,i.id limit 100) x;
 else raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 insert into naitea_access_private.audit(actor,owner_id,action,grant_id,fields) values(v_actor,v_owner,'support_read',p_grant,array[p_section]);
 return jsonb_build_object('ownerId',v_actor,'subjectId',v_owner,'grantId',p_grant,'section',p_section,'rows',coalesce(v_rows,'[]'::jsonb),'limit',100);
 end;$$;
create function naitea_access_private.support_patch(p_grant uuid,p_section text,p_id uuid,p_revision text,p_patch jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
 declare v_owner uuid:=naitea_access_private.support_owner(p_grant);v_actor uuid:=auth.uid();v_current text;v_keys text[];v_key text;v_value text;v_old naitea_access_private.commands%rowtype;v_hash text;v_result jsonb;v_reason text;begin
 if p_request is null or p_id is null or p_revision is null or p_revision !~ '^[0-9]{1,10}$' or p_patch is null or jsonb_typeof(p_patch)<>'object' or octet_length(p_patch::text)>8192 then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 v_hash:=encode(sha256(convert_to(jsonb_build_object('grant',p_grant,'section',p_section,'id',p_id,'revision',p_revision,'patch',p_patch)::text,'UTF8')),'hex');
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('support-command:'||v_actor::text||':'||p_request::text,0));
 select * into v_old from naitea_access_private.commands where actor=v_actor and request_id=p_request;
 if found then if v_old.action<>'support_patch' or v_old.payload_hash is distinct from v_hash then raise exception 'ACCESS_REQUEST_CHANGED' using errcode='22023';end if;return v_old.result;end if;
 select array_agg(k order by k) into v_keys from jsonb_object_keys(p_patch) k;
 if coalesce(cardinality(v_keys),0)=0 then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 foreach v_key in array v_keys loop
  if not (p_section='profile' and v_key=any(array['full_name','business_name','public_email','public_phone','public_website']) or p_section='families' and v_key=any(array['first_name','last_name','email','phone']) or p_section in ('services','workshops') and v_key=any(array['title','description'])) then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if jsonb_typeof(p_patch->v_key)<>'string' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  v_value:=p_patch->>v_key;
  if v_value<>btrim(v_value) or v_value ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' or length(v_value)>(case when v_key='description' then 5000 when v_key in ('email','public_email') then 254 when v_key='public_website' then 500 when v_key in ('phone','public_phone') then 30 when v_key in ('first_name','last_name','full_name') then 120 else 160 end) then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if v_key in ('phone','public_phone') and v_value<>'' then
   v_value:=regexp_replace(v_value,'[[:space:].()-]','','g');
   if v_value like '00%' then v_value:='+'||substr(v_value,3);elsif v_value ~ '^0[1-9][0-9]{8}$' then v_value:='+33'||substr(v_value,2);end if;
   if v_value !~ '^[+][1-9][0-9]{7,14}$' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
   p_patch:=jsonb_set(p_patch,array[v_key],to_jsonb(v_value));
  end if;
  if v_key='email' and v_value='' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if v_key in ('title','first_name','last_name','full_name') and v_value='' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if v_key in ('email','public_email') and v_value<>'' and v_value !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
  if v_key='public_website' and v_value<>'' and v_value !~ '^https://[^[:space:]<>@]+$' then raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 end loop;
 if p_section='profile' then select p.xmin::text into v_current from public.naitea_profiles p where p.id=p_id and p.id=v_owner for update;
 elsif p_section='families' then select f.xmin::text into v_current from public.naitea_families f where f.id=p_id and f.professional_id=v_owner for update;
 elsif p_section='services' then select s.xmin::text into v_current from public.naitea_services s where s.id=p_id and s.professional_id=v_owner for update;
 elsif p_section='workshops' then select w.xmin::text into v_current from public.naitea_workshops w where w.id=p_id and w.professional_id=v_owner for update;
 else raise exception 'ACCESS_INVALID' using errcode='22023';end if;
 if v_current is null then raise exception 'SUPPORT_UNAVAILABLE' using errcode='42501';end if;
 if v_current<>p_revision then raise exception 'ACCESS_CHANGED' using errcode='40001';end if;
 if p_section='profile' then
  update public.naitea_profiles set full_name=case when p_patch?'full_name' then p_patch->>'full_name' else full_name end,business_name=case when p_patch?'business_name' then nullif(p_patch->>'business_name','') else business_name end,public_email=case when p_patch?'public_email' then nullif(p_patch->>'public_email','') else public_email end,public_phone=case when p_patch?'public_phone' then nullif(p_patch->>'public_phone','') else public_phone end,public_website=case when p_patch?'public_website' then nullif(p_patch->>'public_website','') else public_website end where id=p_id and id=v_owner;
 elsif p_section='families' then
  update public.naitea_families set first_name=case when p_patch?'first_name' then p_patch->>'first_name' else first_name end,last_name=case when p_patch?'last_name' then p_patch->>'last_name' else last_name end,email=case when p_patch?'email' then nullif(lower(p_patch->>'email'),'') else email end,phone=case when p_patch?'phone' then nullif(p_patch->>'phone','') else phone end where id=p_id and professional_id=v_owner;
 elsif p_section='services' then
  update public.naitea_services set title=case when p_patch?'title' then p_patch->>'title' else title end,description=case when p_patch?'description' then p_patch->>'description' else description end where id=p_id and professional_id=v_owner;
 else
  update public.naitea_workshops set title=case when p_patch?'title' then p_patch->>'title' else title end,description=case when p_patch?'description' then p_patch->>'description' else description end where id=p_id and professional_id=v_owner;
 end if;
 select reason into v_reason from naitea_access_private.support_grants where id=p_grant;
 insert into naitea_access_private.audit(actor,owner_id,action,resource_id,grant_id,reason,fields) values(v_actor,v_owner,'support_patch',p_id,p_grant,v_reason,v_keys);
 v_result:=jsonb_build_object('code','SAVED','ownerId',v_actor,'subjectId',v_owner);
 insert into naitea_access_private.commands(actor,request_id,action,payload_hash,result) values(v_actor,p_request,'support_patch',v_hash,v_result);
 return v_result;
 end;$$;
create function public.naitea_admin_overview() returns jsonb language sql security invoker set search_path='' as $$select naitea_access_private.overview()$$;
create function public.naitea_admin_command(p_action text,p_payload jsonb,p_request uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_access_private.command($1,$2,$3)$$;
create function public.naitea_admin_support_read(p_grant uuid,p_section text) returns jsonb language sql security invoker set search_path='' as $$select naitea_access_private.support_read($1,$2)$$;
create function public.naitea_admin_support_patch(p_grant uuid,p_section text,p_id uuid,p_revision text,p_patch jsonb,p_request uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_access_private.support_patch($1,$2,$3,$4,$5,$6)$$;

revoke all on all functions in schema naitea_access_private from public,anon,authenticated,service_role;
grant execute on function naitea_access_private.state(),naitea_access_private.accept_invitation(),naitea_access_private.overview(),naitea_access_private.command(text,jsonb,uuid),naitea_access_private.support_read(uuid,text),naitea_access_private.support_patch(uuid,text,uuid,text,jsonb,uuid),naitea_access_private.current_allowed(),naitea_access_private.require_member() to authenticated;
grant execute on function naitea_access_private.require_owner(uuid) to service_role;
revoke all on function public.naitea_has_beta_access(),public.naitea_access_state(),public.naitea_access_accept(),public.naitea_admin_overview(),public.naitea_admin_command(text,jsonb,uuid),public.naitea_admin_support_read(uuid,text),public.naitea_admin_support_patch(uuid,text,uuid,text,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.naitea_has_beta_access(),public.naitea_access_state(),public.naitea_access_accept(),public.naitea_admin_overview(),public.naitea_admin_command(text,jsonb,uuid),public.naitea_admin_support_read(uuid,text),public.naitea_admin_support_patch(uuid,text,uuid,text,jsonb,uuid) to authenticated;

-- Restrictive policies compose with existing ownership policies; never widen them.
do $$declare t record;begin
 for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'naitea\_%' escape '\' loop
  execute format('create policy naitea_cohort_gate on public.%I as restrictive for all to authenticated using ((select public.naitea_has_beta_access())) with check ((select public.naitea_has_beta_access()))',t.relname);
 end loop;
 create policy naitea_cohort_storage_gate on storage.objects as restrictive for all to authenticated
 using(bucket_id not in ('naitea-workshop-covers','naitea-professional-portraits','naitea-service-covers') or (select public.naitea_has_beta_access()))
 with check(bucket_id not in ('naitea-workshop-covers','naitea-professional-portraits','naitea-service-covers') or (select public.naitea_has_beta_access()));
end$$;
-- Guard privileged bodies as well as exposed invoker entrypoints. Work on the
-- definition through CREATE OR REPLACE, never by editing PostgreSQL catalogs.
do $$declare f record;v_body text;v_definition text;v_signature text;begin
 for f in select p.*,n.nspname,l.lanname from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang
 where p.prokind='f' and (n.nspname in ('naitea_private','naitea_invoice_private','naitea_manual_private') or n.nspname='public' and p.proname like 'naitea\_%' escape '\' and p.proname not like 'naitea_access_%' and p.proname not like 'naitea_admin_%' and p.proname<>'naitea_has_beta_access')
 and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and p.prorettype<>'trigger'::regtype loop
  v_definition:=pg_get_functiondef(f.oid);v_signature:=format('%I.%I(%s)',f.nspname,f.proname,pg_get_function_identity_arguments(f.oid));
  insert into naitea_access_private.guarded_functions values(v_signature,v_definition);
  if f.lanname='plpgsql' then
   if f.prosrc !~* '\mBEGIN\M' then raise exception 'Unsupported body: %',v_signature;end if;
   v_body:=regexp_replace(f.prosrc,'\mBEGIN\M',E'BEGIN\n perform naitea_access_private.require_member();','i');
  elsif f.lanname='sql' then
   v_body:=E'BEGIN\n perform naitea_access_private.require_member();\n '||case when f.proretset then 'RETURN QUERY '||regexp_replace(f.prosrc,'[;[:space:]]+$','')||';' else 'RETURN ('||regexp_replace(f.prosrc,'[;[:space:]]+$','')||');' end||E'\nEND;';
   v_definition:=replace(v_definition,'LANGUAGE sql','LANGUAGE plpgsql');
  else raise exception 'Unsupported language: %',v_signature;end if;
  v_definition:=replace(replace(v_definition,E'\n STABLE',E'\n VOLATILE'),E'\n IMMUTABLE',E'\n VOLATILE');
  execute replace(v_definition,'$function$'||f.prosrc||'$function$','$function$'||v_body||'$function$');
 end loop;
end$$;
-- Public projections and new reservation entrypoints must also close when a
-- professional is suspended. Existing payment reconciliation is kept available.
do $$declare item record;f record;v_owner text;v_prefix text;v_body text;v_definition text;v_signature text;begin
 for item in select * from (values
 ('naitea_private','read_published_workshop','(select professional_id from public.naitea_workshops where id=p_id)','null'),
 ('naitea_private','read_published_workshop_slug','(select professional_id from public.naitea_workshops where public_slug=p_slug)','null'),
 ('naitea_private','read_workshop_catalog','(select id from public.naitea_profiles where workshop_catalog_slug=p_slug)','null'),
 ('naitea_private','available_workshop_seats','(select professional_id from public.naitea_workshops where id=p_id)','null'),
 ('naitea_private','is_published_cover','(select professional_id from public.naitea_workshops where professional_id::text||''/''||id::text||''.jpg''=p_name limit 1)','false'),
 ('naitea_private','is_published_portrait','(select id from public.naitea_profiles where id::text||''/profile.jpg''=p_name)','false'),
 ('naitea_private','public_appointment_service','(select professional_id from public.naitea_services where booking_link=p_link)','null'),
 ('naitea_private','public_appointment_month','(select professional_id from public.naitea_services where booking_link=p_link)','null'),
 ('naitea_private','request_workshop_booking','(select professional_id from public.naitea_workshops where id=p_workshop_id)',null),
 ('naitea_private','begin_verified_booking','(select professional_id from public.naitea_workshops where id=p_workshop_id)',null),
 ('naitea_private','begin_full_booking','(select professional_id from public.naitea_workshops where id=p_workshop_id)',null),
 ('naitea_private','instant_full_booking','(select professional_id from public.naitea_workshops where id=p_workshop_id)',null),
 ('naitea_private','join_waitlist','(select professional_id from public.naitea_workshops where id=p_workshop_id)',null),
 ('public','naitea_prepare_workshop_checkout','(select professional_id from public.naitea_workshops where id=p_workshop_id)',null),
 ('naitea_private','book_online_appointment','(select professional_id from public.naitea_services where booking_link=p_link)',null),
 ('naitea_private','prepare_appointment_checkout','(select professional_id from public.naitea_services where booking_link=p_link)',null),
 ('naitea_private','manual_workshop_booking','p_owner',null),
 ('naitea_private','cancel_with_notifications','p_owner',null),
 ('naitea_private','resolve_waitlist','p_owner',null),
 ('naitea_private','edit_manual_booking_contact','p_owner',null)
 ) v(schema_name,function_name,owner_expression,unavailable_result) loop
  select p.*,l.lanname into f from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang where n.nspname=item.schema_name and p.proname=item.function_name;
  if not found then raise exception 'Missing admission entrypoint %.%',item.schema_name,item.function_name;end if;
  v_definition:=pg_get_functiondef(f.oid);v_signature:=format('%I.%I(%s)',item.schema_name,item.function_name,pg_get_function_identity_arguments(f.oid));
  insert into naitea_access_private.guarded_functions values(v_signature,v_definition);
  v_prefix:=case when item.unavailable_result is null then 'perform naitea_access_private.require_owner('||item.owner_expression||');' else 'if not naitea_access_private.owner_allowed('||item.owner_expression||') then return '||item.unavailable_result||';end if;' end;
  if f.lanname='sql' then
   v_body:=E'BEGIN\n '||v_prefix||E'\n RETURN ('||regexp_replace(f.prosrc,'[;[:space:]]+$','')||E');\nEND;';v_definition:=replace(v_definition,'LANGUAGE sql','LANGUAGE plpgsql');
  elsif f.lanname='plpgsql' then v_body:=regexp_replace(f.prosrc,'\mBEGIN\M',E'BEGIN\n '||v_prefix,'i');
  else raise exception 'Unsupported admission language';end if;
  execute replace(v_definition,'$function$'||f.prosrc||'$function$','$function$'||v_body||'$function$');
 end loop;
end$$;
notify pgrst,'reload schema';
