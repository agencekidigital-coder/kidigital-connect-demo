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
