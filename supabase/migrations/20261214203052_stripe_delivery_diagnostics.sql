-- Internal, single-use diagnosis. Results are not evidence of payment or of a
-- valid live webhook. Neither browser roles nor the Worker can request a run.
begin;
create table naitea_live_payments_private.environment_check (
  singleton boolean primary key default true check(singleton),
  request_id uuid not null default gen_random_uuid(),
  requested_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  checked_at timestamptz,
  verdict text check(verdict in (
    'same_platform','separate_platforms','unexpected_live_platform',
    'live_access_denied','test_access_denied','live_unavailable','test_unavailable'
  )),
  check ((checked_at is null)=(verdict is null)),
  check (checked_at is null or claimed_at is not null)
);
alter table naitea_live_payments_private.environment_check enable row level security;
alter table naitea_live_payments_private.environment_check force row level security;
revoke all on naitea_live_payments_private.environment_check from public,anon,authenticated,service_role;
grant select, update(claimed_at,checked_at,verdict) on naitea_live_payments_private.environment_check to service_role;

create function public.naitea_stripe_environment_check(p_request uuid,p_verdict text)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
  claimed uuid;
begin
  if p_request is null and p_verdict is null then
    update naitea_live_payments_private.environment_check
       set claimed_at=clock_timestamp()
     where singleton and checked_at is null
       and requested_at between now()-interval '2 hours' and now()
       and (claimed_at is null or claimed_at < now()-interval '2 minutes')
     returning request_id into claimed;
    if not found then return null; end if;
    return jsonb_build_object('request',claimed);
  end if;
  if p_request is null or p_verdict is null then raise exception 'INVALID_CHECK'; end if;
  update naitea_live_payments_private.environment_check
     set checked_at=clock_timestamp(),verdict=p_verdict
   where singleton and request_id=p_request and checked_at is null
     and claimed_at is not null and requested_at >= now()-interval '2 hours';
  return jsonb_build_object('recorded',found);
end$$;
revoke all on function public.naitea_stripe_environment_check(uuid,text) from public,anon,authenticated;
grant execute on function public.naitea_stripe_environment_check(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
