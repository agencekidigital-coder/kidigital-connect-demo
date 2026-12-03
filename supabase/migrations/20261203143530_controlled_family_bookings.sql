-- Additive rollout. Existing accounts, offers, TEST documents and pilot RPCs stay intact.
create schema naitea_family_private;
revoke all on schema naitea_family_private from public,anon,authenticated,service_role;
grant usage on schema naitea_family_private to authenticated,service_role;

alter table public.naitea_appointments add column is_test boolean not null default true,
 add column family_visit_address jsonb,
 add column family_booking_terms jsonb,
 add column cancellation_reason text;
alter table public.naitea_bookings add column is_test boolean not null default true,
 add column family_booking_terms jsonb,
 add column confirmation_email_status text not null default 'not_requested';

create table naitea_family_private.settings(
 professional_id uuid primary key references public.naitea_profiles(id) on delete cascade,
 enabled boolean not null default false,
 public_name text not null default '' check(length(public_name)<=160 and public_name !~ '[[:cntrl:]]'),
 public_email text not null default '' check(length(public_email)<=254 and (public_email='' or public_email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$')),
 contract_version text,accepted_at timestamptz,
 revision uuid not null default gen_random_uuid(),updated_at timestamptz not null default now(),
 check(not enabled or public_name<>'' and public_email<>'' and contract_version='family-beta-2026-12-03' and accepted_at is not null)
);
alter table naitea_family_private.settings enable row level security;
alter table naitea_family_private.settings force row level security;
revoke all on naitea_family_private.settings from public,anon,authenticated,service_role;

create table naitea_family_private.mail_jobs(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references public.naitea_profiles(id) on delete cascade,
 entity_kind text not null check(entity_kind in ('appointment','workshop')),entity_id uuid not null,
 event_kind text not null check(event_kind in ('confirmed','cancelled')),
 email text not null check(length(email)<=254 and email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$'),
 first_name text not null check(length(first_name)<=120),reply_to text not null,
 model jsonb not null check(jsonb_typeof(model)='object' and octet_length(model::text)<=32768),
 state text not null default 'pending' check(state in ('pending','claimed','accepted','uncertain','failed','skipped')),
 attempts integer not null default 0 check(attempts between 0 and 3),claim_id uuid,claimed_at timestamptz,first_attempt_at timestamptz,
 created_at timestamptz not null default now(),finished_at timestamptz,
 unique(entity_kind,entity_id,event_kind)
);
alter table naitea_family_private.mail_jobs enable row level security;
alter table naitea_family_private.mail_jobs force row level security;
revoke all on naitea_family_private.mail_jobs from public,anon,authenticated,service_role;
create index naitea_family_mail_pending on naitea_family_private.mail_jobs(created_at,id) where state in ('pending','claimed','uncertain');
create index naitea_family_mail_owner on naitea_family_private.mail_jobs(professional_id,created_at desc);

create function naitea_family_private.policy(p_owner uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s naitea_family_private.settings%rowtype;p public.naitea_profiles%rowtype;v text;begin
 if not naitea_access_private.owner_allowed(p_owner) then return null;end if;
 select * into s from naitea_family_private.settings where professional_id=p_owner and enabled and contract_version='family-beta-2026-12-03' and accepted_at is not null;
 if not found then return null;end if;
 select * into p from public.naitea_profiles where id=p_owner and public_details_enabled;
 if not found or coalesce(p.profile_details->>'cancellation','')='' and coalesce(p.profile_details->>'cancellationURL','')='' then return null;end if;
 v:=encode(sha256(convert_to(jsonb_build_object('setting',s.revision,'profile',p.profile_revision,'contract',s.contract_version)::text,'UTF8')),'hex');
 return jsonb_build_object('version',v,'contract_version',s.contract_version,'controller_name',s.public_name,'contact_email',s.public_email,
  'cancellation',coalesce(p.profile_details->>'cancellation',''),'cancellation_url',coalesce(p.profile_details->>'cancellationURL',''),
  'notice_path','/professionnelle/'||p.workshop_catalog_slug||'/confidentialite','profile_path','/professionnelle/'||p.workshop_catalog_slug,'retention_months',12);
end $$;

-- The information notice remains readable when a professional pauses new bookings.
create function naitea_family_private.notice(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin
 select jsonb_build_object('controller_name',s.public_name,'contact_email',s.public_email,'profile_path','/professionnelle/'||p.workshop_catalog_slug)
 into result from naitea_family_private.settings s join public.naitea_profiles p on p.id=s.professional_id
 where p.workshop_catalog_slug=p_slug and p.public_details_enabled and s.accepted_at is not null and naitea_access_private.owner_allowed(p.id);
 return result;
end $$;

create function naitea_family_private.my_settings() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();s naitea_family_private.settings%rowtype;p public.naitea_profiles%rowtype;j jsonb;begin
 perform naitea_access_private.require_member();
 select * into p from public.naitea_profiles where id=uid;
 select * into s from naitea_family_private.settings where professional_id=uid;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into j from (select id,entity_kind,event_kind,state,attempts,created_at from naitea_family_private.mail_jobs where professional_id=uid order by created_at desc limit 20) x;
 return jsonb_build_object('ownerId',uid,'enabled',coalesce(s.enabled,false),'public_name',coalesce(s.public_name,''),'public_email',coalesce(s.public_email,''),'revision',s.revision,
 'contract_version','family-beta-2026-12-03','accepted_at',s.accepted_at,'profile_public',coalesce(p.public_details_enabled,false),
 'cancellation_ready',coalesce(p.profile_details->>'cancellation','')<>'' or coalesce(p.profile_details->>'cancellationURL','')<>'','profile_path',case when p.workshop_catalog_slug is not null then '/professionnelle/'||p.workshop_catalog_slug end,'mail_jobs',j);
end $$;

create function naitea_family_private.save_settings(p_details jsonb,p_expected_revision uuid,p_accept_contract boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();s naitea_family_private.settings%rowtype;v uuid;n text;e text;opening boolean;begin
 perform naitea_access_private.require_member();
 if p_details is null or jsonb_typeof(p_details)<>'object' or (select count(*) from jsonb_object_keys(p_details))<>3 or exists(select 1 from jsonb_object_keys(p_details) k where k not in ('enabled','public_name','public_email'))
 or jsonb_typeof(p_details->'enabled') is distinct from 'boolean' or jsonb_typeof(p_details->'public_name') is distinct from 'string' or jsonb_typeof(p_details->'public_email') is distinct from 'string' then raise exception 'FAMILY_SETTINGS_INVALID' using errcode='22023';end if;
 n:=btrim(p_details->>'public_name');e:=lower(btrim(p_details->>'public_email'));opening:=(p_details->>'enabled')::boolean;
 if length(n)>160 or n~'[[:cntrl:]]' or length(e)>254 or e<>'' and e!~'^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$' then raise exception 'FAMILY_SETTINGS_INVALID' using errcode='22023';end if;
 perform naitea_private.schedule_lock(uid);
 select * into s from naitea_family_private.settings where professional_id=uid for update;
 if s.revision is distinct from p_expected_revision then
  if s.public_name=n and s.public_email=e and s.enabled=opening then return jsonb_build_object('code','ALREADY_SAVED','revision',s.revision);end if;
  raise exception 'FAMILY_SETTINGS_CHANGED' using errcode='40001';
 end if;
 if opening then
  if p_accept_contract is distinct from true or n='' or e='' then raise exception 'FAMILY_CONTRACT_REQUIRED' using errcode='22023';end if;
  if not exists(select 1 from public.naitea_profiles where id=uid and public_details_enabled and workshop_catalog_slug is not null and (coalesce(profile_details->>'cancellation','')<>'' or coalesce(profile_details->>'cancellationURL','')<>'')) then raise exception 'FAMILY_PROFILE_REQUIRED' using errcode='22023';end if;
 end if;
 insert into naitea_family_private.settings(professional_id,enabled,public_name,public_email,contract_version,accepted_at)
 values(uid,opening,n,e,case when opening then 'family-beta-2026-12-03' end,case when opening then now() end)
 on conflict(professional_id) do update set enabled=excluded.enabled,public_name=excluded.public_name,public_email=excluded.public_email,
 contract_version=coalesce(excluded.contract_version,settings.contract_version),accepted_at=coalesce(settings.accepted_at,excluded.accepted_at),revision=gen_random_uuid(),updated_at=now() returning revision into v;
 if opening then update public.naitea_services set booking_link=gen_random_uuid() where professional_id=uid and status='active' and booking_link is null;end if;
 return jsonb_build_object('code','SAVED','revision',v);
end $$;

create function naitea_family_private.context(p_kind text,p_link text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid;v_id uuid;pol jsonb;begin
 if p_kind='appointment' then
  select professional_id,id into uid,v_id from public.naitea_services where status='active' and (booking_link::text=p_link or booking_slug=p_link);
 elsif p_kind='workshop' then
  select professional_id,id into uid,v_id from public.naitea_workshops where status='published' and starts_at>now() and (id::text=p_link or public_slug=p_link);
 else return null;end if;
 pol:=naitea_family_private.policy(uid);if pol is null then return null;end if;
 return jsonb_build_object('kind',p_kind,'offer_id',v_id,'policy',pol);
end $$;

create function naitea_family_private.links(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid;pol jsonb;s jsonb;w jsonb;begin
 select id into uid from public.naitea_profiles where workshop_catalog_slug=p_slug and public_details_enabled;
 pol:=naitea_family_private.policy(uid);if pol is null then return null;end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',case when booking_slug is not null then '/'||booking_slug else '/accompagnement/'||booking_link::text end)),'[]') into s
 from public.naitea_services where professional_id=uid and status='active' and booking_link is not null and payment_mode in ('onsite','free');
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path','/atelier/'||public_slug||'/reserver')),'[]') into w
 from public.naitea_workshops where professional_id=uid and status='published' and starts_at>now() and public_slug is not null and payment_mode in ('onsite','free');
 return jsonb_build_object('policy',pol,'services',s,'workshops',w);
end $$;

create function naitea_family_private.valid_visit_address(p_address jsonb) returns boolean language sql immutable set search_path='' as $$
 select p_address is not null and jsonb_typeof(p_address)='object' and (select count(*) from jsonb_object_keys(p_address))=4
 and not exists(select 1 from jsonb_object_keys(p_address) k where k not in ('street','postalCode','city','country'))
 and p_address->>'country'='France' and p_address->>'postalCode'~'^[0-9]{5}$'
 and length(btrim(p_address->>'street')) between 1 and 200 and length(btrim(p_address->>'city')) between 1 and 150
 and p_address->>'street'!~'[[:cntrl:]]' and p_address->>'city'!~'[[:cntrl:]]'
 and not exists(select 1 from jsonb_each(p_address) e where jsonb_typeof(e.value)<>'string');
$$;

create function naitea_family_private.book_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text) returns jsonb language plpgsql security definer set search_path='' as $$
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
 if svc.payment_mode not in ('onsite','free') then return jsonb_build_object('code','PAYMENT_REQUIRED');end if;
 if svc.price_cents is distinct from p_price or svc.duration_minutes is distinct from p_duration then return jsonb_build_object('code','CHANGED');end if;
 if (select count(*) from public.naitea_appointments a join public.naitea_families f on f.id=a.family_id where a.professional_id=uid and f.email=v_email and a.booking_source='online' and a.created_at>now()-interval '1 day')>=5 then return jsonb_build_object('code','RATE_LIMIT');end if;
 if (p_start at time zone 'Europe/Paris')::date not between (now() at time zone 'Europe/Paris')::date and (now() at time zone 'Europe/Paris')::date+365 then return jsonb_build_object('code','UNAVAILABLE');end if;
 select * into slot from naitea_private.appointment_slots_for_owner(uid,svc.id,(p_start at time zone 'Europe/Paris')::date) a where a.rule_id=p_rule and a.starts_at=p_start and a.modality=p_modality;
 if not found then return jsonb_build_object('code','FULL');end if;
 insert into public.naitea_families(professional_id,email,first_name,last_name,phone) values(uid,v_email,btrim(p_first),btrim(p_last),p_phone) on conflict(professional_id,email) do nothing;
 select id into fid from public.naitea_families f where f.professional_id=uid and f.email=v_email;
 if fid is null then raise exception 'FAMILY_UNAVAILABLE';end if;
 insert into public.naitea_appointments(professional_id,family_id,service_id,request_id,rule_id,service_title,modality,location_label,location_details,starts_at,ends_at,busy_until,price_cents,booking_source,confirmation_email_status,balance_due_cents,coparent_present,is_test,family_visit_address,family_booking_terms)
 values(uid,fid,svc.id,p_request,p_rule,svc.title,slot.modality,slot.location_label,slot.location_details,slot.starts_at,slot.ends_at,slot.busy_until,svc.price_cents,'online','pending',svc.price_cents,p_coparent,false,p_visit_address,pol||jsonb_build_object('accepted_at',now(),'unit_price_cents',svc.price_cents)) returning id into aid;
 return jsonb_build_object('code','CONFIRMED','id',aid,'instructions',svc.booking_instructions,'title',svc.title,'starts_at',slot.starts_at,'ends_at',slot.ends_at,'modality',slot.modality,'location_label',slot.location_label,'location_details',case when slot.modality='phone' then null else slot.location_details end,'price_cents',svc.price_cents,'visit_address',p_visit_address,'travel_fees',slot.modality='home' and coalesce(svc.modality_details->'home'->'fees'->'enabled'='true'::jsonb,false));
end $$;

create function naitea_family_private.book_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare w public.naitea_workshops%rowtype;pol jsonb;r jsonb;bid uuid;begin
 select * into w from public.naitea_workshops where id=p_workshop_id and status='published' and starts_at>now() for update;
 if not found then return jsonb_build_object('code','UNAVAILABLE');end if;
 pol:=naitea_family_private.policy(w.professional_id);if pol is null then return jsonb_build_object('code','UNAVAILABLE');end if;
 if pol->>'version' is distinct from p_policy_version then return jsonb_build_object('code','POLICY_CHANGED');end if;
 if w.payment_mode not in ('onsite','free') then return jsonb_build_object('code','PAYMENT_REQUIRED');end if;
 if w.price_cents is distinct from p_price then return jsonb_build_object('code','CHANGED');end if;
 if p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>4096 or exists(select 1 from jsonb_object_keys(p_details) k where k not in ('first_name','last_name','phone','coparent','coparent_first_name','coparent_last_name','child','child_first_name','child_age','newsletter')) or p_details->'newsletter' is distinct from 'false'::jsonb then return jsonb_build_object('code','INVALID_REQUEST');end if;
 r:=naitea_private.instant_full_booking(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details);
 if r->>'code' is distinct from 'CONFIRMED' then return r;end if;
 update public.naitea_bookings set is_test=false,balance_due_cents=w.price_cents*p_seats,family_booking_terms=pol||jsonb_build_object('accepted_at',now(),'unit_price_cents',w.price_cents)
 where workshop_id=w.id and request_key=p_request_key and status='confirmed' returning id into bid;
 if bid is null then raise exception 'FAMILY_BOOKING_UNAVAILABLE';end if;
 return r||jsonb_build_object('id',bid);
end $$;

create function naitea_family_private.queue_mail(p_owner uuid,p_kind text,p_id uuid,p_event text,p_email text,p_first text,p_reply text,p_model jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare jid uuid;begin
 insert into naitea_family_private.mail_jobs(professional_id,entity_kind,entity_id,event_kind,email,first_name,reply_to,model)
 values(p_owner,p_kind,p_id,p_event,p_email,left(p_first,120),p_reply,p_model)
 on conflict(entity_kind,entity_id,event_kind) do nothing returning id into jid;
 return jid;
end $$;

create function naitea_family_private.notification_event() returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid;email text;fn text;model jsonb;ev text;reply text;pol jsonb;svc public.naitea_services%rowtype;w public.naitea_workshops%rowtype;begin
 if new.is_test or new.status not in ('confirmed','cancelled') then return new;end if;
 if tg_op='UPDATE' and old.status=new.status and not old.is_test then return new;end if;
 ev:=case when new.status='cancelled' then 'cancelled' else 'confirmed' end;
 if tg_table_name='naitea_appointments' then
  uid:=new.professional_id;select f.email,coalesce(nullif(f.first_name,''),'') into email,fn from public.naitea_families f where f.id=new.family_id and f.professional_id=uid;
  select * into svc from public.naitea_services where id=new.service_id and professional_id=uid;
  pol:=new.family_booking_terms;reply:=coalesce(pol->>'contact_email','');
  model:=jsonb_build_object('title',new.service_title,'starts_at',new.starts_at,'ends_at',new.ends_at,'modality',new.modality,'location_label',new.location_label,'location_details',new.location_details,'price_cents',new.price_cents,'instructions',new.booking_instructions,'visit_address',new.family_visit_address,'policy',pol,'reason',coalesce(new.cancellation_reason,'Annulé par la professionnelle.'),'travel_fees',new.modality='home' and coalesce(svc.modality_details->'home'->'fees'->'enabled'='true'::jsonb,false));
  perform naitea_family_private.queue_mail(uid,'appointment',new.id,ev,email,fn,reply,model);
 else
  select * into w from public.naitea_workshops where id=new.workshop_id;uid:=w.professional_id;pol:=new.family_booking_terms;reply:=coalesce(pol->>'contact_email','');
  model:=jsonb_build_object('workshop',jsonb_build_object('title',w.title,'starts_at',w.starts_at,'timezone_name',w.timezone_name,'modality',w.modality,'video_platform',w.video_platform,'venue_name',w.venue_name,'venue_street',w.venue_street,'venue_postal_code',w.venue_postal_code,'venue_city',w.venue_city,'price_cents',coalesce((pol->>'unit_price_cents')::integer,w.price_cents),'pricing_unit',w.pricing_unit,'business_name',pol->>'controller_name'),'seats',new.seats,'policy',pol,'reason',coalesce(new.cancellation_reason,'Annulé par la professionnelle.'));
  perform naitea_family_private.queue_mail(uid,'workshop',new.id,ev,new.parent_email,coalesce(new.parent_first_name,new.parent_name),reply,model);
  if ev='confirmed' then update public.naitea_bookings set confirmation_email_status='pending' where id=new.id;
  else update public.naitea_bookings set cancellation_email_status='pending' where id=new.id;end if;
 end if;
 return new;
end $$;
create trigger naitea_family_appointment_email after insert or update of status,is_test on public.naitea_appointments for each row execute function naitea_family_private.notification_event();
create trigger naitea_family_workshop_email after insert or update of status,is_test on public.naitea_bookings for each row execute function naitea_family_private.notification_event();

create function naitea_family_private.claim_mail(p_owner uuid default null,p_kind text default null,p_entity uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare job naitea_family_private.mail_jobs%rowtype;claim uuid;current_status text;begin
 -- Retry only inside 12 minutes: shorter than Brevo's minimum documented deduplication window.
 update naitea_family_private.mail_jobs set state='uncertain',finished_at=now() where state='claimed' and first_attempt_at<now()-interval '12 minutes';
 for job in select * from naitea_family_private.mail_jobs j
  where (p_owner is null or j.professional_id=p_owner) and (p_kind is null or j.entity_kind=p_kind) and (p_entity is null or j.entity_id=p_entity)
  and (j.state='pending' or j.state in ('uncertain','claimed') and j.claimed_at<now()-interval '2 minutes' and j.first_attempt_at>now()-interval '12 minutes')
  and j.attempts<3 and naitea_access_private.owner_allowed(j.professional_id)
  order by j.created_at,j.id for update skip locked limit 10 loop
  if job.entity_kind='appointment' then select status into current_status from public.naitea_appointments where id=job.entity_id and professional_id=job.professional_id and not is_test;
  else select b.status into current_status from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.id=job.entity_id and w.professional_id=job.professional_id and not b.is_test;end if;
  if current_status is distinct from (case when job.event_kind='confirmed' then 'confirmed' else 'cancelled' end) then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
  claim:=gen_random_uuid();update naitea_family_private.mail_jobs set state='claimed',claim_id=claim,claimed_at=now(),first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1 where id=job.id;
  return jsonb_build_object('id',job.id,'claim',claim,'professional_id',job.professional_id,'entity_kind',job.entity_kind,'event_kind',job.event_kind,'email',job.email,'first_name',job.first_name,'reply_to',job.reply_to,'model',job.model);
 end loop;
 return null;
end $$;

create function naitea_family_private.record_mail(p_id uuid,p_claim uuid,p_state text) returns boolean language plpgsql security definer set search_path='' as $$
declare j naitea_family_private.mail_jobs%rowtype;label text;begin
 if p_state is null or p_state not in ('accepted','uncertain','failed') then return false;end if;
 update naitea_family_private.mail_jobs set state=p_state,finished_at=case when p_state in ('accepted','failed') then now() end where id=p_id and claim_id=p_claim and state='claimed' returning * into j;
 if not found then return false;end if;label:=case when p_state='accepted' then 'accepted' when p_state='failed' then 'failed' else 'pending' end;
 if j.entity_kind='appointment' and j.event_kind='confirmed' then update public.naitea_appointments set confirmation_email_status=label where id=j.entity_id and professional_id=j.professional_id and not is_test;
 elsif j.entity_kind='workshop' and j.event_kind='confirmed' then update public.naitea_bookings set confirmation_email_status=label where id=j.entity_id and not is_test;
 elsif j.entity_kind='workshop' and j.event_kind='cancelled' then update public.naitea_bookings set cancellation_email_status=label where id=j.entity_id and not is_test;end if;
 return true;
end $$;

create function naitea_family_private.cleanup_mail() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;begin
 delete from naitea_family_private.mail_jobs where id in (select id from naitea_family_private.mail_jobs where created_at<now()-interval '30 days' and state in ('accepted','failed','skipped','uncertain') order by created_at limit 100);get diagnostics n=row_count;return n;
end $$;

create function naitea_family_private.appointment_details(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;begin
 perform naitea_access_private.require_member();
 select jsonb_build_object('visit_address',family_visit_address,'is_test',is_test,'terms',family_booking_terms) into r from public.naitea_appointments where id=p_id and professional_id=auth.uid();
 return r;
end $$;

-- Only authenticated owners can manage settings. Public submission and mail RPCs
-- are invoker wrappers restricted to the server role, never anonymous browser RPCs.
create function public.naitea_family_booking_settings() returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.my_settings()$$;
create function public.naitea_save_family_booking_settings(p_details jsonb,p_expected_revision uuid,p_accept_contract boolean) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.save_settings($1,$2,$3)$$;
create function public.naitea_family_booking_notice(p_slug text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.notice($1)$$;
create function public.naitea_family_booking_context(p_kind text,p_link text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.context($1,$2)$$;
create function public.naitea_family_booking_links(p_slug text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.links($1)$$;
create function public.naitea_book_family_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.book_appointment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)$$;
create function public.naitea_book_family_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.book_workshop($1,$2,$3,$4,$5,$6,$7,$8)$$;
create function public.naitea_claim_family_mail(p_owner uuid default null,p_kind text default null,p_entity uuid default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.claim_mail($1,$2,$3)$$;
create function public.naitea_record_family_mail(p_id uuid,p_claim uuid,p_state text) returns boolean language sql security invoker set search_path='' as $$select naitea_family_private.record_mail($1,$2,$3)$$;
create function public.naitea_cleanup_family_mail() returns integer language sql security invoker set search_path='' as $$select naitea_family_private.cleanup_mail()$$;
create function public.naitea_family_appointment_details(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$select naitea_family_private.appointment_details($1)$$;
revoke all on all functions in schema naitea_family_private from public,anon,authenticated,service_role;
grant execute on function naitea_family_private.my_settings(),naitea_family_private.save_settings(jsonb,uuid,boolean),naitea_family_private.appointment_details(uuid) to authenticated;
grant execute on function naitea_family_private.notice(text),naitea_family_private.context(text,text),naitea_family_private.links(text),naitea_family_private.book_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text),naitea_family_private.book_workshop(uuid,text,integer,uuid,text,jsonb,text,integer),naitea_family_private.claim_mail(uuid,text,uuid),naitea_family_private.record_mail(uuid,uuid,text),naitea_family_private.cleanup_mail() to service_role;
revoke all on function public.naitea_family_booking_settings(),public.naitea_save_family_booking_settings(jsonb,uuid,boolean),public.naitea_family_appointment_details(uuid) from public,anon,authenticated,service_role;
grant execute on function public.naitea_family_booking_settings(),public.naitea_save_family_booking_settings(jsonb,uuid,boolean),public.naitea_family_appointment_details(uuid) to authenticated;
revoke all on function public.naitea_family_booking_notice(text),public.naitea_family_booking_context(text,text),public.naitea_family_booking_links(text),public.naitea_book_family_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text),public.naitea_book_family_workshop(uuid,text,integer,uuid,text,jsonb,text,integer),public.naitea_claim_family_mail(uuid,text,uuid),public.naitea_record_family_mail(uuid,uuid,text),public.naitea_cleanup_family_mail() from public,anon,authenticated,service_role;
grant execute on function public.naitea_family_booking_notice(text),public.naitea_family_booking_context(text,text),public.naitea_family_booking_links(text),public.naitea_book_family_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text),public.naitea_book_family_workshop(uuid,text,integer,uuid,text,jsonb,text,integer),public.naitea_claim_family_mail(uuid,text,uuid),public.naitea_record_family_mail(uuid,uuid,text),public.naitea_cleanup_family_mail() to service_role;
