-- Reusable, private B2C billing details. Existing invoice snapshots stay immutable.
create table public.naitea_family_billing_addresses(
 professional_id uuid not null,
 family_id uuid not null,
 details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<=2048),
 version uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 primary key(professional_id,family_id),
 foreign key(professional_id,family_id) references public.naitea_families(professional_id,id) on delete cascade
);
alter table public.naitea_family_billing_addresses enable row level security;
alter table public.naitea_family_billing_addresses force row level security;
revoke all on public.naitea_family_billing_addresses from public,anon,authenticated,service_role;
grant select on public.naitea_family_billing_addresses to authenticated;
create policy naitea_family_billing_own_read on public.naitea_family_billing_addresses for select to authenticated using(professional_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));

create function naitea_invoice_private.address_source(p_kind text,p_source uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();fid uuid;bid uuid;kind text;t public.naitea_manual_payment_targets%rowtype;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_source is null or p_kind is null or p_kind not in ('family','appointment','workshop','manual') then raise exception 'BILLING_ADDRESS_INVALID' using errcode='22023';end if;
 if p_kind='family' then fid:=p_source;
 else
  kind:=p_kind;bid:=p_source;
  if p_kind='manual' then
   select x.* into t from public.naitea_manual_payment_targets x join public.naitea_manual_receipts r on r.target_id=x.id and r.professional_id=x.professional_id where r.id=p_source and r.professional_id=uid and r.entry_type='receipt' and r.is_test and x.is_test;
   if not found then raise exception 'BILLING_ADDRESS_UNAVAILABLE' using errcode='22023';end if;
   kind:=case when t.appointment_id is null then 'workshop' else 'appointment' end;bid:=coalesce(t.appointment_id,t.workshop_booking_id);
  end if;
  if kind='appointment' then select a.family_id into fid from public.naitea_appointments a where a.id=bid and a.professional_id=uid;
  else select b.family_id into fid from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.id=bid and w.professional_id=uid;end if;
  if not found then raise exception 'BILLING_ADDRESS_UNAVAILABLE' using errcode='22023';end if;
 end if;
 if fid is not null and not exists(select 1 from public.naitea_families where id=fid and professional_id=uid) then raise exception 'BILLING_ADDRESS_UNAVAILABLE' using errcode='22023';end if;
 return jsonb_build_object('familyId',fid,'bookingId',bid,'kind',kind);
end $$;
create function naitea_invoice_private.billing_address(p_kind text,p_source uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();context jsonb;stored public.naitea_family_billing_addresses%rowtype;prior public.naitea_test_invoices%rowtype;fid uuid;data jsonb;chosen text:='empty';updated timestamptz;
begin
 context:=naitea_invoice_private.address_source(p_kind,p_source);fid:=(context->>'familyId')::uuid;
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
create function naitea_invoice_private.save_billing_address(p_family uuid,p_details jsonb,p_expected_revision text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();context jsonb;k text;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>2048 or p_expected_revision is null or p_expected_revision !~ '^[a-f0-9]{32}$' then raise exception 'BILLING_ADDRESS_INVALID' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(p_details))<>5 or exists(select 1 from jsonb_object_keys(p_details) key where key not in ('street','postalCode','city','country','addressOpposed')) or jsonb_typeof(p_details->'addressOpposed')<>'boolean' then raise exception 'BILLING_ADDRESS_INVALID' using errcode='22023';end if;
 foreach k in array array['street','postalCode','city','country'] loop if jsonb_typeof(p_details->k)<>'string' or length(p_details->>k)>200 or p_details->>k ~ '[[:cntrl:]]' or p_details->>k<>btrim(p_details->>k) then raise exception 'BILLING_ADDRESS_INVALID' using errcode='22023';end if;end loop;
 if p_details->>'country'<>'France' or (not(p_details->>'addressOpposed')::boolean and (p_details->>'street'='' or p_details->>'postalCode' !~ '^[0-9]{5}$' or p_details->>'city'='')) or ((p_details->>'addressOpposed')::boolean and (p_details->>'street'<>'' or p_details->>'postalCode'<>'' or p_details->>'city'<>'')) then raise exception 'BILLING_ADDRESS_INVALID' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 context:=naitea_invoice_private.billing_address('family',p_family);
 if context->'details'=p_details then return jsonb_build_object('code','ALREADY_SAVED','revision',context->>'revision');end if;
 if context->>'revision'<>p_expected_revision then raise exception 'BILLING_ADDRESS_CHANGED' using errcode='22023';end if;
 insert into public.naitea_family_billing_addresses(professional_id,family_id,details) values(uid,p_family,p_details)
 on conflict(professional_id,family_id) do update set details=excluded.details,version=gen_random_uuid(),updated_at=clock_timestamp();
 context:=naitea_invoice_private.billing_address('family',p_family);
 return jsonb_build_object('code','SAVED','revision',context->>'revision');
end $$;
revoke all on function naitea_invoice_private.address_source(text,uuid),naitea_invoice_private.billing_address(text,uuid),naitea_invoice_private.save_billing_address(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function naitea_invoice_private.billing_address(text,uuid),naitea_invoice_private.save_billing_address(uuid,jsonb,text) to authenticated;
create function public.naitea_invoice_billing_address(p_kind text,p_source uuid) returns jsonb language sql stable security invoker set search_path='' as $$select naitea_invoice_private.billing_address($1,$2)$$;
create function public.naitea_save_family_billing_address(p_family uuid,p_details jsonb,p_expected_revision text) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.save_billing_address($1,$2,$3)$$;
revoke all on function public.naitea_invoice_billing_address(text,uuid),public.naitea_save_family_billing_address(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.naitea_invoice_billing_address(text,uuid),public.naitea_save_family_billing_address(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
