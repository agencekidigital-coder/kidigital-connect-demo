create function naitea_invoice_private.create_document_for_owner(p_owner uuid,p_kind text,p_source uuid,p_buyer jsonb,p_expected_version uuid,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=p_owner;profile public.naitea_billing_profiles%rowtype;prior public.naitea_test_invoices%rowtype;s jsonb;payload jsonb;num record;net integer;vat integer;typ text;eid uuid;k text;
begin
 if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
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
create or replace function naitea_invoice_private.create_document(p_kind text,p_source uuid,p_buyer jsonb,p_expected_version uuid,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 return naitea_invoice_private.create_document_for_owner(auth.uid(),p_kind,p_source,p_buyer,p_expected_version,p_request);
end $$;
revoke all on function naitea_invoice_private.create_document_for_owner(uuid,text,uuid,jsonb,uuid,uuid) from public,anon,authenticated,service_role;

-- Controlled test-only invoice outbox. No historical backfill or automatic resend.
create table naitea_invoice_private.automation_settings(
 professional_id uuid primary key references public.naitea_profiles(id),
 enabled boolean not null default false,
 version uuid not null default gen_random_uuid(),
 approved_profile_version uuid,
 activated_at timestamptz,
 updated_at timestamptz not null default clock_timestamp()
);
create table naitea_invoice_private.delivery_jobs(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references public.naitea_profiles(id),
 source_kind text not null check(source_kind in ('appointment','workshop','manual','credit')),source_id uuid not null,
 document_id uuid unique references public.naitea_test_invoices(id),activated_at timestamptz not null,
 state text not null default 'queued' check(state in ('queued','claimed','blocked','sending','accepted','failed','unknown','cancelled')),
 reason text check(reason in ('address_missing','profile_changed','source_unavailable','preparation_failed','provider_rejected','response_uncertain','disabled','corrected')),
 claim_id uuid,claimed_at timestamptz,attempted_at timestamptz,accepted_at timestamptz,provider_id text,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 unique(professional_id,source_kind,source_id)
);
create index naitea_invoice_jobs_owner on naitea_invoice_private.delivery_jobs(professional_id,created_at desc);
create index naitea_invoice_jobs_pending on naitea_invoice_private.delivery_jobs(state,created_at) where state in ('queued','claimed','sending');
create table naitea_invoice_private.pdf_archives(
 document_id uuid primary key references public.naitea_test_invoices(id),professional_id uuid not null references public.naitea_profiles(id),
 pdf bytea not null check(octet_length(pdf) between 1000 and 3000000),sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 render_version text not null check(length(render_version) between 1 and 60),created_at timestamptz not null default clock_timestamp()
);
create index naitea_invoice_archive_owner on naitea_invoice_private.pdf_archives(professional_id);
alter table naitea_invoice_private.automation_settings enable row level security;
alter table naitea_invoice_private.automation_settings force row level security;
alter table naitea_invoice_private.delivery_jobs enable row level security;
alter table naitea_invoice_private.delivery_jobs force row level security;
alter table naitea_invoice_private.pdf_archives enable row level security;
alter table naitea_invoice_private.pdf_archives force row level security;
revoke all on naitea_invoice_private.automation_settings,naitea_invoice_private.delivery_jobs,naitea_invoice_private.pdf_archives from public,anon,authenticated,service_role;
create trigger naitea_pdf_archive_immutable before update or delete on naitea_invoice_private.pdf_archives for each row execute function naitea_invoice_private.immutable_document();

create function naitea_invoice_private.automation_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();s naitea_invoice_private.automation_settings%rowtype;v uuid;jobs jsonb;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select * into s from naitea_invoice_private.automation_settings where professional_id=uid;
 select version into v from public.naitea_billing_profiles where professional_id=uid;
 select coalesce(jsonb_agg(x.value order by x.created_at desc),'[]'::jsonb) into jobs from (
  select j.created_at,jsonb_build_object('id',j.id,'state',j.state,'reason',j.reason,'number',i.number,'documentId',j.document_id,'createdAt',j.created_at,'acceptedAt',j.accepted_at) as value
  from naitea_invoice_private.delivery_jobs j left join public.naitea_test_invoices i on i.id=j.document_id and i.professional_id=uid
  where j.professional_id=uid order by j.created_at desc,j.id desc limit 20
 ) x;
 return jsonb_build_object('enabled',coalesce(s.enabled,false),'version',s.version,'activatedAt',s.activated_at,'profileConfirmed',s.approved_profile_version is not distinct from v and v is not null,'jobs',jobs);
end $$;
create function naitea_invoice_private.save_automation(p_enabled boolean,p_expected_version uuid,p_profile_version uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();s naitea_invoice_private.automation_settings%rowtype;p public.naitea_billing_profiles%rowtype;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_enabled is null then raise exception 'AUTOMATION_INVALID' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 select * into s from naitea_invoice_private.automation_settings where professional_id=uid;
 select * into p from public.naitea_billing_profiles where professional_id=uid;
 if p_enabled and (p.version is null or p.version is distinct from p_profile_version or not naitea_invoice_private.valid_profile(p.details,true)) then raise exception 'BILLING_PROFILE_CHANGED' using errcode='22023';end if;
 if s.enabled is not distinct from p_enabled and (not p_enabled or s.approved_profile_version=p_profile_version) then return jsonb_build_object('code','ALREADY_SAVED');end if;
 if s.version is distinct from p_expected_version then raise exception 'AUTOMATION_CHANGED' using errcode='22023';end if;
 insert into naitea_invoice_private.automation_settings as current(professional_id,enabled,approved_profile_version,activated_at) values(uid,p_enabled,case when p_enabled then p_profile_version end,case when p_enabled then clock_timestamp() end)
 on conflict(professional_id) do update set enabled=excluded.enabled,version=gen_random_uuid(),approved_profile_version=case when excluded.enabled then excluded.approved_profile_version else current.approved_profile_version end,activated_at=case when excluded.enabled and not current.enabled then clock_timestamp() else current.activated_at end,updated_at=clock_timestamp();
 if not p_enabled then update naitea_invoice_private.delivery_jobs set state='cancelled',reason='disabled',claim_id=null,updated_at=clock_timestamp() where professional_id=uid and state in ('queued','claimed','blocked');end if;
 return jsonb_build_object('code','SAVED');
end $$;
create function naitea_invoice_private.retry_automation(p_job uuid,p_expected_version uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();s naitea_invoice_private.automation_settings%rowtype;j naitea_invoice_private.delivery_jobs%rowtype;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 perform naitea_private.schedule_lock(uid);
 select * into s from naitea_invoice_private.automation_settings where professional_id=uid;
 if not coalesce(s.enabled,false) or s.version is distinct from p_expected_version then raise exception 'AUTOMATION_CHANGED' using errcode='22023';end if;
 select * into j from naitea_invoice_private.delivery_jobs where id=p_job and professional_id=uid for update;
 if not found then raise exception 'AUTOMATION_UNAVAILABLE' using errcode='22023';end if;
 if j.state='queued' then return jsonb_build_object('code','QUEUED');end if;
 if j.state<>'blocked' or j.attempted_at is not null or j.activated_at is distinct from s.activated_at then raise exception 'AUTOMATION_RETRY_FORBIDDEN' using errcode='22023';end if;
 update naitea_invoice_private.delivery_jobs set state='queued',reason=null,claim_id=null,updated_at=clock_timestamp() where id=j.id;
 return jsonb_build_object('code','QUEUED');
end $$;

create function naitea_invoice_private.claim_delivery(p_test_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg naitea_invoice_private.automation_settings%rowtype;j naitea_invoice_private.delivery_jobs%rowtype;doc public.naitea_test_invoices%rowtype;profile public.naitea_billing_profiles%rowtype;s jsonb;buyer jsonb;r jsonb;fid uuid;claim uuid;why text;
begin
 if p_test_email is distinct from 'contact@naitea.fr' then raise exception 'AUTOMATION_INVALID' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('naitea-invoice-delivery',0));
 -- Discover only settlements after explicit activation. No webhook or financial data is rewritten.
 for cfg in select * from naitea_invoice_private.automation_settings where enabled order by professional_id limit 20 loop
  perform naitea_private.schedule_lock(cfg.professional_id);
  if not exists(select 1 from naitea_invoice_private.automation_settings where professional_id=cfg.professional_id and enabled and activated_at=cfg.activated_at) then continue;end if;
  insert into naitea_invoice_private.delivery_jobs(professional_id,source_kind,source_id,activated_at)
  select cfg.professional_id,'appointment',a.id,cfg.activated_at from public.naitea_appointment_test_payments p join public.naitea_appointments a on a.id=p.appointment_id join public.naitea_families f on f.id=a.family_id and f.professional_id=a.professional_id
  where a.professional_id=cfg.professional_id and p.state='paid' and p.currency='eur' and p.settled_at>=cfg.activated_at and p.settled_at<=clock_timestamp() and f.email=p_test_email and a.status='confirmed'
  and not exists(select 1 from naitea_invoice_private.delivery_jobs x where x.professional_id=cfg.professional_id and x.source_kind='appointment' and x.source_id=a.id)
  order by p.settled_at limit 30 on conflict do nothing;
  insert into naitea_invoice_private.delivery_jobs(professional_id,source_kind,source_id,activated_at)
  select cfg.professional_id,'workshop',b.id,cfg.activated_at from public.naitea_workshop_test_payments p join public.naitea_bookings b on b.id=p.booking_id join public.naitea_workshops w on w.id=b.workshop_id
  where w.professional_id=cfg.professional_id and p.state='paid' and p.currency='eur' and p.settled_at>=cfg.activated_at and p.settled_at<=clock_timestamp() and b.parent_email=p_test_email and b.status='confirmed'
  and not exists(select 1 from naitea_invoice_private.delivery_jobs x where x.professional_id=cfg.professional_id and x.source_kind='workshop' and x.source_id=b.id)
  order by p.settled_at limit 30 on conflict do nothing;
  insert into naitea_invoice_private.delivery_jobs(professional_id,source_kind,source_id,activated_at)
  select cfg.professional_id,'manual',x.id,cfg.activated_at from public.naitea_manual_receipts x where x.professional_id=cfg.professional_id and x.entry_type='receipt' and x.is_test and x.reversed_at is null and x.created_at>=cfg.activated_at
  and not exists(select 1 from naitea_invoice_private.delivery_jobs j2 where j2.professional_id=cfg.professional_id and j2.source_kind='manual' and j2.source_id=x.id)
  order by x.created_at limit 30 on conflict do nothing;
  insert into naitea_invoice_private.delivery_jobs(professional_id,source_kind,source_id,document_id,activated_at)
  select cfg.professional_id,'credit',i.id,i.id,cfg.activated_at from public.naitea_test_invoices i where i.professional_id=cfg.professional_id and i.is_test and i.document_type='credit' and i.created_at>=cfg.activated_at and i.snapshot->'buyer'->>'email'=p_test_email
  and not exists(select 1 from naitea_invoice_private.delivery_jobs j2 where j2.professional_id=cfg.professional_id and j2.source_kind='credit' and j2.source_id=i.id)
  order by i.created_at limit 30 on conflict do nothing;
 end loop;
 update naitea_invoice_private.delivery_jobs set state='unknown',reason='response_uncertain',updated_at=clock_timestamp() where state='sending' and attempted_at<clock_timestamp()-interval '10 minutes';
 select x.* into j from naitea_invoice_private.delivery_jobs x join naitea_invoice_private.automation_settings s on s.professional_id=x.professional_id and s.enabled and s.activated_at=x.activated_at
 where x.state='queued' or x.state='claimed' and x.claimed_at<clock_timestamp()-interval '5 minutes' order by x.created_at,x.id limit 1;
 if not found then return null;end if;
 perform naitea_private.schedule_lock(j.professional_id);
 select * into j from naitea_invoice_private.delivery_jobs where id=j.id and (state='queued' or state='claimed' and claimed_at<clock_timestamp()-interval '5 minutes') for update;
 if not found then return null;end if;
 select * into cfg from naitea_invoice_private.automation_settings where professional_id=j.professional_id and enabled and activated_at=j.activated_at;
 if not found then return null;end if;
 claim:=gen_random_uuid();
 update naitea_invoice_private.delivery_jobs set state='claimed',reason=null,claim_id=claim,claimed_at=clock_timestamp(),updated_at=clock_timestamp() where id=j.id;
 begin
  if j.source_kind<>'credit' then
   select * into profile from public.naitea_billing_profiles where professional_id=j.professional_id;
   if profile.version is null or profile.version is distinct from cfg.approved_profile_version or not naitea_invoice_private.valid_profile(profile.details,true) then raise exception 'PROFILE_CHANGED';end if;
   s:=naitea_invoice_private.source(j.professional_id,j.source_kind,j.source_id);
   if s->>'buyerEmail' is distinct from p_test_email then raise exception 'SOURCE_UNAVAILABLE';end if;
   select * into doc from public.naitea_test_invoices where professional_id=j.professional_id and source_kind=j.source_kind and source_id=j.source_id and original_id is null;
   if not found then
    select details into buyer from naitea_invoice_private.reservation_addresses where professional_id=j.professional_id and (s->>'kind'='appointment' and appointment_id=(s->>'bookingId')::uuid or s->>'kind'='workshop' and workshop_booking_id=(s->>'bookingId')::uuid);
    if buyer is null then
     if s->>'kind'='appointment' then select family_id into fid from public.naitea_appointments where id=(s->>'bookingId')::uuid and professional_id=j.professional_id;
     else select b.family_id into fid from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id and w.professional_id=j.professional_id where b.id=(s->>'bookingId')::uuid;end if;
     select candidate.details into buyer from (
      select f.details,f.updated_at as stamp from public.naitea_family_billing_addresses f where f.professional_id=j.professional_id and f.family_id=fid
      union all
      select (i.snapshot->'buyer')-array['name','email'],i.created_at from public.naitea_test_invoices i
      left join public.naitea_appointments a on i.snapshot->'source'->>'kind'='appointment' and a.id=(i.snapshot->'source'->>'bookingId')::uuid and a.professional_id=j.professional_id
      left join public.naitea_bookings b on i.snapshot->'source'->>'kind'='workshop' and b.id=(i.snapshot->'source'->>'bookingId')::uuid
      left join public.naitea_workshops w on w.id=b.workshop_id and w.professional_id=j.professional_id
      where fid is not null and i.professional_id=j.professional_id and i.original_id is null and i.is_test and (a.family_id=fid or b.family_id=fid and w.id is not null)
     ) candidate order by candidate.stamp desc limit 1;
    end if;
    if buyer is null then raise exception 'ADDRESS_MISSING';end if;
    r:=naitea_invoice_private.create_document_for_owner(j.professional_id,j.source_kind,j.source_id,buyer,profile.version,j.id);
    select * into doc from public.naitea_test_invoices where id=(r->>'id')::uuid and professional_id=j.professional_id;
   end if;
  else select * into doc from public.naitea_test_invoices where id=j.document_id and professional_id=j.professional_id and document_type='credit' and is_test;end if;
  if doc.id is null or doc.snapshot->'buyer'->>'email' is distinct from p_test_email then raise exception 'SOURCE_UNAVAILABLE';end if;
  if doc.document_type<>'credit' and exists(select 1 from public.naitea_test_invoices where original_id=doc.id and professional_id=j.professional_id) then raise exception 'SOURCE_UNAVAILABLE';end if;
  update naitea_invoice_private.delivery_jobs set document_id=doc.id where id=j.id;
  return jsonb_build_object('id',j.id,'claimId',claim,'ownerId',j.professional_id,'invoice',to_jsonb(doc));
 exception when others then
  why:=case sqlerrm when 'ADDRESS_MISSING' then 'address_missing' when 'PROFILE_CHANGED' then 'profile_changed' when 'SOURCE_UNAVAILABLE' then 'source_unavailable' when 'INVOICE_SOURCE_UNAVAILABLE' then 'source_unavailable' when 'INVOICE_SOURCE_UNVERIFIED' then 'source_unavailable' else 'preparation_failed' end;
  update naitea_invoice_private.delivery_jobs set state=case when why='source_unavailable' then 'cancelled' else 'blocked' end,reason=why,claim_id=null,updated_at=clock_timestamp() where id=j.id;
  return jsonb_build_object('blocked',true);
 end;
end $$;

create function naitea_invoice_private.archive_delivery(p_job uuid,p_claim uuid,p_pdf text,p_sha256 text,p_render_version text) returns jsonb language plpgsql security definer set search_path='' as $$
declare j naitea_invoice_private.delivery_jobs%rowtype;file naitea_invoice_private.pdf_archives%rowtype;data bytea;
begin
 select * into j from naitea_invoice_private.delivery_jobs where id=p_job and claim_id=p_claim and state='claimed' and claimed_at>clock_timestamp()-interval '5 minutes' for update;
 if not found then raise exception 'DELIVERY_STALE' using errcode='22023';end if;
 select * into file from naitea_invoice_private.pdf_archives where document_id=j.document_id and professional_id=j.professional_id;
 if not found then
  if p_pdf is null or length(p_pdf)>4100000 or p_sha256 is null or p_sha256 !~ '^[a-f0-9]{64}$' or p_render_version is null or p_render_version !~ '^[a-z0-9._-]{1,60}$' then raise exception 'ARCHIVE_INVALID' using errcode='22023';end if;
  data:=decode(p_pdf,'base64');
  if octet_length(data) not between 1000 and 3000000 or substring(data from 1 for 5)<>convert_to('%PDF-','UTF8') or encode(sha256(data),'hex')<>p_sha256 then raise exception 'ARCHIVE_INVALID' using errcode='22023';end if;
  insert into naitea_invoice_private.pdf_archives(document_id,professional_id,pdf,sha256,render_version) values(j.document_id,j.professional_id,data,p_sha256,p_render_version) returning * into file;
 end if;
 return jsonb_build_object('base64',encode(file.pdf,'base64'),'sha256',file.sha256,'renderVersion',file.render_version);
end $$;
create function naitea_invoice_private.begin_delivery(p_job uuid,p_claim uuid,p_test_email text) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid;j naitea_invoice_private.delivery_jobs%rowtype;
begin
 if p_test_email is distinct from 'contact@naitea.fr' then return false;end if;
 select professional_id into uid from naitea_invoice_private.delivery_jobs where id=p_job;
 if uid is null then return false;end if;
 perform naitea_private.schedule_lock(uid);
 select * into j from naitea_invoice_private.delivery_jobs where id=p_job and claim_id=p_claim and state='claimed' and claimed_at>clock_timestamp()-interval '5 minutes' for update;
 if not found or not exists(select 1 from naitea_invoice_private.automation_settings where professional_id=uid and enabled and activated_at=j.activated_at) then return false;end if;
 if not exists(select 1 from public.naitea_test_invoices i join naitea_invoice_private.pdf_archives f on f.document_id=i.id and f.professional_id=i.professional_id where i.id=j.document_id and i.professional_id=uid and i.is_test and i.snapshot->'buyer'->>'email'=p_test_email) then return false;end if;
 if j.source_kind<>'credit' then
  begin perform naitea_invoice_private.source(uid,j.source_kind,j.source_id);exception when others then update naitea_invoice_private.delivery_jobs set state='cancelled',reason='source_unavailable' where id=j.id;return false;end;
  if exists(select 1 from public.naitea_test_invoices where original_id=j.document_id and professional_id=uid) then update naitea_invoice_private.delivery_jobs set state='cancelled',reason='corrected' where id=j.id;return false;end if;
 end if;
 update naitea_invoice_private.delivery_jobs set state='sending',attempted_at=clock_timestamp(),updated_at=clock_timestamp() where id=j.id;
 return true;
end $$;
create function naitea_invoice_private.block_delivery(p_job uuid,p_claim uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update naitea_invoice_private.delivery_jobs set state='blocked',reason='preparation_failed',claim_id=null,updated_at=clock_timestamp() where id=p_job and claim_id=p_claim and state='claimed' and attempted_at is null;
 return found;
end $$;
create function naitea_invoice_private.finish_delivery(p_job uuid,p_claim uuid,p_state text,p_provider_id text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_state is null or p_state not in ('accepted','failed','unknown') or p_state='accepted' and (p_provider_id is null or length(p_provider_id) not between 1 and 200 or p_provider_id ~ '[[:cntrl:]]') then raise exception 'AUTOMATION_INVALID' using errcode='22023';end if;
 update naitea_invoice_private.delivery_jobs set state=p_state,reason=case p_state when 'failed' then 'provider_rejected' when 'unknown' then 'response_uncertain' end,provider_id=case when p_state='accepted' then p_provider_id end,accepted_at=case when p_state='accepted' then clock_timestamp() end,updated_at=clock_timestamp() where id=p_job and claim_id=p_claim and state='sending';
 return found;
end $$;
create function naitea_invoice_private.read_pdf(p_document uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();f naitea_invoice_private.pdf_archives%rowtype;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if not exists(select 1 from public.naitea_test_invoices where id=p_document and professional_id=uid and is_test) then raise exception 'INVOICE_NOT_FOUND' using errcode='22023';end if;
 select * into f from naitea_invoice_private.pdf_archives where document_id=p_document and professional_id=uid;
 if not found then return null;end if;
 return jsonb_build_object('base64',encode(f.pdf,'base64'),'sha256',f.sha256,'renderVersion',f.render_version);
end $$;

-- Public invoker wrappers; all privileged bodies remain in the non-exposed schema.
create function public.naitea_invoice_automation_status() returns jsonb language sql stable security invoker set search_path='' as $$select naitea_invoice_private.automation_status()$$;
create function public.naitea_save_invoice_automation(p_enabled boolean,p_expected_version uuid,p_profile_version uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.save_automation($1,$2,$3)$$;
create function public.naitea_retry_invoice_automation(p_job uuid,p_expected_version uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.retry_automation($1,$2)$$;
create function public.naitea_invoice_archived_pdf(p_document uuid) returns jsonb language sql stable security invoker set search_path='' as $$select naitea_invoice_private.read_pdf($1)$$;
create function public.naitea_claim_invoice_delivery(p_test_email text) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.claim_delivery($1)$$;
create function public.naitea_archive_invoice_delivery(p_job uuid,p_claim uuid,p_pdf text,p_sha256 text,p_render_version text) returns jsonb language sql security invoker set search_path='' as $$select naitea_invoice_private.archive_delivery($1,$2,$3,$4,$5)$$;
create function public.naitea_begin_invoice_delivery(p_job uuid,p_claim uuid,p_test_email text) returns boolean language sql security invoker set search_path='' as $$select naitea_invoice_private.begin_delivery($1,$2,$3)$$;
create function public.naitea_finish_invoice_delivery(p_job uuid,p_claim uuid,p_state text,p_provider_id text) returns boolean language sql security invoker set search_path='' as $$select naitea_invoice_private.finish_delivery($1,$2,$3,$4)$$;
revoke all on function naitea_invoice_private.automation_status(),naitea_invoice_private.save_automation(boolean,uuid,uuid),naitea_invoice_private.retry_automation(uuid,uuid),naitea_invoice_private.read_pdf(uuid),public.naitea_invoice_automation_status(),public.naitea_save_invoice_automation(boolean,uuid,uuid),public.naitea_retry_invoice_automation(uuid,uuid),public.naitea_invoice_archived_pdf(uuid) from public,anon,authenticated,service_role;
grant execute on function naitea_invoice_private.automation_status(),naitea_invoice_private.save_automation(boolean,uuid,uuid),naitea_invoice_private.retry_automation(uuid,uuid),naitea_invoice_private.read_pdf(uuid),public.naitea_invoice_automation_status(),public.naitea_save_invoice_automation(boolean,uuid,uuid),public.naitea_retry_invoice_automation(uuid,uuid),public.naitea_invoice_archived_pdf(uuid) to authenticated;
revoke all on function naitea_invoice_private.claim_delivery(text),naitea_invoice_private.archive_delivery(uuid,uuid,text,text,text),naitea_invoice_private.begin_delivery(uuid,uuid,text),naitea_invoice_private.finish_delivery(uuid,uuid,text,text),public.naitea_claim_invoice_delivery(text),public.naitea_archive_invoice_delivery(uuid,uuid,text,text,text),public.naitea_begin_invoice_delivery(uuid,uuid,text),public.naitea_finish_invoice_delivery(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function naitea_invoice_private.claim_delivery(text),naitea_invoice_private.archive_delivery(uuid,uuid,text,text,text),naitea_invoice_private.begin_delivery(uuid,uuid,text),naitea_invoice_private.finish_delivery(uuid,uuid,text,text),public.naitea_claim_invoice_delivery(text),public.naitea_archive_invoice_delivery(uuid,uuid,text,text,text),public.naitea_begin_invoice_delivery(uuid,uuid,text),public.naitea_finish_invoice_delivery(uuid,uuid,text,text) to service_role;
create function public.naitea_block_invoice_delivery(p_job uuid,p_claim uuid) returns boolean language sql security invoker set search_path='' as $$select naitea_invoice_private.block_delivery($1,$2)$$;
revoke all on function naitea_invoice_private.block_delivery(uuid,uuid),public.naitea_block_invoice_delivery(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function naitea_invoice_private.block_delivery(uuid,uuid),public.naitea_block_invoice_delivery(uuid,uuid) to service_role;
notify pgrst,'reload schema';
