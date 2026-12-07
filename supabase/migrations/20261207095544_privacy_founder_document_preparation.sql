-- Founder-only preparation: draft/review legal documents without opening the
-- rights portal, changing current bookings, or enabling any deletion.
alter table naitea_privacy_private.settings add column admin_preparation_enabled boolean not null default false;
create function naitea_privacy_private.document_administrator() returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid;begin
 uid:=naitea_access_private.require_founder(true);
 if not coalesce((select enabled or admin_preparation_enabled from naitea_privacy_private.settings where singleton),false) then raise exception 'PRIVACY_DISABLED' using errcode='42501';end if;
 return uid;
end$$;
revoke all on function naitea_privacy_private.document_administrator() from public,anon,authenticated,service_role;

create or replace function naitea_privacy_private.admin_overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;items jsonb;incidents jsonb;begin
 uid:=naitea_privacy_private.document_administrator();
 select coalesce(jsonb_agg(naitea_privacy_private.case_view(r,false) order by r.due_at),'[]') into items from (select * from naitea_privacy_private.requests where (select enabled from naitea_privacy_private.settings where singleton) and verified_at is not null and state not in ('completed','refused','withdrawn') order by due_at limit 300) r;
 select coalesce(jsonb_agg(to_jsonb(i)-'created_by' order by i.discovered_at desc),'[]') into incidents from (select * from naitea_privacy_private.incidents where (select enabled from naitea_privacy_private.settings where singleton) order by discovered_at desc limit 100) i;
 perform naitea_privacy_private.record_event('admin.overview',null,null,uid);
 return jsonb_build_object('preparationOnly',not(select enabled from naitea_privacy_private.settings where singleton),'documents',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'version',d.version,'title',d.title,'body',d.body,'hash',d.content_hash,'publishedAt',d.published_at)),'[]'::jsonb) from (select distinct on(kind) * from naitea_privacy_private.documents order by kind,created_at desc,id) d),'ownerId',uid,'requests',items,'incidents',incidents,'mailStatus',(select coalesce(jsonb_object_agg(state,n),'{}'::jsonb) from (select state,count(*) n from naitea_privacy_private.jobs group by state) counts),'settings',(select to_jsonb(s) from naitea_privacy_private.settings s where singleton));
end$$;

create or replace function naitea_privacy_private.admin_command(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;d naitea_privacy_private.documents;i naitea_privacy_private.incidents;begin
 uid:=naitea_privacy_private.document_administrator();
 if not(select enabled from naitea_privacy_private.settings where singleton) and p_action not in ('save_document','publish_document') then raise exception 'PRIVACY_DISABLED' using errcode='42501';end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
 if p_action='save_document' then
  if coalesce(p_data->>'kind','') not in ('cgu_pro','cgu_famille','cgv_pro','dpa','privacy','cookies','mentions_legales','marketing') or length(coalesce(p_data->>'body','')) not between 20 and 60000 or length(coalesce(p_data->>'title','')) not between 1 and 180 or coalesce(p_data->>'version','') !~ '^[a-zA-Z0-9._-]{1,80}$' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  insert into naitea_privacy_private.documents(kind,version,title,body) values(p_data->>'kind',p_data->>'version',p_data->>'title',p_data->>'body') on conflict(kind,version) do update set title=excluded.title,body=excluded.body returning * into d;
  perform naitea_privacy_private.record_event('document.draft_saved',null,null,uid);return jsonb_build_object('code','DRAFT_SAVED','id',d.id,'hash',d.content_hash);
 elsif p_action='publish_document' then
  perform 1 from naitea_privacy_private.settings where singleton for update;
  select * into d from naitea_privacy_private.documents where id=(p_data->>'id')::uuid for update;
  if not found or d.published_at is not null or d.content_hash is distinct from p_data->>'hash' or length(coalesce(p_data->>'reviewReference','')) not between 12 and 200 or coalesce(p_data->>'confirmed','')<>'true' or d.body ~* '(À COMPLÉTER|A COMPLETER|À VALIDER|A VALIDER|\[TODO\]|\[PROJET\])' then raise exception 'PRIVACY_REVIEW_REQUIRED' using errcode='22023';end if;
  update naitea_privacy_private.documents set published_at=clock_timestamp(),published_by=uid,review_reference=p_data->>'reviewReference' where id=d.id;
  perform naitea_privacy_private.record_event('document.published',null,null,uid);return jsonb_build_object('code','PUBLISHED','id',d.id);
 elsif p_action='incident' then
  if coalesce(p_data->>'category','') not in ('confidentiality','integrity','availability') or coalesce(p_data->>'severity','') not in ('under_assessment','low','high') or (p_data->>'discoveredAt')::timestamptz is null or (p_data->>'discoveredAt')::timestamptz>now() or coalesce(p_data->>'estimatedPeople','0') !~ '^[0-9]{1,8}$' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  insert into naitea_privacy_private.incidents(discovered_at,category,severity,estimated_people,cnil_due_at,created_by) values((p_data->>'discoveredAt')::timestamptz,p_data->>'category',p_data->>'severity',(p_data->>'estimatedPeople')::integer,(p_data->>'discoveredAt')::timestamptz+interval '72 hours',uid) returning * into i;
  perform naitea_privacy_private.record_event('incident.created',null,null,uid);return jsonb_build_object('code','INCIDENT_SAVED','incident',to_jsonb(i)-'created_by');
 elsif p_action='incident_update' then
  select * into i from naitea_privacy_private.incidents where id=(p_data->>'id')::uuid for update;
  if not found or coalesce(p_data->>'state','') not in ('open','contained','closed') or coalesce(p_data->>'severity','') not in ('under_assessment','low','high') or length(coalesce(p_data->>'decision','')) not between 20 and 400 then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  update naitea_privacy_private.incidents set state=p_data->>'state',severity=p_data->>'severity',decision_reason=p_data->>'decision',cnil_notified_at=case when p_data->>'cnilNotified'='true' then coalesce(cnil_notified_at,now()) else cnil_notified_at end,controller_notified_at=case when p_data->>'controllerNotified'='true' then coalesce(controller_notified_at,now()) else controller_notified_at end,subjects_notified_at=case when p_data->>'subjectsNotified'='true' then coalesce(subjects_notified_at,now()) else subjects_notified_at end where id=i.id;
  perform naitea_privacy_private.record_event('incident.updated',null,null,uid);return jsonb_build_object('code','INCIDENT_SAVED');
 end if;
 raise exception 'PRIVACY_INVALID' using errcode='22023';end$$;

create or replace function naitea_privacy_private.hold(p_family uuid,p_reason text,p_review date,p_release uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);v_id uuid;begin
 if p_release is not null then
  update naitea_privacy_private.holds set released_at=now() where id=p_release and professional_id=uid and family_id=p_family and released_at is null returning id into v_id;
  if v_id is null then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 else
  if coalesce(p_reason,'') not in ('legal_claim','accounting_obligation','active_dispute') or p_review is null or p_review<current_date or p_review>current_date+366 then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  perform 1 from public.naitea_families where id=p_family and professional_id=uid for update;if not found then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
  insert into naitea_privacy_private.holds(professional_id,family_id,reason,review_on,created_by) values(uid,p_family,p_reason,p_review,uid) returning id into v_id;
 end if;
 perform naitea_privacy_private.record_event('hold.changed',uid,null,uid);return jsonb_build_object('code','HOLD_SAVED','id',v_id);
end$$;
