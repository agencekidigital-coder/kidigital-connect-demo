-- A separate ledger for authenticated, explicitly authorized professional test payments.
-- No appointment, booking, family, availability or financial production row is changed.
begin;
create schema naitea_payment_test_private;
revoke all on schema naitea_payment_test_private from public,anon,authenticated,service_role;
grant usage on schema naitea_payment_test_private to authenticated,service_role;
create table naitea_payment_test_private.settings(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into naitea_payment_test_private.settings(singleton) values(true);
create table naitea_payment_test_private.testers(professional_id uuid primary key references auth.users(id) on delete cascade,enabled boolean not null default true);
create table naitea_payment_test_private.trials(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,source_service uuid references public.naitea_services(id) on delete set null,title text not null,
 starts_at timestamptz not null,duration_minutes integer not null,total_cents integer not null check(total_cents between 50 and 10000000),
 amount_cents integer not null check(amount_cents between 50 and total_cents),scenario text not null check(scenario in('full','deposit')),
 recipient text not null,send_email boolean not null default false,
 stripe_account text not null check(stripe_account ~ '^acct_[A-Za-z0-9]+$'),session_id text unique check(session_id ~ '^cs_test_[A-Za-z0-9_]+$'),payment_intent text,
 state text not null default 'prepared' check(state in('prepared','creating','pending','paid','expired','failed')),
 expires_at timestamptz not null default now()+interval '35 minutes',created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 refund_id text unique,refund_status text check(refund_status in('pending','succeeded','failed','canceled')),
 creation_attempts integer not null default 0 check(creation_attempts between 0 and 20),
 mail_id uuid not null default gen_random_uuid(),mail_state text not null default 'not_requested' check(mail_state in('not_requested','waiting','sending','accepted','uncertain','failed')),
 unique(professional_id,request_id)
);
create index naitea_payment_test_owner_created on naitea_payment_test_private.trials(professional_id,created_at desc);
create index naitea_payment_test_pending on naitea_payment_test_private.trials(state) where state in('creating','pending');
alter table naitea_payment_test_private.settings enable row level security;
alter table naitea_payment_test_private.testers enable row level security;
alter table naitea_payment_test_private.trials enable row level security;
revoke all on all tables in schema naitea_payment_test_private from public,anon,authenticated,service_role;
create function naitea_payment_test_private.allowed(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from naitea_payment_test_private.settings where singleton),false)
 and exists(select 1 from naitea_payment_test_private.testers where professional_id=p_owner and enabled)
 and naitea_access_private.owner_allowed(p_owner)
 and exists(select 1 from naitea_access_private.members where professional_id=p_owner and status='active')
$$;
create function naitea_payment_test_private.workspace(p_action text,p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();r naitea_payment_test_private.trials;s public.naitea_services;acct text;rid uuid;when_at timestamptz;result jsonb;
 begin
 perform naitea_access_private.require_member();
 if not naitea_payment_test_private.allowed(uid) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 if jsonb_typeof(p_input)<>'object' or octet_length(p_input::text)>2048 then raise exception 'INVALID_REQUEST';end if;
 select stripe_account_id into acct from public.naitea_stripe_test_accounts where professional_id=uid;
 if p_action='read' then
  if p_input<>'{}'::jsonb then raise exception 'INVALID_REQUEST';end if;
  return jsonb_build_object('owner',uid,'account',acct,'services',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'price_cents',price_cents,'duration_minutes',duration_minutes) order by title,id) from (select id,title,price_cents,duration_minutes from public.naitea_services where professional_id=uid and status in('active','draft') and price_cents>=50 order by title,id limit 40) s),'[]'::jsonb),'trials',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'starts_at',starts_at,'duration_minutes',duration_minutes,'total_cents',total_cents,'amount_cents',amount_cents,'scenario',scenario,'state',state,'refund_status',refund_status,'mail_state',mail_state,'expires_at',expires_at) order by created_at desc,id) from (select * from naitea_payment_test_private.trials where professional_id=uid order by created_at desc,id limit 20) t),'[]'::jsonb));
 elsif p_action='prepare' then
  if (p_input-array['service','scenario','startsAt','requestId','sendEmail'])<>'{}'::jsonb or not p_input ?& array['service','scenario','startsAt','requestId','sendEmail'] or jsonb_typeof(p_input->'sendEmail')<>'boolean' or not coalesce(p_input->>'scenario' in('full','deposit'),false) then raise exception 'INVALID_REQUEST';end if;
  if acct is null then raise exception 'STRIPE_NOT_CONNECTED';end if;
  rid:=(p_input->>'requestId')::uuid;when_at:=(p_input->>'startsAt')::timestamptz;
  -- Serialize this owner before checking pending trials and idempotent retries.
  perform 1 from naitea_payment_test_private.testers where professional_id=uid for update;
  select * into r from naitea_payment_test_private.trials where professional_id=uid and request_id=rid;
  if found then
   if r.source_service is distinct from (p_input->>'service')::uuid or r.scenario<>p_input->>'scenario' or r.starts_at<>when_at or r.send_email<>(p_input->>'sendEmail')::boolean then raise exception 'PAYMENT_TEST_CHANGED';end if;
   return jsonb_build_object('owner',uid,'trial',to_jsonb(r));
  end if;
  if exists(select 1 from naitea_payment_test_private.trials where professional_id=uid and state in('prepared','creating','pending')) then raise exception 'PAYMENT_TEST_PENDING';end if;
  if (select count(*) from naitea_payment_test_private.trials where professional_id=uid and created_at>now()-interval '1 day')>=10 then raise exception 'PAYMENT_TEST_LIMIT';end if;
  if when_at<statement_timestamp()+interval '1 hour' or when_at>statement_timestamp()+interval '90 days' then raise exception 'PAYMENT_TEST_DATE';end if;
  select * into s from public.naitea_services where id=(p_input->>'service')::uuid and professional_id=uid and status in('active','draft') and price_cents between 50 and 10000000 for share;
  if not found or p_input->>'scenario'='deposit' and s.price_cents<100 then raise exception 'PAYMENT_TEST_SERVICE';end if;
  insert into naitea_payment_test_private.trials(professional_id,request_id,source_service,title,starts_at,duration_minutes,total_cents,amount_cents,scenario,recipient,send_email,stripe_account)
  select uid,rid,s.id,s.title,when_at,s.duration_minutes,s.price_cents,case when p_input->>'scenario'='deposit' then greatest(50,least(s.price_cents-50,round(s.price_cents*.30)::integer)) else s.price_cents end,p_input->>'scenario',lower(u.email),(p_input->>'sendEmail')::boolean,acct from auth.users u where u.id=uid
  returning * into r;
  return jsonb_build_object('owner',uid,'trial',to_jsonb(r));
 else raise exception 'INVALID_REQUEST';end if;
 exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then raise exception 'INVALID_REQUEST';end;$$;
create function naitea_payment_test_private.worker(p_action text,p_owner uuid default null,p_id uuid default null,p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
 declare r naitea_payment_test_private.trials;acct text;newstate text;begin
 if not coalesce((select enabled from naitea_payment_test_private.settings where singleton),false) then raise exception 'PAYMENT_TEST_DISABLED';end if;
 if jsonb_typeof(p_input)<>'object' or octet_length(p_input::text)>8192 then raise exception 'INVALID_REQUEST';end if;
 if p_action='account_bind' then
  if not naitea_payment_test_private.allowed(p_owner) or not p_input ? 'account' or (p_input-'account')<>'{}'::jsonb or not coalesce(p_input->>'account' ~ '^acct_[A-Za-z0-9]+$',false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
  insert into public.naitea_stripe_test_accounts(professional_id,stripe_account_id) values(p_owner,p_input->>'account') on conflict(professional_id) do nothing;
  select stripe_account_id into acct from public.naitea_stripe_test_accounts where professional_id=p_owner;
  if acct is distinct from p_input->>'account' then raise exception 'PAYMENT_TEST_CHANGED';end if;
  return jsonb_build_object('account',acct);
 end if;
 if p_action not in('event_get','settle','refund_event') and not naitea_payment_test_private.allowed(p_owner) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 select * into r from naitea_payment_test_private.trials where id=p_id and (p_action in('event_get','settle','refund_event') or professional_id=p_owner) for update;
 if not found then return null;end if;
 if p_action in('event_get','settle','refund_event') and r.stripe_account is distinct from p_input->>'account' then return null;end if;
 case p_action
 when 'get' then null;
 when 'event_get' then null;
 when 'claim' then
  if r.state in('prepared','creating') and r.expires_at>statement_timestamp() and r.creation_attempts<20 then
   update naitea_payment_test_private.trials set state='creating',creation_attempts=creation_attempts+1,updated_at=now() where id=r.id returning * into r;
  end if;
 when 'bind' then
  if (p_input-'session')<>'{}'::jsonb or not coalesce(p_input->>'session' ~ '^cs_test_[A-Za-z0-9_]+$',false) then raise exception 'INVALID_REQUEST';end if;
  if r.session_id is not null then if r.session_id=p_input->>'session' then return to_jsonb(r);else raise exception 'PAYMENT_TEST_CHANGED';end if;end if;
  if r.state<>'creating' then raise exception 'PAYMENT_TEST_CHANGED';end if;
  update naitea_payment_test_private.trials set session_id=p_input->>'session',state='pending',updated_at=now() where id=r.id returning * into r;
 when 'cancel_prepared' then
  if r.state='prepared' and r.session_id is null then update naitea_payment_test_private.trials set state='failed',updated_at=now() where id=r.id returning * into r;end if;
 when 'clear_missing' then
  if r.state='creating' and r.session_id is null and r.expires_at+interval '1 minute'<statement_timestamp() then update naitea_payment_test_private.trials set state='failed',updated_at=now() where id=r.id returning * into r;end if;
 when 'abort' then
  if r.state='creating' and r.session_id is null and r.creation_attempts=1 then update naitea_payment_test_private.trials set state='failed',updated_at=now() where id=r.id returning * into r;end if;
 when 'settle' then
  if (p_input-array['account','session','amount','currency','outcome','paymentIntent'])<>'{}'::jsonb or not p_input ?& array['account','session','amount','currency','outcome','paymentIntent'] or not coalesce(p_input->>'session' ~ '^cs_test_[A-Za-z0-9_]+$',false) or jsonb_typeof(p_input->'amount')<>'number' or (p_input->>'amount')::numeric<>r.amount_cents or p_input->>'currency'<>'eur' or not coalesce(p_input->>'outcome' in('paid','expired','failed'),false) or r.session_id is not null and r.session_id<>p_input->>'session' then raise exception 'PAYMENT_TEST_MISMATCH';end if;
  if r.state='paid' or r.state in('expired','failed') and p_input->>'outcome'<>'paid' then return to_jsonb(r);end if;
  if r.state not in('creating','pending','expired','failed') then raise exception 'PAYMENT_TEST_CHANGED';end if;
  newstate:=p_input->>'outcome';
  if newstate='paid' and not coalesce(p_input->>'paymentIntent' ~ '^pi_[A-Za-z0-9]+$',false) then raise exception 'PAYMENT_TEST_MISMATCH';end if;
  update naitea_payment_test_private.trials set state=newstate,session_id=p_input->>'session',payment_intent=case when newstate='paid' then p_input->>'paymentIntent' else null end,mail_state=case when newstate='paid' and send_email then 'waiting' else mail_state end,updated_at=now() where id=r.id returning * into r;
 when 'mail_claim' then
  if r.state<>'paid' or r.mail_state<>'waiting' then return null;end if;
  update naitea_payment_test_private.trials set mail_state='sending',updated_at=now() where id=r.id returning * into r;
 when 'mail_result' then
  if r.mail_state='sending' and p_input->>'status' in('accepted','uncertain','failed') then update naitea_payment_test_private.trials set mail_state=p_input->>'status',updated_at=now() where id=r.id returning * into r;end if;
 when 'refund', 'refund_event' then
  if r.state<>'paid' or r.payment_intent is null or not coalesce(p_input->>'refund' ~ '^re_[A-Za-z0-9]+$',false) or not coalesce(p_input->>'status' in('pending','succeeded','failed','canceled'),false) or r.refund_id is not null and r.refund_id<>p_input->>'refund' then raise exception 'PAYMENT_TEST_MISMATCH';end if;
  if r.refund_status='succeeded' then return to_jsonb(r);end if;
  update naitea_payment_test_private.trials set refund_id=p_input->>'refund',refund_status=p_input->>'status',updated_at=now() where id=r.id returning * into r;
 else raise exception 'INVALID_REQUEST';
 end case;
 return to_jsonb(r);
 exception when invalid_text_representation then raise exception 'INVALID_REQUEST';end;$$;
create function public.naitea_payment_test_workspace(p_action text,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_payment_test_private.workspace(p_action,p_input)$$;
create function public.naitea_payment_test_worker(p_action text,p_owner uuid default null,p_id uuid default null,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_payment_test_private.worker(p_action,p_owner,p_id,p_input)$$;
revoke all on all functions in schema naitea_payment_test_private from public,anon,authenticated,service_role;
revoke all on function public.naitea_payment_test_workspace(text,jsonb),public.naitea_payment_test_worker(text,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_payment_test_private.workspace(text,jsonb),public.naitea_payment_test_workspace(text,jsonb) to authenticated;
grant execute on function naitea_payment_test_private.worker(text,uuid,uuid,jsonb),public.naitea_payment_test_worker(text,uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
