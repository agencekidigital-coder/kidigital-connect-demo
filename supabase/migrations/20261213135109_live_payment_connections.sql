-- Separate live Connect ownership and readiness; no test account is copied.
begin;
create schema naitea_live_payments_private;
revoke all on schema naitea_live_payments_private from public,anon,authenticated,service_role;
grant usage on schema naitea_live_payments_private to authenticated,service_role;
create table naitea_live_payments_private.settings(
 singleton boolean primary key default true check(singleton),enabled boolean not null default false,
 platform_account text check(platform_account ~ '^acct_[A-Za-z0-9]+$'),
 snapshot_delivery_at timestamptz,connect_delivery_at timestamptz
);
insert into naitea_live_payments_private.settings(singleton) values(true);
create table naitea_live_payments_private.connections(
 professional_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 platform_account text not null check(platform_account ~ '^acct_[A-Za-z0-9]+$'),
 account_id text not null unique check(account_id ~ '^acct_[A-Za-z0-9]+$'),
 card_status text not null default 'inactive' check(card_status in ('inactive','pending','active','restricted')),
 payout_status text not null default 'inactive' check(payout_status in ('inactive','pending','active','restricted')),
 requirements_due boolean not null default true,
 last_checked_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table naitea_live_payments_private.connection_attempts(
 professional_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 id uuid not null unique default gen_random_uuid(),created_at timestamptz not null default clock_timestamp(),
 account_id text check(account_id ~ '^acct_[A-Za-z0-9]+$')
);
create table naitea_live_payments_private.preferences(
 professional_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 enabled boolean not null default false,version uuid not null default gen_random_uuid(),
 invoice_prefix text check(invoice_prefix ~ '^[A-Z0-9][A-Z0-9-]{0,19}$' and invoice_prefix !~ '^TEST'),
 next_sequence integer check(next_sequence between 1 and 999999),
 reset_annually boolean not null default false,numbering_confirmed boolean not null default false,
 terms_version text,accepted_at timestamptz,updated_at timestamptz not null default now()
);
create table naitea_live_payments_private.offers(
 professional_id uuid not null references public.naitea_profiles(id) on delete restrict,
 kind text not null check(kind in ('appointment','workshop','gift')),
 offer_id uuid not null,enabled boolean not null default false,
 primary key(professional_id,kind,offer_id)
);
alter table naitea_live_payments_private.settings enable row level security;
alter table naitea_live_payments_private.settings force row level security;
alter table naitea_live_payments_private.connections enable row level security;
alter table naitea_live_payments_private.connections force row level security;
alter table naitea_live_payments_private.connection_attempts enable row level security;
alter table naitea_live_payments_private.connection_attempts force row level security;
alter table naitea_live_payments_private.preferences enable row level security;
alter table naitea_live_payments_private.preferences force row level security;
alter table naitea_live_payments_private.offers enable row level security;
alter table naitea_live_payments_private.offers force row level security;
revoke all on all tables in schema naitea_live_payments_private from public,anon,authenticated,service_role;

create function naitea_live_payments_private.member(p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_owner is not null and exists(select 1 from naitea_access_private.members m join auth.users u on u.id=m.professional_id where m.professional_id=p_owner and m.status='active' and u.deleted_at is null and not coalesce(u.is_anonymous,false) and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now()))
$$;
create function naitea_live_payments_private.workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();c naitea_live_payments_private.connections;p naitea_live_payments_private.preferences;items jsonb;begin
 perform naitea_access_private.require_member();
 if not naitea_live_payments_private.member(uid) then raise exception 'ACCESS_REQUIRED';end if;
 select * into c from naitea_live_payments_private.connections where professional_id=uid;
 select * into p from naitea_live_payments_private.preferences where professional_id=uid;
 select coalesce(jsonb_agg(x.row),'[]'::jsonb) into items from (
  select jsonb_build_object('kind','appointment','id',s.id,'title',s.title,'priceCents',s.price_cents,'selected',coalesce(a.enabled,false)) row from public.naitea_services s left join naitea_live_payments_private.offers a on a.professional_id=s.professional_id and a.kind='appointment' and a.offer_id=s.id where s.professional_id=uid and s.status='active'
  union all select jsonb_build_object('kind','workshop','id',w.id,'title',w.title,'priceCents',w.price_cents,'selected',coalesce(a.enabled,false)) from public.naitea_workshops w left join naitea_live_payments_private.offers a on a.professional_id=w.professional_id and a.kind='workshop' and a.offer_id=w.id where w.professional_id=uid and w.status='published' and w.archived_at is null and w.starts_at>now()
  union all select jsonb_build_object('kind','gift','id',g.public_slug,'title','Ma boutique de bons cadeaux','priceCents',null,'selected',coalesce(a.enabled,false)) from naitea_gift_private.models g left join naitea_live_payments_private.offers a on a.professional_id=g.professional_id and a.kind='gift' and a.offer_id=g.public_slug where g.professional_id=uid and g.published
 ) x;
 return jsonb_build_object('owner',uid,'connected',c.account_id is not null,'cardStatus',coalesce(c.card_status,'inactive'),'payoutStatus',coalesce(c.payout_status,'inactive'),'requirementsDue',coalesce(c.requirements_due,true),'checkedAt',c.last_checked_at,
 'enabled',coalesce(p.enabled,false),'version',p.version,'invoicePrefix',p.invoice_prefix,'nextSequence',p.next_sequence,'resetAnnually',coalesce(p.reset_annually,false),'numberingConfirmed',coalesce(p.numbering_confirmed,false),
 'billingReady',exists(select 1 from public.naitea_billing_profiles b where b.professional_id=uid and naitea_invoice_private.valid_profile(b.details,true)),
 'familyReady',naitea_family_private.policy(uid) is not null,'offers',items);
end$$;

create function naitea_live_payments_private.connection_worker(p_action text,p_owner uuid,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c naitea_live_payments_private.connections;s naitea_live_payments_private.settings;a naitea_live_payments_private.connection_attempts;begin
 if p_action not in ('get','claim','bind','status','platform','delivery') or p_action is null or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4096 then raise exception 'INVALID_REQUEST';end if;
 if p_action in ('platform','delivery') then
  if p_owner is not null or (p_input-array['platform','kind'])<>'{}'::jsonb or not coalesce(p_input->>'platform' ~ '^acct_[A-Za-z0-9]+$',false) then raise exception 'INVALID_REQUEST';end if;
  select * into s from naitea_live_payments_private.settings where singleton for update;
  if s.platform_account is not null and s.platform_account is distinct from p_input->>'platform' then raise exception 'PLATFORM_CHANGED';end if;
  if p_action='delivery' and not coalesce(p_input->>'kind' in ('snapshot','connect'),false) then raise exception 'INVALID_REQUEST';end if;
  update naitea_live_payments_private.settings set platform_account=p_input->>'platform',snapshot_delivery_at=case when p_action='delivery' and p_input->>'kind'='snapshot' then clock_timestamp() else snapshot_delivery_at end,connect_delivery_at=case when p_action='delivery' and p_input->>'kind'='connect' then clock_timestamp() else connect_delivery_at end where singleton returning * into s;
  return jsonb_build_object('snapshotReceived',s.snapshot_delivery_at,'connectReceived',s.connect_delivery_at,'enabled',s.enabled);
 end if;
 if not naitea_live_payments_private.member(p_owner) then raise exception 'ACCESS_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended('stripe-live-connect:'||p_owner::text,0));
 select * into c from naitea_live_payments_private.connections where professional_id=p_owner for update;
 if p_action='get' then return case when c.account_id is null then null else to_jsonb(c) end;end if;
 if p_action='claim' then
  if p_input<>'{}'::jsonb or c.account_id is not null then raise exception 'ACCOUNT_CHANGED';end if;
  insert into naitea_live_payments_private.connection_attempts(professional_id) values(p_owner) on conflict(professional_id) do nothing;
  select * into a from naitea_live_payments_private.connection_attempts where professional_id=p_owner;
  return jsonb_build_object('id',a.id,'requiresReview',a.created_at+interval '23 hours'<clock_timestamp(),'createdAt',a.created_at);
 end if;
 if (p_input-array['account','platform','cardStatus','payoutStatus','requirementsDue'])<>'{}'::jsonb or not coalesce(p_input->>'account' ~ '^acct_[A-Za-z0-9]+$',false) or not coalesce(p_input->>'platform' ~ '^acct_[A-Za-z0-9]+$',false) or p_input->>'account'=p_input->>'platform' then raise exception 'INVALID_REQUEST';end if;
 if c.account_id is not null and (c.account_id<>p_input->>'account' or c.platform_account<>p_input->>'platform') then raise exception 'ACCOUNT_CHANGED';end if;
 if p_action='bind' then
  if not exists(select 1 from naitea_live_payments_private.connection_attempts where professional_id=p_owner) then raise exception 'CONNECTION_NOT_STARTED';end if;
  insert into naitea_live_payments_private.connections(professional_id,platform_account,account_id) values(p_owner,p_input->>'platform',p_input->>'account') on conflict(professional_id) do nothing;
  update naitea_live_payments_private.connection_attempts set account_id=p_input->>'account' where professional_id=p_owner and (account_id is null or account_id=p_input->>'account');
 else
  if c.account_id is null or not coalesce(p_input->>'cardStatus' in ('inactive','pending','active','restricted'),false) or not coalesce(p_input->>'payoutStatus' in ('inactive','pending','active','restricted'),false) or jsonb_typeof(p_input->'requirementsDue') is distinct from 'boolean' then raise exception 'INVALID_REQUEST';end if;
  update naitea_live_payments_private.connections set card_status=p_input->>'cardStatus',payout_status=p_input->>'payoutStatus',requirements_due=(p_input->>'requirementsDue')::boolean,last_checked_at=clock_timestamp(),updated_at=clock_timestamp() where professional_id=p_owner;
 end if;
 select * into c from naitea_live_payments_private.connections where professional_id=p_owner;
 return to_jsonb(c);
end$$;

create function public.naitea_live_payment_workspace() returns jsonb language sql stable security invoker set search_path='' as $$select naitea_live_payments_private.workspace()$$;
create function public.naitea_live_connection_worker(p_action text,p_owner uuid,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select naitea_live_payments_private.connection_worker($1,$2,$3)$$;
revoke all on function naitea_live_payments_private.member(uuid),naitea_live_payments_private.workspace(),naitea_live_payments_private.connection_worker(text,uuid,jsonb),public.naitea_live_payment_workspace(),public.naitea_live_connection_worker(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.workspace(),public.naitea_live_payment_workspace() to authenticated;
grant execute on function naitea_live_payments_private.connection_worker(text,uuid,jsonb),public.naitea_live_connection_worker(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
