-- Additive beta ledger: declarations only, never a Stripe payment or tax invoice.
create table public.naitea_manual_payment_targets (
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.naitea_profiles(id) on delete restrict,
 workshop_booking_id uuid unique references public.naitea_bookings(id) on delete restrict,
 appointment_id uuid unique references public.naitea_appointments(id) on delete restrict,
 quoted_total_cents integer not null check(quoted_total_cents between 1 and 1000000000),
 manual_paid_cents integer not null default 0 check(manual_paid_cents>=0 and manual_paid_cents<=quoted_total_cents),
 is_test boolean not null default true check(is_test),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(id,professional_id),
 check(num_nonnulls(workshop_booking_id,appointment_id)=1)
);
create index naitea_manual_targets_owner on public.naitea_manual_payment_targets(professional_id,id);
create table public.naitea_manual_receipts (
 id uuid primary key default gen_random_uuid(),
 target_id uuid not null,
 professional_id uuid not null,
 entry_type text not null check(entry_type in ('receipt','correction')),
 amount_cents integer not null check(amount_cents between 1 and 1000000000),
 method text not null check(method in ('cash','bank_transfer','cheque','card_terminal')),
 received_on date not null check(received_on>=date '2000-01-01'),
 expected_due_cents integer not null check(expected_due_cents between 0 and 1000000000),
 request_id uuid not null,
 created_by uuid not null check(created_by=professional_id),
 created_at timestamptz not null default now(),
 reversed_at timestamptz,
 reverses_id uuid unique references public.naitea_manual_receipts(id) on delete restrict,
 reason text check(reason in ('amount_error','date_error','method_error','duplicate','not_received')),
 is_test boolean not null default true check(is_test),
 foreign key(target_id,professional_id) references public.naitea_manual_payment_targets(id,professional_id) on delete restrict,
 unique(professional_id,request_id),
 check((entry_type='receipt' and reverses_id is null and reason is null) or (entry_type='correction' and reverses_id is not null and reason is not null and reversed_at is null))
);
create index naitea_manual_receipts_owner_date on public.naitea_manual_receipts(professional_id,received_on,id);
create index naitea_manual_receipts_target on public.naitea_manual_receipts(target_id,professional_id,created_at,id);
create index naitea_manual_receipts_owner_created on public.naitea_manual_receipts(professional_id,created_at);

alter table public.naitea_manual_payment_targets enable row level security;
alter table public.naitea_manual_payment_targets force row level security;
alter table public.naitea_manual_receipts enable row level security;
alter table public.naitea_manual_receipts force row level security;
revoke all on public.naitea_manual_payment_targets,public.naitea_manual_receipts from public,anon,authenticated,service_role;
grant select on public.naitea_manual_payment_targets,public.naitea_manual_receipts to authenticated,service_role;
create policy naitea_manual_targets_own_read on public.naitea_manual_payment_targets for select to authenticated
 using(professional_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
create policy naitea_manual_receipts_own_read on public.naitea_manual_receipts for select to authenticated
 using(professional_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));

-- The aggregate is mutable only through the authenticated, owner-checked RPCs.
-- All quoted terms and receipt details are immutable. Corrections append a row
-- and mark the original row, without deleting its amount, date or payment mode.
create function naitea_private.guard_manual_receipt_history() returns trigger
 language plpgsql security definer set search_path to '' as $$
begin
 if tg_op='DELETE' then raise exception 'MANUAL_HISTORY_IMMUTABLE' using errcode='42501';end if;
 if tg_table_name='naitea_manual_payment_targets' then
  if (to_jsonb(new)-array['manual_paid_cents','updated_at']) is distinct from (to_jsonb(old)-array['manual_paid_cents','updated_at']) then raise exception 'MANUAL_QUOTE_IMMUTABLE' using errcode='42501';end if;
 else
  if old.entry_type<>'receipt' or old.reversed_at is not null or new.reversed_at is null or (to_jsonb(new)-'reversed_at') is distinct from (to_jsonb(old)-'reversed_at') or not exists(
   select 1 from public.naitea_manual_receipts r where r.reverses_id=old.id and r.entry_type='correction' and r.target_id=old.target_id and r.professional_id=old.professional_id and r.amount_cents=old.amount_cents and r.received_on=old.received_on and r.method=old.method and r.created_at=new.reversed_at
  ) then raise exception 'MANUAL_HISTORY_IMMUTABLE' using errcode='42501';end if;
 end if;
 return new;
end $$;
create trigger naitea_manual_quote_immutable before update or delete on public.naitea_manual_payment_targets for each row execute function naitea_private.guard_manual_receipt_history();
create trigger naitea_manual_history_immutable before update or delete on public.naitea_manual_receipts for each row execute function naitea_private.guard_manual_receipt_history();

create function naitea_private.check_manual_receipt_total() returns trigger
 language plpgsql security definer set search_path to '' as $$
declare tid uuid; stored integer; actual bigint;
begin
 if tg_table_name='naitea_manual_payment_targets' then tid:=new.id;else tid:=new.target_id;end if;
 select manual_paid_cents into stored from public.naitea_manual_payment_targets where id=tid;
 select coalesce(sum(amount_cents),0) into actual from public.naitea_manual_receipts where target_id=tid and entry_type='receipt' and reversed_at is null;
 if stored is distinct from actual then raise exception 'MANUAL_LEDGER_UNBALANCED' using errcode='23514';end if;
 return null;
end $$;
create constraint trigger naitea_manual_target_balanced after insert or update on public.naitea_manual_payment_targets deferrable initially deferred for each row execute function naitea_private.check_manual_receipt_total();
create constraint trigger naitea_manual_receipts_balanced after insert or update on public.naitea_manual_receipts deferrable initially deferred for each row execute function naitea_private.check_manual_receipt_total();

create function public.naitea_record_manual_receipt(p_kind text,p_booking uuid,p_amount integer,p_received_on date,p_method text,p_expected_due integer,p_request uuid)
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid:=auth.uid(); b public.naitea_bookings%rowtype; a public.naitea_appointments%rowtype;
 w public.naitea_workshops%rowtype; t public.naitea_manual_payment_targets%rowtype; prior public.naitea_manual_receipts%rowtype;
 online integer; total integer; remaining integer; eid uuid;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('workshop','appointment') or p_booking is null or p_amount is null or p_amount not between 1 and 1000000000 or p_received_on is null or p_received_on not between date '2000-01-01' and (now() at time zone 'Europe/Paris')::date or p_method is null or p_method not in ('cash','bank_transfer','cheque','card_terminal') or p_expected_due is null or p_expected_due not between 0 and 1000000000 or p_request is null then raise exception 'MANUAL_INVALID' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 select * into prior from public.naitea_manual_receipts where professional_id=uid and request_id=p_request;
 if found then
  select * into t from public.naitea_manual_payment_targets where id=prior.target_id and professional_id=uid;
  if prior.entry_type<>'receipt' or prior.amount_cents<>p_amount or prior.received_on<>p_received_on or prior.method<>p_method or prior.expected_due_cents<>p_expected_due or (case when p_kind='workshop' then t.workshop_booking_id else t.appointment_id end) is distinct from p_booking then raise exception 'MANUAL_REQUEST_CHANGED' using errcode='22023';end if;
  return jsonb_build_object('code','ALREADY_RECORDED','entry_id',prior.id);
 end if;
 if (select count(*) from public.naitea_manual_receipts where professional_id=uid and entry_type='receipt' and created_at>now()-interval '24 hours')>=100 then raise exception 'MANUAL_RATE_LIMIT' using errcode='22023';end if;
 if p_kind='appointment' then
  select * into a from public.naitea_appointments where id=p_booking and professional_id=uid and status='confirmed';
  if not found then raise exception 'MANUAL_UNAVAILABLE' using errcode='22023';end if;
  online:=a.amount_paid_cents;total:=a.price_cents;
  if a.payment_status='paid' then
   if not exists(select 1 from public.naitea_appointment_test_payments p where p.appointment_id=a.id and p.state='paid' and p.currency='eur' and p.settled_at is not null and p.amount_cents=online and online+a.balance_due_cents=total) then raise exception 'MANUAL_UNVERIFIED' using errcode='22023';end if;
  elsif a.payment_status<>'not_applicable' or online<>0 or exists(select 1 from public.naitea_appointment_test_payments p where p.appointment_id=a.id) then raise exception 'MANUAL_UNVERIFIED' using errcode='22023';end if;
 else
  select * into b from public.naitea_bookings where id=p_booking and status='confirmed';
  if not found then raise exception 'MANUAL_UNAVAILABLE' using errcode='22023';end if;
  select * into w from public.naitea_workshops where id=b.workshop_id and professional_id=uid;
  if not found then raise exception 'MANUAL_UNAVAILABLE' using errcode='22023';end if;
  online:=b.amount_paid_cents;
  if b.payment_status='paid' then
   if not exists(select 1 from public.naitea_workshop_test_payments p where p.booking_id=b.id and p.state='paid' and p.currency='eur' and p.settled_at is not null and p.amount_cents=online) then raise exception 'MANUAL_UNVERIFIED' using errcode='22023';end if;
   total:=online+b.balance_due_cents;
  elsif b.payment_status='not_applicable' and online=0 and not exists(select 1 from public.naitea_workshop_test_payments p where p.booking_id=b.id) then
   total:=case when b.balance_due_cents>0 then b.balance_due_cents else w.price_cents*b.seats end;
  else raise exception 'MANUAL_UNVERIFIED' using errcode='22023';end if;
 end if;
 select * into t from public.naitea_manual_payment_targets where professional_id=uid and (case when p_kind='workshop' then workshop_booking_id else appointment_id end)=p_booking for update;
 if not found then
  if total not between 1 and 1000000000 then raise exception 'MANUAL_INVALID' using errcode='22023';end if;
  insert into public.naitea_manual_payment_targets(professional_id,workshop_booking_id,appointment_id,quoted_total_cents)
   values(uid,case when p_kind='workshop' then p_booking end,case when p_kind='appointment' then p_booking end,total) returning * into t;
 end if;
 remaining:=t.quoted_total_cents-online-t.manual_paid_cents;
 if remaining<>p_expected_due then raise exception 'MANUAL_BALANCE_CHANGED' using errcode='22023';end if;
 if p_amount>remaining then raise exception 'MANUAL_AMOUNT_EXCEEDED' using errcode='22023';end if;
 insert into public.naitea_manual_receipts(target_id,professional_id,entry_type,amount_cents,method,received_on,expected_due_cents,request_id,created_by)
  values(t.id,uid,'receipt',p_amount,p_method,p_received_on,p_expected_due,p_request,uid) returning id into eid;
 update public.naitea_manual_payment_targets set manual_paid_cents=manual_paid_cents+p_amount,updated_at=now() where id=t.id;
 return jsonb_build_object('code','RECORDED','entry_id',eid);
end $$;

create function public.naitea_correct_manual_receipt(p_entry uuid,p_reason text,p_request uuid)
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid:=auth.uid(); original public.naitea_manual_receipts%rowtype; prior public.naitea_manual_receipts%rowtype;
 t public.naitea_manual_payment_targets%rowtype; eid uuid; correction_time timestamptz;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_entry is null or p_request is null or p_reason is null or p_reason not in ('amount_error','date_error','method_error','duplicate','not_received') then raise exception 'MANUAL_INVALID' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 select * into prior from public.naitea_manual_receipts where professional_id=uid and request_id=p_request;
 if found then
  if prior.entry_type<>'correction' or prior.reverses_id is distinct from p_entry or prior.reason<>p_reason then raise exception 'MANUAL_REQUEST_CHANGED' using errcode='22023';end if;
  return jsonb_build_object('code','ALREADY_CORRECTED','entry_id',prior.id);
 end if;
 select * into original from public.naitea_manual_receipts where id=p_entry and professional_id=uid and entry_type='receipt' for update;
 if not found then raise exception 'MANUAL_UNAVAILABLE' using errcode='22023';end if;
 if original.reversed_at is not null then raise exception 'MANUAL_ALREADY_CORRECTED' using errcode='22023';end if;
 select * into t from public.naitea_manual_payment_targets where id=original.target_id and professional_id=uid for update;
 if not found or t.manual_paid_cents<original.amount_cents then raise exception 'MANUAL_UNVERIFIED' using errcode='22023';end if;
 insert into public.naitea_manual_receipts(target_id,professional_id,entry_type,amount_cents,method,received_on,expected_due_cents,request_id,created_by,reverses_id,reason)
  values(t.id,uid,'correction',original.amount_cents,original.method,original.received_on,original.expected_due_cents,p_request,uid,original.id,p_reason) returning id,created_at into eid,correction_time;
 update public.naitea_manual_receipts set reversed_at=correction_time where id=original.id;
 update public.naitea_manual_payment_targets set manual_paid_cents=manual_paid_cents-original.amount_cents,updated_at=now() where id=t.id;
 return jsonb_build_object('code','CORRECTED','entry_id',eid);
end $$;
revoke all on function public.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid),public.naitea_correct_manual_receipt(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid),public.naitea_correct_manual_receipt(uuid,text,uuid) to authenticated;

-- Match the existing protection for a Stripe-paid reservation: an ordinary
-- cancellation must not silently discard an acknowledged manual settlement.
create function naitea_private.guard_manual_paid_cancellation() returns trigger
 language plpgsql security definer set search_path to '' as $$
declare uid uuid;
begin
 if new.status<>'cancelled' or old.status='cancelled' then return new;end if;
 if tg_table_name='naitea_appointments' then uid:=old.professional_id;
 else select professional_id into uid from public.naitea_workshops where id=old.workshop_id;end if;
 perform naitea_private.schedule_lock(uid);
 if exists(select 1 from public.naitea_manual_payment_targets t where t.professional_id=uid and t.manual_paid_cents>0 and (case when tg_table_name='naitea_appointments' then t.appointment_id else t.workshop_booking_id end)=old.id) then raise exception 'MANUAL_PAYMENT_DECLARED' using errcode='23514';end if;
 return new;
end $$;
create trigger naitea_manual_appointment_cancel_guard before update of status on public.naitea_appointments for each row execute function naitea_private.guard_manual_paid_cancellation();
create trigger naitea_manual_booking_cancel_guard before update of status on public.naitea_bookings for each row execute function naitea_private.guard_manual_paid_cancellation();
revoke all on function naitea_private.guard_manual_receipt_history(),naitea_private.check_manual_receipt_total(),naitea_private.guard_manual_paid_cancellation() from public,anon,authenticated,service_role;

-- Preserve the existing agenda shape and add the separately declared amount.
create or replace function public.naitea_my_agenda(p_day date,p_days integer) returns jsonb
 language plpgsql stable set search_path to '' as $$
declare uid uuid:=auth.uid();a timestamptz;b timestamptz;result jsonb;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_day is null or p_days is null or p_days not between 1 and 42 or p_day not between date '2000-01-01' and date '2100-12-31' then raise exception 'INVALID_PERIOD' using errcode='22023';end if;
 a:=p_day::timestamp at time zone 'Europe/Paris';b:=(p_day+p_days)::timestamp at time zone 'Europe/Paris';
 select jsonb_build_object('appointments',coalesce((select jsonb_agg(jsonb_build_object(
 'id',r.id,'title',r.service_title,'starts_at',r.starts_at,'ends_at',r.ends_at,'busy_until',r.busy_until,'modality',r.modality,'location_label',r.location_label,'location_details',r.location_details,'status',r.status,'price_cents',r.price_cents,'payment_status',r.payment_status,'amount_paid_cents',r.amount_paid_cents,'balance_due_cents',r.balance_due_cents,'coparent_present',r.coparent_present,'booking_source',r.booking_source,'confirmation_email_status',r.confirmation_email_status,'family_name',concat_ws(' ',f.first_name,f.last_name),
 'manual_paid_cents',coalesce(t.manual_paid_cents,0),'quoted_total_cents',coalesce(t.quoted_total_cents,r.price_cents),'remaining_due_cents',greatest(0,coalesce(t.quoted_total_cents,r.price_cents)-r.amount_paid_cents-coalesce(t.manual_paid_cents,0))) order by r.starts_at)
 from public.naitea_appointments r join public.naitea_families f on f.id=r.family_id and f.professional_id=uid left join public.naitea_manual_payment_targets t on t.appointment_id=r.id and t.professional_id=uid
 where r.professional_id=uid and r.starts_at>=a and r.starts_at<b),'[]'::jsonb),
 'workshops',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'title',w.title,'starts_at',w.starts_at,'duration_label',w.duration_label,'status',w.status) order by w.starts_at) from public.naitea_workshops w where w.professional_id=uid and w.starts_at>=a and w.starts_at<b and w.status in ('draft','published','cancelled')),'[]'::jsonb),
 'absences',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'closed_date',c.closed_date,'end_date',c.end_date) order by c.closed_date) from public.naitea_service_closed_days c where c.professional_id=uid and c.closed_date<p_day+p_days and c.end_date>=p_day),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.naitea_my_agenda(date,integer) from public,anon;
grant execute on function public.naitea_my_agenda(date,integer) to authenticated;
notify pgrst,'reload schema';
