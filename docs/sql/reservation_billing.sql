-- Private, immutable billing details captured in the same transaction as a booking.
-- Existing reservations and invoice snapshots are not backfilled or rewritten.
grant usage on schema naitea_invoice_private to service_role;
create table naitea_invoice_private.reservation_addresses(
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.naitea_profiles(id),
 appointment_id uuid unique references public.naitea_appointments(id) on delete cascade,
 workshop_booking_id uuid unique references public.naitea_bookings(id) on delete cascade,
 details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<=2048),
 created_at timestamptz not null default clock_timestamp(),
 check(num_nonnulls(appointment_id,workshop_booking_id)=1)
);
create index naitea_reservation_addresses_owner on naitea_invoice_private.reservation_addresses(professional_id);
alter table naitea_invoice_private.reservation_addresses enable row level security;
alter table naitea_invoice_private.reservation_addresses force row level security;
revoke all on naitea_invoice_private.reservation_addresses from public,anon,authenticated,service_role;

create function naitea_invoice_private.reserve_with_billing(p_action text,p_args jsonb,p_billing jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;keys text[];k text;aid uuid;bid uuid;uid uuid;price integer;
begin
 if p_action is null or p_action not in ('workshop','workshop_checkout','appointment','appointment_checkout') or p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>8192 then raise exception 'RESERVATION_BILLING_INVALID' using errcode='22023';end if;
 if p_billing is null or jsonb_typeof(p_billing)<>'object' or octet_length(p_billing::text)>2048 or (select count(*) from jsonb_object_keys(p_billing))<>5 or exists(select 1 from jsonb_object_keys(p_billing) key where key not in ('street','postalCode','city','country','addressOpposed')) then raise exception 'RESERVATION_BILLING_INVALID' using errcode='22023';end if;
 if jsonb_typeof(p_billing->'addressOpposed') is distinct from 'boolean' then raise exception 'RESERVATION_BILLING_INVALID' using errcode='22023';end if;
 foreach k in array array['street','postalCode','city','country'] loop
  if jsonb_typeof(p_billing->k) is distinct from 'string' or length(p_billing->>k)>200 or p_billing->>k ~ '[[:cntrl:]]' or p_billing->>k<>btrim(p_billing->>k) then raise exception 'RESERVATION_BILLING_INVALID' using errcode='22023';end if;
 end loop;
 if p_billing->>'country'<>'France' or (not(p_billing->>'addressOpposed')::boolean and (p_billing->>'street'='' or p_billing->>'postalCode' !~ '^[0-9]{5}$' or p_billing->>'city'='')) or ((p_billing->>'addressOpposed')::boolean and (p_billing->>'street'<>'' or p_billing->>'postalCode'<>'' or p_billing->>'city'<>'')) then raise exception 'RESERVATION_BILLING_INVALID' using errcode='22023';end if;
 if p_action in ('workshop','workshop_checkout') then
  keys:=array['p_workshop_id','p_parent_email','p_seats','p_request_key','p_hash','p_details'];
 else
  keys:=array['p_link','p_rule','p_start','p_modality','p_request','p_email','p_first','p_last','p_phone','p_price','p_duration','p_coparent'];
  if p_action='appointment_checkout' then keys:=keys||array['p_hash','p_expected_mode','p_expected_deposit'];end if;
 end if;
 if (select count(*) from jsonb_object_keys(p_args))<>cardinality(keys) or exists(select 1 from jsonb_object_keys(p_args) key where not(key=any(keys))) then raise exception 'RESERVATION_BILLING_INVALID' using errcode='22023';end if;
 if p_action='workshop' then
  result:=public.naitea_instant_full_booking((p_args->>'p_workshop_id')::uuid,p_args->>'p_parent_email',(p_args->>'p_seats')::integer,(p_args->>'p_request_key')::uuid,p_args->>'p_hash',p_args->'p_details');
 elsif p_action='workshop_checkout' then
  result:=public.naitea_prepare_workshop_checkout((p_args->>'p_workshop_id')::uuid,p_args->>'p_parent_email',(p_args->>'p_seats')::integer,(p_args->>'p_request_key')::uuid,p_args->>'p_hash',p_args->'p_details');
 elsif p_action='appointment' then
  result:=public.naitea_book_online_appointment_with_coparent((p_args->>'p_link')::uuid,(p_args->>'p_rule')::uuid,(p_args->>'p_start')::timestamptz,p_args->>'p_modality',(p_args->>'p_request')::uuid,p_args->>'p_email',p_args->>'p_first',p_args->>'p_last',p_args->>'p_phone',(p_args->>'p_price')::integer,(p_args->>'p_duration')::integer,p_args->>'p_coparent');
 else
  result:=public.naitea_prepare_appointment_checkout((p_args->>'p_link')::uuid,(p_args->>'p_rule')::uuid,(p_args->>'p_start')::timestamptz,p_args->>'p_modality',(p_args->>'p_request')::uuid,p_args->>'p_email',p_args->>'p_first',p_args->>'p_last',p_args->>'p_phone',(p_args->>'p_price')::integer,(p_args->>'p_duration')::integer,p_args->>'p_coparent',p_args->>'p_hash',p_args->>'p_expected_mode',(p_args->>'p_expected_deposit')::integer);
 end if;
 -- Duplicate/full/changed/rate-limited requests never change a captured address.
 if result->>'code' not in ('HELD','CONFIRMED') or result->>'code' is null then return result;end if;
 if p_action in ('workshop','workshop_checkout') then
  select b.id,w.professional_id,w.price_cents into bid,uid,price from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.workshop_id=(p_args->>'p_workshop_id')::uuid and b.request_key=(p_args->>'p_request_key')::uuid and b.parent_email=lower(btrim(p_args->>'p_parent_email'));
 else
  aid:=coalesce(result->>'booking_id',result->>'id')::uuid;
  select a.professional_id,a.price_cents into uid,price from public.naitea_appointments a where a.id=aid and a.request_id=(p_args->>'p_request')::uuid;
 end if;
 if uid is null or coalesce(price,0)<=0 or (aid is null and bid is null) then raise exception 'RESERVATION_BILLING_UNAVAILABLE' using errcode='22023';end if;
 insert into naitea_invoice_private.reservation_addresses(professional_id,appointment_id,workshop_booking_id,details) values(uid,aid,bid,p_billing);
 return result;
end $$;
revoke all on function naitea_invoice_private.reserve_with_billing(text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_invoice_private.reserve_with_billing(text,jsonb,jsonb) to service_role;
create function public.naitea_reserve_with_billing(p_action text,p_args jsonb,p_billing jsonb) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.reserve_with_billing($1,$2,$3)$$;
revoke all on function public.naitea_reserve_with_billing(text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.naitea_reserve_with_billing(text,jsonb,jsonb) to service_role;

create or replace function naitea_invoice_private.billing_address(p_kind text,p_source uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();context jsonb;stored public.naitea_family_billing_addresses%rowtype;prior public.naitea_test_invoices%rowtype;fid uuid;data jsonb;chosen text:='empty';updated timestamptz;captured naitea_invoice_private.reservation_addresses%rowtype;
begin
 context:=naitea_invoice_private.address_source(p_kind,p_source);fid:=(context->>'familyId')::uuid;
 if p_kind<>'family' then
  select * into captured from naitea_invoice_private.reservation_addresses where professional_id=uid and (
   (context->>'kind'='appointment' and appointment_id=(context->>'bookingId')::uuid) or
   (context->>'kind'='workshop' and workshop_booking_id=(context->>'bookingId')::uuid)
  );
  if found then return jsonb_build_object('familyId',fid,'details',captured.details,'source','reservation','updatedAt',captured.created_at,'revision',md5('reservation:'||captured.id::text));end if;
 end if;
 if fid is not null then select * into stored from public.naitea_family_billing_addresses where professional_id=uid and family_id=fid;end if;
 select i.* into prior from public.naitea_test_invoices i
 left join public.naitea_appointments a on i.snapshot->'source'->>'kind'='appointment' and a.id=(i.snapshot->'source'->>'bookingId')::uuid and a.professional_id=uid
 left join public.naitea_bookings b on i.snapshot->'source'->>'kind'='workshop' and b.id=(i.snapshot->'source'->>'bookingId')::uuid
 left join public.naitea_workshops w on w.id=b.workshop_id and w.professional_id=uid
 where i.professional_id=uid and i.original_id is null and i.is_test and (
  (fid is not null and (a.family_id=fid or b.family_id=fid and w.id is not null)) or
  (fid is null and i.snapshot->'source'->>'kind'=context->>'kind' and i.snapshot->'source'->>'bookingId'=context->>'bookingId' and (a.id is not null or w.id is not null))
 ) order by i.created_at desc,i.year desc,i.sequence desc limit 1;
 if stored.family_id is not null and (prior.id is null or stored.updated_at>=prior.created_at) then data:=stored.details;chosen:='family';updated:=stored.updated_at;
 elsif prior.id is not null then data:=(prior.snapshot->'buyer')-array['name','email'];chosen:='invoice';updated:=prior.created_at;end if;
 return jsonb_build_object('familyId',fid,'details',data,'source',chosen,'updatedAt',updated,'revision',md5(coalesce(stored.version::text,'')||':'||coalesce(prior.id::text,'')));
end $$;
notify pgrst,'reload schema';
