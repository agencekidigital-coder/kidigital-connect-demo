begin;

create function naitea_live_payments_private.gift_workspace()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  uid uuid := naitea_access_private.actor();
  totals jsonb;
  used bigint;
  purchases jsonb;
begin
  perform naitea_access_private.require_member();
  if not naitea_live_payments_private.member(uid) then
    raise exception 'ACCESS_REQUIRED';
  end if;

  select jsonb_build_object(
    'created', count(*),
    'offeredCents', coalesce(sum(o.amount_cents), 0),
    'refundedCents', coalesce(sum(o.refunded_cents), 0)
  ) into totals
  from naitea_live_payments_private.orders o
  where o.professional_id = uid and o.kind = 'gift' and o.state = 'paid';

  select coalesce(sum(o.gift_cents), 0) into used
  from naitea_live_payments_private.orders o
  join naitea_live_payments_private.sales s on s.id = o.id
  join naitea_live_payments_private.orders g on g.id = s.gift_source
  where o.professional_id = uid and g.professional_id = uid
    and g.kind = 'gift' and g.state = 'paid'
    and o.kind = 'appointment' and o.state = 'paid'
    and s.fulfilled_at is not null and s.cancelled_at is null;

  select coalesce(jsonb_agg(p.item order by p.created_at desc), '[]'::jsonb) into purchases
  from (
    select o.created_at, jsonb_build_object(
      'title', o.title,
      'amountCents', o.amount_cents,
      'date', coalesce(o.paid_at, o.created_at),
      'state', o.state,
      'fulfilled', s.fulfilled_at is not null,
      'review', o.review_required,
      'refundedCents', o.refunded_cents,
      'refundPending', o.refund_pending or (s.refund_requested_at is not null and s.cancelled_at is null),
      'allocated', exists (
        select 1 from naitea_live_payments_private.sales a
        where a.gift_source = o.id and a.cancelled_at is null
      )
    ) as item
    from naitea_live_payments_private.orders o
    join naitea_live_payments_private.sales s on s.id = o.id
    where o.professional_id = uid and o.kind = 'gift'
      and (o.state in ('paid', 'processing') or (o.state = 'pending' and o.expires_at > now()))
    order by o.created_at desc
    limit 30
  ) p;

  return jsonb_build_object('owner', uid, 'metrics', totals || jsonb_build_object('usedCents', used), 'purchases', purchases);
end$$;

create function public.naitea_live_gift_workspace()
returns jsonb language sql volatile security invoker set search_path='' as $$
  select naitea_live_payments_private.gift_workspace()
$$;
revoke all on function naitea_live_payments_private.gift_workspace(), public.naitea_live_gift_workspace()
  from public, anon, authenticated, service_role;
grant execute on function naitea_live_payments_private.gift_workspace(), public.naitea_live_gift_workspace() to authenticated;
notify pgrst,'reload schema';
commit;
