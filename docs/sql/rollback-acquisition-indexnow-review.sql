-- Restore prior queue behavior after reverting Worker; preserve all records.
begin;
create or replace function public.naitea_indexnow_reconcile(p_observed_at timestamptz, p_rows jsonb)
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

create or replace function public.naitea_indexnow_claim()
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

create or replace function public.naitea_indexnow_finish(p_results jsonb)
returns void language sql security definer set search_path = '' as $$
  update naitea_private.indexnow_urls q set pending = r.delay_seconds is not null,
    attempts = q.attempts + 1, lease_until = null,
    last_result = left(r.result, 32),
    verified = q.verified or coalesce(r.verified, false),
    next_attempt = now() + make_interval(secs => coalesce(r.delay_seconds, 0))
  from jsonb_to_recordset(p_results) as r(path text, revision uuid, delay_seconds integer, verified boolean, result text)
  where q.path = r.path and q.revision = r.revision;
  delete from naitea_private.indexnow_urls where fingerprint is null and not pending;
$$;
notify pgrst, 'reload schema';

commit;
