-- Legal acceptance before the public rights/booking gate is activated.
-- This flag never enables family access, requests, maintenance or erasure.
alter table naitea_privacy_private.settings add column professional_preparation_enabled boolean not null default false;

create function naitea_privacy_private.preparation_actor() returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid;begin
 if not exists(select 1 from naitea_privacy_private.settings where singleton and professional_preparation_enabled and not enabled) then
  raise exception 'PRIVACY_DISABLED' using errcode='42501';
 end if;
 perform naitea_access_private.require_member();
 uid:=naitea_access_private.actor();
 perform 1 from naitea_access_private.members where professional_id=uid and status='active' for share;
 if not found then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 return uid;
end$$;
revoke all on function naitea_privacy_private.preparation_actor() from public,anon,authenticated,service_role;

create function naitea_privacy_private.preparation_overview() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.preparation_actor();docs jsonb;settings jsonb;begin
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'title',d.title,'version',d.version,'hash',d.content_hash,'published',true,'accepted',exists(select 1 from naitea_privacy_private.acceptances a where a.user_id=uid and a.document_id=d.id and a.content_hash=d.content_hash)) order by d.kind),'[]') into docs
 from (select distinct on(kind) * from naitea_privacy_private.documents where published_at is not null and kind in ('cgu_pro','cgu_famille','dpa','privacy','cookies','mentions_legales') order by kind,published_at desc,id) d;
 select jsonb_build_object('retentionDays',s.family_retention_days,'version',s.version,'notice',s.notice_details,'nonmedicalConfirmed',s.nonmedical_confirmed_at is not null) into settings from naitea_privacy_private.tenant_settings s where s.professional_id=uid;
 return jsonb_build_object('ownerId',uid,'preparationOnly',true,'documents',docs,'settings',coalesce(settings,jsonb_build_object('retentionDays',365,'version',null,'notice','{}'::jsonb,'nonmedicalConfirmed',false)),'destructiveEnabled',false,'medicalProcessing',false);
end$$;

create function naitea_privacy_private.preparation_document(p_kind text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.preparation_actor();d naitea_privacy_private.documents;begin
 if p_kind not in ('cgu_pro','cgu_famille','dpa','privacy','cookies','mentions_legales') then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 select * into d from naitea_privacy_private.documents where kind=p_kind and published_at is not null order by published_at desc,id limit 1;
 if not found then return null;end if;
 return jsonb_build_object('ownerId',uid,'id',d.id,'kind',d.kind,'title',d.title,'version',d.version,'body',d.body,'hash',d.content_hash,'published',true);
end$$;

create function naitea_privacy_private.preparation_command(p_action text,p_data jsonb,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.preparation_actor();d naitea_privacy_private.documents;s naitea_privacy_private.tenant_settings;begin
 if p_key is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
 perform 1 from public.naitea_profiles where id=uid for update;
 if p_action='accept_document' then
  if (select count(*) from jsonb_object_keys(p_data))<>2 or exists(select 1 from jsonb_object_keys(p_data) k where k not in ('id','hash')) then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select * into d from naitea_privacy_private.documents where id=(p_data->>'id')::uuid and content_hash=p_data->>'hash' and published_at is not null and kind in ('cgu_pro','dpa','privacy','cookies','mentions_legales');
  if not found or exists(select 1 from naitea_privacy_private.documents n where n.kind=d.kind and n.published_at>d.published_at) then raise exception 'PRIVACY_DOCUMENT_CHANGED' using errcode='22023';end if;
  insert into naitea_privacy_private.acceptances(user_id,document_id,content_hash,acknowledgement) values(uid,d.id,d.content_hash,case when d.kind in ('privacy','cookies','mentions_legales') then 'notice_read' else 'contract_accepted' end) on conflict do nothing;
  perform naitea_privacy_private.record_event('document.accepted',uid,null,uid);
  return jsonb_build_object('code','ACCEPTED','ownerId',uid,'documentId',d.id,'hash',d.content_hash);
 elsif p_action='save_settings' then
  if exists(select 1 from jsonb_object_keys(p_data) k where k not in ('retentionDays','nonmedical','version','notice')) or not(p_data?'version') or coalesce(p_data->>'retentionDays','') !~ '^[0-9]{1,4}$' or (p_data->>'retentionDays')::integer not between 30 and 1095 or jsonb_typeof(p_data->'nonmedical') is distinct from 'boolean' or p_data->>'nonmedical'<>'true' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  if p_data?'notice' and (jsonb_typeof(p_data->'notice') is distinct from 'string' or length(p_data->>'notice')>1500) then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select * into s from naitea_privacy_private.tenant_settings where professional_id=uid for update;
  if found and s.version::text is distinct from p_data->>'version' or not found and nullif(p_data->>'version','') is not null then raise exception 'PRIVACY_CHANGED' using errcode='40001';end if;
  insert into naitea_privacy_private.tenant_settings(professional_id,family_retention_days,nonmedical_confirmed_at,notice_details) values(uid,(p_data->>'retentionDays')::integer,now(),case when p_data?'notice' then jsonb_build_object('additionalInformation',p_data->>'notice') else '{}'::jsonb end) on conflict(professional_id) do update set family_retention_days=excluded.family_retention_days,notice_details=case when p_data?'notice' then excluded.notice_details else naitea_privacy_private.tenant_settings.notice_details end,nonmedical_confirmed_at=coalesce(naitea_privacy_private.tenant_settings.nonmedical_confirmed_at,now()),version=gen_random_uuid(),updated_at=now() returning * into s;
  perform naitea_privacy_private.record_event('settings.updated',uid,null,uid);
  return jsonb_build_object('code','SAVED','ownerId',uid,'version',s.version);
 end if;
 raise exception 'PRIVACY_INVALID' using errcode='22023';
end$$;

create function public.naitea_privacy_preparation_overview() returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.preparation_overview()$$;
create function public.naitea_privacy_preparation_document(p_kind text) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.preparation_document($1)$$;
create function public.naitea_privacy_preparation_command(p_action text,p_data jsonb,p_key uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.preparation_command($1,$2,$3)$$;
do $$declare signature text;begin
 foreach signature in array array['preparation_overview()','preparation_document(text)','preparation_command(text,jsonb,uuid)'] loop
  execute 'revoke all on function naitea_privacy_private.'||signature||' from public,anon,authenticated,service_role';
  execute 'grant execute on function naitea_privacy_private.'||signature||' to authenticated';
  execute 'revoke all on function public.naitea_privacy_'||signature||' from public,anon,authenticated,service_role';
  execute 'grant execute on function public.naitea_privacy_'||signature||' to authenticated';
 end loop;
end$$;
