-- Gift purchases are isolated test transactions. No booking or live balance is created.
begin;
create schema naitea_gift_checkout_private;
revoke all on schema naitea_gift_checkout_private from public,anon,authenticated,service_role;
grant usage on schema naitea_gift_checkout_private to authenticated,service_role;
create table naitea_gift_checkout_private.settings(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into naitea_gift_checkout_private.settings values(true,false);
create table naitea_gift_checkout_private.purchases(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references auth.users(id) on delete cascade,
 model_slug uuid not null,model_revision uuid not null,document jsonb not null check(octet_length(document::text)<=4194304),
 request_id uuid not null,request_fingerprint text not null check(request_fingerprint ~ '^[a-f0-9]{64}$'),return_hash text unique not null check(return_hash ~ '^[a-f0-9]{64}$'),
 recipient text not null,sender_name text not null check(length(sender_name) between 1 and 100),recipient_name text not null check(length(recipient_name) between 1 and 100),message text not null check(length(message)<=400),
 offer_id uuid,title text not null,amount_cents integer not null check(amount_cents between 500 and 100000),months integer not null check(months between 1 and 24),
 stripe_account text not null check(stripe_account ~ '^acct_[A-Za-z0-9]+$'),session_id text unique check(session_id ~ '^cs_test_[A-Za-z0-9_]+$'),payment_intent text check(payment_intent ~ '^pi_[A-Za-z0-9]+$'),
 state text not null default 'pending' check(state in('pending','paid','expired','failed')),
 expires_at timestamptz not null default date_trunc('second',now()+interval '35 minutes'),creation_attempts integer not null default 0 check(creation_attempts between 0 and 20),
 code text unique check(code ~ '^TEST-[A-F0-9]{32}$'),paid_at timestamptz,gift_expires_at timestamptz,
 refund_id text unique check(refund_id ~ '^re_[A-Za-z0-9]+$'),refund_status text check(refund_status in('requested','pending','succeeded','failed','canceled')),
 mail_id uuid not null default gen_random_uuid(),mail_state text not null default 'waiting' check(mail_state in('waiting','sending','accepted','uncertain','failed')),mail_diagnostic jsonb,
 refund_mail_id uuid not null default gen_random_uuid(),refund_mail_state text not null default 'waiting' check(refund_mail_state in('waiting','sending','accepted','uncertain','failed')),refund_mail_diagnostic jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(professional_id,request_id)
);
create index naitea_gift_purchase_owner_created on naitea_gift_checkout_private.purchases(professional_id,created_at desc);
alter table naitea_gift_checkout_private.settings enable row level security;
alter table naitea_gift_checkout_private.purchases enable row level security;
revoke all on all tables in schema naitea_gift_checkout_private from public,anon,authenticated,service_role;

create function naitea_gift_checkout_private.allowed(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from naitea_gift_checkout_private.settings where singleton),false)
 and coalesce((select enabled from naitea_gift_private.settings where singleton),false)
 and coalesce(naitea_payment_test_private.allowed(p_owner),false)
 and exists(select 1 from public.naitea_stripe_test_accounts where professional_id=p_owner)
 and exists(select 1 from auth.users where id=p_owner and email_confirmed_at is not null)
$$;
create function naitea_gift_checkout_private.context(p_slug uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('owner',m.professional_id,'revision',m.revision,'account',a.stripe_account_id,'recipient',lower(u.email),'document',m.document)
 from naitea_gift_private.models m join auth.users u on u.id=m.professional_id join public.naitea_stripe_test_accounts a on a.professional_id=m.professional_id
 where m.public_slug=p_slug and m.published and naitea_gift_checkout_private.allowed(m.professional_id) and coalesce(m.document->'config'->'enabled','true')='true'::jsonb
$$;
create function naitea_gift_checkout_private.prepare(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare m naitea_gift_private.models;r naitea_gift_checkout_private.purchases;cfg jsonb;req uuid;fp text;v_email text;oid uuid;price integer;label text;acct text;begin
 if not naitea_gift_private.keys(p_input,array['slug','revision','request','returnHash','email','sender','recipient','message','offer','amount','test','privacy'])
 or octet_length(p_input::text)>4096 or p_input->'test' is distinct from 'true'::jsonb or p_input->>'privacy' is distinct from 'gift-test-2026-12-11'
 or not coalesce(p_input->>'returnHash' ~ '^[a-f0-9]{64}$',false) or jsonb_typeof(p_input->'amount') is distinct from 'number' or (p_input->>'amount')::numeric<>trunc((p_input->>'amount')::numeric)
 or jsonb_typeof(p_input->'email') is distinct from 'string' or jsonb_typeof(p_input->'sender') is distinct from 'string' or jsonb_typeof(p_input->'recipient') is distinct from 'string' or jsonb_typeof(p_input->'message') is distinct from 'string'
 or length(btrim(p_input->>'sender')) not between 1 and 100 or length(btrim(p_input->>'recipient')) not between 1 and 100 or length(p_input->>'message')>400 or (p_input->>'sender')~'[[:cntrl:]]' or (p_input->>'recipient')~'[[:cntrl:]]' or (p_input->>'message')~'[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]' then return jsonb_build_object('code','INVALID');end if;
 req:=(p_input->>'request')::uuid;v_email:=lower(btrim(p_input->>'email'));fp:=encode(sha256(convert_to(p_input::text,'UTF8')),'hex');
 -- One owner lock serializes pending limits, retries and publication snapshots.
 select * into m from naitea_gift_private.models where public_slug=(p_input->>'slug')::uuid;
 if not found or not naitea_gift_checkout_private.allowed(m.professional_id) then return jsonb_build_object('code','NOT_OPEN');end if;
 perform pg_advisory_xact_lock(hashtextextended('gift-test:'||m.professional_id::text,0));
 if not exists(select 1 from auth.users where id=m.professional_id and email_confirmed_at is not null and lower(email)=v_email) then return jsonb_build_object('code','TEST_EMAIL_REQUIRED');end if;
 select * into r from naitea_gift_checkout_private.purchases where professional_id=m.professional_id and request_id=req;
 if found then
  if r.request_fingerprint=fp and r.return_hash=p_input->>'returnHash' then return jsonb_build_object('code','HELD','purchase',to_jsonb(r)-'document');end if;
  return jsonb_build_object('code','ALREADY_REQUESTED');
 end if;
 select * into m from naitea_gift_private.models where professional_id=m.professional_id for share;
 cfg:=m.document->'config';
 if not m.published or coalesce(cfg->'enabled','true')<>'true'::jsonb or m.revision is distinct from (p_input->>'revision')::uuid then return jsonb_build_object('code','CHANGED');end if;
 if exists(select 1 from naitea_gift_checkout_private.purchases where professional_id=m.professional_id and state='pending') then return jsonb_build_object('code','PENDING');end if;
 if (select count(*) from naitea_gift_checkout_private.purchases where professional_id=m.professional_id and created_at>now()-interval '1 day')>=10 then return jsonb_build_object('code','RATE_LIMIT');end if;
 price:=(p_input->>'amount')::integer;
 if p_input->'offer'='null'::jsonb then
  if coalesce(cfg->'custom','true')<>'true'::jsonb or price not between (coalesce(cfg->>'min','5')::numeric*100) and (coalesce(cfg->>'max','1000')::numeric*100) then return jsonb_build_object('code','CHANGED');end if;
  label:='Montant au choix';
 else
  oid:=(p_input->>'offer')::uuid;
  if cfg->'offers'<>'true'::jsonb then return jsonb_build_object('code','CHANGED');end if;
  select s.price_cents,s.title into price,label from public.naitea_services s where s.id=oid and s.professional_id=m.professional_id and s.status='active'
   and exists(select 1 from jsonb_array_elements(m.document->'offers') o where o->>'id'=s.id::text and (o->>'price')::numeric*100=s.price_cents);
  if price is null or price is distinct from (p_input->>'amount')::integer then return jsonb_build_object('code','CHANGED');end if;
 end if;
 if price not between 500 and 100000 then return jsonb_build_object('code','CHANGED');end if;
 select stripe_account_id into acct from public.naitea_stripe_test_accounts where professional_id=m.professional_id;
 insert into naitea_gift_checkout_private.purchases(professional_id,model_slug,model_revision,document,request_id,request_fingerprint,return_hash,recipient,sender_name,recipient_name,message,offer_id,title,amount_cents,months,stripe_account)
 values(m.professional_id,m.public_slug,m.revision,m.document,req,fp,p_input->>'returnHash',v_email,btrim(p_input->>'sender'),btrim(p_input->>'recipient'),p_input->>'message',oid,label,price,(cfg->>'months')::integer,acct) returning * into r;
 return jsonb_build_object('code','HELD','purchase',to_jsonb(r)-'document');
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('code','INVALID');end$$;

create function naitea_gift_checkout_private.worker(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare r naitea_gift_checkout_private.purchases;outcome text;begin
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4096 then raise exception 'INVALID_REQUEST';end if;
 if p_action not in('event_get','settle','refund_event') and not coalesce(naitea_payment_test_private.allowed(p_owner),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 select * into r from naitea_gift_checkout_private.purchases where id=p_id and (p_action in('event_get','settle','refund_event') or professional_id=p_owner) for update;
 if not found or p_action in('event_get','settle','refund_event') and r.stripe_account is distinct from p_input->>'account' then return null;end if;
 case p_action
 when 'get','event_get' then null;
 when 'claim' then
  if r.state='pending' and r.session_id is null and r.expires_at>statement_timestamp() and r.creation_attempts<20 then update naitea_gift_checkout_private.purchases set creation_attempts=creation_attempts+1 where id=r.id returning * into r;end if;
 when 'bind' then
  if (p_input-'session')<>'{}'::jsonb or not coalesce(p_input->>'session' ~ '^cs_test_[A-Za-z0-9_]+$',false) or r.state<>'pending' or r.session_id is not null and r.session_id<>p_input->>'session' then raise exception 'GIFT_PAYMENT_MISMATCH';end if;
  update naitea_gift_checkout_private.purchases set session_id=p_input->>'session' where id=r.id returning * into r;
 when 'abort' then
  if r.state='pending' and r.session_id is null and r.creation_attempts=1 then update naitea_gift_checkout_private.purchases set state='failed' where id=r.id returning * into r;end if;
 when 'clear_missing' then
  if r.state='pending' and r.session_id is null and r.expires_at+interval '1 minute'<statement_timestamp() then update naitea_gift_checkout_private.purchases set state='failed' where id=r.id returning * into r;end if;
 when 'settle' then
  if not naitea_gift_private.keys(p_input,array['account','session','amount','currency','outcome','paymentIntent']) or not coalesce(p_input->>'session' ~ '^cs_test_[A-Za-z0-9_]+$',false) or jsonb_typeof(p_input->'amount') is distinct from 'number' or (p_input->>'amount')::numeric<>r.amount_cents or p_input->>'currency' is distinct from 'eur' or not coalesce(p_input->>'outcome' in('paid','expired','failed'),false) or r.session_id is not null and r.session_id<>p_input->>'session' then raise exception 'GIFT_PAYMENT_MISMATCH';end if;
  if r.state='paid' or r.state<>'pending' and p_input->>'outcome'<>'paid' then return to_jsonb(r)-'document';end if;
  outcome:=p_input->>'outcome';
  if outcome='paid' and not coalesce(p_input->>'paymentIntent' ~ '^pi_[A-Za-z0-9]+$',false) then raise exception 'GIFT_PAYMENT_MISMATCH';end if;
  update naitea_gift_checkout_private.purchases set state=outcome,session_id=p_input->>'session',payment_intent=case when outcome='paid' then p_input->>'paymentIntent' else null end,
   code=case when outcome='paid' then coalesce(code,'TEST-'||upper(replace(gen_random_uuid()::text,'-',''))) else code end,
   paid_at=case when outcome='paid' then coalesce(paid_at,now()) else paid_at end,gift_expires_at=case when outcome='paid' then coalesce(gift_expires_at,now()+make_interval(months=>months)) else gift_expires_at end
  where id=r.id returning * into r;
 when 'refund_claim' then
  if r.state<>'paid' then raise exception 'GIFT_PAYMENT_MISMATCH';end if;
  if r.refund_status is null then update naitea_gift_checkout_private.purchases set refund_status='requested' where id=r.id returning * into r;end if;
 when 'refund','refund_event' then
  if r.state<>'paid' or not naitea_gift_private.keys(p_input,array['account','refund','status']) or not coalesce(p_input->>'refund' ~ '^re_[A-Za-z0-9]+$',false) or not coalesce(p_input->>'status' in('pending','succeeded','failed','canceled'),false) or r.refund_id is not null and r.refund_id<>p_input->>'refund' then raise exception 'GIFT_PAYMENT_MISMATCH';end if;
  if r.refund_status<>'succeeded' or r.refund_status is null then update naitea_gift_checkout_private.purchases set refund_id=p_input->>'refund',refund_status=p_input->>'status' where id=r.id returning * into r;end if;
 when 'mail_claim' then
  -- The test recipient must still be the verified account holder.
  if not exists(select 1 from auth.users where id=r.professional_id and email_confirmed_at is not null and lower(email)=r.recipient) then return null;end if;
  if p_input->>'event'='confirmed' and r.state='paid' and r.refund_status is null and r.mail_state='waiting' then update naitea_gift_checkout_private.purchases set mail_state='sending' where id=r.id returning * into r;
  elsif p_input->>'event'='refunded' and r.refund_status='succeeded' and r.refund_mail_state='waiting' then update naitea_gift_checkout_private.purchases set refund_mail_state='sending' where id=r.id returning * into r;
  else return null;end if;
 when 'mail_result' then
  if not naitea_gift_private.keys(p_input,array['event','state','diagnostic']) or not coalesce(p_input->>'event' in('confirmed','refunded'),false) or not coalesce(p_input->>'state' in('accepted','uncertain','failed'),false) or jsonb_typeof(p_input->'diagnostic') is distinct from 'object' or octet_length((p_input->'diagnostic')::text)>2048 or (p_input->'diagnostic')::text ~ '(sk|rk|pk)_(test|live)_[A-Za-z0-9]|sb_secret_[A-Za-z0-9]|whsec_[A-Za-z0-9]' then raise exception 'INVALID_REQUEST';end if;
  if p_input->>'event'='confirmed' and r.mail_state='sending' then update naitea_gift_checkout_private.purchases set mail_state=p_input->>'state',mail_diagnostic=p_input->'diagnostic' where id=r.id returning * into r;
  elsif p_input->>'event'='refunded' and r.refund_mail_state='sending' then update naitea_gift_checkout_private.purchases set refund_mail_state=p_input->>'state',refund_mail_diagnostic=p_input->'diagnostic' where id=r.id returning * into r;end if;
 else raise exception 'INVALID_REQUEST';
 end case;
 update naitea_gift_checkout_private.purchases set updated_at=now() where id=r.id;
 return to_jsonb(r)-'document';
end$$;
create function naitea_gift_checkout_private.lookup(p_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(r) from naitea_gift_checkout_private.purchases r where return_hash=p_hash and p_hash ~ '^[a-f0-9]{64}$' and created_at>now()-interval '2 years'
$$;
create function naitea_gift_checkout_private.workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();rows jsonb;link text;begin
 perform naitea_access_private.require_member();
 if not coalesce(naitea_payment_test_private.allowed(uid),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 select '/bon-cadeau.html#modele='||public_slug::text into link from naitea_gift_private.models where professional_id=uid and published;
 select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc),'[]') into rows from (select id,model_slug,request_id,title,amount_cents,state,refund_status,mail_state,refund_mail_state,created_at from naitea_gift_checkout_private.purchases where professional_id=uid order by created_at desc limit 30) x;
 return jsonb_build_object('owner',uid,'enabled',naitea_gift_checkout_private.allowed(uid),'path',link,'purchases',rows);
end$$;
create function public.naitea_gift_checkout_context(p_slug uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.context($1)$$;
create function public.naitea_prepare_gift_checkout(p_input jsonb) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.prepare($1)$$;
create function public.naitea_gift_checkout_worker(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.worker($1,$2,$3,$4)$$;
create function public.naitea_gift_checkout_lookup(p_hash text) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.lookup($1)$$;
create function public.naitea_gift_checkout_workspace() returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.workspace()$$;
revoke all on all functions in schema naitea_gift_checkout_private from public,anon,authenticated,service_role;
grant execute on function naitea_gift_checkout_private.context(uuid),naitea_gift_checkout_private.prepare(jsonb),naitea_gift_checkout_private.worker(text,uuid,uuid,jsonb),naitea_gift_checkout_private.lookup(text) to service_role;
grant execute on function naitea_gift_checkout_private.workspace() to authenticated;
revoke all on function public.naitea_gift_checkout_context(uuid),public.naitea_prepare_gift_checkout(jsonb),public.naitea_gift_checkout_worker(text,uuid,uuid,jsonb),public.naitea_gift_checkout_lookup(text),public.naitea_gift_checkout_workspace() from public,anon,authenticated,service_role;
grant execute on function public.naitea_gift_checkout_context(uuid),public.naitea_prepare_gift_checkout(jsonb),public.naitea_gift_checkout_worker(text,uuid,uuid,jsonb),public.naitea_gift_checkout_lookup(text) to service_role;
grant execute on function public.naitea_gift_checkout_workspace() to authenticated;
notify pgrst,'reload schema';
commit;
