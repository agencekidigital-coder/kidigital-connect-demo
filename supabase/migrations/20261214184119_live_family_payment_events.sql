-- Direct charges on connected accounts. A signed event can only reconcile an
-- order created by the server, never create a sale from Stripe metadata.
begin;
alter table naitea_live_payments_private.connections
  add constraint live_merchant_connection unique (account_id,professional_id);
create table naitea_live_payments_private.orders (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null,
  stripe_account text not null,
  foreign key (stripe_account,professional_id)
    references naitea_live_payments_private.connections(account_id,professional_id),
  kind text not null check (kind in ('appointment','workshop','gift')),
  offer_id uuid not null,
  request_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  return_hash text not null unique check (return_hash ~ '^[0-9a-f]{64}$'),
  recipient text not null check (length(recipient) between 3 and 254),
  title text not null check (length(title) between 1 and 300),
  total_cents integer not null check (total_cents between 50 and 10000000),
  amount_cents integer not null check (amount_cents between 0 and total_cents),
  gift_cents integer not null default 0 check (gift_cents between 0 and total_cents - amount_cents),
  billing jsonb not null check (jsonb_typeof(billing)='object' and octet_length(billing::text)<=16384),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default date_trunc('second',now()+interval '35 minutes'),
  session_id text unique check (session_id ~ '^cs_live_[A-Za-z0-9_]{1,240}$'),
  payment_intent text unique check (payment_intent ~ '^pi_[A-Za-z0-9]{1,200}$'),
  state text not null default 'pending' check (state in ('pending','processing','paid','expired','failed')),
  paid_at timestamptz,
  refunded_cents integer not null default 0 check (refunded_cents between 0 and amount_cents),
  refund_pending boolean not null default false,
  review_required boolean not null default false,
  revision integer not null default 0 check (revision>=0),
  updated_at timestamptz not null default clock_timestamp(),
  unique (professional_id,kind,request_id),
  check (amount_cents>=50 or (kind='appointment' and amount_cents=0 and gift_cents>0)),
  check (kind<>'gift' or amount_cents=total_cents),
  check ((state='paid')=(paid_at is not null)),
  check (state<>'paid' or amount_cents=0 or (payment_intent is not null and session_id is not null)),
  check (refunded_cents=0 or state='paid')
);
create index live_orders_account_idx on naitea_live_payments_private.orders (stripe_account,professional_id);
create index live_orders_recent_idx on naitea_live_payments_private.orders (professional_id,created_at desc);

-- Store the minimal proof, never the webhook body, customer or card data.
create table naitea_live_payments_private.payment_events (
  event_id text primary key check (event_id ~ '^evt_[A-Za-z0-9_]{1,200}$'),
  order_id uuid not null references naitea_live_payments_private.orders(id),
  event_type text not null check (event_type in (
    'checkout.session.completed','checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed','checkout.session.expired',
    'refund.created','refund.updated','refund.failed','charge.refunded',
    'charge.dispute.created','charge.dispute.updated','charge.dispute.closed'
  )),
  received_at timestamptz not null default clock_timestamp()
);
create index live_events_order_idx on naitea_live_payments_private.payment_events(order_id);
alter table naitea_live_payments_private.orders enable row level security;
alter table naitea_live_payments_private.orders force row level security;
alter table naitea_live_payments_private.payment_events enable row level security;
alter table naitea_live_payments_private.payment_events force row level security;
revoke all on naitea_live_payments_private.orders, naitea_live_payments_private.payment_events
  from public, anon, authenticated, service_role;

-- Only Checkout creation can bind the original live session. Stripe retries
-- notifications that arrive before the server has committed that binding.
create function naitea_live_payments_private.payment_event(
  p_account text, p_order uuid, p_session text, p_intent text, p_update jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ord naitea_live_payments_private.orders;
  prior naitea_live_payments_private.payment_events;
  outcome text;
  refunded integer;
  needs_review boolean;
begin
  if p_account is null or p_account !~ '^acct_[A-Za-z0-9]{1,200}$'
    or p_session !~ '^cs_live_[A-Za-z0-9_]{1,240}$'
    or p_intent !~ '^pi_[A-Za-z0-9]{1,200}$'
    or (p_order is null and p_session is null and p_intent is null)
  then raise exception 'INVALID_REFERENCE'; end if;

  select o.* into ord from naitea_live_payments_private.orders o
  join naitea_live_payments_private.connections c on c.professional_id=o.professional_id and c.account_id=o.stripe_account
  join naitea_live_payments_private.settings s on s.singleton and s.platform_account=c.platform_account
  where o.stripe_account=p_account and
    case when p_order is not null then o.id=p_order
         when p_session is not null then o.session_id=p_session
         else o.payment_intent=p_intent end;
  if not found then return null; end if;
  if p_update is null then
    return jsonb_build_object('id',ord.id,'owner',ord.professional_id,'kind',ord.kind,
      'session',ord.session_id,'intent',ord.payment_intent,'amount',ord.amount_cents,'revision',ord.revision);
  end if;
  if p_order is null or p_session is null or ord.amount_cents=0
    or jsonb_typeof(p_update) is distinct from 'object' or octet_length(p_update::text)>2048
    or not p_update ?& array['event','type','amount','currency','state','refunded','refundPending','review','revision']
    or (p_update-array['event','type','amount','currency','state','refunded','refundPending','review','revision'])<>'{}'::jsonb
    or jsonb_typeof(p_update->'event') is distinct from 'string'
    or jsonb_typeof(p_update->'type') is distinct from 'string'
    or p_update->'amount' is distinct from to_jsonb(ord.amount_cents)
    or p_update->>'currency' is distinct from 'eur'
    or not coalesce(p_update->>'state' in ('processing','paid','failed','expired'),false)
    or jsonb_typeof(p_update->'refunded') is distinct from 'number'
    or (p_update->>'refunded') !~ '^[0-9]{1,8}$'
    or jsonb_typeof(p_update->'refundPending') is distinct from 'boolean'
    or jsonb_typeof(p_update->'review') is distinct from 'boolean'
  then raise exception 'INVALID_SETTLEMENT'; end if;
  outcome:=p_update->>'state';
  refunded:=(p_update->>'refunded')::integer;
  if refunded>ord.amount_cents or (outcome='paid' and p_intent is null)
    or (outcome<>'paid' and (refunded>0 or (p_update->>'refundPending')::boolean))
    or (outcome='expired' and p_update->>'type'<>'checkout.session.expired')
    or (outcome='failed' and p_update->>'type'<>'checkout.session.async_payment_failed')
    or (outcome='processing' and p_update->>'type'<>'checkout.session.completed')
  then raise exception 'INVALID_SETTLEMENT'; end if;
  -- Use the same lock order as reservations. A revoked invitation must never
  -- block recording the result of an already accepted payment.
  if ord.kind='appointment' then
    perform naitea_private.schedule_lock(ord.professional_id);
  elsif ord.kind='workshop' then
    perform 1 from public.naitea_workshops where id=ord.offer_id for update;
  end if;
  select * into strict ord from naitea_live_payments_private.orders
    where id=p_order and stripe_account=p_account for update;
  if ord.session_id is distinct from p_session
    or (ord.payment_intent is not null and p_intent is distinct from ord.payment_intent)
  then raise exception 'PAYMENT_MISMATCH'; end if;
  insert into naitea_live_payments_private.payment_events(event_id,order_id,event_type)
    values(p_update->>'event',ord.id,p_update->>'type') on conflict(event_id) do nothing;
  if not found then
    select * into strict prior from naitea_live_payments_private.payment_events where event_id=p_update->>'event';
    if prior.order_id<>ord.id or prior.event_type<>p_update->>'type' then raise exception 'EVENT_MISMATCH'; end if;
    return jsonb_build_object('status','duplicate','id',ord.id);
  end if;
  -- Do not overwrite another handler's newer refund/dispute state with an
  -- earlier Stripe read. Raising also rolls back the event insert for retry.
  if p_update->'revision' is distinct from to_jsonb(ord.revision) then
    raise exception 'RECHECK_PAYMENT';
  end if;
  -- Delayed events cannot undo payment or release a previously refunded order.
  if (ord.state='paid' and outcome<>'paid') or (ord.state in ('failed','expired') and outcome<>'paid')
    or refunded<ord.refunded_cents then
    return jsonb_build_object('status','stale','id',ord.id);
  end if;
  needs_review:=ord.review_required or (p_update->>'review')::boolean
    or (outcome='paid' and ord.state in ('expired','failed'))
    or (refunded>0 and refunded<ord.amount_cents);
  update naitea_live_payments_private.orders
    set revision=revision+1, payment_intent=p_intent, state=outcome,
        paid_at=case when outcome='paid' then coalesce(paid_at,clock_timestamp()) end,
        refunded_cents=refunded, refund_pending=(p_update->>'refundPending')::boolean,
        review_required=needs_review, updated_at=clock_timestamp()
    where id=ord.id;
  return jsonb_build_object('status',case when needs_review then 'review' else 'recorded' end,'id',ord.id);
end$$;
create function public.naitea_live_payment_event(
  p_account text, p_order uuid, p_session text, p_intent text, p_update jsonb
) returns jsonb language sql security invoker set search_path='' as $$
  select naitea_live_payments_private.payment_event($1,$2,$3,$4,$5)
$$;
revoke all on function naitea_live_payments_private.payment_event(text,uuid,text,text,jsonb),
  public.naitea_live_payment_event(text,uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.payment_event(text,uuid,text,text,jsonb),
  public.naitea_live_payment_event(text,uuid,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
