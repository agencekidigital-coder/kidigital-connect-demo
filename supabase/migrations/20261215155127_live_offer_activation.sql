-- Selecting an offer in the professional dashboard must never extend the
-- production rollout by itself. Only the operator can grant approval on an
-- existing (professional, kind, offer) row. No activation is seeded here.
begin;
alter table naitea_live_payments_private.offers
  add column approved boolean not null default false;
revoke all on naitea_live_payments_private.offers from public, anon, authenticated, service_role;

create or replace function naitea_live_payments_private.can_sell(uid uuid,k text,offer uuid) returns boolean language sql stable security definer set search_path='' as $$
 select naitea_live_payments_private.merchant_ready(uid)
   and exists(select 1 from naitea_live_payments_private.offers a where a.professional_id=uid and a.kind=k and a.offer_id=offer and a.enabled and a.approved)
   and (k<>'gift' or exists(select 1 from naitea_gift_checkout_private.billing_settings g
     where g.professional_id=uid and g.enabled and (g.tax_mode='multiple' or (g.tax_mode='single' and g.tax_known))))
$$;

-- Reflect the same scope in the authenticated dashboard, including the case
-- where the gift shop has lost its last redeemable appointment.
create or replace function naitea_live_payments_private.workspace()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  m jsonb;
  uid uuid;
  ready boolean;
  items jsonb;
begin
  m := naitea_live_payments_private.workspace_before_live_sales();
  uid := naitea_access_private.actor();
  ready := naitea_live_payments_private.merchant_ready(uid);
  select coalesce(jsonb_agg(item || jsonb_build_object(
    'approved',coalesce(a.approved,false),
    'available',case
      when not ready or a.approved is not true or a.enabled is not true then false
      when a.kind='appointment' then exists(
        select 1 from public.naitea_services s where s.professional_id=uid and s.id=a.offer_id
        and s.status='active' and s.booking_link is not null and s.price_cents>=50)
      else naitea_live_payments_private.offer_context(a.kind,a.offer_id::text) is not null
    end
  ) order by pos),'[]'::jsonb) into items
  from jsonb_array_elements(m->'offers') with ordinality as x(item,pos)
  left join naitea_live_payments_private.offers a
    on a.professional_id=uid and a.kind=item->>'kind' and a.offer_id=(item->>'id')::uuid;
  return m||jsonb_build_object('mayPublish',ready,'offers',items,
    'sales',naitea_live_payments_private.recent(uid));
end$$;
revoke all on function naitea_live_payments_private.can_sell(uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function naitea_live_payments_private.workspace() from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.workspace() to authenticated;
notify pgrst,'reload schema';
commit;
