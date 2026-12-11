-- Owner-scoped gift dashboard and automatic purchase PDFs, test payments only.
begin;
create table naitea_gift_checkout_private.billing_settings(
 professional_id uuid primary key references auth.users(id) on delete restrict,
 enabled boolean not null default false,
 tax_mode text not null check(tax_mode in ('single','multiple')),
 tax_known boolean not null default false,
 check(tax_mode<>'single' or tax_known)
);
alter table naitea_gift_checkout_private.billing_settings enable row level security;
alter table naitea_gift_checkout_private.purchases add column billing_snapshot jsonb;
create table naitea_gift_checkout_private.documents(
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references auth.users(id) on delete restrict,
 purchase_id uuid not null references naitea_gift_checkout_private.purchases(id) on delete restrict,
 event text not null check(event in ('confirmed','refunded')),
 number text not null check(number ~ '^TEST-[0-9]{4}-[0-9]{6}$'),
 original_number text, snapshot jsonb not null,
 created_at timestamptz not null default now(),pdf text,sha256 text,
 unique(purchase_id,event),unique(professional_id,number),
 check(octet_length(snapshot::text)<=16384),
 check((pdf is null and sha256 is null) or (octet_length(pdf) between 100 and 1500000 and sha256 ~ '^[a-f0-9]{64}$')),
 check((event='refunded')=(original_number is not null))
);
alter table naitea_gift_checkout_private.documents enable row level security;
revoke all on naitea_gift_checkout_private.billing_settings,naitea_gift_checkout_private.documents from public,anon,authenticated,service_role;

create function naitea_gift_checkout_private.billing_status(p_owner uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',coalesce(s.enabled,false),'mode',s.tax_mode,'known',coalesce(s.tax_known,false),'profileReady',coalesce(naitea_invoice_private.valid_profile(p.details,true),false),
 'ready',coalesce(s.enabled and naitea_invoice_private.valid_profile(p.details,true),false))
 from (select p_owner id) a left join naitea_gift_checkout_private.billing_settings s on s.professional_id=a.id left join public.naitea_billing_profiles p on p.professional_id=a.id
$$;
create function naitea_gift_checkout_private.configure_billing(p_enabled boolean,p_mode text,p_known boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();begin
 perform naitea_access_private.require_member();
 if not coalesce(naitea_gift_checkout_private.allowed(uid),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 if p_enabled is null or p_known is null or p_mode is null or p_mode not in ('single','multiple') or p_mode='single' and not p_known then raise exception 'BILLING_INVALID';end if;
 if p_enabled and not exists(select 1 from public.naitea_billing_profiles where professional_id=uid and naitea_invoice_private.valid_profile(details,true)) then raise exception 'BILLING_INCOMPLETE';end if;
 insert into naitea_gift_checkout_private.billing_settings values(uid,p_enabled,p_mode,p_known)
 on conflict(professional_id) do update set enabled=excluded.enabled,tax_mode=excluded.tax_mode,tax_known=excluded.tax_known;
 return naitea_gift_checkout_private.billing_status(uid);
end$$;

alter function naitea_gift_checkout_private.context(uuid) rename to context_v1;
create function naitea_gift_checkout_private.context(p_slug uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select c||jsonb_build_object('invoice',coalesce((naitea_gift_checkout_private.billing_status((c->>'owner')::uuid)->>'ready')::boolean,false)) from (select naitea_gift_checkout_private.context_v1(p_slug) c) x where c is not null
$$;
alter function naitea_gift_checkout_private.prepare(jsonb) rename to prepare_v1;
create function naitea_gift_checkout_private.prepare(p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;r naitea_gift_checkout_private.purchases;s naitea_gift_checkout_private.billing_settings;profile public.naitea_billing_profiles;b jsonb:=p_input->'billing';existing boolean;begin
 -- Serialize billing/address snapshots and retries with the original purchase lock.
 perform pg_advisory_xact_lock(hashtextextended('gift-test:'||professional_id::text,0)) from naitea_gift_private.models where public_slug=(p_input->>'slug')::uuid;
 select exists(select 1 from naitea_gift_checkout_private.purchases p join naitea_gift_private.models m on m.professional_id=p.professional_id where m.public_slug=(p_input->>'slug')::uuid and p.request_id=(p_input->>'request')::uuid) into existing;
 result:=naitea_gift_checkout_private.prepare_v1(p_input-'billing');
 if result->>'code'<>'HELD' then return result;end if;
 select * into r from naitea_gift_checkout_private.purchases where id=(result->'purchase'->>'id')::uuid for update;
 if r.billing_snapshot is not null then
  if r.billing_snapshot->'buyerAddress' is distinct from b then raise exception 'BILLING_CHANGED';end if;
  return result;
 end if;
 if existing then if b is not null and b<>'null'::jsonb then raise exception 'BILLING_CHANGED';end if;return result;end if;
 select * into s from naitea_gift_checkout_private.billing_settings where professional_id=r.professional_id and enabled;
 if not found then if b is not null and b<>'null'::jsonb then raise exception 'BILLING_UNEXPECTED';end if;return result;end if;
 select * into profile from public.naitea_billing_profiles where professional_id=r.professional_id;
 if not found or not naitea_invoice_private.valid_profile(profile.details,true) then raise exception 'BILLING_INCOMPLETE';end if;
 if not coalesce(naitea_gift_private.keys(b,array['street','postalCode','city','country','addressOpposed']),false) or b->>'country' is distinct from 'France' or jsonb_typeof(b->'addressOpposed') is distinct from 'boolean'
 or exists(select 1 from unnest(array['street','postalCode','city','country']) k where jsonb_typeof(b->k) is distinct from 'string' or length(b->>k)>200 or b->>k<>btrim(b->>k) or (b->>k)~'[[:cntrl:]]')
 or (case when b->'addressOpposed'='true'::jsonb then b->>'street'<>'' or b->>'postalCode'<>'' or b->>'city'<>'' else b->>'street'='' or b->>'city'='' or b->>'postalCode'!~'^[0-9]{5}$' end) then raise exception 'BILLING_INVALID';end if;
 update naitea_gift_checkout_private.purchases set billing_snapshot=jsonb_build_object('seller',profile.details,'sellerVersion',profile.version,'mode',s.tax_mode,'known',s.tax_known,'buyerAddress',b) where id=r.id returning * into r;
 return jsonb_build_object('code','HELD','purchase',to_jsonb(r)-array['document','billing_snapshot']);
end$$;
-- These old implementations remain internal: public invoker wrappers call the new functions.
revoke all on function naitea_gift_checkout_private.context_v1(uuid),naitea_gift_checkout_private.prepare_v1(jsonb) from public,anon,authenticated,service_role;

create function naitea_gift_checkout_private.issue_document() returns trigger language plpgsql security definer set search_path='' as $$
declare prior naitea_gift_checkout_private.documents;n record;snapshot jsonb;begin
 if new.billing_snapshot is null then return new;end if;
 if new.state='paid' and old.state<>'paid' then
  select * into n from naitea_invoice_private.next_number(new.professional_id);
  snapshot:=new.billing_snapshot||jsonb_build_object('buyerName',new.sender_name,'buyerEmail',new.recipient,'recipient',new.recipient_name,'title',new.title,'amountCents',new.amount_cents,'paidAt',new.paid_at,'giftExpiresAt',new.gift_expires_at,'code',new.code);
  insert into naitea_gift_checkout_private.documents(professional_id,purchase_id,event,number,snapshot) values(new.professional_id,new.id,'confirmed',n.number,snapshot);
 end if;
 if new.refund_status='succeeded' and old.refund_status is distinct from 'succeeded' then
  select * into prior from naitea_gift_checkout_private.documents where purchase_id=new.id and event='confirmed';
  if found then
   select * into n from naitea_invoice_private.next_number(new.professional_id);
   insert into naitea_gift_checkout_private.documents(professional_id,purchase_id,event,number,original_number,snapshot) values(new.professional_id,new.id,'refunded',n.number,prior.number,prior.snapshot);
  end if;
 end if;
 return new;
end$$;
create trigger gift_purchase_document after update of state,refund_status on naitea_gift_checkout_private.purchases for each row execute function naitea_gift_checkout_private.issue_document();

create function naitea_gift_checkout_private.document(p_id uuid,p_event text,p_pdf text default null,p_sha text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare d naitea_gift_checkout_private.documents;begin
 if p_event not in ('confirmed','refunded') then raise exception 'INVALID_REQUEST';end if;
 select * into d from naitea_gift_checkout_private.documents where purchase_id=p_id and event=p_event for update;
 if not found then return null;end if;
 if p_pdf is not null then
  if octet_length(p_pdf) not between 100 and 1500000 or p_pdf !~ '^JVBERi0' or p_sha is distinct from encode(sha256(decode(p_pdf,'base64')),'hex') then raise exception 'INVALID_PDF';end if;
  if d.pdf is not null and d.sha256 is distinct from p_sha then raise exception 'PDF_CHANGED';end if;
  update naitea_gift_checkout_private.documents set pdf=p_pdf,sha256=p_sha where id=d.id and pdf is null returning * into d;
  if not found then select * into d from naitea_gift_checkout_private.documents where purchase_id=p_id and event=p_event;end if;
 end if;
 return to_jsonb(d);
end$$;

create or replace function naitea_gift_checkout_private.workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();rows jsonb;link text;stats jsonb;begin
 perform naitea_access_private.require_member();
 if not coalesce(naitea_payment_test_private.allowed(uid),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 select '/bon-cadeau.html#modele='||public_slug::text into link from naitea_gift_private.models where professional_id=uid and published;
 select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc,id),'[]') into rows from (select p.id,model_slug,request_id,title,amount_cents,state,refund_status,mail_state,refund_mail_state,p.created_at,
  (select number from naitea_gift_checkout_private.documents d where d.purchase_id=p.id and event='confirmed') as document_number,
  (select number from naitea_gift_checkout_private.documents d where d.purchase_id=p.id and event='refunded') as credit_number
  from naitea_gift_checkout_private.purchases p where professional_id=uid order by created_at desc,id limit 30) x;
 select jsonb_build_object('created',count(*) filter(where state='paid'),'offeredCents',coalesce(sum(amount_cents) filter(where state='paid'),0),'refundedCents',coalesce(sum(amount_cents) filter(where state='paid' and refund_status='succeeded'),0)) into stats from naitea_gift_checkout_private.purchases where professional_id=uid;
 return jsonb_build_object('owner',uid,'enabled',naitea_gift_checkout_private.allowed(uid),'path',link,'purchases',rows,'metrics',stats,'billing',naitea_gift_checkout_private.billing_status(uid));
end$$;

create function public.naitea_gift_checkout_billing(p_enabled boolean,p_mode text,p_known boolean) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.configure_billing($1,$2,$3)$$;
create function public.naitea_gift_checkout_document(p_id uuid,p_event text,p_pdf text default null,p_sha text default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_checkout_private.document($1,$2,$3,$4)$$;
revoke all on function naitea_gift_checkout_private.billing_status(uuid),naitea_gift_checkout_private.configure_billing(boolean,text,boolean),naitea_gift_checkout_private.issue_document(),naitea_gift_checkout_private.document(uuid,text,text,text),naitea_gift_checkout_private.context(uuid),naitea_gift_checkout_private.prepare(jsonb),public.naitea_gift_checkout_billing(boolean,text,boolean),public.naitea_gift_checkout_document(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function naitea_gift_checkout_private.context(uuid),naitea_gift_checkout_private.prepare(jsonb),naitea_gift_checkout_private.document(uuid,text,text,text),public.naitea_gift_checkout_document(uuid,text,text,text) to service_role;
grant execute on function naitea_gift_checkout_private.configure_billing(boolean,text,boolean),public.naitea_gift_checkout_billing(boolean,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
