-- Booking notice is evaluated again by the existing locked reservation transaction.
alter table public.naitea_services add column minimum_notice_minutes integer not null default 0 check(minimum_notice_minutes between 0 and 43200),add column minimum_notice_mode text not null default 'duration' check(minimum_notice_mode in ('duration','next_day'));
grant select(minimum_notice_minutes,minimum_notice_mode),update(minimum_notice_minutes,minimum_notice_mode),insert(minimum_notice_minutes,minimum_notice_mode) on public.naitea_services to authenticated;
create function naitea_private.booking_cutoff(p_mode text,p_minutes integer,p_now timestamptz default statement_timestamp()) returns timestamptz language sql stable set search_path='' as $$
 select case when p_mode='next_day' then (((p_now at time zone 'Europe/Paris')::date+1)::timestamp at time zone 'Europe/Paris') else p_now+make_interval(mins=>p_minutes) end
$$;
revoke all on function naitea_private.booking_cutoff(text,integer,timestamptz) from public,anon,authenticated,service_role;
create function naitea_private.booking_notice_lock() returns trigger language plpgsql security definer set search_path='' as $$begin perform naitea_private.schedule_lock(new.professional_id);return new;end$$;
revoke all on function naitea_private.booking_notice_lock() from public,anon,authenticated,service_role;
create trigger naitea_booking_notice_lock before update of minimum_notice_minutes,minimum_notice_mode on public.naitea_services for each row execute function naitea_private.booking_notice_lock();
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
 where naitea_private.calendar_range_free(uid,r.st,r.bu) and r.st>statement_timestamp() and r.st>=naitea_private.booking_cutoff(svc.minimum_notice_mode,svc.minimum_notice_minutes) and (r.st at time zone 'Europe/Paris')=r.wall
 and ((r.st-interval '1 hour') at time zone 'Europe/Paris')<>r.wall
 and ((r.st+interval '1 hour') at time zone 'Europe/Paris')<>r.wall
 and (r.bu at time zone 'Europe/Paris')=r.wall+make_interval(mins=>svc.duration_minutes+svc.buffer_minutes)
 and not exists(select 1 from public.naitea_appointments a where a.professional_id=uid and a.status in ('confirmed','pending') and a.starts_at<r.bu and a.busy_until>r.st)
 and not exists(select 1 from public.naitea_workshops w where w.professional_id=uid and w.status in ('published','draft') and w.archived_at is null and w.starts_at is not null and naitea_private.workshop_busy_range(w.starts_at,w.duration_label)&&tstzrange(r.st,r.bu,'[)'))
 order by r.st,r.mode,r.rid;
end $function$
;



notify pgrst,'reload schema';
