-- Additive workshop history and explicit family privacy acknowledgement.
-- Existing bookings and TEST operations are not rewritten.
alter table public.naitea_workshops add column archived_at timestamptz;
grant select(archived_at) on public.naitea_workshops to authenticated;
create index naitea_workshop_owner_archive on public.naitea_workshops(professional_id,archived_at,created_at desc);

create function naitea_private.archive_workshop(p_id uuid,p_archive boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();w public.naitea_workshops%rowtype;
begin
 perform naitea_access_private.require_member();
 if p_id is null or p_archive is null then raise exception 'INVALID_WORKSHOP' using errcode='22023';end if;
 select * into w from public.naitea_workshops where id=p_id and professional_id=uid for update;
 if not found then raise exception 'WORKSHOP_NOT_FOUND' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 if (w.archived_at is not null)=p_archive then return jsonb_build_object('code','ALREADY_SAVED');end if;
 if p_archive and w.starts_at>now() and exists(select 1 from public.naitea_bookings b where b.workshop_id=w.id and (b.status='confirmed' or b.status='pending' and (b.expires_at is null or b.expires_at>now()))) then raise exception 'WORKSHOP_HAS_ACTIVE_BOOKINGS' using errcode='22023';end if;
 update public.naitea_workshops set archived_at=case when p_archive then now() else null end,
 status=case when p_archive and status='published' and starts_at>now() then 'draft' else status end where id=w.id;
 return jsonb_build_object('code','SAVED');
end $$;
revoke all on function naitea_private.archive_workshop(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function naitea_private.archive_workshop(uuid,boolean) to authenticated;
create function public.naitea_archive_workshop(p_id uuid,p_archive boolean) returns jsonb language sql security invoker set search_path='' as $$select naitea_private.archive_workshop($1,$2)$$;
revoke all on function public.naitea_archive_workshop(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.naitea_archive_workshop(uuid,boolean) to authenticated;

create function naitea_private.guard_archived_workshop() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.archived_at is not null and new.archived_at is not null and to_jsonb(new)-'archived_at' is distinct from to_jsonb(old)-'archived_at' then raise exception 'WORKSHOP_ARCHIVED' using errcode='22023';end if;
 return new;
end $$;
revoke all on function naitea_private.guard_archived_workshop() from public,anon,authenticated,service_role;
create trigger naitea_guard_archived_workshop before update on public.naitea_workshops for each row execute function naitea_private.guard_archived_workshop();

alter table public.naitea_appointments add column privacy_notice_version text,add column privacy_acknowledged_at timestamptz;
alter table public.naitea_bookings add column privacy_notice_version text,add column privacy_acknowledged_at timestamptz;
alter table public.naitea_appointments add constraint naitea_appointment_privacy_pair check((privacy_notice_version is null and privacy_acknowledged_at is null) or (privacy_notice_version is not null and length(privacy_notice_version) between 1 and 80 and privacy_acknowledged_at is not null));
alter table public.naitea_bookings add constraint naitea_booking_privacy_pair check((privacy_notice_version is null and privacy_acknowledged_at is null) or (privacy_notice_version is not null and length(privacy_notice_version) between 1 and 80 and privacy_acknowledged_at is not null));
grant select(privacy_notice_version,privacy_acknowledged_at) on public.naitea_appointments,public.naitea_bookings to authenticated;

create function naitea_family_private.book_appointment_with_privacy(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text,p_privacy_version text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if p_privacy_version is distinct from 'family-privacy-2026-12-03' then return jsonb_build_object('code','PRIVACY_REQUIRED');end if;
 r:=naitea_family_private.book_appointment(p_link,p_rule,p_start,p_modality,p_request,p_email,p_first,p_last,p_phone,p_price,p_duration,p_coparent,p_visit_address,p_policy_version);
 if r->>'code'='CONFIRMED' then
  update public.naitea_appointments set privacy_notice_version=p_privacy_version,privacy_acknowledged_at=now() where id=(r->>'id')::uuid and request_id=p_request and not is_test and privacy_notice_version is null;
 end if;
 return r;
end $$;
create function naitea_family_private.book_workshop_with_privacy(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer,p_privacy_version text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if p_privacy_version is distinct from 'family-privacy-2026-12-03' then return jsonb_build_object('code','PRIVACY_REQUIRED');end if;
 if exists(select 1 from public.naitea_workshops where id=p_workshop_id and archived_at is not null) then return jsonb_build_object('code','UNAVAILABLE');end if;
 r:=naitea_family_private.book_workshop(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details,p_policy_version,p_price);
 if r->>'code'='CONFIRMED' then
  update public.naitea_bookings set privacy_notice_version=p_privacy_version,privacy_acknowledged_at=now() where id=(r->>'id')::uuid and workshop_id=p_workshop_id and request_key=p_request_key and not is_test and privacy_notice_version is null;
 end if;
 return r;
end $$;
revoke all on function naitea_family_private.book_appointment_with_privacy(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text),naitea_family_private.book_workshop_with_privacy(uuid,text,integer,uuid,text,jsonb,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function naitea_family_private.book_appointment_with_privacy(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text),naitea_family_private.book_workshop_with_privacy(uuid,text,integer,uuid,text,jsonb,text,integer,text) to service_role;
create function public.naitea_book_family_appointment_with_privacy(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text,p_privacy_version text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.book_appointment_with_privacy($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)$$;
create function public.naitea_book_family_workshop_with_privacy(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer,p_privacy_version text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.book_workshop_with_privacy($1,$2,$3,$4,$5,$6,$7,$8,$9)$$;
revoke all on function public.naitea_book_family_appointment_with_privacy(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text),public.naitea_book_family_workshop_with_privacy(uuid,text,integer,uuid,text,jsonb,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.naitea_book_family_appointment_with_privacy(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text),public.naitea_book_family_workshop_with_privacy(uuid,text,integer,uuid,text,jsonb,text,integer,text) to service_role;
-- Legacy family RPCs remain service-only for deployment compatibility.
-- The HTTP forms exclusively use the new privacy-aware RPCs after deployment.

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
 where r.st>now() and (r.st at time zone 'Europe/Paris')=r.wall
 and ((r.st-interval '1 hour') at time zone 'Europe/Paris')<>r.wall
 and ((r.st+interval '1 hour') at time zone 'Europe/Paris')<>r.wall
 and (r.bu at time zone 'Europe/Paris')=r.wall+make_interval(mins=>svc.duration_minutes+svc.buffer_minutes)
 and not exists(select 1 from public.naitea_appointments a where a.professional_id=uid and a.status in ('confirmed','pending') and a.starts_at<r.bu and a.busy_until>r.st)
 and not exists(select 1 from public.naitea_workshops w where w.professional_id=uid and w.status in ('published','draft') and w.archived_at is null and w.starts_at is not null and naitea_private.workshop_busy_range(w.starts_at,w.duration_label)&&tstzrange(r.st,r.bu,'[)'))
 order by r.st,r.mode,r.rid;
end $function$
;
CREATE OR REPLACE FUNCTION naitea_private.read_published_workshop(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 if not naitea_access_private.owner_allowed((select professional_id from public.naitea_workshops where id=p_id)) then return null;end if;
 RETURN (
select jsonb_build_object(
'id',w.id,'title',w.title,'description',w.description,'starts_at',w.starts_at,'category',w.category,
'duration_label',w.duration_label,'timezone_name',w.timezone_name,'modality',w.modality,
'venue_name',case when w.modality='venue' then w.venue_name end,
'venue_street',case when w.modality='venue' then w.venue_street end,
'venue_postal_code',case when w.modality='venue' then w.venue_postal_code end,
'venue_city',case when w.modality='venue' then w.venue_city end,
'video_platform',case when w.modality='video' then w.video_platform end,
'capacity',w.capacity,'price_cents',w.price_cents,'pricing_unit',w.pricing_unit,'payment_mode',w.payment_mode,'deposit_cents',w.deposit_cents,'target_audiences',w.target_audiences,
'child_age_min',w.child_age_min,'child_age_max',w.child_age_max,'child_age_unit',w.child_age_unit,
'business_name',nullif(btrim(p.business_name),''),
'slug',w.public_slug,
'public_email',case when p.public_details_enabled then p.public_email end,
'public_phone',case when p.public_details_enabled then p.public_phone end,
'public_website',case when p.public_details_enabled then p.public_website end,
'public_google_url',case when p.public_details_enabled then p.public_google_url end,
'google_rating',case when p.public_details_enabled and p.google_reviews_visible and p.public_google_url is not null then p.google_rating end,
'google_review_count',case when p.public_details_enabled and p.google_reviews_visible and p.public_google_url is not null then p.google_review_count end,
'google_reviews_updated_at',case when p.public_details_enabled and p.google_reviews_visible and p.public_google_url is not null then p.google_reviews_updated_at end,
'portrait_path',case when p.public_details_enabled and exists(select 1 from storage.objects o where o.bucket_id='naitea-professional-portraits' and o.name=w.professional_id::text||'/profile.jpg') then w.professional_id::text||'/profile.jpg' end,
'cover_path',case when exists(select 1 from storage.objects o where o.bucket_id='naitea-workshop-covers' and o.name=w.professional_id::text||'/'||w.id::text||'.jpg') then w.professional_id::text||'/'||w.id::text||'.jpg' end)
from public.naitea_workshops w left join public.naitea_profiles p on p.id=w.professional_id
where w.id=p_id and w.status='published' and w.archived_at is null);
END;$function$
;
CREATE OR REPLACE FUNCTION naitea_private.read_published_workshop_slug(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 if not naitea_access_private.owner_allowed((select professional_id from public.naitea_workshops where public_slug=p_slug)) then return null;end if;
 RETURN (
select naitea_private.read_published_workshop(w.id) from public.naitea_workshops w where w.public_slug=p_slug and w.status='published' and w.archived_at is null);
END;$function$
;
CREATE OR REPLACE FUNCTION naitea_private.read_workshop_catalog(p_slug text, p_page integer, p_modality text, p_period text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 if not naitea_access_private.owner_allowed((select id from public.naitea_profiles where workshop_catalog_slug=p_slug)) then return null;end if;
 RETURN (
select jsonb_build_object('slug',p.workshop_catalog_slug,'business_name',p.business_name,
'public_google_url',case when p.public_details_enabled then p.public_google_url end,
'google_rating',case when p.public_details_enabled and p.google_reviews_visible and p.public_google_url is not null then p.google_rating end,
'google_review_count',case when p.public_details_enabled and p.google_reviews_visible and p.public_google_url is not null then p.google_review_count end,
'google_reviews_updated_at',case when p.public_details_enabled and p.google_reviews_visible and p.public_google_url is not null then p.google_reviews_updated_at end,
'google_place_id',case when p.public_details_enabled then p.google_place_id end,
'workshops',coalesce((select jsonb_agg(q.item order by q.starts_at,q.id) from (
select w.id,w.starts_at,jsonb_build_object('id',w.id,'slug',w.public_slug,'title',w.title,'category',w.category,'starts_at',w.starts_at,'timezone_name',w.timezone_name,'duration_label',w.duration_label,'modality',w.modality,'venue_city',case when w.modality='venue' then w.venue_city end,'capacity',w.capacity,'price_cents',w.price_cents,'pricing_unit',w.pricing_unit,'has_cover',exists(select 1 from storage.objects o where o.bucket_id='naitea-workshop-covers' and o.name=w.professional_id::text||'/'||w.id::text||'.jpg')) item
from public.naitea_workshops w where w.professional_id=p.id and w.status='published' and w.archived_at is null and w.public_slug is not null and w.starts_at is not null
and (p_modality='all' or w.modality=p_modality)
and ((p_period='upcoming' and w.starts_at>=now()) or (p_period='past' and w.starts_at<now()))
order by w.starts_at,w.id limit 25 offset ((greatest(1,least(coalesce(p_page,1),100))-1)*24)
) q),'[]'::jsonb))
from public.naitea_profiles p where p.workshop_catalog_slug=p_slug
and length(p_slug)<=180 and p_modality in ('all','venue','video') and p_period in ('upcoming','past'));
END;$function$
;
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
 'absences',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'closed_date',c.closed_date,'end_date',c.end_date) order by c.closed_date) from public.naitea_service_closed_days c where c.professional_id=uid and c.closed_date<p_day+p_days and c.end_date>=p_day),'[]'::jsonb)) into result;
 return result;
end $function$
;

create or replace function naitea_private.read_professional_family_page(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.naitea_profiles; s jsonb; w jsonb;
begin
  if length(p_slug)>180 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return null; end if;
  select * into p from public.naitea_profiles where workshop_catalog_slug=p_slug and public_details_enabled;
  if not found or not naitea_access_private.owner_allowed(p.id) then return null; end if;
  select coalesce(jsonb_agg(x.item order by x.created_at,x.id),'[]'::jsonb) into s from (
    select id,created_at,jsonb_build_object('id',id,'title',title,'description',description,
      'duration_minutes',duration_minutes,'price_cents',price_cents,'status',status,
      'modalities',modalities,'modality',modality,'audience',audience,
      'location',location,'booking_city',booking_city,'has_cover',exists(select 1 from storage.objects o
        where o.bucket_id='naitea-service-covers' and o.name=p.id::text||'/'||s.id::text||'.jpg')) item
    from public.naitea_services s where professional_id=p.id and status='active' order by created_at,id limit 100
  ) x;
  select coalesce(jsonb_agg(x.item order by x.starts_at,x.id),'[]'::jsonb) into w from (
    select id,starts_at,jsonb_build_object('id',id,'title',title,'description',description,
      'starts_at',starts_at,'price_cents',price_cents,'pricing_unit',pricing_unit,'status',status,
      'category',category,'duration_label',duration_label,'timezone_name',timezone_name,
      'modality',modality,'venue_name',venue_name,'venue_street',venue_street,
      'venue_postal_code',venue_postal_code,'venue_city',venue_city,'video_platform',video_platform,
      'target_audiences',target_audiences,'has_cover',exists(select 1 from storage.objects o
        where o.bucket_id='naitea-workshop-covers' and o.name=p.id::text||'/'||w.id::text||'.jpg')) item
    from public.naitea_workshops w where professional_id=p.id and status='published' and archived_at is null
      and starts_at>=statement_timestamp() order by starts_at,id limit 100
  ) x;
  return jsonb_build_object('owner_id',p.id,'has_portrait',exists(select 1 from storage.objects o
    where o.bucket_id='naitea-professional-portraits' and o.name=p.id::text||'/profile.jpg'),'profile',jsonb_build_object(
    'business_name',p.business_name,'public_details_enabled',p.public_details_enabled,
    'public_email',p.public_email,'public_phone',p.public_phone,'public_website',p.public_website,
    'public_google_url',p.public_google_url,'google_reviews_visible',p.google_reviews_visible,
    'google_rating',case when p.google_reviews_visible then p.google_rating end,
    'google_review_count',case when p.google_reviews_visible then p.google_review_count end,
    'google_reviews_updated_at',case when p.google_reviews_visible then p.google_reviews_updated_at end,
    'workshop_catalog_slug',p.workshop_catalog_slug,'profile_details',p.profile_details),
    'services',s,'workshops',w);
end;$$;
