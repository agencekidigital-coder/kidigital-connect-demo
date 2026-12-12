-- Redeem purchased TEST gifts through the ordinary appointment calendar.
begin;
create schema naitea_gift_redeem_private;
revoke all on schema naitea_gift_redeem_private from public,anon,authenticated,service_role;
grant usage on schema naitea_gift_redeem_private to authenticated,service_role;
create table naitea_gift_redeem_private.settings(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into naitea_gift_redeem_private.settings values(true,false);
create table naitea_gift_redeem_private.allocations(
 id uuid primary key default gen_random_uuid(),purchase_id uuid not null references naitea_gift_checkout_private.purchases(id),
 professional_id uuid not null references auth.users(id),service_id uuid not null references public.naitea_services(id),
 request_id uuid not null,fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 appointment_id uuid unique references public.naitea_appointments(id),amount_cents integer not null check(amount_cents>0),
 state text not null default 'held' check(state in('held','used','released')),created_at timestamptz not null default now(),
 unique(professional_id,request_id)
);
create index gift_allocation_purchase on naitea_gift_redeem_private.allocations(purchase_id,state);
alter table naitea_gift_redeem_private.settings enable row level security;
alter table naitea_gift_redeem_private.allocations enable row level security;
revoke all on all tables in schema naitea_gift_redeem_private from public,anon,authenticated,service_role;
alter table naitea_family_checkout_private.checkouts add column gift_cents integer not null default 0 check(gift_cents>=0),add column gift_cancelled boolean not null default false;
alter table public.naitea_appointments add column gift_paid_cents integer not null default 0 check(gift_paid_cents>=0);
grant select(gift_paid_cents) on public.naitea_appointments to authenticated;
alter table naitea_family_checkout_private.checkouts drop constraint checkouts_payment_mode_check;
alter table naitea_family_checkout_private.checkouts add constraint checkouts_payment_mode_check check(payment_mode in('online','choice','deposit','onsite'));
alter table naitea_family_checkout_private.checkouts drop constraint checkouts_check;
alter table naitea_family_checkout_private.checkouts add constraint checkouts_amount_cents_check check((amount_cents between 50 and total_cents or amount_cents=0 and gift_cents>0) and amount_cents+gift_cents<=total_cents);

create function naitea_gift_redeem_private.allowed(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from naitea_gift_redeem_private.settings where singleton),false) and naitea_gift_checkout_private.allowed(p_owner) and naitea_family_checkout_private.allowed(p_owner) and naitea_family_private.policy(p_owner) is not null
$$;
create function naitea_gift_redeem_private.balance(p_id uuid) returns integer language sql stable security definer set search_path='' as $$
 select greatest(0,p.amount_cents-coalesce((select sum(amount_cents) from naitea_gift_redeem_private.allocations where purchase_id=p.id and state in('held','used')),0))::integer from naitea_gift_checkout_private.purchases p where id=p_id
$$;
create function naitea_gift_redeem_private.request_valid(p_owner uuid,p_request uuid,p_service uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from naitea_gift_redeem_private.allocations a join naitea_gift_checkout_private.purchases p on p.id=a.purchase_id where a.professional_id=p_owner and a.request_id=p_request and a.service_id=p_service and a.state='held' and p.state='paid' and p.refund_status is null and p.gift_expires_at>now() and naitea_gift_redeem_private.allowed(p_owner))
$$;
create function naitea_gift_redeem_private.context(p_code text,p_link text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g naitea_gift_checkout_private.purchases;available integer;services jsonb;begin
 if p_code is null or p_code !~ '^TEST-[A-F0-9]{32}$' or p_link is not null and length(p_link)>180 then return null;end if;
 select * into g from naitea_gift_checkout_private.purchases where code=p_code;
 if not found or g.state<>'paid' or g.refund_status is not null or g.gift_expires_at<=now() or not naitea_gift_redeem_private.allowed(g.professional_id) or g.document->'config'->'offers' is distinct from 'true'::jsonb then return null;end if;
 available:=naitea_gift_redeem_private.balance(g.id);
 select coalesce(jsonb_agg(to_jsonb(x) order by title,id),'[]') into services from (
  select s.id,s.title,s.price_cents as "priceCents",s.duration_minutes as "durationMinutes",
   case when s.booking_slug is not null then '/'||s.booking_slug else '/accompagnement/'||s.booking_link::text end as path,
   least(available,s.price_cents) as "giftCents",greatest(0,s.price_cents-available) as "dueCents"
  from public.naitea_services s where s.professional_id=g.professional_id and s.status='active' and s.booking_link is not null and s.price_cents>=50
   and (g.offer_id is null or s.id=g.offer_id) and (p_link is null or s.booking_link::text=p_link or s.booking_slug=p_link)
  order by s.title,s.id limit 100
 ) x;
 return jsonb_build_object('balanceCents',available,'expiresAt',g.gift_expires_at,'offerId',g.offer_id,'services',services);
end$$;

-- Preserve every ordinary payment guard. Only a private, already-held gift
-- allocation permits a different settlement method for that one request.
do $$declare definition text;needle text;begin
 select pg_get_functiondef('naitea_family_checkout_private.reserve_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,boolean)'::regprocedure) into definition;
 needle:='if p_checkout and svc.payment_mode not in (''online'',''choice'',''deposit'') or not p_checkout and svc.payment_mode not in (''onsite'',''free'',''choice'') then';
 if position(needle in definition)=0 then raise exception 'Gift reservation guard not found';end if;
 execute replace(definition,needle,'if (p_checkout and svc.payment_mode not in (''online'',''choice'',''deposit'') or not p_checkout and svc.payment_mode not in (''onsite'',''free'',''choice'')) and not naitea_gift_redeem_private.request_valid(uid,p_request,svc.id) then');
end$$;
alter function naitea_family_checkout_private.prepare(text,jsonb) rename to prepare_v1;
do $$declare definition text;needle text:='mode not in(''online'',''choice'',''deposit'')';begin
 select pg_get_functiondef('naitea_family_checkout_private.prepare_v1(text,jsonb)'::regprocedure) into definition;
 if position(needle in definition)=0 then raise exception 'Gift checkout mode guard not found';end if;
 execute replace(definition,needle,'(mode not in(''online'',''choice'',''deposit'') and not (p_kind=''appointment'' and naitea_gift_redeem_private.request_valid(uid,req,svc.id)))');
end$$;
create function naitea_family_checkout_private.prepare(p_kind text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare svc public.naitea_services;g naitea_gift_checkout_private.purchases;a naitea_gift_redeem_private.allocations;c naitea_family_checkout_private.checkouts;held jsonb;fp text;used integer;due integer;cash integer;req uuid;begin
 if not coalesce(p_input ? 'giftCode',false) then return naitea_family_checkout_private.prepare_v1(p_kind,p_input);end if;
 if p_kind<>'appointment' or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>8192 or not coalesce(p_input->>'giftCode' ~ '^TEST-[A-F0-9]{32}$',false) or not coalesce(p_input->>'giftMethod' in('online','onsite'),false) or jsonb_typeof(p_input->'giftExpected') is distinct from 'number' then return jsonb_build_object('code','INVALID');end if;
 req:=(p_input->>'request')::uuid;
 select * into svc from public.naitea_services where booking_link=(p_input->>'offer')::uuid and status='active';
 if not found or not naitea_gift_redeem_private.allowed(svc.professional_id) then return jsonb_build_object('code','GIFT_UNAVAILABLE');end if;
 perform naitea_private.schedule_lock(svc.professional_id);
 select * into g from naitea_gift_checkout_private.purchases where code=p_input->>'giftCode' and professional_id=svc.professional_id for update;
 if not found or g.state<>'paid' or g.refund_status is not null or g.gift_expires_at<=now() or g.offer_id is not null and g.offer_id<>svc.id or g.document->'config'->'offers' is distinct from 'true'::jsonb then return jsonb_build_object('code','GIFT_UNAVAILABLE');end if;
 fp:=encode(sha256(convert_to(p_input::text,'UTF8')),'hex');
 select * into a from naitea_gift_redeem_private.allocations where professional_id=svc.professional_id and request_id=req;
 if found then
  if a.fingerprint<>fp or a.purchase_id<>g.id then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
  select * into c from naitea_family_checkout_private.checkouts where id=a.appointment_id;
  if not found then raise exception 'GIFT_BOOKING_INCOMPLETE';end if;
  return jsonb_build_object('code','HELD','checkout',to_jsonb(c));
 end if;
 used:=least(naitea_gift_redeem_private.balance(g.id),svc.price_cents);due:=svc.price_cents-used;
 if used<1 then return jsonb_build_object('code','GIFT_EXHAUSTED');end if;
 if (p_input->>'giftExpected')::numeric<>used then return jsonb_build_object('code','GIFT_CHANGED');end if;
 cash:=case when p_input->>'giftMethod'='online' then due else 0 end;
 if cash between 1 and 49 then return jsonb_build_object('code','GIFT_SMALL_BALANCE');end if;
 insert into naitea_gift_redeem_private.allocations(purchase_id,professional_id,service_id,request_id,fingerprint,amount_cents) values(g.id,svc.professional_id,svc.id,req,fp,used) returning * into a;
 held:=naitea_family_checkout_private.prepare_v1(p_kind,p_input-array['giftCode','giftExpected','giftMethod']);
 if held->>'code' is distinct from 'HELD' then delete from naitea_gift_redeem_private.allocations where id=a.id;return held;end if;
 update naitea_gift_redeem_private.allocations set appointment_id=(held->'checkout'->>'id')::uuid where id=a.id returning * into a;
 update naitea_family_checkout_private.checkouts set gift_cents=used,amount_cents=cash where id=a.appointment_id returning * into c;
 if cash>0 then update public.naitea_appointment_test_payments set amount_cents=cash where appointment_id=c.id;
 else
  delete from public.naitea_appointment_test_payments where appointment_id=c.id and session_id is null;
  update naitea_family_checkout_private.checkouts set state='paid' where id=c.id returning * into c;
  update public.naitea_appointments set status='confirmed',payment_status='paid',gift_paid_cents=used,amount_paid_cents=used,balance_due_cents=due where id=c.id;
 end if;
 return jsonb_build_object('code','HELD','checkout',to_jsonb(c));
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('code','INVALID');
end$$;

create function naitea_gift_redeem_private.checkout_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.gift_cents=0 then return new;end if;
 if new.refund_status='succeeded' or new.gift_cancelled or new.state in('expired','failed') then
  update naitea_gift_redeem_private.allocations set state='released' where appointment_id=new.id;
 elsif new.state='paid' and not new.review_required then
  update naitea_gift_redeem_private.allocations set state='used' where appointment_id=new.id and state='held';
 end if;
 return new;
end$$;
create trigger gift_checkout_changed after update of state,refund_status,gift_cancelled on naitea_family_checkout_private.checkouts for each row execute function naitea_gift_redeem_private.checkout_changed();

-- Gift-funded bookings have their own proof of coverage. All other bookings
-- continue through the existing Stripe guard without any change.
alter function naitea_private.guard_appointment_test_payment() rename to guard_appointment_test_payment_v1;
create function naitea_private.guard_appointment_test_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare gift_checkout naitea_family_checkout_private.checkouts;gift_allocation naitea_gift_redeem_private.allocations;begin
 select * into gift_allocation from naitea_gift_redeem_private.allocations where appointment_id=new.id;
 if found then
  select * into gift_checkout from naitea_family_checkout_private.checkouts where id=new.id;
  if not found or gift_checkout.kind<>'appointment' or gift_checkout.professional_id<>new.professional_id or gift_allocation.professional_id<>new.professional_id or gift_allocation.service_id<>new.service_id or gift_checkout.source_id<>new.service_id or gift_checkout.total_cents<>new.price_cents or gift_checkout.gift_cents<>gift_allocation.amount_cents or not new.is_test then raise exception 'GIFT_BOOKING_LOCKED' using errcode='23514';end if;
  if new.status='cancelled' then
   if gift_checkout.amount_cents>0 and gift_checkout.state not in('expired','failed') and gift_checkout.refund_status is distinct from 'succeeded' then raise exception 'Resolve Stripe payment before cancellation' using errcode='23514';end if;
   new.amount_paid_cents:=0;new.gift_paid_cents:=0;new.balance_due_cents:=0;
  elsif new.status='confirmed' then
   if gift_checkout.state<>'paid' or gift_checkout.review_required or gift_checkout.gift_cancelled or gift_checkout.refund_status='succeeded' or gift_allocation.state<>'used' then raise exception 'GIFT_BOOKING_UNPAID' using errcode='23514';end if;
   if tg_op='UPDATE' and old.status='pending' then new.amount_paid_cents:=gift_checkout.amount_cents+gift_checkout.gift_cents;new.gift_paid_cents:=gift_checkout.gift_cents;new.balance_due_cents:=gift_checkout.total_cents-gift_checkout.amount_cents-gift_checkout.gift_cents;end if;
   if new.payment_status<>'paid' or new.amount_paid_cents<>gift_checkout.amount_cents+gift_checkout.gift_cents or new.gift_paid_cents<>gift_checkout.gift_cents or new.balance_due_cents<>gift_checkout.total_cents-gift_checkout.amount_cents-gift_checkout.gift_cents then raise exception 'GIFT_BOOKING_AMOUNTS' using errcode='23514';end if;
  end if;
  return new;
 end if;
 if new.gift_paid_cents<>0 then raise exception 'GIFT_BOOKING_REQUIRED' using errcode='23514';end if;
 -- Original body is installed below, after this explicit gift branch.
 return new;
end$$;
do $$declare original text;current_definition text;begin
 select pg_get_functiondef('naitea_private.guard_appointment_test_payment_v1()'::regprocedure) into original;
 select pg_get_functiondef('naitea_private.guard_appointment_test_payment()'::regprocedure) into current_definition;
 select prosrc into original from pg_proc where oid='naitea_private.guard_appointment_test_payment_v1()'::regprocedure;
 original:=regexp_replace(original,'^\s*begin','', 'i');original:=regexp_replace(original,'end\s*;?\s*$','', 'i');
 current_definition:=replace(current_definition,'-- Original body is installed below, after this explicit gift branch.'||chr(10)||' return new;',original);
 execute current_definition;
end$$;
drop trigger naitea_guard_appointment_test_payment on public.naitea_appointments;
create trigger naitea_guard_appointment_test_payment before insert or update on public.naitea_appointments for each row execute function naitea_private.guard_appointment_test_payment();
create function naitea_gift_redeem_private.appointment_cancelled() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' and old.status is distinct from 'cancelled' then
  update naitea_gift_redeem_private.allocations set state='released' where appointment_id=new.id;
  update naitea_family_checkout_private.checkouts set gift_cancelled=true where id=new.id and gift_cents>0 and amount_cents=0;
 end if;
 return new;
end$$;
create trigger gift_appointment_cancelled after update of status on public.naitea_appointments for each row execute function naitea_gift_redeem_private.appointment_cancelled();

-- A used/held gift cannot be refunded from Naïtea before its bookings are
-- resolved. Externally refunded gifts close future use and flag cash bookings.
alter function naitea_gift_checkout_private.worker(text,uuid,uuid,jsonb) rename to worker_v1;
create function naitea_gift_checkout_private.worker(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;r jsonb;begin
 select professional_id into uid from naitea_gift_checkout_private.purchases where id=p_id;
 if uid is not null then perform naitea_private.schedule_lock(uid);end if;
 if p_action='refund_claim' and exists(select 1 from naitea_gift_redeem_private.allocations where purchase_id=p_id and state in('held','used')) then raise exception 'GIFT_ALREADY_USED';end if;
 r:=naitea_gift_checkout_private.worker_v1(p_action,p_owner,p_id,p_input);
 if r->>'refund_status'='succeeded' then update naitea_family_checkout_private.checkouts set review_required=true where id in(select appointment_id from naitea_gift_redeem_private.allocations where purchase_id=p_id and state in('held','used'));end if;
 return r||jsonb_build_object('reserved_cents',(select coalesce(sum(amount_cents),0) from naitea_gift_redeem_private.allocations where purchase_id=p_id and state in('held','used')));
end$$;
alter function naitea_gift_checkout_private.lookup(text) rename to lookup_v1;
create function naitea_gift_checkout_private.lookup(p_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select r||jsonb_build_object('balance_cents',naitea_gift_redeem_private.balance((r->>'id')::uuid)) from (select naitea_gift_checkout_private.lookup_v1(p_hash) r) x where r is not null
$$;
alter function naitea_gift_checkout_private.workspace() rename to workspace_v1;
create function naitea_gift_checkout_private.workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;used bigint;begin
 r:=naitea_gift_checkout_private.workspace_v1();
 select coalesce(sum(amount_cents),0) into used from naitea_gift_redeem_private.allocations where professional_id=(r->>'owner')::uuid and state='used';
 return r||jsonb_build_object('metrics',(r->'metrics')||jsonb_build_object('usedCents',used));
end$$;
-- Expose only settlement totals to the authenticated professional dashboard.
alter function naitea_family_checkout_private.workspace() rename to workspace_v1;
create function naitea_family_checkout_private.workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;rows jsonb;begin
 r:=naitea_family_checkout_private.workspace_v1();
 select coalesce(jsonb_agg(x.item||jsonb_build_object('gift_cents',c.gift_cents,'gift_cancelled',c.gift_cancelled) order by x.ordinality),'[]') into rows from jsonb_array_elements(r->'checkouts') with ordinality x(item,ordinality) join naitea_family_checkout_private.checkouts c on c.id=(x.item->>'id')::uuid and c.professional_id=(r->>'owner')::uuid;
 return r||jsonb_build_object('checkouts',rows);
end$$;
revoke all on function naitea_family_checkout_private.workspace_v1(),naitea_family_checkout_private.workspace() from public,anon,authenticated,service_role;
grant execute on function naitea_family_checkout_private.workspace() to authenticated;
do $$declare definition text;needle text:='''amount_paid_cents'',r.amount_paid_cents';begin
 select pg_get_functiondef('public.naitea_my_agenda(date,integer)'::regprocedure) into definition;
 if position(needle in definition)=0 then raise exception 'Gift agenda projection not found';end if;
 execute replace(definition,needle,needle||',''gift_paid_cents'',r.gift_paid_cents');
end$$;
create function naitea_gift_redeem_private.cancel(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();c naitea_family_checkout_private.checkouts;begin
 perform naitea_access_private.require_member();
 if not coalesce(naitea_gift_redeem_private.allowed(uid),false) then raise exception 'GIFT_UNAVAILABLE';end if;
 perform naitea_private.schedule_lock(uid);
 select * into c from naitea_family_checkout_private.checkouts where id=p_id and professional_id=uid and gift_cents>0 and amount_cents=0 for update;
 if not found or c.state<>'paid' or c.review_required or c.starts_at<=now() then raise exception 'GIFT_BOOKING_UNAVAILABLE';end if;
 if not c.gift_cancelled then update public.naitea_appointments set status='cancelled',cancellation_reason='Annulation professionnelle' where id=c.id and professional_id=uid and is_test;end if;
 return jsonb_build_object('code','CANCELLED','id',c.id);
end$$;
create function public.naitea_cancel_gift_appointment(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_redeem_private.cancel($1)$$;
create function public.naitea_gift_redemption_context(p_code text,p_link text default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_redeem_private.context($1,$2)$$;
revoke all on all functions in schema naitea_gift_redeem_private from public,anon,authenticated,service_role;
revoke all on function naitea_private.guard_appointment_test_payment_v1(),naitea_private.guard_appointment_test_payment(),naitea_family_checkout_private.prepare_v1(text,jsonb),naitea_family_checkout_private.prepare(text,jsonb),naitea_gift_checkout_private.worker_v1(text,uuid,uuid,jsonb),naitea_gift_checkout_private.worker(text,uuid,uuid,jsonb),naitea_gift_checkout_private.lookup_v1(text),naitea_gift_checkout_private.lookup(text),naitea_gift_checkout_private.workspace_v1(),naitea_gift_checkout_private.workspace(),public.naitea_gift_redemption_context(text,text) from public,anon,authenticated,service_role;
grant execute on function naitea_family_checkout_private.prepare(text,jsonb),naitea_gift_checkout_private.worker(text,uuid,uuid,jsonb),naitea_gift_checkout_private.lookup(text),naitea_gift_redeem_private.context(text,text),public.naitea_gift_redemption_context(text,text) to service_role;
grant execute on function naitea_gift_checkout_private.workspace() to authenticated;
revoke all on function public.naitea_cancel_gift_appointment(uuid) from public,anon,authenticated,service_role;
grant execute on function naitea_gift_redeem_private.cancel(uuid),public.naitea_cancel_gift_appointment(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
