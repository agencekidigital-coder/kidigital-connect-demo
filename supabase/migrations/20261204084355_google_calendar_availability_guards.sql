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
