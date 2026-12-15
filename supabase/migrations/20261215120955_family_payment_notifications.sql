-- The professional bell is a projection of settled card payments. It never
-- settles a checkout, reads a payment token into the client or sends mail.
begin;

create function naitea_family_checkout_private.notifications(p_live boolean, p_bookings boolean, p_gifts boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  uid uuid := naitea_access_private.actor();
  trials boolean := false;
  bookings boolean := false;
  gifts boolean := false;
  items jsonb;
begin
  perform naitea_access_private.require_member();
  if uid is null or not naitea_live_payments_private.member(uid) then
    raise exception 'ACCESS_REQUIRED' using errcode='42501';
  end if;
  if p_live is false then
    trials := naitea_payment_test_private.allowed(uid);
    bookings := p_bookings and naitea_family_checkout_private.allowed(uid);
    gifts := p_gifts and naitea_gift_checkout_private.allowed(uid);
  end if;

  -- One current outcome per transaction. A successful refund supersedes
  -- its payment. A booking fully covered by a voucher has no card charge.
  with payments as (
    select c.id, c.kind, c.title, c.amount_cents, c.total_cents - c.amount_cents - c.gift_cents as balance,
           c.updated_at as occurred, c.starts_at, c.payment_mode='deposit' and c.gift_cents=0 as deposit,
           c.refund_status is not distinct from 'succeeded' as refunded
    from naitea_family_checkout_private.checkouts c
    where bookings and c.professional_id=uid and c.state='paid' and not c.review_required
      and c.amount_cents>0 and c.session_id is not null and c.payment_intent is not null
      and c.refund_status is distinct from 'pending'
    union all
    select g.id, 'gift', g.title, g.amount_cents, 0,
           case when g.refund_status='succeeded' then g.updated_at else g.paid_at end,
           null, false, g.refund_status is not distinct from 'succeeded'
    from naitea_gift_checkout_private.purchases g
    where gifts and g.professional_id=uid and g.state='paid' and g.paid_at is not null
      and g.session_id is not null and g.payment_intent is not null
      and coalesce(g.refund_status,'') not in ('requested','pending')
    union all
    select t.id, 'trial', t.title, t.amount_cents, t.total_cents-t.amount_cents,
           t.updated_at, t.starts_at, t.scenario='deposit', t.refund_status is not distinct from 'succeeded'
    from naitea_payment_test_private.trials t
    where trials and t.professional_id=uid and t.state='paid'
      and t.session_id is not null and t.payment_intent is not null
      and t.refund_status is distinct from 'pending'
    union all
    select o.id, o.kind, o.title, o.amount_cents, o.total_cents-o.amount_cents-o.gift_cents,
           coalesce(s.cancelled_at,o.paid_at), s.starts_at,
           o.gift_cents=0 and o.amount_cents<o.total_cents, o.refunded_cents=o.amount_cents
    from naitea_live_payments_private.orders o join naitea_live_payments_private.sales s on s.id=o.id
    where p_live and o.professional_id=uid and o.state='paid' and o.amount_cents>0
      and not o.review_required and not o.refund_pending
      and ((s.fulfilled_at is not null and s.cancelled_at is null and s.refund_requested_at is null and o.refunded_cents=0)
        or (s.cancelled_at is not null and o.refunded_cents=o.amount_cents))
  ), recent as (
    select * from payments order by occurred desc,kind,id limit 101
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'bookingId',id,'kind',kind,'title',left(btrim(regexp_replace(title,'[[:cntrl:]]+',' ','g')),250),
    'amountCents',amount_cents,'balanceDueCents',case when refunded then 0 else balance end,
    'occurredAt',occurred,'startsAt',starts_at,'isDeposit',deposit and not refunded,'refunded',refunded
  ) order by occurred desc,kind,id),'[]'::jsonb) into items from recent;
  return jsonb_build_object('ownerId',uid,'mode',case when p_live then 'live' else 'test' end,'notifications',items);
end$$;

-- require_member takes a shared row lock, so PostgREST must use a read/write
-- transaction. The function itself has no INSERT, UPDATE or DELETE.
create function public.naitea_my_payment_notifications(p_live boolean, p_bookings boolean, p_gifts boolean)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select naitea_family_checkout_private.notifications($1,$2,$3)
$$;
revoke all on function naitea_family_checkout_private.notifications(boolean,boolean,boolean),
  public.naitea_my_payment_notifications(boolean,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function naitea_family_checkout_private.notifications(boolean,boolean,boolean),
  public.naitea_my_payment_notifications(boolean,boolean,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
