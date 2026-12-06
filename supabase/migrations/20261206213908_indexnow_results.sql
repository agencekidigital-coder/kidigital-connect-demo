alter table naitea_private.indexnow_urls add column last_result text;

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
