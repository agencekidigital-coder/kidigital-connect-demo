-- Stripe test payments in the normal family booking flow. Disabled until deployed.
begin;
create schema naitea_family_checkout_private;
revoke all on schema naitea_family_checkout_private from public,anon,authenticated,service_role;
grant usage on schema naitea_family_checkout_private to authenticated,service_role;
create table naitea_family_checkout_private.settings(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into naitea_family_checkout_private.settings values(true,false);
create table naitea_family_checkout_private.checkouts(
 id uuid primary key,professional_id uuid not null references public.naitea_profiles(id),kind text not null check(kind in('appointment','workshop')),
 source_id uuid not null,request_id uuid not null,request_fingerprint text not null check(request_fingerprint ~ '^[a-f0-9]{64}$'),
 return_hash text unique not null check(return_hash ~ '^[a-f0-9]{64}$'),path text not null,title text not null,starts_at timestamptz not null,
 recipient text not null,total_cents integer not null check(total_cents between 50 and 10000000),
 amount_cents integer not null check(amount_cents between 50 and total_cents),seats integer not null check(seats between 1 and 10),payment_mode text not null check(payment_mode in('online','choice','deposit')),
 stripe_account text not null check(stripe_account ~ '^acct_[A-Za-z0-9]+$'),session_id text unique check(session_id ~ '^cs_test_[A-Za-z0-9_]+$'),payment_intent text,
 state text not null default 'pending' check(state in('pending','paid','expired','failed')),
 expires_at timestamptz not null default date_trunc('second',now()+interval '35 minutes'),creation_attempts integer not null default 0 check(creation_attempts between 0 and 20),
 refund_id text unique,refund_status text check(refund_status in('pending','succeeded','failed','canceled')),
 mail_id uuid not null default gen_random_uuid(),mail_state text not null default 'waiting' check(mail_state in('waiting','sending','accepted','uncertain','failed')),mail_diagnostic jsonb,
 cancellation_mail_id uuid not null default gen_random_uuid(),cancellation_mail_state text not null default 'waiting' check(cancellation_mail_state in('waiting','sending','accepted','uncertain','failed')),cancellation_mail_diagnostic jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(professional_id,kind,request_id)
);
create index naitea_family_checkout_owner_created on naitea_family_checkout_private.checkouts(professional_id,created_at desc);
create index naitea_family_checkout_pending on naitea_family_checkout_private.checkouts(created_at) where state='pending';
alter table naitea_family_checkout_private.settings enable row level security;
alter table naitea_family_checkout_private.checkouts enable row level security;
revoke all on all tables in schema naitea_family_checkout_private from public,anon,authenticated,service_role;
create function naitea_family_checkout_private.allowed(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from naitea_family_checkout_private.settings where singleton),false)
 and naitea_payment_test_private.allowed(p_owner)
 and exists(select 1 from public.naitea_stripe_test_accounts where professional_id=p_owner)
$$;
create function naitea_family_checkout_private.reserve_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text,p_checkout boolean) returns jsonb language plpgsql security definer set search_path='' as $$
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
 if p_checkout and svc.payment_mode not in ('online','choice','deposit') or not p_checkout and svc.payment_mode not in ('onsite','free','choice') then return jsonb_build_object('code','PAYMENT_REQUIRED');end if;
 if svc.price_cents is distinct from p_price or svc.duration_minutes is distinct from p_duration then return jsonb_build_object('code','CHANGED');end if;
 if (select count(*) from public.naitea_appointments a join public.naitea_families f on f.id=a.family_id where a.professional_id=uid and f.email=v_email and a.booking_source='online' and a.created_at>now()-interval '1 day')>=5 then return jsonb_build_object('code','RATE_LIMIT');end if;
 if (p_start at time zone 'Europe/Paris')::date not between (now() at time zone 'Europe/Paris')::date and (now() at time zone 'Europe/Paris')::date+365 then return jsonb_build_object('code','UNAVAILABLE');end if;
 select * into slot from naitea_private.appointment_slots_for_owner(uid,svc.id,(p_start at time zone 'Europe/Paris')::date) a where a.rule_id=p_rule and a.starts_at=p_start and a.modality=p_modality;
 if not found then return jsonb_build_object('code','FULL');end if;
 insert into public.naitea_families(professional_id,email,first_name,last_name,phone) values(uid,v_email,btrim(p_first),btrim(p_last),p_phone) on conflict(professional_id,email) do nothing;
 select id into fid from public.naitea_families f where f.professional_id=uid and f.email=v_email;
 if fid is null then raise exception 'FAMILY_UNAVAILABLE';end if;
 insert into public.naitea_appointments(professional_id,family_id,service_id,request_id,rule_id,service_title,modality,location_label,location_details,starts_at,ends_at,busy_until,price_cents,booking_source,confirmation_email_status,balance_due_cents,coparent_present,is_test,family_visit_address,family_booking_terms,status,payment_status)
 values(uid,fid,svc.id,p_request,p_rule,svc.title,slot.modality,slot.location_label,slot.location_details,slot.starts_at,slot.ends_at,slot.busy_until,svc.price_cents,'online','pending',svc.price_cents,p_coparent,p_checkout,p_visit_address,pol||jsonb_build_object('accepted_at',now(),'unit_price_cents',svc.price_cents),case when p_checkout then 'pending' else 'confirmed' end,case when p_checkout then 'pending' else 'not_applicable' end) returning id into aid;
 return jsonb_build_object('code',case when p_checkout then 'HELD' else 'CONFIRMED' end,'id',aid,'instructions',svc.booking_instructions,'title',svc.title,'starts_at',slot.starts_at,'ends_at',slot.ends_at,'modality',slot.modality,'location_label',slot.location_label,'location_details',case when slot.modality='phone' then null else slot.location_details end,'price_cents',svc.price_cents,'visit_address',p_visit_address,'travel_fees',slot.modality='home' and coalesce(svc.modality_details->'home'->'fees'->'enabled'='true'::jsonb,false));
end $$;
create or replace function naitea_family_private.book_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text) returns jsonb language sql security definer set search_path='' as $$
select naitea_family_checkout_private.reserve_appointment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,false)
$$;
create function naitea_family_checkout_private.reserve_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer,p_checkout boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare w public.naitea_workshops%rowtype;pol jsonb;r jsonb;bid uuid;begin
 select * into w from public.naitea_workshops where id=p_workshop_id and status='published' and starts_at>now() for update;
 if not found then return jsonb_build_object('code','UNAVAILABLE');end if;
 pol:=naitea_family_private.policy(w.professional_id);if pol is null then return jsonb_build_object('code','UNAVAILABLE');end if;
 if pol->>'version' is distinct from p_policy_version then return jsonb_build_object('code','POLICY_CHANGED');end if;
 if p_checkout and w.payment_mode not in ('online','choice','deposit') or not p_checkout and w.payment_mode not in ('onsite','free','choice') then return jsonb_build_object('code','PAYMENT_REQUIRED');end if;
 if w.price_cents is distinct from p_price then return jsonb_build_object('code','CHANGED');end if;
 if p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>4096 or exists(select 1 from jsonb_object_keys(p_details) k where k not in ('first_name','last_name','phone','coparent','coparent_first_name','coparent_last_name','child','child_first_name','child_age','newsletter')) or p_details->'newsletter' is distinct from 'false'::jsonb then return jsonb_build_object('code','INVALID_REQUEST');end if;
 if p_checkout then r:=naitea_private.begin_full_booking(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details);else r:=naitea_private.instant_full_booking(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details);end if;
 if r->>'code' is distinct from (case when p_checkout then 'REQUEST_RECEIVED' else 'CONFIRMED' end) then return r;end if;if p_checkout and r->>'send' is distinct from 'true' then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
 update public.naitea_bookings set is_test=p_checkout,balance_due_cents=w.price_cents*p_seats,family_booking_terms=pol||jsonb_build_object('accepted_at',now(),'unit_price_cents',w.price_cents)
 where workshop_id=w.id and request_key=p_request_key and status=(case when p_checkout then 'pending' else 'confirmed' end) returning id into bid;
 if bid is null then raise exception 'FAMILY_BOOKING_UNAVAILABLE';end if;
 return r||jsonb_build_object('id',bid,'code',case when p_checkout then 'HELD' else 'CONFIRMED' end);
end $$;
create or replace function naitea_family_private.book_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer) returns jsonb language sql security definer set search_path='' as $$
select naitea_family_checkout_private.reserve_workshop($1,$2,$3,$4,$5,$6,$7,$8,false)
$$;

create function naitea_family_checkout_private.context(p_kind text,p_link text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid;offer uuid;acct text;recipient text;begin
 if p_kind='appointment' then select professional_id,id into uid,offer from public.naitea_services where status='active' and (booking_link::text=p_link or booking_slug=p_link);
 elsif p_kind='workshop' then select professional_id,id into uid,offer from public.naitea_workshops where status='published' and starts_at>now() and (id::text=p_link or public_slug=p_link);
 else return null;end if;
 if not coalesce(naitea_family_checkout_private.allowed(uid),false) or naitea_family_private.policy(uid) is null then return null;end if;
 select stripe_account_id into acct from public.naitea_stripe_test_accounts where professional_id=uid;
 select lower(email) into recipient from auth.users where id=uid and email_confirmed_at is not null;
 if recipient is null then return null;end if;
 return jsonb_build_object('owner',uid,'offer',offer,'account',acct,'recipient',recipient);
end$$;

create function naitea_family_checkout_private.prepare(p_kind text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;offer uuid;req uuid;entity uuid;recipient text;acct text;pol jsonb;result jsonb;fp text;r naitea_family_checkout_private.checkouts;svc public.naitea_services;w public.naitea_workshops;amount integer;total integer;qty integer:=1;mode text;deposit integer;price integer;expiry timestamptz;title text;starts timestamptz;path text;legal jsonb;begin
 if p_kind not in('appointment','workshop') or p_kind is null or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>16384 then return jsonb_build_object('code','INVALID');end if;
 if not p_input ?& array['offer','request','returnHash','email','price','mode','deposit','policy','privacy','testAck','legal'] or p_input->'testAck' is distinct from 'true'::jsonb or p_input->>'privacy' is distinct from 'family-privacy-2026-12-06' or not coalesce(p_input->>'returnHash' ~ '^[a-f0-9]{64}$',false) or jsonb_typeof(p_input->'price') is distinct from 'number' or (p_input->>'price')::numeric<>trunc((p_input->>'price')::numeric) then return jsonb_build_object('code','INVALID');end if;
 if p_kind='appointment' and ((p_input-array['offer','request','returnHash','email','price','mode','deposit','policy','privacy','testAck','legal','rule','start','modality','duration','first','last','phone','coparent','visitAddress'])<>'{}'::jsonb or not p_input ?& array['rule','start','modality','duration','first','last','phone','coparent','visitAddress']) or p_kind='workshop' and ((p_input-array['offer','request','returnHash','email','price','mode','deposit','policy','privacy','testAck','legal','seats','details'])<>'{}'::jsonb or not p_input ?& array['seats','details']) then return jsonb_build_object('code','INVALID');end if;
 offer:=(p_input->>'offer')::uuid;req:=(p_input->>'request')::uuid;recipient:=lower(btrim(p_input->>'email'));price:=(p_input->>'price')::integer;
 fp:=encode(sha256(convert_to(p_input::text,'UTF8')),'hex');
 if p_kind='appointment' then
  select professional_id into uid from public.naitea_services where booking_link=offer and status='active';
  if uid is null then return jsonb_build_object('code','UNAVAILABLE');end if;
  perform naitea_private.schedule_lock(uid);
  select * into svc from public.naitea_services where booking_link=offer and professional_id=uid and status='active';
  mode:=svc.payment_mode;deposit:=svc.deposit_cents;total:=svc.price_cents;title:=svc.title;starts:=(p_input->>'start')::timestamptz;path:='/accompagnement/'||offer::text;
 else
  perform pg_advisory_xact_lock(hashtextextended('booking-email:'||recipient,0));
  select * into w from public.naitea_workshops where id=offer for update;uid:=w.professional_id;
  if uid is null or w.status<>'published' or w.public_slug is null then return jsonb_build_object('code','UNAVAILABLE');end if;
  if jsonb_typeof(p_input->'seats') is distinct from 'number' or (p_input->>'seats')::numeric<>trunc((p_input->>'seats')::numeric) then return jsonb_build_object('code','INVALID');end if;
  qty:=(p_input->>'seats')::integer;if qty not between 1 and 10 then return jsonb_build_object('code','INVALID');end if;
  mode:=w.payment_mode;deposit:=w.deposit_cents;total:=w.price_cents*qty;title:=w.title;starts:=w.starts_at;path:='/atelier/'||w.public_slug||'/reserver';
 end if;
 if not coalesce(naitea_family_checkout_private.allowed(uid),false) then return jsonb_build_object('code','NOT_OPEN');end if;
 if not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null and lower(email)=recipient) then return jsonb_build_object('code','TEST_EMAIL_REQUIRED');end if;
 select * into r from naitea_family_checkout_private.checkouts where professional_id=uid and kind=p_kind and request_id=req;
 if found then
  if r.request_fingerprint=fp and r.return_hash=p_input->>'returnHash' then return jsonb_build_object('code','HELD','checkout',to_jsonb(r));end if;
  return jsonb_build_object('code','ALREADY_REQUESTED');
 end if;
 if starts is null or starts<=now()+interval '40 minutes' or total not between 50 and 10000000 or mode not in('online','choice','deposit') or mode is distinct from p_input->>'mode' or to_jsonb(deposit) is distinct from nullif(p_input->'deposit','null'::jsonb) or (p_kind='appointment' and total<>price) or (p_kind='workshop' and w.price_cents<>price) then return jsonb_build_object('code','CHANGED');end if;
 pol:=naitea_family_private.policy(uid);if pol is null then return jsonb_build_object('code','NOT_OPEN');end if;
 if pol->>'version' is distinct from p_input->>'policy' then return jsonb_build_object('code','POLICY_CHANGED');end if;
 legal:=p_input->'legal';
 if coalesce((select enabled from naitea_privacy_private.settings where singleton),false) then
  if jsonb_typeof(legal) is distinct from 'object' or (legal-array['p_contract_id','p_contract_hash','p_notice_id','p_notice_hash'])<>'{}'::jsonb or not legal ?& array['p_contract_id','p_contract_hash','p_notice_id','p_notice_hash'] then return jsonb_build_object('code','LEGAL_REQUIRED');end if;
  perform naitea_privacy_private.family_documents((legal->>'p_contract_id')::uuid,legal->>'p_contract_hash',(legal->>'p_notice_id')::uuid,legal->>'p_notice_hash');
  perform naitea_privacy_private.require_contracts(uid);
 elsif legal is distinct from 'null'::jsonb then return jsonb_build_object('code','INVALID');end if;
 select stripe_account_id into acct from public.naitea_stripe_test_accounts where professional_id=uid;
 amount:=case when mode='deposit' then deposit*qty else total end;
 if amount is null or amount not between 50 and total then return jsonb_build_object('code','INVALID');end if;
 expiry:=date_trunc('second',now()+interval '35 minutes');
 if p_kind='appointment' then
  result:=naitea_family_checkout_private.reserve_appointment(offer,(p_input->>'rule')::uuid,starts,p_input->>'modality',req,recipient,p_input->>'first',p_input->>'last',p_input->>'phone',price,(p_input->>'duration')::integer,p_input->>'coparent',nullif(p_input->'visitAddress','null'::jsonb),p_input->>'policy',true);
 else
  result:=naitea_family_checkout_private.reserve_workshop(offer,recipient,qty,req,p_input->>'returnHash',p_input->'details',p_input->>'policy',price,true);
 end if;
 if result->>'code' is distinct from 'HELD' then return result;end if;
 entity:=(result->>'id')::uuid;
 if p_kind='appointment' then
  insert into public.naitea_appointment_test_payments(appointment_id,stripe_account_id,return_hash,amount_cents,checkout_expires_at) values(entity,acct,p_input->>'returnHash',amount,expiry);
  update public.naitea_appointments set privacy_notice_version=p_input->>'privacy',privacy_acknowledged_at=now() where id=entity;
 else
  insert into public.naitea_workshop_test_payments(booking_id,stripe_account_id,return_hash,amount_cents,checkout_expires_at) values(entity,acct,p_input->>'returnHash',amount,expiry);
  update public.naitea_bookings set expires_at='infinity',confirmation_hash=null,payment_status='pending',privacy_notice_version=p_input->>'privacy',privacy_acknowledged_at=now() where id=entity;
 end if;
 if jsonb_typeof(legal)='object' then
  insert into naitea_privacy_private.booking_acceptances(professional_id,entity_kind,entity_id,document_id,content_hash,acknowledgement) values(uid,p_kind,entity,(legal->>'p_contract_id')::uuid,legal->>'p_contract_hash','contract_accepted'),(uid,p_kind,entity,(legal->>'p_notice_id')::uuid,legal->>'p_notice_hash','notice_read');
 end if;
 insert into naitea_family_checkout_private.checkouts(id,professional_id,kind,source_id,request_id,request_fingerprint,return_hash,path,title,starts_at,recipient,total_cents,amount_cents,seats,payment_mode,stripe_account,expires_at)
 values(entity,uid,p_kind,case when p_kind='appointment' then svc.id else w.id end,req,fp,p_input->>'returnHash',path,title,starts,recipient,total,amount,qty,mode,acct,expiry) returning * into r;
 return jsonb_build_object('code','HELD','checkout',to_jsonb(r));
 exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then return jsonb_build_object('code','INVALID');
end$$;

alter table naitea_family_checkout_private.checkouts add column review_required boolean not null default false;
create function naitea_family_checkout_private.worker(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare r naitea_family_checkout_private.checkouts;outcome text;entity_status text;begin
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4096 then raise exception 'INVALID_REQUEST';end if;
 if p_action not in('event_get','settle','refund_event') and not coalesce(naitea_payment_test_private.allowed(p_owner),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 select * into r from naitea_family_checkout_private.checkouts where id=p_id and (p_action in('event_get','settle','refund_event') or professional_id=p_owner);
 if not found or p_action in('event_get','settle','refund_event') and r.stripe_account is distinct from p_input->>'account' then return null;end if;
 if r.kind='appointment' then perform naitea_private.schedule_lock(r.professional_id);else perform 1 from public.naitea_workshops where id=r.source_id for update;end if;
 select * into r from naitea_family_checkout_private.checkouts where id=p_id for update;
 case p_action
 when 'get','event_get' then null;
 when 'claim' then
  if r.state='pending' and r.session_id is null and r.expires_at>statement_timestamp() and r.creation_attempts<20 then update naitea_family_checkout_private.checkouts set creation_attempts=creation_attempts+1,updated_at=now() where id=r.id returning * into r;end if;
 when 'bind' then
  if (p_input-'session')<>'{}'::jsonb or not coalesce(p_input->>'session' ~ '^cs_test_[A-Za-z0-9_]+$',false) then raise exception 'INVALID_REQUEST';end if;
  if r.session_id is not null then if r.session_id=p_input->>'session' then return to_jsonb(r);else raise exception 'PAYMENT_TEST_CHANGED';end if;end if;
  if r.state<>'pending' then raise exception 'PAYMENT_TEST_CHANGED';end if;
  update naitea_family_checkout_private.checkouts set session_id=p_input->>'session',updated_at=now() where id=r.id returning * into r;
  if r.kind='appointment' then update public.naitea_appointment_test_payments set session_id=r.session_id where appointment_id=r.id and session_id is null;else update public.naitea_workshop_test_payments set session_id=r.session_id where booking_id=r.id and session_id is null;end if;
 when 'abort' then
  if r.state='pending' and r.session_id is null and r.creation_attempts=1 then outcome:='failed';end if;
 when 'clear_missing' then
  if r.state='pending' and r.session_id is null and r.expires_at+interval '1 minute'<statement_timestamp() then outcome:='failed';end if;
 when 'settle' then
  if (p_input-array['account','session','amount','currency','outcome','paymentIntent'])<>'{}'::jsonb or not p_input ?& array['account','session','amount','currency','outcome','paymentIntent'] or not coalesce(p_input->>'session' ~ '^cs_test_[A-Za-z0-9_]+$',false) or jsonb_typeof(p_input->'amount') is distinct from 'number' or (p_input->>'amount')::numeric<>r.amount_cents or p_input->>'currency' is distinct from 'eur' or not coalesce(p_input->>'outcome' in('paid','expired','failed'),false) or r.session_id is not null and r.session_id<>p_input->>'session' then raise exception 'PAYMENT_TEST_MISMATCH';end if;
  if r.state='paid' or r.state<>'pending' and p_input->>'outcome'<>'paid' then return to_jsonb(r);end if;
  outcome:=p_input->>'outcome';
  if outcome='paid' and not coalesce(p_input->>'paymentIntent' ~ '^pi_[A-Za-z0-9]+$',false) then raise exception 'PAYMENT_TEST_MISMATCH';end if;
  if r.kind='appointment' then select status into entity_status from public.naitea_appointments where id=r.id and professional_id=r.professional_id and is_test;else select b.status into entity_status from public.naitea_bookings b where b.id=r.id and b.workshop_id=r.source_id and b.is_test;end if;
  if outcome='paid' and (r.state<>'pending' or entity_status is distinct from 'pending') then
   -- Financial truth is retained even after an unexpected late notification;
   -- it must not reserve a slot or seat that has since been released.
   update naitea_family_checkout_private.checkouts set state='paid',session_id=p_input->>'session',payment_intent=p_input->>'paymentIntent',review_required=true,updated_at=now() where id=r.id returning * into r;return to_jsonb(r);
  end if;
  update naitea_family_checkout_private.checkouts set session_id=p_input->>'session',payment_intent=case when outcome='paid' then p_input->>'paymentIntent' else null end where id=r.id returning * into r;
 when 'refund','refund_event' then
  if r.state<>'paid' or r.payment_intent is null or (p_input-array['account','refund','status'])<>'{}'::jsonb or not coalesce(p_input->>'refund' ~ '^re_[A-Za-z0-9]+$',false) or not coalesce(p_input->>'status' in('pending','succeeded','failed','canceled'),false) or r.refund_id is not null and r.refund_id<>p_input->>'refund' then raise exception 'PAYMENT_TEST_MISMATCH';end if;
  if r.refund_status='succeeded' then return to_jsonb(r);end if;
  update naitea_family_checkout_private.checkouts set refund_id=p_input->>'refund',refund_status=p_input->>'status',updated_at=now() where id=r.id returning * into r;
  if r.refund_status='succeeded' then
   if r.kind='appointment' then update public.naitea_appointments set status='cancelled',cancellation_reason='Demande de la famille' where id=r.id and professional_id=r.professional_id and is_test;
   else update public.naitea_bookings set status='cancelled',expires_at=now(),cancellation_reason='Demande de la famille' where id=r.id and workshop_id=r.source_id and is_test;end if;
  end if;
 when 'mail_claim' then
  if p_input->>'event'='confirmed' and r.state='paid' and not r.review_required and r.mail_state='waiting' then update naitea_family_checkout_private.checkouts set mail_state='sending',updated_at=now() where id=r.id returning * into r;
  elsif p_input->>'event'='cancelled' and r.refund_status='succeeded' and r.cancellation_mail_state='waiting' then update naitea_family_checkout_private.checkouts set cancellation_mail_state='sending',updated_at=now() where id=r.id returning * into r;
  else return null;end if;
 when 'mail_result' then
  if (p_input-array['event','state','diagnostic'])<>'{}'::jsonb or not coalesce(p_input->>'event' in('confirmed','cancelled'),false) or not coalesce(p_input->>'state' in('accepted','uncertain','failed'),false) or jsonb_typeof(p_input->'diagnostic') is distinct from 'object' or octet_length((p_input->'diagnostic')::text)>2048 or (p_input->'diagnostic')::text ~ '(sk|rk|pk)_(test|live)_[A-Za-z0-9]|sb_secret_[A-Za-z0-9]|whsec_[A-Za-z0-9]' then raise exception 'INVALID_REQUEST';end if;
  if p_input->>'event'='confirmed' and r.mail_state='sending' then update naitea_family_checkout_private.checkouts set mail_state=p_input->>'state',mail_diagnostic=p_input->'diagnostic',updated_at=now() where id=r.id returning * into r;
  elsif p_input->>'event'='cancelled' and r.cancellation_mail_state='sending' then update naitea_family_checkout_private.checkouts set cancellation_mail_state=p_input->>'state',cancellation_mail_diagnostic=p_input->'diagnostic',updated_at=now() where id=r.id returning * into r;end if;
 else raise exception 'INVALID_REQUEST';
 end case;
 if outcome is not null then
  update naitea_family_checkout_private.checkouts set state=outcome,updated_at=now() where id=r.id returning * into r;
  if r.kind='appointment' then
   update public.naitea_appointment_test_payments set state=outcome,session_id=r.session_id,settled_at=now() where appointment_id=r.id and stripe_account_id=r.stripe_account;
   update public.naitea_appointments set status=case when outcome='paid' then 'confirmed' else 'cancelled' end,payment_status=outcome,amount_paid_cents=case when outcome='paid' then r.amount_cents else 0 end,balance_due_cents=case when outcome='paid' then r.total_cents-r.amount_cents else 0 end where id=r.id and professional_id=r.professional_id and is_test;
  else
   update public.naitea_workshop_test_payments set state=outcome,session_id=r.session_id,settled_at=now() where booking_id=r.id and stripe_account_id=r.stripe_account;
   update public.naitea_bookings set status=case when outcome='paid' then 'confirmed' else 'cancelled' end,payment_status=outcome,amount_paid_cents=case when outcome='paid' then r.amount_cents else 0 end,balance_due_cents=case when outcome='paid' then r.total_cents-r.amount_cents else 0 end,confirmed_at=case when outcome='paid' then now() else null end,confirmation_mode=case when outcome='paid' then 'instant' else confirmation_mode end,expires_at=case when outcome='paid' then null else now() end where id=r.id and workshop_id=r.source_id and is_test;
  end if;
 end if;
 return to_jsonb(r);
end$$;

create function naitea_family_checkout_private.lookup(p_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(c) from naitea_family_checkout_private.checkouts c where return_hash=p_hash and p_hash ~ '^[a-f0-9]{64}$'
$$;
create function naitea_family_checkout_private.workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();rows jsonb;links jsonb;begin
 perform naitea_access_private.require_member();
 if not coalesce(naitea_payment_test_private.allowed(uid),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into rows from (select id,kind,title,starts_at,total_cents,amount_cents,state,refund_status,mail_state,cancellation_mail_state,review_required,path,created_at from naitea_family_checkout_private.checkouts where professional_id=uid order by created_at desc limit 30) x;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into links from (
  select 'appointment' as kind,title,payment_mode,case when booking_slug is not null then '/'||booking_slug else '/accompagnement/'||booking_link::text end as path from public.naitea_services where professional_id=uid and status='active' and booking_link is not null and payment_mode in('online','choice','deposit')
  union all select 'workshop',title,payment_mode,'/atelier/'||public_slug||'/reserver' from public.naitea_workshops where professional_id=uid and status='published' and starts_at>now()+interval '40 minutes' and public_slug is not null and payment_mode in('online','choice','deposit')
 ) x;
 return jsonb_build_object('owner',uid,'enabled',naitea_family_checkout_private.allowed(uid),'checkouts',rows,'links',links);
end$$;

-- Keep existing pilot exceptions while allowing explicitly authorized test owners.
do $$declare r record;expression text;begin
 for r in select conname,conrelid,pg_get_expr(conbin,conrelid) as expression from pg_constraint where contype='c' and ((conrelid='public.naitea_services'::regclass and conname like 'naitea_service_payment_pilot_scope%') or (conrelid='public.naitea_workshops'::regclass and conname like 'naitea_workshop_test_publication_scope%')) loop
  execute format('alter table %s drop constraint %I',r.conrelid::regclass,r.conname);
  execute format('alter table %s add constraint %I check ((%s) or naitea_family_checkout_private.allowed(professional_id))',r.conrelid::regclass,r.conname,r.expression);
 end loop;
end$$;
-- Retain all payment-confirmation guards; a verified full test refund is the
-- only additional way to cancel a paid booking without losing financial truth.
do $$declare n text;definition text;needle text:='then raise exception ''Resolve Stripe payment before cancellation''';replacement text;begin
 foreach n in array array['guard_appointment_test_payment','guard_test_payment_booking'] loop
  select pg_get_functiondef(p.oid) into definition from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='naitea_private' and p.proname=n and p.pronargs=0;
  if definition is null or position(needle in definition)=0 then raise exception 'Payment cancellation guard not found';end if;
  replacement:='and not exists(select 1 from naitea_family_checkout_private.checkouts c where c.id=new.id and c.kind='||quote_literal(case when n='guard_appointment_test_payment' then 'appointment' else 'workshop' end)||' and c.state=''paid'' and c.refund_status=''succeeded'') '||needle;
  definition:=replace(definition,needle,replacement);
  definition:=regexp_replace(definition,'\mbegin\M','begin if exists(select 1 from naitea_family_checkout_private.checkouts c where c.id=new.id and c.kind='||quote_literal(case when n='guard_appointment_test_payment' then 'appointment' else 'workshop' end)||' and (new.is_test is distinct from true or new.status=''confirmed'' and (c.state<>''paid'' or c.review_required or c.refund_status=''succeeded''))) then raise exception ''FAMILY_TEST_BOOKING_LOCKED'' using errcode=''23514'';end if;','i');
  execute definition;
 end loop;
end$$;
drop trigger naitea_guard_test_payment_booking on public.naitea_bookings;
create trigger naitea_guard_test_payment_booking before insert or update on public.naitea_bookings for each row execute function naitea_private.guard_test_payment_booking();
drop trigger naitea_guard_appointment_test_payment on public.naitea_appointments;
create trigger naitea_guard_appointment_test_payment before insert or update on public.naitea_appointments for each row execute function naitea_private.guard_appointment_test_payment();
do $$declare definition text;begin
 select pg_get_functiondef('naitea_private.guard_test_payment_workshop()'::regprocedure) into definition;
 if position('p.state in (''pending'',''paid'')' in definition)>0 then
  execute replace(definition,'p.state in (''pending'',''paid'')','p.state in (''pending'',''paid'') and not exists(select 1 from naitea_family_checkout_private.checkouts c where c.id=b.id and c.kind=''workshop'' and c.refund_status=''succeeded'')');
 elsif position('p.state IN (''pending''::text, ''paid''::text)' in definition)>0 then
  execute replace(definition,'p.state IN (''pending''::text, ''paid''::text)','p.state IN (''pending''::text, ''paid''::text) and not exists(select 1 from naitea_family_checkout_private.checkouts c where c.id=b.id and c.kind=''workshop'' and c.refund_status=''succeeded'')');
 else raise exception 'Workshop payment modification guard not found';end if;
end$$;

create or replace function naitea_family_private.links(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid;pol jsonb;s jsonb;w jsonb;paid boolean;begin
 select id into uid from public.naitea_profiles where workshop_catalog_slug=p_slug and public_details_enabled;
 pol:=naitea_family_private.policy(uid);if pol is null then return null;end if;paid:=coalesce(naitea_family_checkout_private.allowed(uid),false);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',case when booking_slug is not null then '/'||booking_slug else '/accompagnement/'||booking_link::text end,'test_payment',payment_mode not in('onsite','free'))),'[]') into s
 from public.naitea_services where professional_id=uid and status='active' and booking_link is not null and (payment_mode in('onsite','free') or paid);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path','/atelier/'||public_slug||'/reserver','test_payment',payment_mode not in('onsite','free'))),'[]') into w
 from public.naitea_workshops where professional_id=uid and status='published' and starts_at>now() and public_slug is not null and (payment_mode in('onsite','free') or paid);
 return jsonb_build_object('policy',pol,'services',s,'workshops',w);
end$$;

create function public.naitea_family_checkout_context(p_kind text,p_link text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.context($1,$2)$$;
create function public.naitea_prepare_family_checkout(p_kind text,p_input jsonb) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.prepare($1,$2)$$;
create function public.naitea_family_checkout_worker(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.worker($1,$2,$3,$4)$$;
create function public.naitea_family_checkout_lookup(p_hash text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.lookup($1)$$;
create function public.naitea_family_checkout_workspace() returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.workspace()$$;
revoke all on all functions in schema naitea_family_checkout_private from public,anon,authenticated,service_role;
grant execute on function naitea_family_checkout_private.allowed(uuid) to authenticated,service_role;
grant execute on function naitea_family_checkout_private.context(text,text),naitea_family_checkout_private.prepare(text,jsonb),naitea_family_checkout_private.worker(text,uuid,uuid,jsonb),naitea_family_checkout_private.lookup(text) to service_role;
grant execute on function naitea_family_checkout_private.workspace() to authenticated;
revoke all on function public.naitea_family_checkout_context(text,text),public.naitea_prepare_family_checkout(text,jsonb),public.naitea_family_checkout_worker(text,uuid,uuid,jsonb),public.naitea_family_checkout_lookup(text),public.naitea_family_checkout_workspace() from public,anon,authenticated,service_role;
grant execute on function public.naitea_family_checkout_context(text,text),public.naitea_prepare_family_checkout(text,jsonb),public.naitea_family_checkout_worker(text,uuid,uuid,jsonb),public.naitea_family_checkout_lookup(text) to service_role;
grant execute on function public.naitea_family_checkout_workspace() to authenticated;
notify pgrst,'reload schema';
commit;
