-- Calendar credentials are application-encrypted before reaching these private tables.
-- No customer identities, Google event titles, or attendees are imported.
create table naitea_private.calendar_connections(
 professional_id uuid primary key references auth.users(id) on delete cascade,
 generation uuid not null default gen_random_uuid(),tokens text not null check(length(tokens) between 40 and 30000),
 calendar_id text not null check(length(calendar_id) between 5 and 300),
 created_at timestamptz not null default now(),busy_checked_at timestamptz,busy_from timestamptz,busy_until timestamptz,
 last_sync_at timestamptz,next_sync_at timestamptz not null default now(),sync_error text,
 lease uuid,lease_until timestamptz
);
create table naitea_private.calendar_busy(
 professional_id uuid not null references naitea_private.calendar_connections(professional_id) on delete cascade,
 starts_at timestamptz not null,ends_at timestamptz not null,check(ends_at>starts_at),primary key(professional_id,starts_at,ends_at)
);
create index naitea_calendar_busy_owner on naitea_private.calendar_busy(professional_id,starts_at,ends_at);
create table naitea_private.calendar_oauth_flows(
 nonce_hash text primary key check(nonce_hash~'^[a-f0-9]{64}$'),professional_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,created_at timestamptz not null default now(),expires_at timestamptz not null default(now()+interval '10 minutes'),consumed boolean not null default false
);
create index naitea_calendar_oauth_owner on naitea_private.calendar_oauth_flows(professional_id,created_at);
alter table naitea_private.calendar_connections enable row level security;
alter table naitea_private.calendar_busy enable row level security;
alter table naitea_private.calendar_oauth_flows enable row level security;
revoke all on naitea_private.calendar_connections,naitea_private.calendar_busy,naitea_private.calendar_oauth_flows from public,anon,authenticated,service_role;

create function naitea_private.calendar_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();c naitea_private.calendar_connections%rowtype;
begin
 perform naitea_access_private.require_member();
 select * into c from naitea_private.calendar_connections where professional_id=uid;
 return jsonb_build_object('ownerId',uid,'connected',found,'busy_checked_at',c.busy_checked_at,'last_sync_at',c.last_sync_at,'sync_error',c.sync_error);
end $$;
create function naitea_private.calendar_begin(p_nonce_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 perform naitea_access_private.require_member();
 if p_nonce_hash is null or p_nonce_hash!~'^[a-f0-9]{64}$' or sid is null then raise exception 'INVALID_FLOW' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('naitea-calendar-oauth:'||uid::text,0));
 delete from naitea_private.calendar_oauth_flows where expires_at<now()-interval '1 hour';
 if (select count(*) from naitea_private.calendar_oauth_flows where professional_id=uid and created_at>now()-interval '15 minutes')>=5 then raise exception 'CALENDAR_RATE_LIMIT' using errcode='22023';end if;
 insert into naitea_private.calendar_oauth_flows(nonce_hash,professional_id,session_id) values(p_nonce_hash,uid,sid);
 return jsonb_build_object('ownerId',uid,'sessionId',sid);
end $$;
create function naitea_private.calendar_disconnect() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 perform naitea_access_private.require_member();
 perform naitea_private.schedule_lock(uid);
 delete from naitea_private.calendar_connections where professional_id=uid;
 delete from naitea_private.calendar_oauth_flows where professional_id=uid;
 return jsonb_build_object('code','DISCONNECTED');
end $$;
create function public.naitea_calendar_state() returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_state()$$;
create function public.naitea_calendar_begin(p_nonce_hash text) returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_begin($1)$$;
create function public.naitea_calendar_disconnect() returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_disconnect()$$;
revoke all on function naitea_private.calendar_state(),naitea_private.calendar_begin(text),naitea_private.calendar_disconnect(),public.naitea_calendar_state(),public.naitea_calendar_begin(text),public.naitea_calendar_disconnect() from public,anon,authenticated,service_role;
grant execute on function naitea_private.calendar_state(),naitea_private.calendar_begin(text),naitea_private.calendar_disconnect(),public.naitea_calendar_state(),public.naitea_calendar_begin(text),public.naitea_calendar_disconnect() to authenticated;

-- Server only. Every operation rechecks the cohort, including scheduled refreshes.
create function naitea_private.calendar_server(p_action text,p_owner uuid,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare c naitea_private.calendar_connections%rowtype;uid uuid:=p_owner;sid uuid;items jsonb;begin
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
   select id,'appointment' kind,service_title title,starts_at,ends_at from public.naitea_appointments where professional_id=uid and status='confirmed' and not is_test and ends_at>now()-interval '1 day' and starts_at<now()+interval '367 days'
   union all select id,'workshop' kind,title,starts_at,upper(naitea_private.workshop_busy_range(starts_at,duration_label)) ends_at from public.naitea_workshops where professional_id=uid and status='published' and archived_at is null and starts_at>now()-interval '1 day' and starts_at<now()+interval '367 days'
  )x;
  if jsonb_array_length(items)>500 then raise exception 'CALENDAR_CAPACITY';end if;
  return items;
 elsif p_action='finish' then
  update naitea_private.calendar_connections set lease=null,lease_until=null,next_sync_at=case when p_data->>'result'='BUSY_ONLY' then next_sync_at else now()+interval '5 minutes' end,last_sync_at=case when p_data->>'result'='OK' then now() else last_sync_at end,sync_error=case when p_data->>'result'='BUSY_ONLY' then sync_error when p_data->>'result'='OK' then null when p_data->>'result'='PENDING' then 'PENDING' else 'RECONNECT_REQUIRED' end where professional_id=uid;
 else raise exception 'INVALID_CALENDAR_ACTION';end if;
 return jsonb_build_object('code','SAVED');
end $$;
revoke all on function naitea_private.calendar_server(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_private.calendar_server(text,uuid,jsonb) to service_role;
create function public.naitea_calendar_server(p_action text,p_owner uuid,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_server($1,$2,$3)$$;
revoke all on function public.naitea_calendar_server(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.naitea_calendar_server(text,uuid,jsonb) to service_role;

create function naitea_private.calendar_range_free(p_owner uuid,p_start timestamptz,p_end timestamptz) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from naitea_private.calendar_connections c where c.professional_id=p_owner and (c.busy_checked_at is null or c.busy_checked_at<statement_timestamp()-interval '3 minutes' or c.busy_from>p_start or c.busy_until<p_end or exists(select 1 from naitea_private.calendar_busy b where b.professional_id=p_owner and b.starts_at<p_end and b.ends_at>p_start)))
$$;
revoke all on function naitea_private.calendar_range_free(uuid,timestamptz,timestamptz) from public,anon,authenticated,service_role;
create function naitea_private.calendar_workshop_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare busy tstzrange;
begin
 if new.status='published' and new.archived_at is null and new.starts_at>now() and (tg_op='INSERT' or old.status is distinct from new.status or old.starts_at is distinct from new.starts_at or old.duration_label is distinct from new.duration_label) then
  busy:=naitea_private.workshop_busy_range(new.starts_at,new.duration_label);
  if not naitea_private.calendar_range_free(new.professional_id,lower(busy),upper(busy)) then raise exception 'GOOGLE_CALENDAR_BUSY' using errcode='22023';end if;
 end if;
 return new;
end $$;
revoke all on function naitea_private.calendar_workshop_guard() from public,anon,authenticated,service_role;
create trigger naitea_google_workshop_guard before insert or update on public.naitea_workshops for each row execute function naitea_private.calendar_workshop_guard();

CREATE OR REPLACE FUNCTION naitea_private.appointment_slots_for_owner(uid uuid, p_service uuid, p_day date)
 RETURNS TABLE(rule_id uuid, modality text, location_label text, location_details text, starts_at timestamp with time zone, ends_at timestamp with time zone, busy_until timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare svc public.naitea_services%rowtype; today date:=(now() at time zone 'Europe/Paris')::date;
begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_day is null or p_day<today or p_day>today+365 then raise exception 'INVALID_DATE' using errcode='22023';end if;
 select * into svc from public.naitea_services s where s.id=p_service and s.professional_id=uid and s.status='active';
 if not found then raise exception 'SERVICE_UNAVAILABLE' using errcode='22023';end if;
 if exists(select 1 from public.naitea_service_closed_days c where c.professional_id=uid and p_day between c.closed_date and c.end_date) then return;end if;
 return query
 with raw as (
  select r.id rid,o->>'modality' mode,o->>'location_label' loc_label,o->>'location_details' loc_details,
  p_day::timestamp+make_interval(mins=>g.minute) wall
  from public.naitea_service_availability r cross join lateral generate_series(r.start_minute,least(r.end_minute-svc.duration_minutes,1440-svc.duration_minutes-svc.buffer_minutes),15) g(minute)
  cross join lateral jsonb_array_elements(r.options) o
  where r.professional_id=uid and r.service_id=svc.id and r.weekday=extract(isodow from p_day) and (o->>'modality')=any(svc.modalities)
 ), times as (
  select raw.*,wall at time zone 'Europe/Paris' as st from raw
 ), ranges as (
  select times.*,st+make_interval(mins=>svc.duration_minutes) en,st+make_interval(mins=>svc.duration_minutes+svc.buffer_minutes) bu from times
 )
 select r.rid,r.mode,r.loc_label,r.loc_details,r.st,r.en,r.bu from ranges r
 where naitea_private.calendar_range_free(uid,r.st,r.bu) and r.st>now() and (r.st at time zone 'Europe/Paris')=r.wall
 and ((r.st-interval '1 hour') at time zone 'Europe/Paris')<>r.wall
 and ((r.st+interval '1 hour') at time zone 'Europe/Paris')<>r.wall
 and (r.bu at time zone 'Europe/Paris')=r.wall+make_interval(mins=>svc.duration_minutes+svc.buffer_minutes)
 and not exists(select 1 from public.naitea_appointments a where a.professional_id=uid and a.status in ('confirmed','pending') and a.starts_at<r.bu and a.busy_until>r.st)
 and not exists(select 1 from public.naitea_workshops w where w.professional_id=uid and w.status in ('published','draft') and w.archived_at is null and w.starts_at is not null and naitea_private.workshop_busy_range(w.starts_at,w.duration_label)&&tstzrange(r.st,r.bu,'[)'))
 order by r.st,r.mode,r.rid;
end $function$
;

create function naitea_private.calendar_busy_for_period(p_day date,p_days integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();result jsonb;begin
 perform naitea_access_private.require_member();
 if p_day is null or p_days is null or p_days not between 1 and 42 then raise exception 'INVALID_PERIOD';end if;
 select coalesce(jsonb_agg(jsonb_build_object('starts_at',b.starts_at,'ends_at',b.ends_at) order by b.starts_at),'[]'::jsonb) into result from naitea_private.calendar_busy b where b.professional_id=uid and b.starts_at<((p_day+p_days)::timestamp at time zone 'Europe/Paris') and b.ends_at>(p_day::timestamp at time zone 'Europe/Paris');
 return result;
end $$;
revoke all on function naitea_private.calendar_busy_for_period(date,integer) from public,anon,authenticated,service_role;
grant execute on function naitea_private.calendar_busy_for_period(date,integer) to authenticated;
-- Mutations bring the relevant account forward in the scheduled sync queue.
create function naitea_private.calendar_mark_dirty() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update naitea_private.calendar_connections set next_sync_at=least(next_sync_at,now()) where professional_id=new.professional_id;
 return new;
end $$;
revoke all on function naitea_private.calendar_mark_dirty() from public,anon,authenticated,service_role;
create trigger naitea_calendar_appointment_dirty after insert or update of status,starts_at,ends_at,service_title on public.naitea_appointments for each row execute function naitea_private.calendar_mark_dirty();
create trigger naitea_calendar_workshop_dirty after insert or update of status,starts_at,duration_label,title,archived_at on public.naitea_workshops for each row execute function naitea_private.calendar_mark_dirty();

CREATE OR REPLACE FUNCTION public.naitea_my_agenda(p_day date, p_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();a timestamptz;b timestamptz;result jsonb;
BEGIN
 perform naitea_access_private.require_member();
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_day is null or p_days is null or p_days not between 1 and 42 or p_day not between date '2000-01-01' and date '2100-12-31' then raise exception 'INVALID_PERIOD' using errcode='22023';end if;
 a:=p_day::timestamp at time zone 'Europe/Paris';b:=(p_day+p_days)::timestamp at time zone 'Europe/Paris';
 select jsonb_build_object('appointments',coalesce((select jsonb_agg(jsonb_build_object(
 'id',r.id,'title',r.service_title,'starts_at',r.starts_at,'ends_at',r.ends_at,'busy_until',r.busy_until,'modality',r.modality,'location_label',r.location_label,'location_details',r.location_details,'status',r.status,'price_cents',r.price_cents,'payment_status',r.payment_status,'amount_paid_cents',r.amount_paid_cents,'balance_due_cents',r.balance_due_cents,'coparent_present',r.coparent_present,'booking_source',r.booking_source,'confirmation_email_status',r.confirmation_email_status,'family_name',concat_ws(' ',f.first_name,f.last_name),
 'manual_paid_cents',coalesce(t.manual_paid_cents,0),'quoted_total_cents',coalesce(t.quoted_total_cents,r.price_cents),'remaining_due_cents',greatest(0,coalesce(t.quoted_total_cents,r.price_cents)-r.amount_paid_cents-coalesce(t.manual_paid_cents,0))) order by r.starts_at)
 from public.naitea_appointments r join public.naitea_families f on f.id=r.family_id and f.professional_id=uid left join public.naitea_manual_payment_targets t on t.appointment_id=r.id and t.professional_id=uid
 where r.professional_id=uid and r.starts_at>=a and r.starts_at<b),'[]'::jsonb),
 'workshops',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'title',w.title,'starts_at',w.starts_at,'duration_label',w.duration_label,'status',w.status) order by w.starts_at) from public.naitea_workshops w where w.professional_id=uid and w.starts_at>=a and w.starts_at<b and w.status in ('draft','published','cancelled') and w.archived_at is null),'[]'::jsonb),
 'google_busy',naitea_private.calendar_busy_for_period(p_day,p_days),'absences',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'closed_date',c.closed_date,'end_date',c.end_date) order by c.closed_date) from public.naitea_service_closed_days c where c.professional_id=uid and c.closed_date<p_day+p_days and c.end_date>=p_day),'[]'::jsonb)) into result;
 return result;
end $function$
;
