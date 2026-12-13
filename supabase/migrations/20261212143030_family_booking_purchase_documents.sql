-- Attach immutable test invoices to the existing family confirmation/refund email.
-- No historical backfill and no change to the Stripe/tester/payment gates.
begin;
create table naitea_family_checkout_private.billing_settings(
 professional_id uuid primary key references auth.users(id) on delete restrict,
 enabled boolean not null default false, version uuid not null default gen_random_uuid()
);
alter table naitea_family_checkout_private.billing_settings enable row level security;
alter table naitea_family_checkout_private.billing_settings force row level security;
alter table naitea_family_checkout_private.checkouts add column billing_snapshot jsonb check(octet_length(billing_snapshot::text)<=16384);
create table naitea_family_checkout_private.documents(
 checkout_id uuid not null references naitea_family_checkout_private.checkouts(id) on delete restrict,
 professional_id uuid not null references auth.users(id) on delete restrict,
 event text not null check(event in ('confirmed','cancelled')),
 document_id uuid not null unique,
 primary key(checkout_id,event),
 foreign key(document_id,professional_id) references public.naitea_test_invoices(id,professional_id) on delete restrict
);
alter table naitea_family_checkout_private.documents enable row level security;
alter table naitea_family_checkout_private.documents force row level security;
revoke all on naitea_family_checkout_private.billing_settings,naitea_family_checkout_private.documents from public,anon,authenticated,service_role;

create function naitea_family_checkout_private.billing_status(p_owner uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',coalesce(s.enabled,false),'version',s.version,'profileVersion',p.version,
 'profileReady',coalesce(naitea_invoice_private.valid_profile(p.details,true),false),
 'ready',coalesce(s.enabled and naitea_invoice_private.valid_profile(p.details,true),false))
 from (select p_owner id) a left join naitea_family_checkout_private.billing_settings s on s.professional_id=a.id
 left join public.naitea_billing_profiles p on p.professional_id=a.id
$$;
create function naitea_family_checkout_private.configure_billing(p_enabled boolean,p_version uuid,p_profile_version uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();s naitea_family_checkout_private.billing_settings;p public.naitea_billing_profiles;begin
 perform naitea_access_private.require_member();
 if not coalesce(naitea_family_checkout_private.allowed(uid),false) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 if p_enabled is null then raise exception 'BILLING_INVALID';end if;
 perform naitea_private.schedule_lock(uid);
 select * into s from naitea_family_checkout_private.billing_settings where professional_id=uid;
 select * into p from public.naitea_billing_profiles where professional_id=uid;
 if p_enabled and (not coalesce(naitea_invoice_private.valid_profile(p.details,true),false) or p.version is distinct from p_profile_version) then raise exception 'BILLING_INCOMPLETE';end if;
 if s.enabled is not distinct from p_enabled then return naitea_family_checkout_private.billing_status(uid);end if;
 if s.version is distinct from p_version then raise exception 'BILLING_CHANGED';end if;
 insert into naitea_family_checkout_private.billing_settings(professional_id,enabled) values(uid,p_enabled)
 on conflict(professional_id) do update set enabled=excluded.enabled,version=gen_random_uuid();
 return naitea_family_checkout_private.billing_status(uid);
end$$;

alter function naitea_family_checkout_private.context(text,text) rename to context_without_billing;
create function naitea_family_checkout_private.context(p_kind text,p_link text) returns jsonb language sql stable security definer set search_path='' as $$
 select c||jsonb_build_object('invoice',coalesce((naitea_family_checkout_private.billing_status((c->>'owner')::uuid)->>'enabled')::boolean,false))
 from (select naitea_family_checkout_private.context_without_billing($1,$2) c) x where c is not null
$$;
alter function naitea_family_checkout_private.prepare(text,jsonb) rename to prepare_without_billing;
create function naitea_family_checkout_private.prepare(p_kind text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid;existing boolean;result jsonb;r naitea_family_checkout_private.checkouts;profile public.naitea_billing_profiles;b jsonb:=nullif(p_input->'billing','null'::jsonb);buyer text;begin
 -- Follow the reservation lock order before checking whether a retry already exists.
 if p_kind='appointment' then
  select professional_id into uid from public.naitea_services where booking_link=(p_input->>'offer')::uuid;
  if uid is not null then perform naitea_private.schedule_lock(uid);end if;
 elsif p_kind='workshop' then
  perform pg_advisory_xact_lock(hashtextextended('booking-email:'||lower(btrim(p_input->>'email')),0));
  select professional_id into uid from public.naitea_workshops where id=(p_input->>'offer')::uuid for update;
 end if;
 select exists(select 1 from naitea_family_checkout_private.checkouts where professional_id=uid and kind=p_kind and request_id=(p_input->>'request')::uuid) into existing;
 result:=naitea_family_checkout_private.prepare_without_billing(p_kind,p_input-'billing');
 if result->>'code' is distinct from 'HELD' then return result;end if;
 select * into r from naitea_family_checkout_private.checkouts where id=(result->'checkout'->>'id')::uuid for update;
 if existing then
  if r.billing_snapshot->'buyerAddress' is distinct from b then raise exception 'BILLING_CHANGED';end if;
  return result;
 end if;
 if r.amount_cents=0 or not exists(select 1 from naitea_family_checkout_private.billing_settings where professional_id=r.professional_id and enabled) then
  if b is not null then raise exception 'BILLING_UNEXPECTED';end if;return result;
 end if;
 select * into profile from public.naitea_billing_profiles where professional_id=r.professional_id for share;
 if not found or not naitea_invoice_private.valid_profile(profile.details,true) then raise exception 'BILLING_INCOMPLETE';end if;
 if not coalesce(naitea_gift_private.keys(b,array['street','postalCode','city','country','addressOpposed']),false)
 or b->>'country' is distinct from 'France' or jsonb_typeof(b->'addressOpposed') is distinct from 'boolean'
 or exists(select 1 from unnest(array['street','postalCode','city','country']) k where jsonb_typeof(b->k) is distinct from 'string' or length(b->>k)>200 or b->>k<>btrim(b->>k) or (b->>k)~'[[:cntrl:]]')
 or (case when b->'addressOpposed'='true'::jsonb then b->>'street'<>'' or b->>'postalCode'<>'' or b->>'city'<>'' else b->>'street'='' or b->>'city'='' or b->>'postalCode'!~'^[0-9]{5}$' end) then raise exception 'BILLING_INVALID';end if;
 buyer:=case when p_kind='appointment' then btrim(concat_ws(' ',p_input->>'first',p_input->>'last')) else btrim(concat_ws(' ',p_input->'details'->>'first_name',p_input->'details'->>'last_name')) end;
 update naitea_family_checkout_private.checkouts set billing_snapshot=jsonb_build_object('seller',profile.details,'sellerVersion',profile.version,'buyerAddress',b,'buyerName',buyer) where id=r.id returning * into r;
 return jsonb_build_object('code','HELD','checkout',to_jsonb(r));
end$$;

create function naitea_family_checkout_private.issue_document() returns trigger language plpgsql security definer set search_path='' as $$
declare prior public.naitea_test_invoices;num record;snapshot jsonb;eid uuid;typ text;net integer;vat integer;begin
 if new.billing_snapshot is null or new.amount_cents=0 then return new;end if;
 if new.state='paid' and old.state<>'paid' and not new.review_required then
  select * into num from naitea_invoice_private.next_number(new.professional_id);
  snapshot:=jsonb_build_object('seller',new.billing_snapshot->'seller','sellerVersion',new.billing_snapshot->'sellerVersion',
   'buyer',(new.billing_snapshot->'buyerAddress')||jsonb_build_object('name',new.billing_snapshot->>'buyerName','email',new.recipient),
   'source',jsonb_build_object('kind',new.kind,'bookingId',new.id,'title',new.title||case when new.seats>1 then ' ('||new.seats::text||' places)' else '' end,'startsAt',new.starts_at,
    'serviceTotalCents',new.total_cents,'amountCents',new.amount_cents,'previousPaidCents',new.gift_cents,'receivedOn',(now() at time zone 'Europe/Paris')::date,'method','stripe_test'));
  net:=case when snapshot->'seller'->>'taxRegime'='taxed' then round(new.amount_cents::numeric*10000/(10000+(snapshot->'seller'->>'vatRate')::integer))::integer else new.amount_cents end;vat:=new.amount_cents-net;
  typ:=case when new.amount_cents+new.gift_cents<new.total_cents then 'deposit' when new.gift_cents>0 then 'complement' else 'invoice' end;
  insert into public.naitea_test_invoices(professional_id,year,sequence,number,source_kind,source_id,document_type,amount_cents,net_cents,vat_cents,snapshot,request_id,request_payload,created_by)
  values(new.professional_id,num.year,num.sequence,num.number,new.kind,new.id,typ,new.amount_cents,net,vat,snapshot,gen_random_uuid(),jsonb_build_object('familyCheckout',new.id,'event','confirmed'),new.professional_id) returning id into eid;
  insert into naitea_family_checkout_private.documents values(new.id,new.professional_id,'confirmed',eid);
 end if;
 if new.refund_status='succeeded' and old.refund_status is distinct from 'succeeded' then
  select i.* into prior from naitea_family_checkout_private.documents d join public.naitea_test_invoices i on i.id=d.document_id and i.professional_id=d.professional_id where d.checkout_id=new.id and d.event='confirmed';
  if found then
   select * into num from naitea_invoice_private.next_number(new.professional_id);
   insert into public.naitea_test_invoices(professional_id,year,sequence,number,source_kind,source_id,document_type,original_id,amount_cents,net_cents,vat_cents,snapshot,request_id,request_payload,created_by)
   values(new.professional_id,num.year,num.sequence,num.number,new.kind,new.id,'credit',prior.id,prior.amount_cents,prior.net_cents,prior.vat_cents,prior.snapshot||jsonb_build_object('originalNumber',prior.number,'correctionReason','stripe_refund'),gen_random_uuid(),jsonb_build_object('familyCheckout',new.id,'event','cancelled'),new.professional_id) returning id into eid;
   insert into naitea_family_checkout_private.documents values(new.id,new.professional_id,'cancelled',eid);
  end if;
 end if;
 return new;
end$$;
create trigger family_checkout_document after update of state,refund_status on naitea_family_checkout_private.checkouts for each row execute function naitea_family_checkout_private.issue_document();

create function naitea_family_checkout_private.document(p_id uuid,p_event text,p_pdf text default null,p_sha text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.naitea_test_invoices;a naitea_invoice_private.pdf_archives;begin
 if p_event is null or p_event not in ('confirmed','cancelled') then raise exception 'INVALID_REQUEST';end if;
 perform 1 from naitea_family_checkout_private.checkouts where id=p_id for update;
 select i.* into d from naitea_family_checkout_private.documents x join public.naitea_test_invoices i on i.id=x.document_id and i.professional_id=x.professional_id where x.checkout_id=p_id and x.event=p_event;
 if not found then return null;end if;
 select * into a from naitea_invoice_private.pdf_archives where document_id=d.id;
 if p_pdf is not null then
  if octet_length(p_pdf) not between 1000 and 1500000 or p_pdf !~ '^JVBERi0' or p_sha is distinct from encode(sha256(decode(p_pdf,'base64')),'hex') then raise exception 'INVALID_PDF';end if;
  if a.document_id is not null and a.sha256 is distinct from p_sha then raise exception 'PDF_CHANGED';end if;
  if a.document_id is null then
   insert into naitea_invoice_private.pdf_archives(document_id,professional_id,pdf,sha256,render_version) values(d.id,d.professional_id,decode(p_pdf,'base64'),p_sha,'naitea-family-booking-v1') returning * into a;
  end if;
 end if;
 return jsonb_build_object('invoice',to_jsonb(d),'archive',case when a.document_id is null then null else jsonb_build_object('base64',encode(a.pdf,'base64'),'sha256',a.sha256,'renderVersion',a.render_version) end);
end$$;

alter function naitea_family_checkout_private.workspace() rename to workspace_without_billing;
create function naitea_family_checkout_private.workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m jsonb:=naitea_family_checkout_private.workspace_without_billing();rows jsonb;begin
 select coalesce(jsonb_agg(x.row||jsonb_build_object('documents',coalesce((select jsonb_agg(jsonb_build_object('event',d.event,'number',i.number,'type',i.document_type)) from naitea_family_checkout_private.documents d join public.naitea_test_invoices i on i.id=d.document_id and i.professional_id=d.professional_id where d.checkout_id=(x.row->>'id')::uuid and d.professional_id=(m->>'owner')::uuid),'[]'::jsonb)) order by x.ordinality),'[]'::jsonb)
 into rows from jsonb_array_elements(m->'checkouts') with ordinality as x(row,ordinality);
 return m||jsonb_build_object('checkouts',rows,'billing',naitea_family_checkout_private.billing_status((m->>'owner')::uuid));
end$$;

-- The confirmation email owns delivery for these sources, including refunds.
-- The older optional invoice outbox must never send a second email.
do $$declare definition text;begin
 select pg_get_functiondef('naitea_invoice_private.claim_delivery(text)'::regprocedure) into definition;
 if strpos(definition,'and a.status=''confirmed''')=0 or strpos(definition,'and b.status=''confirmed''')=0 or strpos(definition,'and i.document_type=''credit'' and i.created_at>=cfg.activated_at')=0 then raise exception 'INVOICE_OUTBOX_CHANGED';end if;
 definition:=replace(definition,'and a.status=''confirmed''','and a.status=''confirmed'' and not exists(select 1 from naitea_family_checkout_private.checkouts c where c.id=a.id and c.billing_snapshot is not null)');
 definition:=replace(definition,'and b.status=''confirmed''','and b.status=''confirmed'' and not exists(select 1 from naitea_family_checkout_private.checkouts c where c.id=b.id and c.billing_snapshot is not null)');
 definition:=replace(definition,'and i.document_type=''credit'' and i.created_at>=cfg.activated_at','and i.document_type=''credit'' and i.created_at>=cfg.activated_at and not exists(select 1 from naitea_family_checkout_private.documents d where d.document_id=i.id)');
 execute definition;
end$$;

create function public.naitea_family_checkout_billing(p_enabled boolean,p_version uuid,p_profile_version uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.configure_billing($1,$2,$3)$$;
create function public.naitea_family_checkout_document(p_id uuid,p_event text,p_pdf text default null,p_sha text default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_checkout_private.document($1,$2,$3,$4)$$;
revoke all on function naitea_family_checkout_private.billing_status(uuid),naitea_family_checkout_private.configure_billing(boolean,uuid,uuid),naitea_family_checkout_private.issue_document(),naitea_family_checkout_private.document(uuid,text,text,text),naitea_family_checkout_private.context_without_billing(text,text),naitea_family_checkout_private.prepare_without_billing(text,jsonb),naitea_family_checkout_private.workspace_without_billing(),naitea_family_checkout_private.context(text,text),naitea_family_checkout_private.prepare(text,jsonb),naitea_family_checkout_private.workspace(),public.naitea_family_checkout_billing(boolean,uuid,uuid),public.naitea_family_checkout_document(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function naitea_family_checkout_private.configure_billing(boolean,uuid,uuid),public.naitea_family_checkout_billing(boolean,uuid,uuid),naitea_family_checkout_private.workspace() to authenticated;
grant execute on function naitea_family_checkout_private.context(text,text),naitea_family_checkout_private.prepare(text,jsonb),naitea_family_checkout_private.document(uuid,text,text,text),public.naitea_family_checkout_document(uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
