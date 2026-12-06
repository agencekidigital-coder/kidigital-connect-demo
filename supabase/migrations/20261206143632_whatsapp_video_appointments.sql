-- WhatsApp call links come from WhatsApp or its official Calendar add-on.
-- No phone-number chat URL is treated as a video conference.
alter table naitea_private.appointment_meetings add column provider text not null default 'google_meet' check(provider in ('google_meet','whatsapp'));
alter table naitea_private.appointment_meetings add column source text not null default 'calendar' check(source in ('calendar','manual','pool'));
alter table naitea_private.appointment_meetings drop constraint appointment_meetings_url_check;
alter table naitea_private.appointment_meetings add constraint appointment_meetings_url_check check(url is null or
 (provider='google_meet' and url ~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$') or
 (provider='whatsapp' and url ~ '^https://call[.]whatsapp[.]com/video/[A-Za-z0-9_-]{16,128}$'));

create table naitea_private.whatsapp_links(
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.naitea_profiles(id) on delete cascade,
 url text not null unique check(url ~ '^https://call[.]whatsapp[.]com/video/[A-Za-z0-9_-]{16,128}$'),
 created_at timestamptz not null default now(),valid_until timestamptz not null default now()+interval '28 days',
 consumed_at timestamptz,withdrawn_at timestamptz,
 appointment_id uuid references public.naitea_appointments(id) on delete set null,
 check(valid_until>created_at and valid_until<=created_at+interval '28 days'),
 check(appointment_id is null or consumed_at is not null)
);
alter table naitea_private.whatsapp_links enable row level security;
revoke all on naitea_private.whatsapp_links from public,anon,authenticated,service_role;
create index naitea_whatsapp_available on naitea_private.whatsapp_links(professional_id,valid_until) where consumed_at is null and withdrawn_at is null;

create function naitea_private.queue_meeting_email(p_id uuid,p_url text,p_provider text) returns void language plpgsql security definer set search_path='' as $$
begin
 insert into naitea_family_private.mail_jobs(professional_id,entity_kind,entity_id,event_kind,email,first_name,reply_to,model)
 select professional_id,entity_kind,entity_id,'video_ready',email,first_name,reply_to,model||jsonb_build_object('meeting_url',p_url,'meeting_provider',p_provider)
 from naitea_family_private.mail_jobs where entity_kind='appointment' and entity_id=p_id and event_kind='confirmed'
 on conflict(entity_kind,entity_id,event_kind) do update set id=gen_random_uuid(),model=excluded.model,state='pending',attempts=0,claim_id=null,claimed_at=null,first_attempt_at=null,finished_at=null,created_at=now()
 where mail_jobs.model->>'meeting_url' is distinct from excluded.model->>'meeting_url';
end $$;

create function naitea_private.record_whatsapp(p_id uuid,p_url text,p_source text) returns boolean language plpgsql security definer set search_path='' as $$
declare a public.naitea_appointments%rowtype;l naitea_private.whatsapp_links%rowtype;g uuid;begin
 if p_url is null or p_url !~ '^https://call[.]whatsapp[.]com/video/[A-Za-z0-9_-]{16,128}$' or p_source not in ('manual','calendar','pool') then raise exception 'WHATSAPP_INVALID';end if;
 select * into a from public.naitea_appointments where id=p_id for update;
 if not found or a.status<>'confirmed' or a.is_test or a.ends_at<=now() or a.modality<>'video' or not naitea_access_private.owner_allowed(a.professional_id)
 or coalesce(nullif(a.location_details,''),(select s.modality_details->'video'->>'platform' from public.naitea_services s where s.id=a.service_id),'Google Meet')<>'WhatsApp' then raise exception 'WHATSAPP_APPOINTMENT_UNAVAILABLE';end if;
 if exists(select 1 from naitea_family_private.mail_jobs where entity_id=p_id and entity_kind='appointment' and event_kind='video_ready' and state in ('claimed','uncertain') and first_attempt_at>now()-interval '12 minutes') then raise exception 'WHATSAPP_MAIL_BUSY';end if;
 select * into l from naitea_private.whatsapp_links where url=p_url for update;
 if found then
  if l.professional_id<>a.professional_id or l.withdrawn_at is not null or l.consumed_at is not null and l.appointment_id is distinct from p_id then raise exception 'WHATSAPP_LINK_UNAVAILABLE';end if;
  if l.valid_until<=greatest(now(),a.ends_at) then raise exception 'WHATSAPP_EXPIRED';end if;
  update naitea_private.whatsapp_links set consumed_at=coalesce(consumed_at,now()),appointment_id=p_id where id=l.id;
 else
  if a.ends_at>=now()+interval '28 days' then raise exception 'WHATSAPP_EXPIRED';end if;
  begin
   insert into naitea_private.whatsapp_links(professional_id,url,consumed_at,appointment_id) values(a.professional_id,p_url,now(),p_id);
  exception when unique_violation then raise exception 'WHATSAPP_LINK_UNAVAILABLE';end;
 end if;
 select generation into g from naitea_private.calendar_connections where professional_id=a.professional_id;
 insert into naitea_private.appointment_meetings(appointment_id,professional_id,generation,state,url,provider,source)
 values(p_id,a.professional_id,coalesce(g,'00000000-0000-4000-8000-000000000000'::uuid),'ready',p_url,'whatsapp',p_source)
 on conflict(appointment_id) do update set generation=excluded.generation,state='ready',url=excluded.url,provider='whatsapp',source=excluded.source,updated_at=now();
 perform naitea_private.queue_meeting_email(p_id,p_url,'whatsapp');
 return true;
end $$;

create function naitea_private.assign_whatsapp(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare a public.naitea_appointments%rowtype;l naitea_private.whatsapp_links%rowtype;begin
 select * into a from public.naitea_appointments where id=p_id for update;
 if not found or a.status<>'confirmed' or a.is_test or a.ends_at<=now() or a.modality<>'video'
 or coalesce(nullif(a.location_details,''),(select modality_details->'video'->>'platform' from public.naitea_services where id=a.service_id),'Google Meet')<>'WhatsApp'
 then return false;end if;
 if exists(select 1 from naitea_private.appointment_meetings m join naitea_private.whatsapp_links w on w.url=m.url and w.appointment_id=m.appointment_id where m.appointment_id=p_id and m.provider='whatsapp' and m.state='ready' and w.valid_until>greatest(now(),a.ends_at)) then return false;end if;
 update naitea_private.appointment_meetings set state='pending',url=null,updated_at=now() where appointment_id=p_id and provider='whatsapp' and state='ready';
 select * into l from naitea_private.whatsapp_links where professional_id=a.professional_id and consumed_at is null and withdrawn_at is null and valid_until>a.ends_at and valid_until>now() order by valid_until,id for update skip locked limit 1;
 if not found then return false;end if;
 return naitea_private.record_whatsapp(p_id,l.url,'pool');
end $$;

create function naitea_private.whatsapp_booking_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='confirmed' then
  if new.modality<>'video' or coalesce(nullif(new.location_details,''),(select s.modality_details->'video'->>'platform' from public.naitea_services s where s.id=new.service_id),'Google Meet')<>'WhatsApp' then
   update naitea_private.appointment_meetings set state='unavailable',url=null,updated_at=now() where appointment_id=new.id and provider='whatsapp';
  else perform naitea_private.assign_whatsapp(new.id);end if;
 elsif new.status='cancelled' then
  -- A cancelled appointment never returns its call link to the pool.
  update naitea_private.appointment_meetings set state='unavailable',url=null,updated_at=now() where appointment_id=new.id and provider='whatsapp';
 end if;
 return new;
end $$;
create trigger naitea_whatsapp_booking_changed after insert or update of status,starts_at,ends_at,modality,location_details on public.naitea_appointments for each row execute function naitea_private.whatsapp_booking_changed();

create function naitea_private.whatsapp(p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();u text;aid uuid;available jsonb;waiting integer;begin
 perform naitea_access_private.require_member();
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'WHATSAPP_INVALID';end if;
 if p_action='add_links' then
  if jsonb_typeof(p_data->'urls') is distinct from 'array' or jsonb_array_length(p_data->'urls') not between 1 and 20 then raise exception 'WHATSAPP_INVALID';end if;
  -- Serialize pool changes for one owner without locking another tenant.
  perform pg_advisory_xact_lock(hashtextextended('whatsapp:'||uid::text,0));
  if (select count(*) from naitea_private.whatsapp_links where professional_id=uid and consumed_at is null and withdrawn_at is null and valid_until>now())+jsonb_array_length(p_data->'urls')>100 then raise exception 'WHATSAPP_CAPACITY';end if;
  for u in select jsonb_array_elements_text(p_data->'urls') loop
   if u is null or u !~ '^https://call[.]whatsapp[.]com/video/[A-Za-z0-9_-]{16,128}$' then raise exception 'WHATSAPP_INVALID';end if;
   begin insert into naitea_private.whatsapp_links(professional_id,url) values(uid,u);
   exception when unique_violation then raise exception 'WHATSAPP_LINK_UNAVAILABLE';end;
  end loop;
  -- New stock also completes previously confirmed appointments awaiting a link.
  for aid in select a.id from public.naitea_appointments a where professional_id=uid and status='confirmed' and not is_test and modality='video' and ends_at>now()
   and coalesce(nullif(a.location_details,''),(select s.modality_details->'video'->>'platform' from public.naitea_services s where s.id=a.service_id),'Google Meet')='WhatsApp'
   and not exists(select 1 from naitea_private.appointment_meetings m where m.appointment_id=a.id and m.state='ready') order by starts_at,id limit 20 for update skip locked loop
   perform naitea_private.assign_whatsapp(aid);
  end loop;
 elsif p_action='remove_link' then
  update naitea_private.whatsapp_links set withdrawn_at=now() where id=(p_data->>'id')::uuid and professional_id=uid and consumed_at is null;
  if not found then raise exception 'WHATSAPP_LINK_UNAVAILABLE';end if;
 elsif p_action='set_link' then
  aid:=(p_data->>'appointment')::uuid;
  if not exists(select 1 from public.naitea_appointments where id=aid and professional_id=uid) then raise exception 'WHATSAPP_APPOINTMENT_UNAVAILABLE';end if;
  perform naitea_private.record_whatsapp(aid,p_data->>'url','manual');
 elsif p_action<>'state' or p_action is null then raise exception 'WHATSAPP_INVALID';end if;
 select coalesce(jsonb_agg(x),'[]'::jsonb) into available from (select id,right(url,6) suffix,valid_until from naitea_private.whatsapp_links where professional_id=uid and consumed_at is null and withdrawn_at is null and valid_until>now() order by valid_until,id limit 100)x;
 select count(*) into waiting from public.naitea_appointments a where professional_id=uid and status='confirmed' and not is_test and modality='video' and ends_at>now()
 and coalesce(nullif(a.location_details,''),(select modality_details->'video'->>'platform' from public.naitea_services where id=a.service_id),'Google Meet')='WhatsApp'
 and not exists(select 1 from naitea_private.appointment_meetings m where m.appointment_id=a.id and m.state='ready');
 return jsonb_build_object('ownerId',uid,'available',available,'waiting',waiting,'code','SAVED');
end $$;
create function public.naitea_whatsapp(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_private.whatsapp(p_action,p_data)$$;

revoke all on function naitea_private.queue_meeting_email(uuid,text,text),naitea_private.record_whatsapp(uuid,text,text),naitea_private.assign_whatsapp(uuid),naitea_private.whatsapp_booking_changed(),naitea_private.whatsapp(text,jsonb),public.naitea_whatsapp(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_private.whatsapp(text,jsonb),public.naitea_whatsapp(text,jsonb) to authenticated;

create or replace function naitea_private.calendar_server(p_action text,p_owner uuid,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare c naitea_private.calendar_connections%rowtype;uid uuid:=p_owner;sid uuid;items jsonb;expected text;begin
 if p_action='resolve' then
  if p_data->>'kind'='workshop' then select professional_id into uid from public.naitea_workshops where public_slug=p_data->>'link' and archived_at is null;
  else select professional_id into uid from public.naitea_services where (booking_link::text=p_data->>'link' or booking_slug=p_data->>'link') and status='active';end if;
 end if;
 if p_action='next' then
  select professional_id into uid from naitea_private.calendar_connections where next_sync_at<=now() and (lease_until is null or lease_until<now()) and naitea_access_private.owner_allowed(professional_id) order by next_sync_at limit 1;
 end if;
 if not naitea_access_private.owner_allowed(uid) then return null;end if;
 if p_action='consume' then
  update naitea_private.calendar_oauth_flows f set consumed=true where f.nonce_hash=p_data->>'hash' and f.professional_id=uid and not f.consumed and f.expires_at>now()
   and f.session_id=(p_data->>'session')::uuid and exists(select 1 from auth.sessions s where s.id=f.session_id and s.user_id=uid and (s.not_after is null or s.not_after>now())) returning f.session_id into sid;
  return case when sid is null then null else jsonb_build_object('ownerId',uid) end;
 end if;
 if p_action='connect' then
  if length(p_data->>'tokens') not between 40 and 30000 or length(p_data->>'calendar') not between 5 and 300 then raise exception 'INVALID_CALENDAR';end if;
  -- Schedule lock always precedes connection/flow locks, as in disconnect.
  perform naitea_private.schedule_lock(uid);
  -- The one-use flow is checked again after the external OAuth requests.
  perform 1 from naitea_private.calendar_oauth_flows where nonce_hash=p_data->>'hash' and professional_id=uid and consumed and expires_at>now() for update;
  if not found then return null;end if;
  delete from naitea_private.calendar_connections where professional_id=uid;
  insert into naitea_private.calendar_connections(professional_id,tokens,calendar_id) values(uid,p_data->>'tokens',p_data->>'calendar');
  delete from naitea_private.calendar_oauth_flows where professional_id=uid;
  return jsonb_build_object('code','CONNECTED');
 end if;
 select * into c from naitea_private.calendar_connections where professional_id=uid;
 if not found then return null;end if;
 if p_action in ('load','resolve','next') then return to_jsonb(c);end if;
 if p_action='claim' then
  update naitea_private.calendar_connections set lease=gen_random_uuid(),lease_until=now()+interval '2 minutes' where professional_id=uid and generation=(p_data->>'generation')::uuid and (lease_until is null or lease_until<now()) returning * into c;
  return case when c.lease is null then null else to_jsonb(c) end;
 end if;
 if p_action='busy' then perform naitea_private.schedule_lock(uid);end if;
 select * into c from naitea_private.calendar_connections where professional_id=uid and generation=(p_data->>'generation')::uuid and lease=(p_data->>'lease')::uuid and lease_until>now() for update;
 if not found then return null;end if;
 if p_action='tokens' then
  if length(p_data->>'tokens') not between 40 and 30000 then raise exception 'INVALID_TOKENS';end if;
  update naitea_private.calendar_connections set tokens=p_data->>'tokens' where professional_id=uid;
 elsif p_action='busy' then
  if jsonb_typeof(p_data->'blocks') is distinct from 'array' or jsonb_array_length(p_data->'blocks')>10000 or (p_data->>'from')::timestamptz>now() or (p_data->>'until')::timestamptz<now()+interval '365 days' then raise exception 'INVALID_BUSY';end if;
  delete from naitea_private.calendar_busy where professional_id=uid;
  insert into naitea_private.calendar_busy(professional_id,starts_at,ends_at) select distinct uid,(x->>'start')::timestamptz,(x->>'end')::timestamptz from jsonb_array_elements(p_data->'blocks') x;
  update naitea_private.calendar_connections set busy_checked_at=now(),busy_from=(p_data->>'from')::timestamptz,busy_until=(p_data->>'until')::timestamptz,sync_error=null where professional_id=uid;
 elsif p_action='snapshot' then
  select coalesce(jsonb_agg(x),'[]'::jsonb) into items from (
   select a.id,'appointment' kind,a.service_title title,a.starts_at,a.ends_at,
    (a.modality='video' and a.ends_at>now() and coalesce(nullif(a.location_details,''),s.modality_details->'video'->>'platform','Google Meet')='Google Meet') needs_meet,
    case when m.provider='whatsapp' or m.generation=c.generation then m.state end meeting_state,m.url meeting_url,
    case when a.modality='video' and coalesce(nullif(a.location_details,''),s.modality_details->'video'->>'platform','Google Meet')='WhatsApp' then 'whatsapp' when a.modality='video' and coalesce(nullif(a.location_details,''),s.modality_details->'video'->>'platform','Google Meet')='Google Meet' then 'google_meet' end meeting_provider,m.source meeting_source
   from public.naitea_appointments a join public.naitea_services s on s.id=a.service_id and s.professional_id=uid
   left join naitea_private.appointment_meetings m on m.appointment_id=a.id and m.professional_id=uid
   where a.professional_id=uid and a.status='confirmed' and not a.is_test and a.ends_at>now()-interval '1 day' and a.starts_at<now()+interval '367 days'
   union all select id,'workshop' kind,title,starts_at,upper(naitea_private.workshop_busy_range(starts_at,duration_label)) ends_at,false needs_meet,null::text meeting_state,null::text meeting_url,null::text meeting_provider,null::text meeting_source from public.naitea_workshops where professional_id=uid and status='published' and archived_at is null and starts_at>now()-interval '1 day' and starts_at<now()+interval '367 days'
  )x;
  if jsonb_array_length(items)>500 then raise exception 'CALENDAR_CAPACITY';end if;
  return items;
 elsif p_action='meeting' then
  if p_data->>'state' is null or p_data->>'state' not in ('pending','ready','unavailable') or ((p_data->>'state'='ready') is distinct from (p_data->>'url' is not null)) then raise exception 'INVALID_MEETING';end if;
  select case when coalesce(nullif(a.location_details,''),s.modality_details->'video'->>'platform','Google Meet')='WhatsApp' then 'whatsapp' when coalesce(nullif(a.location_details,''),s.modality_details->'video'->>'platform','Google Meet')='Google Meet' then 'google_meet' end into expected
   from public.naitea_appointments a join public.naitea_services s on s.id=a.service_id and s.professional_id=uid
   where a.id=(p_data->>'appointment')::uuid and a.professional_id=uid and a.status='confirmed' and not a.is_test and a.ends_at>now() and a.modality='video';
  if expected is null or expected<>coalesce(p_data->>'provider','google_meet') then return null;end if;
  if expected='whatsapp' then
   -- Manually supplied and pooled links remain authoritative across Google reconnections.
   if exists(select 1 from naitea_private.appointment_meetings where appointment_id=(p_data->>'appointment')::uuid and professional_id=uid and provider='whatsapp' and source in ('pool','manual') and state='ready') then return jsonb_build_object('code','SAVED');end if;
   if p_data->>'state'='ready' then
    begin perform naitea_private.record_whatsapp((p_data->>'appointment')::uuid,p_data->>'url','calendar');
    exception when others then
     if sqlerrm in ('WHATSAPP_EXPIRED','WHATSAPP_LINK_UNAVAILABLE') then return jsonb_build_object('code','LINK_REQUIRED');else raise;end if;
    end;
    return jsonb_build_object('code','SAVED');
   end if;
  end if;
  insert into naitea_private.appointment_meetings(appointment_id,professional_id,generation,state,url,provider,source)
   values((p_data->>'appointment')::uuid,uid,c.generation,p_data->>'state',p_data->>'url',expected,'calendar')
   on conflict(appointment_id) do update set generation=excluded.generation,state=excluded.state,url=excluded.url,provider=excluded.provider,source=excluded.source,updated_at=now()
   where appointment_meetings.professional_id=uid and (appointment_meetings.state is distinct from excluded.state or appointment_meetings.url is distinct from excluded.url or appointment_meetings.generation is distinct from excluded.generation or appointment_meetings.provider is distinct from excluded.provider);
  if p_data->>'state'='ready' then perform naitea_private.queue_meeting_email((p_data->>'appointment')::uuid,p_data->>'url',expected);end if;
 elsif p_action='finish' then
  update naitea_private.calendar_connections set lease=null,lease_until=null,next_sync_at=case when p_data->>'result'='BUSY_ONLY' then next_sync_at else now()+interval '1 minute' end,last_sync_at=case when p_data->>'result'='OK' then now() else last_sync_at end,sync_error=case when p_data->>'result'='BUSY_ONLY' then sync_error when p_data->>'result'='OK' then null when p_data->>'result'='PENDING' then 'PENDING' else 'RECONNECT_REQUIRED' end where professional_id=uid;
 else raise exception 'INVALID_CALENDAR_ACTION';end if;
 return jsonb_build_object('code','SAVED');
end $$;

create or replace function naitea_family_private.claim_mail(p_owner uuid default null,p_kind text default null,p_entity uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare job naitea_family_private.mail_jobs%rowtype;claim uuid;current_status text;meeting_url text;meeting_provider text;confirmation naitea_family_private.mail_jobs%rowtype;begin
 -- Retry only inside 12 minutes: shorter than Brevo's minimum documented deduplication window.
 update naitea_family_private.mail_jobs set state='uncertain',finished_at=now() where state='claimed' and first_attempt_at<now()-interval '12 minutes';
 for job in select * from naitea_family_private.mail_jobs j
  where (p_owner is null or j.professional_id=p_owner) and (p_kind is null or j.entity_kind=p_kind) and (p_entity is null or j.entity_id=p_entity)
  and (j.state='pending' or j.state in ('uncertain','claimed') and j.claimed_at<now()-interval '2 minutes' and j.first_attempt_at>now()-interval '12 minutes')
  and j.attempts<3 and naitea_access_private.owner_allowed(j.professional_id)
  order by j.created_at,j.id for update skip locked limit 10 loop
  if job.entity_kind='appointment' then select status into current_status from public.naitea_appointments where id=job.entity_id and professional_id=job.professional_id and not is_test;
  else select b.status into current_status from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.id=job.entity_id and w.professional_id=job.professional_id and not b.is_test;end if;
  if current_status is distinct from (case when job.event_kind='cancelled' then 'cancelled' else 'confirmed' end) then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
  if job.event_kind='video_ready' and exists(select 1 from public.naitea_appointments where id=job.entity_id and ends_at<=now()) then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
  if job.entity_kind='appointment' and job.event_kind<>'cancelled' then
   perform naitea_private.assign_whatsapp(job.entity_id);
   select m.url,m.provider into meeting_url,meeting_provider from naitea_private.appointment_meetings m where m.appointment_id=job.entity_id and m.professional_id=job.professional_id and m.state='ready'
    and (m.provider<>'whatsapp' or exists(select 1 from naitea_private.whatsapp_links l where l.url=m.url and l.appointment_id=job.entity_id and l.valid_until>now()));
   if job.event_kind='video_ready' then
    select * into confirmation from naitea_family_private.mail_jobs where entity_kind='appointment' and entity_id=job.entity_id and event_kind='confirmed';
    if confirmation.state='pending' or confirmation.state in ('claimed','uncertain') and confirmation.first_attempt_at>now()-interval '12 minutes' then continue;end if;
    if meeting_url is null or confirmation.state='accepted' and confirmation.model->>'meeting_url'=meeting_url then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
   end if;
   job.model:=job.model||jsonb_build_object('meeting_url',meeting_url,'meeting_provider',meeting_provider);
  end if;
  claim:=gen_random_uuid();update naitea_family_private.mail_jobs set model=job.model,state='claimed',claim_id=claim,claimed_at=now(),first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1 where id=job.id;
  return jsonb_build_object('id',job.id,'claim',claim,'professional_id',job.professional_id,'entity_kind',job.entity_kind,'event_kind',job.event_kind,'email',job.email,'first_name',job.first_name,'reply_to',job.reply_to,'model',job.model);
 end loop;
 return null;
end $$;

create or replace function naitea_family_private.appointment_details(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;begin
 perform naitea_access_private.require_member();
 select jsonb_build_object('visit_address',family_visit_address,'is_test',is_test,'terms',family_booking_terms,'meeting_url',(select m.url from naitea_private.appointment_meetings m where m.appointment_id=a.id and m.professional_id=auth.uid()),'meeting_state',(select m.state from naitea_private.appointment_meetings m where m.appointment_id=a.id and m.professional_id=auth.uid()),'meeting_provider',case when a.modality='video' and coalesce(nullif(a.location_details,''),(select s.modality_details->'video'->>'platform' from public.naitea_services s where s.id=a.service_id),'Google Meet')='WhatsApp' then 'whatsapp' else 'google_meet' end) into r from public.naitea_appointments a where id=p_id and professional_id=auth.uid();
 return r;
end $$;


notify pgrst,'reload schema';

-- Versioned notice includes the newly supported WhatsApp data flow.
create or replace function naitea_family_private.book_appointment_with_privacy(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text,p_privacy_version text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if p_privacy_version is null or p_privacy_version not in ('family-privacy-2026-12-03','family-privacy-2026-12-06') then return jsonb_build_object('code','PRIVACY_REQUIRED');end if;
 -- Preserve old, non-WhatsApp forms during deployment; WhatsApp requires the new notice.
 if p_privacy_version='family-privacy-2026-12-03' and p_modality='video' and exists(
  select 1 from public.naitea_services s join public.naitea_service_availability v on v.service_id=s.id and v.professional_id=s.professional_id
  cross join lateral jsonb_array_elements(v.options) o
  where s.booking_link=p_link and v.id=p_rule and o->>'modality'='video' and coalesce(nullif(o->>'location_details',''),s.modality_details->'video'->>'platform','Google Meet')='WhatsApp'
 ) then return jsonb_build_object('code','PRIVACY_REQUIRED');end if;
 r:=naitea_family_private.book_appointment(p_link,p_rule,p_start,p_modality,p_request,p_email,p_first,p_last,p_phone,p_price,p_duration,p_coparent,p_visit_address,p_policy_version);
 if r->>'code'='CONFIRMED' then
  update public.naitea_appointments set privacy_notice_version=p_privacy_version,privacy_acknowledged_at=now() where id=(r->>'id')::uuid and request_id=p_request and not is_test and privacy_notice_version is null;
 end if;
 return r;
end $$;
create or replace function naitea_family_private.book_workshop_with_privacy(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer,p_privacy_version text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if p_privacy_version is null or p_privacy_version not in ('family-privacy-2026-12-03','family-privacy-2026-12-06') then return jsonb_build_object('code','PRIVACY_REQUIRED');end if;
 if exists(select 1 from public.naitea_workshops where id=p_workshop_id and archived_at is not null) then return jsonb_build_object('code','UNAVAILABLE');end if;
 r:=naitea_family_private.book_workshop(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details,p_policy_version,p_price);
 if r->>'code'='CONFIRMED' then
  update public.naitea_bookings set privacy_notice_version=p_privacy_version,privacy_acknowledged_at=now() where id=(r->>'id')::uuid and workshop_id=p_workshop_id and request_key=p_request_key and not is_test and privacy_notice_version is null;
 end if;
 return r;
end $$;

notify pgrst,'reload schema';
