-- Beta purchase documents only. No fiscal issuance, Stripe mutation or email.
create schema naitea_invoice_private;
revoke all on schema naitea_invoice_private from public,anon,authenticated,service_role;
grant usage on schema naitea_invoice_private to authenticated;

create table public.naitea_billing_profiles(
 professional_id uuid primary key references public.naitea_profiles(id) on delete restrict,
 details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<=8192),
 version uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
create table naitea_invoice_private.counters(
 professional_id uuid not null references public.naitea_profiles(id) on delete restrict,
 year integer not null check(year between 2026 and 2200),
 sequence integer not null check(sequence between 1 and 999999),
 primary key(professional_id,year)
);
create table public.naitea_test_invoices(
 id uuid primary key default gen_random_uuid(),
 professional_id uuid not null references public.naitea_profiles(id) on delete restrict,
 year integer not null check(year between 2026 and 2200),
 sequence integer not null check(sequence between 1 and 999999),
 number text not null check(number ~ '^TEST-[0-9]{4}-[0-9]{6}$'),
 source_kind text not null check(source_kind in ('workshop','appointment','manual')),
 source_id uuid not null,
 document_type text not null check(document_type in ('invoice','deposit','complement','credit')),
 original_id uuid,
 amount_cents integer not null check(amount_cents between 1 and 1000000000),
 net_cents integer not null check(net_cents>=0),
 vat_cents integer not null check(vat_cents>=0 and net_cents+vat_cents=amount_cents),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=24576),
 request_id uuid not null,
 request_payload jsonb not null,
 created_by uuid not null check(created_by=professional_id),
 created_at timestamptz not null default now(),
 is_test boolean not null default true check(is_test),
 unique(professional_id,year,sequence),
 unique(professional_id,number),
 unique(professional_id,request_id),
 unique(id,professional_id),
 unique(original_id,professional_id),
 foreign key(original_id,professional_id) references public.naitea_test_invoices(id,professional_id) on delete restrict,
 check((document_type='credit')=(original_id is not null))
);
create unique index naitea_test_invoice_one_source on public.naitea_test_invoices(professional_id,source_kind,source_id) where original_id is null;
create index naitea_test_invoice_owner_created on public.naitea_test_invoices(professional_id,created_at desc,id);
alter table public.naitea_billing_profiles enable row level security;
alter table public.naitea_billing_profiles force row level security;
alter table public.naitea_test_invoices enable row level security;
alter table public.naitea_test_invoices force row level security;
alter table naitea_invoice_private.counters enable row level security;
alter table naitea_invoice_private.counters force row level security;
revoke all on public.naitea_billing_profiles,public.naitea_test_invoices,naitea_invoice_private.counters from public,anon,authenticated,service_role;
grant select on public.naitea_billing_profiles,public.naitea_test_invoices to authenticated;
create policy naitea_billing_profile_own_read on public.naitea_billing_profiles for select to authenticated using(professional_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
create policy naitea_test_invoice_own_read on public.naitea_test_invoices for select to authenticated using(professional_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
create policy naitea_invoice_counter_own_read on naitea_invoice_private.counters for select to authenticated using(professional_id=(select auth.uid()));

create function naitea_invoice_private.identifier_valid(p_value text,p_length integer) returns boolean language plpgsql immutable set search_path='' as $$
declare n integer; i integer; total integer:=0;
begin
 if p_length not in (9,14) or p_value is null or p_value !~ ('^[0-9]{'||p_length||'}$') or p_value ~ '^0+$' then return false;end if;
 for i in 1..p_length loop n:=substr(p_value,p_length-i+1,1)::integer;if i%2=0 then n:=n*2;end if;total:=total+n/10+n%10;end loop;
 return total%10=0;
end $$;
create function naitea_invoice_private.valid_profile(p jsonb,p_complete boolean) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; lim integer; permitted text[]:=array['name','tradeName','entity','legalForm','capital','street','postalCode','city','country','email','phone','siren','siret','register','taxRegime','vatId','vatRate','exemption','vatOnDebits','discount','extra'];
begin
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>8192 or (select count(*) from jsonb_object_keys(p))<>cardinality(permitted) or exists(select 1 from jsonb_object_keys(p) key where not(key=any(permitted))) then return false;end if;
 foreach k in array permitted loop
  if k='vatRate' then if jsonb_typeof(p->k)<>'number' or (p->>k) not in ('0','210','550','1000','2000') then return false;end if;
  elsif k='vatOnDebits' then if jsonb_typeof(p->k)<>'boolean' then return false;end if;
  else
   lim:=case k when 'extra' then 600 when 'exemption' then 300 when 'name' then 150 when 'tradeName' then 150 when 'street' then 200 when 'discount' then 200 when 'email' then 180 when 'phone' then 30 when 'postalCode' then 5 when 'siren' then 9 when 'siret' then 14 when 'vatId' then 13 when 'capital' then 40 when 'legalForm' then 50 else 150 end;
   if jsonb_typeof(p->k)<>'string' or length(p->>k)>lim or p->>k ~ '[[:cntrl:]]' or p->>k<>btrim(p->>k) then return false;end if;
  end if;
 end loop;
 if p->>'country'<>'France' or p->>'entity' not in ('unset','ei','company','association') or p->>'taxRegime' not in ('unset','franchise','taxed','exempt') then return false;end if;
 if p->>'email'<>'' and p->>'email' !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' then return false;end if;
 if p->>'siren'<>'' and not naitea_invoice_private.identifier_valid(p->>'siren',9) then return false;end if;
 if p->>'siret'<>'' and (not naitea_invoice_private.identifier_valid(p->>'siret',14) or left(p->>'siret',9)<>p->>'siren') then return false;end if;
 if p->>'postalCode'<>'' and p->>'postalCode' !~ '^[0-9]{5}$' then return false;end if;
 if not p_complete then return true;end if;
 if exists(select 1 from unnest(array['name','street','postalCode','city','email','siren']) key where p->>key='') or p->>'entity'='unset' or p->>'taxRegime'='unset' then return false;end if;
 if p->>'entity'='company' and (p->>'legalForm'='' or p->>'capital'='' or p->>'register'='') then return false;end if;
 if p->>'taxRegime'='exempt' and p->>'exemption'='' then return false;end if;
 if p->>'taxRegime'='taxed' and (p->>'vatId' !~ '^FR[A-HJ-NP-Z0-9]{2}[0-9]{9}$' or right(p->>'vatId',9)<>p->>'siren') then return false;end if;
 return true;
end $$;
create function naitea_invoice_private.save_profile(p_details jsonb,p_expected_version uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();v uuid;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if not naitea_invoice_private.valid_profile(p_details,false) then raise exception 'BILLING_INVALID' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 select version into v from public.naitea_billing_profiles where professional_id=uid for update;
 if v is distinct from p_expected_version then
  if exists(select 1 from public.naitea_billing_profiles where professional_id=uid and details=p_details) then return jsonb_build_object('code','ALREADY_SAVED','version',v);end if;
  raise exception 'BILLING_PROFILE_CHANGED' using errcode='22023';
 end if;
 insert into public.naitea_billing_profiles(professional_id,details) values(uid,p_details)
 on conflict(professional_id) do update set details=excluded.details,version=gen_random_uuid(),updated_at=now() returning version into v;
 return jsonb_build_object('code','SAVED','version',v);
end $$;
create function naitea_invoice_private.next_number(p_owner uuid) returns table(year integer,sequence integer,number text) language plpgsql security definer set search_path='' as $$
declare y integer:=extract(year from now() at time zone 'Europe/Paris');n integer;
begin
 insert into naitea_invoice_private.counters as c(professional_id,year,sequence) values(p_owner,y,1) on conflict on constraint counters_pkey do update set sequence=c.sequence+1 returning c.sequence into n;
 return query select y,n,'TEST-'||y::text||'-'||lpad(n::text,6,'0');
end $$;
create function naitea_invoice_private.source(p_owner uuid,p_kind text,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.naitea_appointments%rowtype;b public.naitea_bookings%rowtype;w public.naitea_workshops%rowtype;t public.naitea_manual_payment_targets%rowtype;r public.naitea_manual_receipts%rowtype;
 kind text;bid uuid;amount integer;online integer;total integer;previous integer:=0;received date;method text;name text;email text;title text;starts timestamptz;state text;currency text;settled timestamptz;
begin
 if p_kind='manual' then
  select * into r from public.naitea_manual_receipts where id=p_id and professional_id=p_owner and entry_type='receipt' and reversed_at is null and is_test;
  if not found then raise exception 'INVOICE_SOURCE_UNAVAILABLE' using errcode='22023';end if;
  select * into t from public.naitea_manual_payment_targets where id=r.target_id and professional_id=p_owner and is_test;
  if not found then raise exception 'INVOICE_SOURCE_UNAVAILABLE' using errcode='22023';end if;
  kind:=case when t.appointment_id is null then 'workshop' else 'appointment' end;bid:=coalesce(t.appointment_id,t.workshop_booking_id);amount:=r.amount_cents;received:=r.received_on;method:=r.method;
  select coalesce(sum(x.amount_cents),0) into previous from public.naitea_manual_receipts x where x.target_id=t.id and x.entry_type='receipt' and x.reversed_at is null and (x.created_at,x.id)<(r.created_at,r.id);
 else kind:=p_kind;bid:=p_id;method:='stripe_test';end if;
 if kind='appointment' then
  select * into a from public.naitea_appointments where id=bid and professional_id=p_owner and status='confirmed';
  if not found then raise exception 'INVOICE_SOURCE_UNAVAILABLE' using errcode='22023';end if;
  select btrim(concat_ws(' ',f.first_name,f.last_name)),f.email into name,email from public.naitea_families f where f.id=a.family_id and f.professional_id=p_owner;
  title:=a.service_title;starts:=a.starts_at;total:=a.price_cents;online:=a.amount_paid_cents;
  if a.payment_status='paid' then
   select p.state,p.currency,p.settled_at into state,currency,settled from public.naitea_appointment_test_payments p where p.appointment_id=bid and p.amount_cents=online;
   if state is distinct from 'paid' or currency is distinct from 'eur' or settled is null or online+a.balance_due_cents<>total then raise exception 'INVOICE_SOURCE_UNVERIFIED' using errcode='22023';end if;
  elsif a.payment_status<>'not_applicable' or online<>0 or exists(select 1 from public.naitea_appointment_test_payments where appointment_id=bid) then raise exception 'INVOICE_SOURCE_UNVERIFIED' using errcode='22023';end if;
 else
  if kind<>'workshop' then raise exception 'INVOICE_INVALID' using errcode='22023';end if;
  select * into b from public.naitea_bookings where id=bid and status='confirmed';
  if not found then raise exception 'INVOICE_SOURCE_UNAVAILABLE' using errcode='22023';end if;
  select * into w from public.naitea_workshops where id=b.workshop_id and professional_id=p_owner;
  if not found then raise exception 'INVOICE_SOURCE_UNAVAILABLE' using errcode='22023';end if;
  name:=b.parent_name;email:=b.parent_email;title:=w.title||case when b.seats>1 then ' ('||b.seats::text||' places)' else '' end;starts:=w.starts_at;online:=b.amount_paid_cents;
  if b.payment_status='paid' then
   total:=online+b.balance_due_cents;
   select p.state,p.currency,p.settled_at into state,currency,settled from public.naitea_workshop_test_payments p where p.booking_id=bid and p.amount_cents=online;
   if state is distinct from 'paid' or currency is distinct from 'eur' or settled is null then raise exception 'INVOICE_SOURCE_UNVERIFIED' using errcode='22023';end if;
  elsif b.payment_status='not_applicable' and online=0 and not exists(select 1 from public.naitea_workshop_test_payments where booking_id=bid) then total:=case when b.balance_due_cents>0 then b.balance_due_cents else w.price_cents*b.seats end;
  else raise exception 'INVOICE_SOURCE_UNVERIFIED' using errcode='22023';end if;
 end if;
 if p_kind='manual' then
  total:=t.quoted_total_cents;previous:=previous+online;
 else
  if online<50 or state is distinct from 'paid' then raise exception 'INVOICE_SOURCE_UNVERIFIED' using errcode='22023';end if;
  amount:=online;received:=(settled at time zone 'Europe/Paris')::date;
 end if;
 if amount is null or amount<1 or total<amount+previous or name is null or name='' or email is null or email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' or title is null or title='' then raise exception 'INVOICE_SOURCE_UNVERIFIED' using errcode='22023';end if;
 return jsonb_build_object('kind',kind,'bookingId',bid,'title',title,'startsAt',starts,'serviceTotalCents',total,'amountCents',amount,'previousPaidCents',previous,'receivedOn',received,'method',method,'buyerName',name,'buyerEmail',email);
end $$;
create function naitea_invoice_private.create_document(p_kind text,p_source uuid,p_buyer jsonb,p_expected_version uuid,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();profile public.naitea_billing_profiles%rowtype;prior public.naitea_test_invoices%rowtype;s jsonb;payload jsonb;num record;net integer;vat integer;typ text;eid uuid;k text;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('workshop','appointment','manual') or p_source is null or p_expected_version is null or p_request is null or p_buyer is null or jsonb_typeof(p_buyer)<>'object' or octet_length(p_buyer::text)>2048 then raise exception 'INVOICE_INVALID' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(p_buyer))<>5 or exists(select 1 from jsonb_object_keys(p_buyer) key where key not in ('street','postalCode','city','country','addressOpposed')) or jsonb_typeof(p_buyer->'addressOpposed')<>'boolean' then raise exception 'INVOICE_INVALID' using errcode='22023';end if;
 foreach k in array array['street','postalCode','city','country'] loop if jsonb_typeof(p_buyer->k)<>'string' or length(p_buyer->>k)>200 or p_buyer->>k ~ '[[:cntrl:]]' or p_buyer->>k<>btrim(p_buyer->>k) then raise exception 'INVOICE_INVALID' using errcode='22023';end if;end loop;
 if p_buyer->>'country'<>'France' or (not(p_buyer->>'addressOpposed')::boolean and (p_buyer->>'street'='' or p_buyer->>'postalCode' !~ '^[0-9]{5}$' or p_buyer->>'city'='')) or ((p_buyer->>'addressOpposed')::boolean and (p_buyer->>'street'<>'' or p_buyer->>'postalCode'<>'' or p_buyer->>'city'<>'')) then raise exception 'INVOICE_INVALID' using errcode='22023';end if;
 payload:=jsonb_build_object('kind',p_kind,'source',p_source,'buyer',p_buyer,'version',p_expected_version);
 perform naitea_private.schedule_lock(uid);
 select * into prior from public.naitea_test_invoices where professional_id=uid and request_id=p_request;
 if found then
  if prior.request_payload<>payload then raise exception 'INVOICE_REQUEST_CHANGED' using errcode='22023';end if;
  return jsonb_build_object('code','ALREADY_CREATED','id',prior.id);
 end if;
 select * into prior from public.naitea_test_invoices where professional_id=uid and source_kind=p_kind and source_id=p_source and original_id is null;
 if found then return jsonb_build_object('code','ALREADY_CREATED','id',prior.id);end if;
 select * into profile from public.naitea_billing_profiles where professional_id=uid;
 if not found or not naitea_invoice_private.valid_profile(profile.details,true) then raise exception 'BILLING_INCOMPLETE' using errcode='22023';end if;
 if profile.version<>p_expected_version then raise exception 'BILLING_PROFILE_CHANGED' using errcode='22023';end if;
 if (select count(*) from public.naitea_test_invoices where professional_id=uid and original_id is null and created_at>now()-interval '24 hours')>=100 then raise exception 'INVOICE_RATE_LIMIT' using errcode='22023';end if;
 s:=naitea_invoice_private.source(uid,p_kind,p_source);
 net:=case when profile.details->>'taxRegime'='taxed' then round((s->>'amountCents')::numeric*10000/(10000+(profile.details->>'vatRate')::integer))::integer else (s->>'amountCents')::integer end;vat:=(s->>'amountCents')::integer-net;
 typ:=case when (s->>'amountCents')::integer+(s->>'previousPaidCents')::integer<(s->>'serviceTotalCents')::integer then 'deposit' when (s->>'previousPaidCents')::integer>0 then 'complement' else 'invoice' end;
 select * into num from naitea_invoice_private.next_number(uid);
 insert into public.naitea_test_invoices(professional_id,year,sequence,number,source_kind,source_id,document_type,amount_cents,net_cents,vat_cents,snapshot,request_id,request_payload,created_by)
 values(uid,num.year,num.sequence,num.number,p_kind,p_source,typ,(s->>'amountCents')::integer,net,vat,jsonb_build_object('seller',profile.details,'buyer',p_buyer||jsonb_build_object('name',s->>'buyerName','email',s->>'buyerEmail'),'source',s-'buyerName'-'buyerEmail','sellerVersion',profile.version),p_request,payload,uid) returning id into eid;
 return jsonb_build_object('code','CREATED','id',eid);
end $$;
create function naitea_invoice_private.immutable_document() returns trigger language plpgsql set search_path='' as $$begin raise exception 'INVOICE_IMMUTABLE' using errcode='42501';end $$;
create trigger naitea_test_invoice_immutable before update or delete on public.naitea_test_invoices for each row execute function naitea_invoice_private.immutable_document();
create function naitea_invoice_private.credit_manual_correction() returns trigger language plpgsql security definer set search_path='' as $$
declare original public.naitea_test_invoices%rowtype;num record;
begin
 if old.entry_type<>'receipt' or old.reversed_at is not null or new.reversed_at is null then return new;end if;
 select * into original from public.naitea_test_invoices where professional_id=new.professional_id and source_kind='manual' and source_id=new.id and original_id is null;
 if not found then return new;end if;
 perform naitea_private.schedule_lock(new.professional_id);
 select * into num from naitea_invoice_private.next_number(new.professional_id);
 insert into public.naitea_test_invoices(professional_id,year,sequence,number,source_kind,source_id,document_type,original_id,amount_cents,net_cents,vat_cents,snapshot,request_id,request_payload,created_by)
 values(original.professional_id,num.year,num.sequence,num.number,'manual',new.id,'credit',original.id,original.amount_cents,original.net_cents,original.vat_cents,original.snapshot||jsonb_build_object('originalNumber',original.number,'correctionReason',(select reason from public.naitea_manual_receipts where reverses_id=new.id)),gen_random_uuid(),jsonb_build_object('correctionOf',original.id),original.professional_id);
 return new;
end $$;
create trigger naitea_manual_correction_test_credit after update of reversed_at on public.naitea_manual_receipts for each row execute function naitea_invoice_private.credit_manual_correction();

revoke all on all functions in schema naitea_invoice_private from public,anon,authenticated,service_role;
grant execute on function naitea_invoice_private.save_profile(jsonb,uuid),naitea_invoice_private.create_document(text,uuid,jsonb,uuid,uuid) to authenticated;
create function public.naitea_save_billing_profile(p_details jsonb,p_expected_version uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.save_profile($1,$2)$$;
create function public.naitea_create_test_invoice(p_kind text,p_source uuid,p_buyer jsonb,p_expected_version uuid,p_request uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.create_document($1,$2,$3,$4,$5)$$;
revoke all on function public.naitea_save_billing_profile(jsonb,uuid),public.naitea_create_test_invoice(text,uuid,jsonb,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.naitea_save_billing_profile(jsonb,uuid),public.naitea_create_test_invoice(text,uuid,jsonb,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
