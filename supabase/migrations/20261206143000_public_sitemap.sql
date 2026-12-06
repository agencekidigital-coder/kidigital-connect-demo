-- Indexing approval is managed by the operator. Existing accounts default to
-- excluded because the professional schema has no reliable test-account marker.
create table naitea_private.search_index_professionals (
  professional_id uuid primary key references public.naitea_profiles(id) on delete cascade
);
alter table naitea_private.search_index_professionals enable row level security;
revoke all on naitea_private.search_index_professionals from public, anon, authenticated, service_role;

-- Leave legacy dates unknown until an observable content change occurs.
alter table public.naitea_profiles add column search_content_modified_at timestamptz;
alter table public.naitea_workshops add column search_content_modified_at timestamptz;
alter table public.naitea_services add column search_content_modified_at timestamptz;

create function naitea_private.stamp_search_content() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.search_content_modified_at := statement_timestamp();
  elsif (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(new)) where key = any(tg_argv))
    is distinct from
    (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(old)) where key = any(tg_argv)) then
    new.search_content_modified_at := statement_timestamp();
  else
    new.search_content_modified_at := old.search_content_modified_at;
  end if;
  return new;
end;
$$;

create trigger z_search_content_profile before insert or update on public.naitea_profiles
for each row execute function naitea_private.stamp_search_content(
  'business_name', 'public_details_enabled', 'public_profile_path', 'workshop_catalog_slug',
  'profile_details', 'public_email', 'public_phone', 'public_website', 'public_google_url',
  'google_reviews_visible', 'google_rating', 'google_review_count'
);
create trigger z_search_content_workshop before insert or update on public.naitea_workshops
for each row execute function naitea_private.stamp_search_content(
  'title', 'description', 'starts_at', 'capacity', 'price_cents', 'status', 'public_slug',
  'category', 'duration_label', 'timezone_name', 'modality', 'venue_name', 'venue_street',
  'venue_postal_code', 'venue_city', 'video_platform', 'target_audiences', 'child_age_min',
  'child_age_max', 'child_age_unit', 'pricing_unit', 'payment_mode', 'deposit_cents'
);
create trigger z_search_content_service before insert or update on public.naitea_services
for each row execute function naitea_private.stamp_search_content(
  'title', 'description', 'duration_minutes', 'price_cents', 'status', 'modality',
  'modalities', 'modality_details', 'audience', 'extra', 'booking_link', 'booking_city',
  'booking_slug', 'booking_instructions', 'payment_mode', 'deposit_cents'
);

create function public.naitea_search_urls(
  p_path text, p_kind text, p_page integer, p_workshops boolean, p_services boolean
) returns jsonb language sql stable security definer set search_path = '' as $$
  with professionals as (
    select p.id, p.business_name, p.search_content_modified_at, p.workshop_catalog_slug,
      coalesce(p.public_profile_path, '/professionnelle/' || p.workshop_catalog_slug) as path
    from naitea_private.search_index_professionals approved
    join public.naitea_profiles p on p.id = approved.professional_id
    where p.public_details_enabled
      and p.workshop_catalog_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      and length(p.workshop_catalog_slug) <= 180
      and naitea_access_private.owner_allowed(p.id)
  ), candidates as (
    select 'professionnels' kind, p.path, p.search_content_modified_at lastmod
    from professionals p
    where (p_kind is null or p_kind = 'professionnels')
      and (p_path is null or p_path = p.path)
      and naitea_private.read_routed_professional_page(substr(p.path, length('/professionnelle/') + 1))
        #>> '{owner_id}' = p.id::text
    union all
    select 'ateliers', route.path, greatest(w.search_content_modified_at, p.search_content_modified_at)
    from professionals p
    join public.naitea_workshops w on w.professional_id = p.id
    cross join lateral (select '/atelier/' || coalesce(w.public_slug, w.id::text) as path) route
    where p_workshops and (p_kind is null or p_kind = 'ateliers')
      and (p_path is null or p_path = route.path)
      and w.status = 'published' and w.archived_at is null and w.starts_at > statement_timestamp()
      and w.capacity > 0 and w.price_cents >= 0 and length(w.title) <= 160
      and w.modality in ('venue', 'video')
      and (w.public_slug is null or (length(w.public_slug) <= 180
        and w.public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    union all
    select 'accompagnements', route.path, greatest(s.search_content_modified_at, p.search_content_modified_at)
    from professionals p
    join public.naitea_services s on s.professional_id = p.id
    cross join lateral (select coalesce('/' || s.booking_slug, '/accompagnement/' || s.booking_link::text) as path) route
    where p_services and (p_kind is null or p_kind = 'accompagnements')
      and (p_path is null or p_path = route.path)
      and length(s.title) <= 120 and s.price_cents >= 0 and s.duration_minutes between 15 and 480
      and s.status = 'active' and s.booking_link is not null and s.payment_mode in ('onsite', 'free')
      and (s.booking_slug is null or (length(s.booking_slug) <= 180
        and s.booking_slug ~ '^accompagnement-[a-z0-9]+(-[a-z0-9]+)*$'))
      and naitea_family_private.policy(p.id) is not null
  ), urls as (
    select kind, path, max(lastmod) lastmod from candidates group by kind, path
  ), page as (
    select path, lastmod from urls order by path limit 1000 offset (greatest(p_page, 1)::bigint - 1) * 1000
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(page) order by path) from page), '[]'::jsonb),
    'counts', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from urls group by kind) totals), '{}'::jsonb)
  );
$$;

revoke all on function public.naitea_search_urls(text, text, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.naitea_search_urls(text, text, integer, boolean, boolean) to service_role;
notify pgrst, 'reload schema';
