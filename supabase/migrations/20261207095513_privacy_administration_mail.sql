-- Metadata-only administration, explicit publication review, and transactional jobs.
alter table naitea_privacy_private.requests add column if not exists decision_note text check(length(decision_note)<=1000);
alter table naitea_privacy_private.requests add column if not exists response_reference text check(length(response_reference)<=200);
create or replace function naitea_privacy_private.admin_command(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;d naitea_privacy_private.documents;i naitea_privacy_private.incidents;begin
 perform naitea_privacy_private.require_enabled();uid:=naitea_access_private.require_founder(true);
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
create or replace function naitea_privacy_private.withdraw_marketing(p_family uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);begin
 perform 1 from public.naitea_families where id=p_family and professional_id=uid for update;if not found then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 update naitea_privacy_private.consents set withdrawn_at=now() where family_id=p_family and professional_id=uid and withdrawn_at is null;
 update public.naitea_families set newsletter_opt_out=true where id=p_family and professional_id=uid;
 perform naitea_privacy_private.record_event('consent.withdrawn_by_controller',uid,null,uid);return jsonb_build_object('code','PREFERENCE_SAVED');
end$$;

create or replace function naitea_privacy_private.mail_job(p_action text,p_id uuid default null,p_claim uuid default null,p_state text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare j naitea_privacy_private.jobs;r naitea_privacy_private.requests;mail text;begin
 perform naitea_privacy_private.require_enabled();
 if p_action='claim' then
  -- A timeout can hide provider acceptance: uncertain jobs are never blindly resent.
  update naitea_privacy_private.jobs set state='uncertain' where state='claimed' and claimed_at<now()-interval '10 minutes';
  insert into naitea_privacy_private.jobs(request_id,kind) select id,'deadline_reminder' from naitea_privacy_private.requests where verified_at is not null and state in ('open','processing') and case when extension_notified_at is not null then extension_until else due_at end<now()+interval '7 days' on conflict do nothing;
  select * into j from naitea_privacy_private.jobs where state='pending' order by created_at,id limit 1 for update skip locked;
  if not found then return null;end if;
  update naitea_privacy_private.jobs set state='claimed',claim=gen_random_uuid(),claimed_at=now() where id=j.id returning * into j;
  select * into r from naitea_privacy_private.requests where id=j.request_id;
  if j.kind in ('request_opened','deadline_reminder') then
   if r.controller_id is null then mail:='contact@naitea.fr';else select email into mail from auth.users where id=r.controller_id and deleted_at is null;end if;
  else mail:=r.contact_email;end if;
  if mail is null or mail like '%@anonymized.invalid' then update naitea_privacy_private.jobs set state='failed' where id=j.id;return null;end if;
  return jsonb_build_object('id',j.id,'claim',j.claim,'kind',j.kind,'email',mail,'requestId',r.id,'dueAt',case when r.extension_notified_at is not null then r.extension_until else r.due_at end,'proposedDueAt',r.extension_until,'reason',r.extension_reason,'state',r.state,'resolutionCode',r.resolution_code,'decision',r.decision_note,'responseReference',r.response_reference);
 elsif p_action='record' then
  if coalesce(p_state,'') not in ('accepted','failed','uncertain') or p_claim is null then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select * into j from naitea_privacy_private.jobs where id=p_id and claim=p_claim and state='claimed' for update;
  if not found then raise exception 'PRIVACY_CHANGED' using errcode='40001';end if;
  update naitea_privacy_private.jobs set state=p_state where id=j.id;
  if p_state='accepted' and j.kind='extension' then update naitea_privacy_private.requests set extension_notified_at=now(),version=gen_random_uuid() where id=j.request_id;end if;
  perform naitea_privacy_private.record_event('mail.'||p_state,null,j.request_id);return jsonb_build_object('code','RECORDED');
 end if;
 raise exception 'PRIVACY_INVALID' using errcode='22023';end$$;
create or replace function public.naitea_privacy_admin_command(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.admin_command(p_action,p_data)$$;
create or replace function public.naitea_privacy_hold(p_family uuid,p_reason text,p_review date,p_release uuid default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.hold(p_family,p_reason,p_review,p_release)$$;
create or replace function public.naitea_privacy_withdraw_marketing(p_family uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.withdraw_marketing(p_family)$$;
create or replace function public.naitea_privacy_mail_job(p_action text,p_id uuid default null,p_claim uuid default null,p_state text default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.mail_job(p_action,p_id,p_claim,p_state)$$;
revoke all on function naitea_privacy_private.admin_command(text,jsonb),naitea_privacy_private.hold(uuid,text,date,uuid),naitea_privacy_private.withdraw_marketing(uuid),naitea_privacy_private.mail_job(text,uuid,uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.naitea_privacy_admin_command(text,jsonb),public.naitea_privacy_hold(uuid,text,date,uuid),public.naitea_privacy_withdraw_marketing(uuid),public.naitea_privacy_mail_job(text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.admin_command(text,jsonb),naitea_privacy_private.hold(uuid,text,date,uuid),naitea_privacy_private.withdraw_marketing(uuid),public.naitea_privacy_admin_command(text,jsonb),public.naitea_privacy_hold(uuid,text,date,uuid),public.naitea_privacy_withdraw_marketing(uuid) to authenticated;
grant execute on function naitea_privacy_private.mail_job(text,uuid,uuid,text),public.naitea_privacy_mail_job(text,uuid,uuid,text) to service_role;
