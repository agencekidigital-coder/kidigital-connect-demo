-- Keep the sitemap, publication notifications and reciprocal links on one eligibility projection.
create function naitea_private.search_candidates(
  p_path text, p_kind text, p_workshops boolean, p_services boolean, p_owner uuid default null
) returns table(kind text, path text, lastmod timestamptz, owner_id uuid, item_id uuid)
language sql stable set search_path = '' as $$
  with professionals as (
    select p.id, p.business_name, p.search_content_modified_at, p.workshop_catalog_slug,
      coalesce(p.public_profile_path, '/professionnelle/' || p.workshop_catalog_slug) as path
    from naitea_private.search_index_professionals approved
    join public.naitea_profiles p on p.id = approved.professional_id
    where p.public_details_enabled
      and p.workshop_catalog_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      and length(p.workshop_catalog_slug) <= 180
      and naitea_access_private.owner_allowed(p.id)
      and (p_owner is null or p_owner = p.id)
  ), candidates as (
    select 'professionnels' kind, p.path, p.search_content_modified_at lastmod, p.id owner_id, p.id item_id
    from professionals p
    where (p_kind is null or p_kind = 'professionnels')
      and (p_path is null or p_path = p.path)
      and naitea_private.read_routed_professional_page(substr(p.path, length('/professionnelle/') + 1))
        #>> '{owner_id}' = p.id::text
    union all
    select 'ateliers', route.path, greatest(w.search_content_modified_at, p.search_content_modified_at), p.id, w.id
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
    select 'accompagnements', route.path, greatest(s.search_content_modified_at, p.search_content_modified_at), p.id, s.id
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
  )
  select * from candidates;
$$;
revoke all on function naitea_private.search_candidates(text, text, boolean, boolean, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.naitea_search_urls(
  p_path text, p_kind text, p_page integer, p_workshops boolean, p_services boolean
) returns jsonb language sql stable security definer set search_path = '' as $$
  with urls as (
    select kind, path, max(lastmod) lastmod
    from naitea_private.search_candidates(p_path, p_kind, p_workshops, p_services)
    group by kind, path
  ), page as (
    select path, lastmod from urls order by path limit 1000 offset (greatest(p_page, 1)::bigint - 1) * 1000
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(page) order by path) from page), '[]'::jsonb),
    'counts', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from urls group by kind) totals), '{}'::jsonb)
  );
$$;

create function public.naitea_search_related(p_path text, p_workshops boolean, p_services boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', related.path, 'id', related.item_id, 'kind', related.kind)), '[]'::jsonb)
  from naitea_private.search_candidates(p_path, null, p_workshops, p_services) target
  cross join lateral naitea_private.search_candidates(null,
    case when target.kind <> 'professionnels' then 'professionnels' end,
    p_workshops, p_services, target.owner_id) related
  where related.path <> target.path
    and (target.kind <> 'professionnels' or related.kind <> 'professionnels');
$$;
revoke all on function public.naitea_search_related(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.naitea_search_related(text, boolean, boolean) to service_role;

create table naitea_private.indexnow_state (
  singleton boolean primary key default true check (singleton),
  observed_at timestamptz not null
);
create table naitea_private.indexnow_urls (
  path text primary key,
  fingerprint text,
  pending boolean not null default false,
  verified boolean not null default false,
  notify boolean not null default false,
  revision uuid not null default gen_random_uuid(),
  attempts integer not null default 0,
  next_attempt timestamptz not null default now(),
  lease_until timestamptz
);
alter table naitea_private.indexnow_state enable row level security;
alter table naitea_private.indexnow_urls enable row level security;
revoke all on naitea_private.indexnow_state, naitea_private.indexnow_urls from public, anon, authenticated, service_role;

-- Only paths and fingerprints leave the private projection. Oversized snapshots fail closed.
create function public.naitea_indexnow_snapshot(p_workshops boolean, p_services boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  with candidates as materialized (
    select * from naitea_private.search_candidates(null, null, p_workshops, p_services)
  ), versions as (
    select c.*, concat_ws('|', c.lastmod::text, portrait.updated_at::text, cover.updated_at::text) as version
    from candidates c
    left join storage.objects portrait on portrait.bucket_id = 'naitea-professional-portraits'
      and portrait.name = c.owner_id::text || '/profile.jpg'
    left join storage.objects cover on cover.bucket_id = case c.kind
      when 'ateliers' then 'naitea-workshop-covers' when 'accompagnements' then 'naitea-service-covers' end
      and cover.name = c.owner_id::text || '/' || c.item_id::text || '.jpg'
  ), offers as (
    select owner_id, md5(string_agg(path || ':' || version, ',' order by path)) as version
    from versions where kind <> 'professionnels' group by owner_id
  ), urls as (
    select v.path, md5(string_agg(v.version || coalesce(o.version, ''), ',' order by v.version)) as fingerprint
    from versions v left join offers o on v.kind = 'professionnels' and o.owner_id = v.owner_id
    group by v.path
    union all
    select '/professionnelles', md5(string_agg(path || ':' || version, ',' order by path))
    from versions where kind = 'professionnels' having count(*) > 0
  )
  select jsonb_build_object('observed_at', statement_timestamp(), 'total', count(*),
    'rows', case when count(*) <= 10000 then coalesce(jsonb_agg(to_jsonb(urls)), '[]') end)
  from urls;
$$;

create function public.naitea_indexnow_reconcile(p_observed_at timestamptz, p_rows jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare previous timestamptz;
begin
  perform pg_advisory_xact_lock(142670239, 1);
  select observed_at into previous from naitea_private.indexnow_state;
  if previous >= p_observed_at then return false; end if;
  insert into naitea_private.indexnow_urls as urls(path, fingerprint, pending, notify)
  select key, value, true, previous is not null from jsonb_each_text(p_rows)
  on conflict (path) do update set fingerprint = excluded.fingerprint, pending = true, notify = true,
    revision = gen_random_uuid(), attempts = 0, next_attempt = now(), lease_until = null
  where urls.fingerprint is distinct from excluded.fingerprint;
  update naitea_private.indexnow_urls set fingerprint = null, pending = verified, notify = verified,
    revision = gen_random_uuid(), attempts = 0, next_attempt = now(), lease_until = null
  where fingerprint is not null and not (p_rows ? path);
  delete from naitea_private.indexnow_urls where fingerprint is null and not pending;
  insert into naitea_private.indexnow_state values (true, p_observed_at)
  on conflict (singleton) do update set observed_at = excluded.observed_at;
  return true;
end;
$$;

create function public.naitea_indexnow_claim()
returns table(path text, removed boolean, revision uuid, attempts integer, notify boolean)
language sql security definer set search_path = '' as $$
  with candidates as (
    select q.path from naitea_private.indexnow_urls q
    where q.pending and q.next_attempt <= now() and (q.lease_until is null or q.lease_until <= now())
    order by q.next_attempt, q.path limit 8 for update skip locked
  )
  update naitea_private.indexnow_urls q set lease_until = now() + interval '2 minutes',
    revision = gen_random_uuid()
  from candidates where q.path = candidates.path
  returning q.path, q.fingerprint is null, q.revision, q.attempts, q.notify;
$$;

create function public.naitea_indexnow_finish(p_results jsonb)
returns void language sql security definer set search_path = '' as $$
  update naitea_private.indexnow_urls q set pending = r.delay_seconds is not null,
    attempts = q.attempts + 1, lease_until = null,
    verified = q.verified or coalesce(r.verified, false),
    next_attempt = now() + make_interval(secs => coalesce(r.delay_seconds, 0))
  from jsonb_to_recordset(p_results) as r(path text, revision uuid, delay_seconds integer, verified boolean)
  where q.path = r.path and q.revision = r.revision;
  delete from naitea_private.indexnow_urls where fingerprint is null and not pending;
$$;

revoke all on function public.naitea_indexnow_snapshot(boolean, boolean),
  public.naitea_indexnow_reconcile(timestamptz, jsonb), public.naitea_indexnow_claim(),
  public.naitea_indexnow_finish(jsonb) from public, anon, authenticated;
grant execute on function public.naitea_indexnow_snapshot(boolean, boolean),
  public.naitea_indexnow_reconcile(timestamptz, jsonb), public.naitea_indexnow_claim(),
  public.naitea_indexnow_finish(jsonb) to service_role;
notify pgrst, 'reload schema';

create function public.naitea_public_directory(p_page integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(items) order by items.path), '[]')
  from (
    select candidate.path, coalesce(nullif(left(trim(p.business_name), 200), ''), 'Voir la fiche professionnelle') as name,
      left(p.profile_details->>'job', 160) as job, left(p.profile_details->>'city', 160) as city
    from naitea_private.search_candidates(null, 'professionnels', false, false) candidate
    join public.naitea_profiles p on p.id = candidate.owner_id
    order by candidate.path limit 25 offset (greatest(p_page, 1)::bigint - 1) * 24
  ) items;
$$;
revoke all on function public.naitea_public_directory(integer) from public, anon, authenticated;
grant execute on function public.naitea_public_directory(integer) to service_role;
notify pgrst, 'reload schema';
