-- A single operator request, never prefilled by a deployment. Neither the
-- browser nor the application service is allowed to insert or re-arm it.
begin;
create table naitea_live_payments_private.delivery_check (
  singleton boolean primary key default true check(singleton),
  professional_id uuid not null references naitea_live_payments_private.connections(professional_id) on delete cascade,
  request_id uuid not null default gen_random_uuid(),
  requested_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  session_hash text check(session_hash ~ '^[0-9a-f]{64}$'),
  expired_at timestamptz,
  received_at timestamptz,
  event_id text check(event_id ~ '^evt_[a-zA-Z0-9_]{1,200}$'),
  failed_stage text check(failed_stage in ('identity','create','validate','record','expire')),
  http_status integer check(http_status between 400 and 599),
  stripe_reference text check(stripe_reference ~ '^req_[a-zA-Z0-9]{1,100}$'),
  check((received_at is null)=(event_id is null)),
  check(received_at is null or session_hash is not null)
);
alter table naitea_live_payments_private.delivery_check enable row level security;
alter table naitea_live_payments_private.delivery_check force row level security;
revoke all on naitea_live_payments_private.delivery_check from public,anon,authenticated,service_role;

create function naitea_live_payments_private.check_delivery(p_action text,p_input jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  target text;
  requested uuid;
  expires bigint;
begin
  if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>1024 then raise exception 'INVALID_CHECK'; end if;
  if p_action='claim' and p_input='{}'::jsonb then
    update naitea_live_payments_private.delivery_check d set claimed_at=clock_timestamp()
      from naitea_live_payments_private.connections c join naitea_live_payments_private.settings s using(platform_account)
      where d.singleton and d.claimed_at is null and d.requested_at between now()-interval '10 minutes' and now()
        and s.singleton and not s.enabled and s.snapshot_delivery_at is null and s.connect_delivery_at is not null
        and s.platform_account='acct_1Ugf7k6zY9AAE4g0' and c.account_id<>s.platform_account
        and c.professional_id=d.professional_id and naitea_live_payments_private.member(d.professional_id)
        and c.card_status='active' and c.payout_status='active' and not c.requirements_due
        and not exists(select 1 from naitea_live_payments_private.preferences where enabled)
      returning d.request_id,c.account_id,floor(extract(epoch from d.requested_at + interval '45 minutes'))::bigint
        into requested,target,expires;
    if not found then return null; end if;
    return jsonb_build_object('request',requested,'account',target,'expires',expires);
  end if;
  requested:=(p_input->>'request')::uuid;
  if requested is null then raise exception 'INVALID_CHECK'; end if;
  if p_action='created' then
    update naitea_live_payments_private.delivery_check
      set session_hash=p_input->>'hash'
      where singleton and request_id=requested and claimed_at is not null and session_hash is null
        and failed_stage is null and p_input->>'hash' is not null;
  elsif p_action='expired' then
    update naitea_live_payments_private.delivery_check set expired_at=clock_timestamp()
      where singleton and request_id=requested and session_hash=p_input->>'hash' and expired_at is null;
  elsif p_action='failed' then
    update naitea_live_payments_private.delivery_check
      set failed_stage=p_input->>'stage',http_status=(p_input->>'status')::integer,stripe_reference=p_input->>'reference'
      where singleton and request_id=requested and claimed_at is not null and expired_at is null and failed_stage is null;
  elsif p_action='receipt' then
    -- Only correlate an already authenticated delivery with the session
    -- created by this request. This function never sets the opening gates.
    update naitea_live_payments_private.delivery_check d
      set received_at=clock_timestamp(),event_id=p_input->>'event'
      from naitea_live_payments_private.connections c join naitea_live_payments_private.settings s using(platform_account)
      where d.singleton and d.request_id=requested and d.session_hash=p_input->>'hash'
        and d.received_at is null and d.professional_id=c.professional_id and c.account_id=p_input->>'account'
        and s.singleton and s.snapshot_delivery_at>=d.claimed_at;
  else
    raise exception 'INVALID_CHECK';
  end if;
  return jsonb_build_object('recorded',found);
end$$;
create function public.naitea_stripe_delivery_check(p_action text,p_input jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select naitea_live_payments_private.check_delivery($1,$2)
$$;
revoke all on function naitea_live_payments_private.check_delivery(text,jsonb),
  public.naitea_stripe_delivery_check(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.check_delivery(text,jsonb),
  public.naitea_stripe_delivery_check(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
