begin;

create function naitea_family_checkout_private.family_notifications(
  p_live boolean, p_payments boolean, p_bookings boolean, p_gifts boolean, p_workshop_trials boolean
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  uid uuid := naitea_access_private.actor();
  payment_items jsonb := '[]'::jsonb;
  test_bookings boolean;
  items jsonb;
begin
  perform naitea_access_private.require_member();
  if uid is null or not naitea_live_payments_private.member(uid) then
    raise exception 'ACCESS_REQUIRED' using errcode='42501';
  end if;
  test_bookings := p_bookings and naitea_family_checkout_private.allowed(uid);
  if p_payments then
    payment_items := naitea_family_checkout_private.notifications(p_live,p_bookings,p_gifts)->'notifications';
  end if;

  with bookings as (
    select 'appointment' as kind, a.id, a.service_title as title, a.is_test,
      coalesce(s.fulfilled_at,c.updated_at,a.created_at) as occurred, a.starts_at
    from public.naitea_appointments a
    left join naitea_live_payments_private.sales s on s.id=a.id
    left join naitea_family_checkout_private.checkouts c on c.id=a.id and c.professional_id=uid and c.kind='appointment'
    where a.professional_id=uid and a.status='confirmed' and a.booking_source='online'
      and (not a.is_test or (not p_live and test_bookings and c.id is not null))
    union all
    select 'workshop', b.id, w.title, b.is_test, coalesce(b.confirmed_at,b.created_at), w.starts_at
    from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id
    left join naitea_family_checkout_private.checkouts c on c.id=b.id and c.professional_id=uid and c.kind='workshop'
    where w.professional_id=uid and b.status='confirmed' and b.booking_source='online' and w.starts_at is not null
      and (not b.is_test or (test_bookings and (not p_live or p_workshop_trials) and c.id is not null))
  ), payments as (
    select item, item->>'kind' as kind, (item->>'bookingId')::uuid as id, (item->>'occurredAt')::timestamptz as occurred
    from jsonb_array_elements(payment_items) p(item)
  ), recent as (
    select p.kind, p.id, p.occurred, p.item || jsonb_build_object(
      'bookingConfirmed', exists(select 1 from bookings b where b.kind=p.kind and b.id=p.id)
    ) as item
    from payments p
    union all
    select b.kind, b.id, b.occurred, jsonb_build_object(
      'type','booking','bookingId',b.id,'kind',b.kind,'isTest',b.is_test,
      'title',coalesce(nullif(left(btrim(regexp_replace(b.title,'[[:cntrl:]]+',' ','g')),250),''),case b.kind when 'appointment' then 'Accompagnement' else 'Atelier' end),
      'occurredAt',b.occurred,'startsAt',b.starts_at
    )
    from bookings b
    where not exists(select 1 from payments p where p.kind=b.kind and p.id=b.id)
    order by occurred desc,kind,id limit 101
  )
  select coalesce(jsonb_agg(item order by occurred desc,kind,id),'[]'::jsonb) into items from recent;
  return jsonb_build_object('ownerId',uid,'mode',case when p_live then 'live' else 'test' end,'notifications',items);
end$$;

create function public.naitea_my_family_notifications(
  p_live boolean, p_payments boolean, p_bookings boolean, p_gifts boolean, p_workshop_trials boolean
) returns jsonb language sql volatile security invoker set search_path='' as $$
  select naitea_family_checkout_private.family_notifications($1,$2,$3,$4,$5)
$$;
revoke all on function naitea_family_checkout_private.family_notifications(boolean,boolean,boolean,boolean,boolean),
  public.naitea_my_family_notifications(boolean,boolean,boolean,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function naitea_family_checkout_private.family_notifications(boolean,boolean,boolean,boolean,boolean),
  public.naitea_my_family_notifications(boolean,boolean,boolean,boolean,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
