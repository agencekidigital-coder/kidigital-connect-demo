-- Operators may request a single read of an existing pending Stripe session.
-- Neither the worker nor the browser can enqueue checks or access this table.
begin;
create table naitea_live_payments_private.checkout_checks (
  order_id uuid primary key references naitea_live_payments_private.orders(id) on delete cascade,
  requested_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  checked_at timestamptz,
  outcome text check (outcome in ('ready','ready_opaque','not_open','not_unpaid','missing_url',
    'invalid_url','unexpected_origin','platform_unavailable','session_unavailable','session_mismatch')),
  check ((checked_at is null)=(outcome is null))
);
alter table naitea_live_payments_private.checkout_checks enable row level security;
alter table naitea_live_payments_private.checkout_checks force row level security;
revoke all on naitea_live_payments_private.checkout_checks from public, anon, authenticated, service_role;

create function public.naitea_live_checkout_check(p_order uuid,p_outcome text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item record;
begin
  if p_order is null and p_outcome is null then
    select o.id,o.stripe_account,o.session_id,o.amount_cents into item
    from naitea_live_payments_private.checkout_checks c
    join naitea_live_payments_private.orders o on o.id=c.order_id
    join naitea_live_payments_private.sales s on s.id=o.id
    where c.claimed_at is null and c.requested_at between now()-interval '10 minutes' and now()
      and o.state='pending' and o.session_id is not null and o.expires_at>now()
      and not o.review_required and not o.refund_pending and o.payment_intent is null
      and s.cancelled_at is null and s.fulfilled_at is null and s.refund_requested_at is null
    order by c.requested_at limit 1 for update of c skip locked;
    if not found then return null; end if;
    update naitea_live_payments_private.checkout_checks set claimed_at=clock_timestamp() where order_id=item.id;
    return to_jsonb(item);
  end if;
  if p_order is null or p_outcome is null then raise exception 'INVALID_CHECK'; end if;
  update naitea_live_payments_private.checkout_checks set checked_at=clock_timestamp(),outcome=p_outcome
    where order_id=p_order and claimed_at between now()-interval '2 minutes' and now() and checked_at is null;
  return to_jsonb(found);
end$$;
revoke all on function public.naitea_live_checkout_check(uuid,text) from public, anon, authenticated;
grant execute on function public.naitea_live_checkout_check(uuid,text) to service_role;
commit;
