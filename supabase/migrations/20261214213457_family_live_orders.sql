-- The booking id and its live order id are the same. A voucher stores its
-- published design once, independently of any subsequent edits by the seller.
begin;
create table naitea_live_payments_private.sales (
 id uuid primary key references naitea_live_payments_private.orders(id),
 starts_at timestamptz, seats integer not null check(seats between 1 and 10),
 gift_source uuid references naitea_live_payments_private.sales(id), gift_service uuid, gift_model jsonb,
 gift_details jsonb, gift_code text unique check(gift_code ~ '^NTA-[A-F0-9]{32}$'),
 gift_expires_at timestamptz,
 fulfilled_at timestamptz, cancelled_at timestamptz, refund_requested_at timestamptz,
 recovery_at timestamptz, recovery_count integer not null default 0,
 check ((gift_model is null)=(gift_details is null)),
 check (gift_source is null or gift_model is null)
);
create index live_gift_allocations on naitea_live_payments_private.sales(gift_source) where gift_source is not null;
create index live_pending_recovery on naitea_live_payments_private.sales(recovery_at) where fulfilled_at is null and cancelled_at is null;
create table naitea_live_payments_private.documents (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references naitea_live_payments_private.sales(id),
 professional_id uuid not null references public.naitea_profiles(id), issued_at timestamptz not null default clock_timestamp(),
 event text not null check(event in ('confirmed','cancelled')), number text not null,
 original_number text, pdf bytea check(octet_length(pdf) between 100 and 1100000), checksum text,
 unique(order_id,event), unique(professional_id,number),
 check ((event='confirmed')=(original_number is null)),
 check ((pdf is null)=(checksum is null)), check(checksum=encode(sha256(pdf),'hex'))
);
create table naitea_live_payments_private.gift_mail (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references naitea_live_payments_private.sales(id),
 event text not null check(event in ('confirmed','cancelled')), unique(order_id,event),
 state text not null default 'waiting' check(state in ('waiting','sending','accepted','failed','uncertain','skipped')),
 created_at timestamptz not null default now(), claimed_at timestamptz
);
alter table naitea_live_payments_private.sales enable row level security;
alter table naitea_live_payments_private.sales force row level security;
alter table naitea_live_payments_private.documents enable row level security;
alter table naitea_live_payments_private.documents force row level security;
alter table naitea_live_payments_private.gift_mail enable row level security;
alter table naitea_live_payments_private.gift_mail force row level security;
revoke all on naitea_live_payments_private.sales,naitea_live_payments_private.documents,naitea_live_payments_private.gift_mail from public,anon,authenticated,service_role;

create function naitea_live_payments_private.merchant_ready(uid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from naitea_live_payments_private.connections c join naitea_live_payments_private.settings s using(platform_account)
  join naitea_live_payments_private.preferences p using(professional_id)
  join public.naitea_billing_profiles b using(professional_id)
  where s.singleton and s.enabled and s.connect_delivery_at is not null and s.snapshot_delivery_at is not null
   and c.professional_id=uid and c.platform_account='acct_1Ugf7k6zY9AAE4g0' and c.account_id<>s.platform_account
   and c.card_status='active' and c.payout_status='active' and not c.requirements_due
   and p.enabled and p.numbering_confirmed and p.invoice_prefix is not null and p.next_sequence is not null
   and naitea_live_payments_private.member(uid)
   and naitea_invoice_private.valid_profile(b.details,true) and naitea_family_private.policy(uid) is not null
 )
$$;

create function naitea_live_payments_private.can_sell(uid uuid,k text,offer uuid) returns boolean language sql stable security definer set search_path='' as $$
 select naitea_live_payments_private.merchant_ready(uid)
   and exists(select 1 from naitea_live_payments_private.offers a where a.professional_id=uid and a.kind=k and a.offer_id=offer and a.enabled)
   and (k<>'gift' or exists(select 1 from naitea_gift_checkout_private.billing_settings g
     where g.professional_id=uid and g.enabled and (g.tax_mode='multiple' or (g.tax_mode='single' and g.tax_known))))
$$;

create function naitea_live_payments_private.offer_context(k text,link text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid; offer uuid; model naitea_gift_private.models; extra jsonb:='{}';
begin
 if k='appointment' then
  select professional_id,id into uid,offer from public.naitea_services where status='active' and (booking_link::text=link or booking_slug=link);
 elsif k='workshop' then
  select professional_id,id into uid,offer from public.naitea_workshops where status='published' and starts_at>now() and public_slug is not null and (id::text=link or public_slug=link);
 elsif k='gift' then
  select * into model from naitea_gift_private.models where public_slug::text=link and published and coalesce(document->'config'->'enabled','true')='true'::jsonb
    and exists(select 1 from naitea_gift_private.settings where singleton and enabled);
  uid:=model.professional_id; offer:=model.public_slug;
  if uid is null or not exists(select 1 from public.naitea_services s where s.professional_id=uid and s.status='active'
   and s.booking_link is not null and s.price_cents>=50 and naitea_live_payments_private.can_sell(uid,'appointment',s.id)) then return null;end if;
  model.document:=jsonb_set(model.document,'{offers}',coalesce((
   select jsonb_agg(v) from jsonb_array_elements(model.document->'offers') v
    join public.naitea_services s on s.id::text=v->>'id' and s.professional_id=uid and s.status='active' and s.booking_link is not null
    where s.price_cents=(v->>'price')::numeric*100 and naitea_live_payments_private.can_sell(uid,'appointment',s.id)
  ),'[]'::jsonb));
  extra:=jsonb_build_object('document',model.document,'revision',model.revision);
 end if;
 if not naitea_live_payments_private.can_sell(uid,k,offer) then return null;end if;
 return extra||jsonb_build_object('owner',uid,'offer',offer,'account',(select account_id from naitea_live_payments_private.connections where professional_id=uid),'invoice',true,'live',true);
end$$;

create function naitea_live_payments_private.balance(gift uuid) returns integer language sql stable security definer set search_path='' as $$
 select greatest(0,g.total_cents-coalesce((select sum(o.gift_cents) from naitea_live_payments_private.orders o join naitea_live_payments_private.sales s using(id)
    where s.gift_source=g.id and s.cancelled_at is null),0))::integer
 from naitea_live_payments_private.orders g join naitea_live_payments_private.sales gs using(id)
 where g.id=gift and g.kind='gift' and gs.fulfilled_at is not null and gs.cancelled_at is null
 and g.state='paid' and g.refunded_cents=0 and not g.refund_pending and not g.review_required
 and gs.refund_requested_at is null and gs.gift_expires_at>now()
$$;

create function naitea_live_payments_private.redeem_context(code text,link text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g naitea_live_payments_private.sales; uid uuid; available integer; services jsonb;
begin
 if code is null or code !~ '^NTA-[A-F0-9]{32}$' then return null;end if;
 select * into g from naitea_live_payments_private.sales where gift_code=code;
 available:=naitea_live_payments_private.balance(g.id);
 if available is null then return null;end if;
 select professional_id into uid from naitea_live_payments_private.orders where id=g.id;
 select coalesce(jsonb_agg(to_jsonb(x) order by title,id),'[]') into services from (
  select s.id,s.title,s.price_cents as "priceCents",s.duration_minutes as "durationMinutes",
   coalesce('/'||s.booking_slug,'/accompagnement/'||s.booking_link::text) as path,
   least(available,s.price_cents) as "giftCents",greatest(0,s.price_cents-available) as "dueCents"
  from public.naitea_services s where s.professional_id=uid and s.status='active' and s.booking_link is not null and s.price_cents>=50
   and naitea_live_payments_private.can_sell(uid,'appointment',s.id) and (g.gift_service is null or s.id=g.gift_service)
   and (link is null or s.booking_link::text=link or s.booking_slug=link)
  order by s.title,s.id limit 100
 ) x;
 return jsonb_build_object('balanceCents',available,'expiresAt',g.gift_expires_at,'offerId',g.gift_service,'services',services);
end$$;

-- Use the shared slot and capacity functions. These holds never acquire a test flag.
create function naitea_live_payments_private.reserve_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text) returns jsonb language plpgsql security definer set search_path='' as $$
declare svc public.naitea_services%rowtype;uid uuid;slot record;fid uuid;aid uuid;pol jsonb;v_email text:=lower(btrim(p_email));begin
 select professional_id into uid from public.naitea_services where booking_link=p_link and status='active';
 if uid is null then return jsonb_build_object('code','UNAVAILABLE');end if;
 perform naitea_private.schedule_lock(uid);
 pol:=naitea_family_private.policy(uid);
 if pol is null then return jsonb_build_object('code','UNAVAILABLE');end if;
 if pol->>'version' is distinct from p_policy_version then return jsonb_build_object('code','POLICY_CHANGED');end if;
 if p_rule is null or p_start is null or p_request is null or p_modality is null or p_modality not in ('practice','home','video','phone') or v_email is null or length(v_email)>254 or v_email!~'^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$'
 or p_first is null or p_last is null or length(btrim(p_first)) not between 1 and 60 or length(btrim(p_last)) not between 1 and 59 or p_first~'[[:cntrl:]]' or p_last~'[[:cntrl:]]' or p_phone is null or p_phone!~'^[+][1-9][0-9]{7,14}$' or p_coparent is null or p_coparent not in ('yes','no','unsure') then return jsonb_build_object('code','INVALID');end if;
 if p_modality='home' and naitea_family_private.valid_visit_address(p_visit_address) is distinct from true or p_modality<>'home' and p_visit_address is not null then return jsonb_build_object('code','ADDRESS_REQUIRED');end if;
 select * into svc from public.naitea_services where booking_link=p_link and professional_id=uid and status='active';
 if not found then return jsonb_build_object('code','UNAVAILABLE');end if;
 if exists(select 1 from public.naitea_appointments where professional_id=uid and request_id=p_request) then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
 if svc.price_cents is distinct from p_price or svc.duration_minutes is distinct from p_duration then return jsonb_build_object('code','CHANGED');end if;
 if (select count(*) from public.naitea_appointments a join public.naitea_families f on f.id=a.family_id where a.professional_id=uid and f.email=v_email and a.booking_source='online' and a.created_at>now()-interval '1 day')>=5 then return jsonb_build_object('code','RATE_LIMIT');end if;
 if (p_start at time zone 'Europe/Paris')::date not between (now() at time zone 'Europe/Paris')::date and (now() at time zone 'Europe/Paris')::date+365 then return jsonb_build_object('code','UNAVAILABLE');end if;
 select * into slot from naitea_private.appointment_slots_for_owner(uid,svc.id,(p_start at time zone 'Europe/Paris')::date) a where a.rule_id=p_rule and a.starts_at=p_start and a.modality=p_modality;
 if not found then return jsonb_build_object('code','FULL');end if;
 insert into public.naitea_families(professional_id,email,first_name,last_name,phone) values(uid,v_email,btrim(p_first),btrim(p_last),p_phone) on conflict(professional_id,email) do nothing;
 select id into fid from public.naitea_families f where f.professional_id=uid and f.email=v_email;
 if fid is null then raise exception 'FAMILY_UNAVAILABLE';end if;
 insert into public.naitea_appointments(professional_id,family_id,service_id,request_id,rule_id,service_title,modality,location_label,location_details,starts_at,ends_at,busy_until,price_cents,booking_source,confirmation_email_status,balance_due_cents,coparent_present,is_test,family_visit_address,family_booking_terms,status,payment_status)
 values(uid,fid,svc.id,p_request,p_rule,svc.title,slot.modality,slot.location_label,slot.location_details,slot.starts_at,slot.ends_at,slot.busy_until,svc.price_cents,'online','pending',svc.price_cents,p_coparent,false,p_visit_address,pol||jsonb_build_object('accepted_at',now(),'unit_price_cents',svc.price_cents),'pending','pending') returning id into aid;
 return jsonb_build_object('code','HELD','id',aid,'instructions',svc.booking_instructions,'title',svc.title,'starts_at',slot.starts_at,'ends_at',slot.ends_at,'modality',slot.modality,'location_label',slot.location_label,'location_details',case when slot.modality='phone' then null else slot.location_details end,'price_cents',svc.price_cents,'visit_address',p_visit_address,'travel_fees',slot.modality='home' and coalesce(svc.modality_details->'home'->'fees'->'enabled'='true'::jsonb,false));
end $$;
create function naitea_live_payments_private.reserve_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare w public.naitea_workshops%rowtype;pol jsonb;r jsonb;bid uuid;begin
 select * into w from public.naitea_workshops where id=p_workshop_id and status='published' and starts_at>now() for update;
 if not found then return jsonb_build_object('code','UNAVAILABLE');end if;
 pol:=naitea_family_private.policy(w.professional_id);if pol is null then return jsonb_build_object('code','UNAVAILABLE');end if;
 if pol->>'version' is distinct from p_policy_version then return jsonb_build_object('code','POLICY_CHANGED');end if;
 if w.price_cents is distinct from p_price then return jsonb_build_object('code','CHANGED');end if;
 if p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>4096 or exists(select 1 from jsonb_object_keys(p_details) k where k not in ('first_name','last_name','phone','coparent','coparent_first_name','coparent_last_name','child','child_first_name','child_age','newsletter')) or p_details->'newsletter' is distinct from 'false'::jsonb then return jsonb_build_object('code','INVALID_REQUEST');end if;
 r:=naitea_private.begin_full_booking(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details);
 if r->>'code' is distinct from ('REQUEST_RECEIVED') then return r;end if;if r->>'send' is distinct from 'true' then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
 update public.naitea_bookings set is_test=false,balance_due_cents=w.price_cents*p_seats,family_booking_terms=pol||jsonb_build_object('accepted_at',now(),'unit_price_cents',w.price_cents)
 where workshop_id=w.id and request_key=p_request_key and status=('pending') returning id into bid;
 if bid is null then raise exception 'FAMILY_BOOKING_UNAVAILABLE';end if;
 return r||jsonb_build_object('id',bid,'code','HELD');
end $$;
create function naitea_live_payments_private.summary(order_key uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select (to_jsonb(o)-'billing'-'fingerprint')||jsonb_build_object('fulfilled',s.fulfilled_at is not null,
 'cancelled',s.cancelled_at is not null,'starts_at',s.starts_at,'seats',s.seats,
 'refundRequested',s.refund_requested_at is not null)
 from naitea_live_payments_private.orders o join naitea_live_payments_private.sales s using(id) where o.id=order_key
$$;

create function naitea_live_payments_private.prepare(k text,x jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ctx jsonb; uid uuid; oid uuid; req uuid; entity uuid; old_order naitea_live_payments_private.orders;fp text;
 svc public.naitea_services; w public.naitea_workshops; gift naitea_live_payments_private.sales;profile public.naitea_billing_profiles;
 cfg jsonb;gift_tax naitea_gift_checkout_private.billing_settings; doc jsonb; details jsonb; gift_offer uuid;
 dest text; label text; mode text; dep integer; price integer; total integer; due integer; use_gift integer:=0;
 starts timestamptz; qty integer:=1; result jsonb; legal jsonb; b jsonb; buyer text; bill jsonb;
begin
 if k is null or k not in ('appointment','workshop','gift') or jsonb_typeof(x) is distinct from 'object' or octet_length(x::text)>16384
  or x->'liveAck' is distinct from 'true'::jsonb or x ?| array['test','testAck','account','owner','professional_id','stripe_account']
  or not coalesce(x->>'returnHash' ~ '^[0-9a-f]{64}$',false) or not coalesce(x->>'email' ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$',false)
  or length(x->>'email')>254 or x->>'request' is null then return jsonb_build_object('code','INVALID');end if;
 req:=(x->>'request')::uuid; dest:=lower(x->>'email');fp:=encode(sha256(convert_to(x::text,'UTF8')),'hex');
 ctx:=naitea_live_payments_private.offer_context(k,case when k='gift' then x->>'slug' else x->>'offer' end);
 if ctx is null then return jsonb_build_object('code','NOT_OPEN');end if;
 uid:=(ctx->>'owner')::uuid;oid:=(ctx->>'offer')::uuid;
 if k='appointment' then
  perform naitea_private.schedule_lock(uid);
  select * into strict svc from public.naitea_services where id=oid and professional_id=uid and status='active' for share;
 elsif k='workshop' then
  perform pg_advisory_xact_lock(hashtextextended('booking-email:'||dest,0));
  select * into strict w from public.naitea_workshops where id=oid and professional_id=uid and status='published' for update;
 else
  perform pg_advisory_xact_lock(hashtextextended('live-gift:'||uid::text,0));
  perform 1 from naitea_gift_private.models where professional_id=uid for share;
 end if;
 select * into old_order from naitea_live_payments_private.orders where professional_id=uid and kind=k and request_id=req;
 if found then
  if old_order.fingerprint<>fp or old_order.return_hash<>x->>'returnHash' then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
  return jsonb_build_object('code','HELD','order',naitea_live_payments_private.summary(old_order.id));
 end if;
 if not naitea_live_payments_private.can_sell(uid,k,oid) then return jsonb_build_object('code','NOT_OPEN');end if;
 select * into strict profile from public.naitea_billing_profiles where professional_id=uid for share;
 if not naitea_invoice_private.valid_profile(profile.details,true) then raise exception 'INVALID_PROFILE';end if;
 if k='gift' then
  ctx:=naitea_live_payments_private.offer_context(k,oid::text);
  doc:=ctx->'document';cfg:=doc->'config';
  if doc is null or ctx->>'revision' is distinct from x->>'revision' or x->>'privacy' is distinct from 'gift-live-v1'
    or not (x ?& array['amount','offer','sender','recipient','message']) or length(btrim(x->>'sender')) not between 1 and 100
    or length(btrim(x->>'recipient')) not between 1 and 100 or length(x->>'message')>400
    or (x->>'sender')~'[[:cntrl:]]' or (x->>'recipient')~'[[:cntrl:]]'
    or jsonb_typeof(x->'amount') is distinct from 'number' then return jsonb_build_object('code','CHANGED');end if;
  total:=(x->>'amount')::integer;due:=total;buyer:=btrim(x->>'sender');gift_offer:=(x->>'offer')::uuid;
  if total not between 500 and 100000 or coalesce((cfg->>'months')::integer,0) not between 1 and 60 then return jsonb_build_object('code','INVALID');end if;
  if gift_offer is null then
   if coalesce(cfg->'custom','true')<>'true'::jsonb or total not between coalesce((cfg->>'min')::numeric,5)*100 and coalesce((cfg->>'max')::numeric,1000)*100 then return jsonb_build_object('code','CHANGED');end if;
   label:='Montant au choix';
  else
   select s.title into label from public.naitea_services s where s.id=gift_offer and s.professional_id=uid and s.status='active'
    and cfg->'offers'='true'::jsonb and s.price_cents=total and s.booking_link is not null and naitea_live_payments_private.can_sell(uid,'appointment',s.id)
    and exists(select 1 from jsonb_array_elements(doc->'offers') v where v->>'id'=s.id::text and (v->>'price')::numeric*100=total);
   if not found then return jsonb_build_object('code','CHANGED');end if;
  end if;
  if (select count(*) from naitea_live_payments_private.orders where professional_id=uid and recipient=dest and state='pending' and expires_at>now())>=5 then return jsonb_build_object('code','RATE_LIMIT');end if;
  select * into strict gift_tax from naitea_gift_checkout_private.billing_settings where professional_id=uid and enabled for share;
  details:=jsonb_build_object('sender',buyer,'recipient',btrim(x->>'recipient'),'message',x->>'message','months',(cfg->>'months')::integer);
  entity:=gen_random_uuid();
 else
  if x->>'privacy' is distinct from 'family-privacy-2026-12-06' or not (x ?& array['price','mode','deposit','policy','privacy','legal']) then return jsonb_build_object('code','INVALID');end if;
  if k='appointment' then
   mode:=svc.payment_mode;dep:=svc.deposit_cents;price:=svc.price_cents;label:=svc.title;starts:=(x->>'start')::timestamptz;
   buyer:=btrim(concat_ws(' ',x->>'first',x->>'last'));
  else
   qty:=(x->>'seats')::integer;
   if qty is null or qty not between 1 and 10 or x ? 'giftCode' then return jsonb_build_object('code','INVALID');end if;
   mode:=w.payment_mode;dep:=w.deposit_cents;price:=w.price_cents;label:=w.title;starts:=w.starts_at;
   buyer:=btrim(concat_ws(' ',x->'details'->>'first_name',x->'details'->>'last_name'));
  end if;
  total:=price*qty;
  if starts is null or starts<=now()+interval '40 minutes' or total not between 50 and 10000000 or price is distinct from (x->>'price')::integer
    or mode is distinct from x->>'mode' or dep is distinct from (x->>'deposit')::integer then return jsonb_build_object('code','CHANGED'); end if;
  if x ? 'giftCode' then
   if not coalesce(x->>'giftCode' ~ '^NTA-[A-F0-9]{32}$',false) or not coalesce(x->>'giftMethod' in ('online','onsite'),false) then return jsonb_build_object('code','INVALID');end if;
   select s.* into gift from naitea_live_payments_private.sales s join naitea_live_payments_private.orders o using(id)
    where s.gift_code=x->>'giftCode' and o.professional_id=uid and (s.gift_service is null or s.gift_service=oid) for update of o,s;
   use_gift:=coalesce(naitea_live_payments_private.balance(gift.id),0);
   if use_gift<1 then return jsonb_build_object('code','GIFT_UNAVAILABLE');end if;
   use_gift:=least(total,use_gift);
   if use_gift is distinct from (x->>'giftExpected')::integer then return jsonb_build_object('code','GIFT_CHANGED');end if;
   due:=case when x->>'giftMethod'='online' then total-use_gift else 0 end;
   if due between 1 and 49 then return jsonb_build_object('code','GIFT_SMALL_BALANCE');end if;
  else
   if mode not in ('online','choice','deposit') then return jsonb_build_object('code','CHANGED');end if;
   due:=case when mode='deposit' then dep*qty else total end;
   if due is null or due not between 50 and total then return jsonb_build_object('code','INVALID');end if;
  end if;
  legal:=x->'legal';
  if coalesce((select enabled from naitea_privacy_private.settings where singleton),false) then
   if jsonb_typeof(legal) is distinct from 'object' or not legal ?& array['p_contract_id','p_contract_hash','p_notice_id','p_notice_hash'] then return jsonb_build_object('code','LEGAL_REQUIRED');end if;
   perform naitea_privacy_private.family_documents((legal->>'p_contract_id')::uuid,legal->>'p_contract_hash',(legal->>'p_notice_id')::uuid,legal->>'p_notice_hash');
   perform naitea_privacy_private.require_contracts(uid);
  elsif legal is distinct from 'null'::jsonb then return jsonb_build_object('code','INVALID');end if;
 end if;
 b:=x->'billing';
 if not coalesce(naitea_gift_private.keys(b,array['street','postalCode','city','country','addressOpposed']),false)
  or b->>'country' is distinct from 'France' or jsonb_typeof(b->'addressOpposed') is distinct from 'boolean'
  or exists(select 1 from unnest(array['street','postalCode','city','country']) j where jsonb_typeof(b->j) is distinct from 'string' or length(b->>j)>200 or b->>j<>btrim(b->>j) or (b->>j)~'[[:cntrl:]]')
  or (case when b->'addressOpposed'='true'::jsonb then b->>'street'<>'' or b->>'postalCode'<>'' or b->>'city'<>'' else b->>'street'='' or b->>'city'='' or b->>'postalCode'!~'^[0-9]{5}$' end)
 then return jsonb_build_object('code','BILLING_INVALID');end if;
 bill:=jsonb_build_object('seller',profile.details,'sellerVersion',profile.version,'buyerAddress',b,'buyerName',buyer,
  'giftTaxMode',gift_tax.tax_mode,'giftTaxKnown',gift_tax.tax_known,'redeemedSingle',coalesce((select billing->>'giftTaxMode'='single' from naitea_live_payments_private.orders where id=gift.id),false));
 if k='appointment' then
  result:=naitea_live_payments_private.reserve_appointment(svc.booking_link,(x->>'rule')::uuid,starts,x->>'modality',req,dest,x->>'first',x->>'last',x->>'phone',price,(x->>'duration')::integer,x->>'coparent',nullif(x->'visitAddress','null'::jsonb),x->>'policy');
 elsif k='workshop' then
  result:=naitea_live_payments_private.reserve_workshop(oid,dest,qty,req,x->>'returnHash',x->'details',x->>'policy',price);
 end if;
 if k<>'gift' then
  if result->>'code' is distinct from 'HELD' then return result;end if;
  entity:=(result->>'id')::uuid;
  if k='appointment' then
   update public.naitea_appointments set privacy_notice_version=x->>'privacy',privacy_acknowledged_at=now() where id=entity;
  else
   update public.naitea_bookings set expires_at='infinity',confirmation_hash=null,payment_status='pending',privacy_notice_version=x->>'privacy',privacy_acknowledged_at=now() where id=entity;
  end if;
  if jsonb_typeof(legal)='object' then
   insert into naitea_privacy_private.booking_acceptances(professional_id,entity_kind,entity_id,document_id,content_hash,acknowledgement)
    values(uid,k,entity,(legal->>'p_contract_id')::uuid,legal->>'p_contract_hash','contract_accepted'),(uid,k,entity,(legal->>'p_notice_id')::uuid,legal->>'p_notice_hash','notice_read');
  end if;
 end if;
 insert into naitea_live_payments_private.orders(id,professional_id,stripe_account,kind,offer_id,request_id,fingerprint,return_hash,recipient,title,total_cents,amount_cents,gift_cents,billing)
 values(entity,uid,ctx->>'account',k,oid,req,fp,x->>'returnHash',dest,label,total,due,use_gift,bill);
 insert into naitea_live_payments_private.sales(id,starts_at,seats,gift_source,gift_service,gift_model,gift_details,recovery_at)
 values(entity,starts,qty,gift.id,gift_offer,doc,details,now()+interval '2 minutes');
 if due=0 then update naitea_live_payments_private.orders set state='paid',paid_at=clock_timestamp(),revision=revision+1 where id=entity;end if;
 return jsonb_build_object('code','HELD','order',naitea_live_payments_private.summary(entity));
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then return jsonb_build_object('code','INVALID');
end$$;

-- Keep the existing rules for other rows. A booking tied to a live order
-- can only be confirmed or cancelled from the already-committed payment state.
create function naitea_live_payments_private.protect_booking(k text,b jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare o naitea_live_payments_private.orders;s naitea_live_payments_private.sales;
begin
 select * into s from naitea_live_payments_private.sales where id=(b->>'id')::uuid;
 if not found then return false;end if;
 select * into strict o from naitea_live_payments_private.orders where id=s.id;
 if o.kind<>k or (b->>'is_test')::boolean is distinct from false
  or (k='appointment' and ((b->>'professional_id')::uuid<>o.professional_id or (b->>'service_id')::uuid<>o.offer_id or (b->>'price_cents')::integer<>o.total_cents))
  or (k='workshop' and ((b->>'workshop_id')::uuid<>o.offer_id or (b->>'seats')::integer<>s.seats))
  or (s.cancelled_at is not null and (b->>'status'<>'cancelled' or (b->>'amount_paid_cents')::integer<>0 or (b->>'balance_due_cents')::integer<>0))
  or (s.cancelled_at is null and s.fulfilled_at is null and (b->>'status'<>'pending' or b->>'payment_status'<>'pending'))
  or (s.cancelled_at is null and s.fulfilled_at is not null and
     (b->>'status'='cancelled' or b->>'payment_status'<>'paid' or o.state<>'paid'
     or (b->>'amount_paid_cents')::integer<>o.amount_cents+o.gift_cents
     or (b->>'balance_due_cents')::integer<>o.total_cents-o.gift_cents-o.amount_cents
     or (k='appointment' and (b->>'gift_paid_cents')::integer<>o.gift_cents)))
 then raise exception 'LIVE_PAYMENT_LOCKED' using errcode='23514';end if;
 return true;
end$$;
do $$declare n text; src text; k text;begin
 foreach n in array array['guard_appointment_test_payment','guard_test_payment_booking'] loop
  select pg_get_functiondef(p.oid) into strict src from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='naitea_private' and p.proname=n and p.pronargs=0;
  k:=case when n='guard_appointment_test_payment' then 'appointment' else 'workshop' end;
  src:=regexp_replace(src,'\mbegin\M','begin if naitea_live_payments_private.protect_booking('||quote_literal(k)||',to_jsonb(new)) then return new; end if;','i');
  if position('naitea_live_payments_private.protect_booking' in src)=0 then raise exception 'GUARD_NOT_FOUND';end if;
  execute src;
 end loop;
end$$;

create function naitea_live_payments_private.lock_workshop() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.status,new.starts_at,new.professional_id,new.payment_mode,new.deposit_cents,new.price_cents,new.pricing_unit)
  is distinct from (old.status,old.starts_at,old.professional_id,old.payment_mode,old.deposit_cents,old.price_cents,old.pricing_unit)
 and exists(select 1 from naitea_live_payments_private.orders o join naitea_live_payments_private.sales s using(id) where o.offer_id=old.id and o.kind='workshop' and s.cancelled_at is null)
 then raise exception 'LIVE_WORKSHOP_LOCKED';end if;
 return new;
end$$;
create trigger naitea_live_workshop before update on public.naitea_workshops for each row execute function naitea_live_payments_private.lock_workshop();

create function naitea_live_payments_private.issue(o naitea_live_payments_private.orders,ev text) returns void language plpgsql security definer set search_path='' as $$
declare p naitea_live_payments_private.preferences;yr text;seq integer;orig text;stamp timestamptz;
begin
 if exists(select 1 from naitea_live_payments_private.documents where order_id=o.id and event=ev) then return;end if;
 select * into strict p from naitea_live_payments_private.preferences where professional_id=o.professional_id for update;
 stamp:=clock_timestamp(); yr:=to_char(stamp at time zone 'Europe/Paris','YYYY');seq:=p.next_sequence;
 if p.reset_annually and p.numbering_locked and not exists(
   select 1 from naitea_live_payments_private.documents where professional_id=o.professional_id and to_char(issued_at at time zone 'Europe/Paris','YYYY')=yr
 ) then seq:=1;end if;
 if ev='cancelled' then select number into strict orig from naitea_live_payments_private.documents where order_id=o.id and event='confirmed';end if;
 insert into naitea_live_payments_private.documents(order_id,professional_id,event,number,original_number,issued_at)
 values(o.id,o.professional_id,ev,p.invoice_prefix||'-'||case when p.reset_annually then yr||'-' else '' end||lpad(seq::text,6,'0'),orig,stamp);
 update naitea_live_payments_private.preferences set numbering_locked=true,next_sequence=seq+1,version=gen_random_uuid(),updated_at=stamp where professional_id=o.professional_id;
end$$;

create function naitea_live_payments_private.fulfill() returns trigger language plpgsql security definer set search_path='' as $$
declare s naitea_live_payments_private.sales; ev text; paid boolean; refund boolean; notice text;
begin
 select * into s from naitea_live_payments_private.sales where id=new.id for update;
 if not found or s.cancelled_at is not null or new.review_required or new.refund_pending or new.state='processing' then return new;end if;
 refund:=new.state='paid' and new.amount_cents>0 and new.refunded_cents=new.amount_cents;
 paid:=new.state='paid' and not refund;
 if new.state='pending' or (paid and s.fulfilled_at is not null) then return new;end if;
 if refund and new.kind='gift' and exists(select 1 from naitea_live_payments_private.sales where gift_source=new.id and cancelled_at is null) then
  update naitea_live_payments_private.orders set review_required=true where id=new.id;return new;
 end if;
 if paid then
  update naitea_live_payments_private.sales set fulfilled_at=clock_timestamp(),
   gift_code=case when new.kind='gift' then 'NTA-'||upper(replace(gen_random_uuid()::text,'-','')) end,
   gift_expires_at=case when new.kind='gift' then new.paid_at+make_interval(months=>(s.gift_details->>'months')::integer) end
   where id=new.id;
  ev:='confirmed';
 else
  update naitea_live_payments_private.sales set cancelled_at=clock_timestamp() where id=new.id;
  ev:='cancelled';
 end if;
 if paid or refund then
  -- Out-of-order delivery of a full refund still gets an original and an avoir.
  perform naitea_live_payments_private.issue(new,'confirmed');
  if refund then perform naitea_live_payments_private.issue(new,'cancelled');end if;
 end if;
 if new.kind='gift' then
  if refund then update naitea_live_payments_private.gift_mail set state='skipped' where order_id=new.id and event='confirmed' and state='waiting';end if;
  if paid or refund then insert into naitea_live_payments_private.gift_mail(order_id,event) values(new.id,ev) on conflict do nothing;end if;
  return new;
 end if;
 notice:=case when refund then 'Paiement remboursé' else 'Paiement non finalisé' end;
 if new.kind='appointment' then
  update public.naitea_appointments set status=case when paid then 'confirmed' else 'cancelled' end,
   payment_status=new.state,amount_paid_cents=case when paid then new.amount_cents+new.gift_cents else 0 end,
   gift_paid_cents=case when paid then new.gift_cents else 0 end,
   balance_due_cents=case when paid then new.total_cents-new.gift_cents-new.amount_cents else 0 end,
   cancellation_reason=case when not paid then notice end
  where id=new.id and professional_id=new.professional_id and not is_test and status in('pending','confirmed');
 else
  update public.naitea_bookings set status=case when paid then 'confirmed' else 'cancelled' end,
   payment_status=new.state,amount_paid_cents=case when paid then new.amount_cents else 0 end,
   balance_due_cents=case when paid then new.total_cents-new.amount_cents else 0 end,
   confirmed_at=case when paid then now() else confirmed_at end, confirmation_mode=case when paid then 'instant' else confirmation_mode end,
   expires_at=case when not paid then now() end,cancellation_reason=case when not paid then notice end
  where id=new.id and workshop_id=new.offer_id and not is_test and status in('pending','confirmed');
 end if;
 if not found then raise exception 'LIVE_HOLD_MISSING';end if;
 update naitea_family_private.mail_jobs set
  state=case when paid or refund then state else 'skipped' end,
  model=model||jsonb_build_object('live_order',new.id)
  where entity_id=new.id and professional_id=new.professional_id and event_kind=ev and state='pending';
 return new;
end$$;
create trigger live_fulfillment after update of state,refunded_cents,refund_pending on naitea_live_payments_private.orders for each row execute function naitea_live_payments_private.fulfill();

-- No API key, account id, return hash or family details in the professional list.
create function naitea_live_payments_private.recent(uid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(row order by ts desc),'[]') from (
  select o.created_at ts,jsonb_build_object('id',o.id,'createdAt',o.created_at,'kind',o.kind,'title',o.title,'state',o.state,
   'amount',o.amount_cents,'gift',o.gift_cents,'total',o.total_cents,'refunded',o.refunded_cents,
   'review',o.review_required,'refundPending',o.refund_pending or (s.refund_requested_at is not null and s.cancelled_at is null),
   'cancelled',s.cancelled_at is not null,'fulfilled',s.fulfilled_at is not null,
   'canRefund',s.fulfilled_at is not null and s.cancelled_at is null and not o.review_required and o.refunded_cents=0
     and not o.refund_pending and (o.kind<>'gift' or not exists(select 1 from naitea_live_payments_private.sales where gift_source=o.id and cancelled_at is null)),
   'documents',coalesce((select jsonb_agg(jsonb_build_object('event',event,'number',number) order by issued_at) from naitea_live_payments_private.documents where order_id=o.id),'[]')) row
  from naitea_live_payments_private.orders o join naitea_live_payments_private.sales s using(id) where o.professional_id=uid order by o.created_at desc limit 100
 ) q
$$;
alter function naitea_live_payments_private.workspace() rename to workspace_before_live_sales;
create function naitea_live_payments_private.workspace() returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare m jsonb;
begin
 m:=naitea_live_payments_private.workspace_before_live_sales();
 return m||jsonb_build_object('mayPublish',naitea_live_payments_private.merchant_ready(naitea_access_private.actor()),'sales',naitea_live_payments_private.recent(naitea_access_private.actor()));
end$$;
-- Existing SQL wrappers may be bound to the old oid.
create or replace function public.naitea_live_payment_workspace() returns jsonb language sql volatile security invoker set search_path='' as $$select naitea_live_payments_private.workspace()$$;
revoke all on function naitea_live_payments_private.workspace_before_live_sales(),naitea_live_payments_private.workspace() from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.workspace() to authenticated;

create function naitea_live_payments_private.checkout(act text,x jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare o naitea_live_payments_private.orders;s naitea_live_payments_private.sales; mail naitea_live_payments_private.gift_mail; d naitea_live_payments_private.documents; key_id uuid; ev text; content bytea;
begin
 if x is null or jsonb_typeof(x)<>'object' or octet_length(x::text)>1600000 then raise exception 'INVALID_REQUEST';end if;
 case act
 when 'context' then return naitea_live_payments_private.offer_context(x->>'kind',x->>'link');
 when 'prepare' then return naitea_live_payments_private.prepare(x->>'kind',x->'input');
 when 'gift' then return naitea_live_payments_private.redeem_context(x->>'code',x->>'link');
 when 'lookup' then
  select * into o from naitea_live_payments_private.orders where return_hash=x->>'hash';
  if not found or o.kind<>x->>'kind' then return null;end if;
  select * into strict s from naitea_live_payments_private.sales where id=o.id;
  return naitea_live_payments_private.summary(o.id)||case when o.kind='gift' then jsonb_build_object(
   'document',s.gift_model,'details',s.gift_details,'service',s.gift_service,'code',s.gift_code,'validUntil',s.gift_expires_at,'balance',naitea_live_payments_private.balance(o.id),
   'mail',(select state from naitea_live_payments_private.gift_mail where order_id=o.id order by created_at desc limit 1)) else '{}'::jsonb end;
 when 'recover' then
  select s1.id into key_id from naitea_live_payments_private.sales s1 join naitea_live_payments_private.orders o1 on o1.id=s1.id
   where o1.state='pending' and s1.recovery_at<=now() and s1.recovery_count<12 and o1.session_id is null
   order by s1.recovery_at limit 1 for update of s1 skip locked;
  if not found then return null;end if;
  update naitea_live_payments_private.sales set recovery_at=now()+interval '5 minutes',recovery_count=recovery_count+1 where id=key_id;
  return naitea_live_payments_private.summary(key_id);
 when 'bind' then
  select * into strict o from naitea_live_payments_private.orders where id=(x->>'id')::uuid and stripe_account=x->>'account' for update;
  if o.session_id is null and o.state='pending' and o.amount_cents>0 and o.amount_cents=(x->>'amount')::integer and x->>'session' is not null then
   update naitea_live_payments_private.orders set session_id=x->>'session',updated_at=clock_timestamp() where id=o.id;
  elsif o.session_id is distinct from x->>'session' then raise exception 'MISMATCH'; end if;
  return naitea_live_payments_private.summary(o.id);
 when 'uncreated' then
  select * into strict o from naitea_live_payments_private.orders where id=(x->>'id')::uuid and stripe_account=x->>'account';
  if o.kind='appointment' then perform naitea_private.schedule_lock(o.professional_id);
  elsif o.kind='workshop' then perform 1 from public.naitea_workshops where id=o.offer_id for update;end if;
  update naitea_live_payments_private.orders set state='failed',revision=revision+1 where id=o.id and session_id is null and state='pending' and expires_at<now()-interval '1 minute';
  return naitea_live_payments_private.summary(o.id);
 when 'refund' then
  select * into o from naitea_live_payments_private.orders where id=(x->>'id')::uuid and professional_id=(x->>'owner')::uuid;
  if not found or not naitea_live_payments_private.member(o.professional_id) then return null;end if;
  if o.kind='appointment' then perform naitea_private.schedule_lock(o.professional_id);
  elsif o.kind='workshop' then perform 1 from public.naitea_workshops where id=o.offer_id for update;end if;
  select * into strict o from naitea_live_payments_private.orders where id=(x->>'id')::uuid for update;
  select * into strict s from naitea_live_payments_private.sales where id=o.id for update;
  if o.state<>'paid' or o.refunded_cents>0 or o.review_required or o.refund_pending or s.fulfilled_at is null or s.cancelled_at is not null
   or o.amount_cents is distinct from (x->>'amount')::integer or s.refund_requested_at<now()-interval '23 hours'
   or exists(select 1 from naitea_live_payments_private.sales where gift_source=o.id and cancelled_at is null)
   then return null;end if;
  update naitea_live_payments_private.sales set refund_requested_at=coalesce(refund_requested_at,now()) where id=o.id;
  if o.amount_cents=0 then
   update naitea_live_payments_private.sales set cancelled_at=now() where id=o.id;
   perform naitea_live_payments_private.issue(o,'cancelled');
   update public.naitea_appointments set status='cancelled',amount_paid_cents=0,gift_paid_cents=0,balance_due_cents=0,
    cancellation_reason='Bon cadeau recrédité' where id=o.id and professional_id=o.professional_id and status='confirmed';
   if not found then raise exception 'GIFT_NOT_CANCELLED';end if;
   update naitea_family_private.mail_jobs set model=model||jsonb_build_object('live_order',o.id) where entity_id=o.id and event_kind='cancelled' and state='pending';
  end if;
  return naitea_live_payments_private.summary(o.id);
 when 'mail' then
  update naitea_live_payments_private.gift_mail set state='uncertain' where state='sending' and claimed_at<now()-interval '15 minutes';
  select * into mail from naitea_live_payments_private.gift_mail where state='waiting' order by created_at limit 1 for update skip locked;
  if not found then return null;end if;
  update naitea_live_payments_private.gift_mail set state='sending',claimed_at=now() where id=mail.id;
  select * into strict s from naitea_live_payments_private.sales where id=mail.order_id;
  return naitea_live_payments_private.summary(s.id)||jsonb_build_object('mail_id',mail.id,'event',mail.event,'code',s.gift_code,
    'details',s.gift_details,'validUntil',s.gift_expires_at);
 when 'sent' then
  update naitea_live_payments_private.gift_mail set state=x->>'state' where id=(x->>'mail')::uuid and state='sending' and x->>'state' in ('accepted','failed','uncertain');
  return jsonb_build_object('recorded',found);
 when 'document' then
  key_id:=(x->>'id')::uuid; ev:=x->>'event';
  select * into o from naitea_live_payments_private.orders where id=key_id and professional_id=(x->>'owner')::uuid;
  if not found then return null;end if;
  select * into d from naitea_live_payments_private.documents where order_id=key_id and event=ev;
  if not found then return null;end if;
  if x ? 'pdf' and d.pdf is null then
   content:=decode(x->>'pdf','base64');
   if substring(content,1,5)<>convert_to('%PDF-','UTF8') then raise exception 'INVALID_PDF';end if;
   update naitea_live_payments_private.documents set pdf=content,checksum=encode(sha256(content),'hex') where id=d.id and pdf is null;
   select * into strict d from naitea_live_payments_private.documents where order_id=key_id and event=ev;
  end if;
  select * into strict s from naitea_live_payments_private.sales where id=key_id;
  return naitea_live_payments_private.summary(o.id)||jsonb_build_object('number',d.number,'original',d.original_number,'issued',d.issued_at,'event',d.event,
    'billing',o.billing,'details',s.gift_details,'validUntil',s.gift_expires_at,'pdf',replace(encode(d.pdf,'base64'),chr(10),''),'sha256',d.checksum);
 else raise exception 'INVALID_REQUEST';
 end case;
end$$;
create function public.naitea_live_checkout(p_action text,p_input jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$
 select naitea_live_payments_private.checkout($1,$2)
$$;
do $$declare fn regprocedure;begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='naitea_live_payments_private'::regnamespace
 and proname in ('can_sell','offer_context','balance','redeem_context','reserve_appointment','reserve_workshop','summary','prepare',
  'protect_booking','lock_workshop','issue','fulfill','recent','checkout')
 loop execute format('revoke all on function %s from public,anon,authenticated,service_role',fn);end loop;
end$$;
revoke all on function public.naitea_live_checkout(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.checkout(text,jsonb),public.naitea_live_checkout(text,jsonb) to service_role;

-- A payment's live document always replaces any pilot invoice automation.
do $$declare definition text; needle text; begin
 select pg_get_functiondef('naitea_invoice_private.claim_delivery(text)'::regprocedure) into strict definition;
 foreach needle in array array['a','b'] loop
  if position('and '||needle||'.status=''confirmed''' in definition)=0 then raise exception 'INVOICE_OUTBOX_CHANGED';end if;
  definition:=replace(definition,'and '||needle||'.status=''confirmed''','and '||needle||'.status=''confirmed'' and not exists(select 1 from naitea_live_payments_private.sales x where x.id='||needle||'.id)');
 end loop;
 execute definition;
end$$;

-- Show the mode alongside a professional's own bookings, under existing RLS.
grant select(is_test) on public.naitea_bookings to authenticated;
do $$declare definition text;needle text:='''gift_paid_cents'',r.gift_paid_cents';begin
 select pg_get_functiondef('public.naitea_my_agenda(date,integer)'::regprocedure) into definition;
 if position(needle in definition)=0 then raise exception 'Agenda projection not found';end if;
 execute replace(definition,needle,needle||',''is_test'',r.is_test');
end$$;

-- Publication and accepting money are separate. An active professional can
-- publish a priced offer, then explicitly select it in payment preferences.
create function naitea_live_payments_private.may_publish(uid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select uid=naitea_access_private.actor() and naitea_live_payments_private.merchant_ready(uid)
$$;
revoke all on function naitea_live_payments_private.may_publish(uuid),naitea_live_payments_private.merchant_ready(uuid) from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.may_publish(uuid) to authenticated,service_role;
do $$declare r record;definition text;needle text:='not exists(select 1 from public.naitea_stripe_test_accounts a where a.professional_id=new.professional_id)';begin
 for r in select conname,conrelid,pg_get_expr(conbin,conrelid) as expression from pg_constraint where contype='c' and
    ((conrelid='public.naitea_services'::regclass and conname like 'naitea_service_payment_pilot_scope%') or
     (conrelid='public.naitea_workshops'::regclass and conname like 'naitea_workshop_test_publication_scope%')) loop
  execute format('alter table %s drop constraint %I',r.conrelid::regclass,r.conname);
  execute format('alter table %s add constraint %I check ((%s) or coalesce(naitea_live_payments_private.may_publish(professional_id),false))',r.conrelid::regclass,r.conname,r.expression);
 end loop;
 select pg_get_functiondef('naitea_private.guard_test_payment_workshop()'::regprocedure) into strict definition;
 if position(needle in definition)=0 then raise exception 'WORKSHOP_PUBLICATION_CHANGED';end if;
 execute replace(definition,needle,'('||needle||' and not naitea_live_payments_private.merchant_ready(new.professional_id))');
end$$;

create or replace function naitea_family_private.links(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid;pol jsonb;s jsonb;w jsonb;paid boolean;begin
 select id into uid from public.naitea_profiles where workshop_catalog_slug=p_slug and public_details_enabled;
 pol:=naitea_family_private.policy(uid);if pol is null then return null;end if;paid:=coalesce(naitea_family_checkout_private.allowed(uid),false);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',case when booking_slug is not null then '/'||booking_slug else '/accompagnement/'||booking_link::text end,'test_payment',payment_mode not in('onsite','free'))||case when naitea_live_payments_private.can_sell(uid,'appointment',id) then '{"live_payment":true}'::jsonb else '{}'::jsonb end),'[]') into s
 from public.naitea_services where professional_id=uid and status='active' and booking_link is not null and (payment_mode in('onsite','free') or paid or naitea_live_payments_private.can_sell(uid,'appointment',id));
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path','/atelier/'||public_slug||'/reserver','test_payment',payment_mode not in('onsite','free'))||case when naitea_live_payments_private.can_sell(uid,'workshop',id) then '{"live_payment":true}'::jsonb else '{}'::jsonb end),'[]') into w
 from public.naitea_workshops where professional_id=uid and status='published' and starts_at>now() and public_slug is not null and (payment_mode in('onsite','free') or paid or naitea_live_payments_private.can_sell(uid,'workshop',id));
 return jsonb_build_object('policy',pol,'services',s,'workshops',w);
end$$;

notify pgrst,'reload schema';
commit;
