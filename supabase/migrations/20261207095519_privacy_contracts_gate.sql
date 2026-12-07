-- New contractual route is atomic with booking; existing beta versions remain intact.
create table naitea_privacy_private.booking_acceptances(
 id uuid primary key default gen_random_uuid(),professional_id uuid not null references public.naitea_profiles(id),
 entity_kind text not null check(entity_kind in ('appointment','workshop')),entity_id uuid not null,
 document_id uuid not null references naitea_privacy_private.documents(id),content_hash text not null,
 acknowledgement text not null check(acknowledgement in ('contract_accepted','notice_read')),
 accepted_at timestamptz not null default now(),unique(entity_kind,entity_id,document_id)
);
alter table naitea_privacy_private.booking_acceptances enable row level security;
alter table naitea_privacy_private.booking_acceptances force row level security;
revoke all on naitea_privacy_private.booking_acceptances from public,anon,authenticated,service_role;
create trigger privacy_booking_proof_immutable before update or delete on naitea_privacy_private.booking_acceptances for each row execute function naitea_privacy_private.immutable_record();
create function naitea_privacy_private.require_contracts(p_owner uuid) returns void language plpgsql security definer set search_path='' as $$begin
 perform naitea_privacy_private.require_enabled();
 if not exists(select 1 from naitea_privacy_private.tenant_settings where professional_id=p_owner and nonmedical_confirmed_at is not null) then raise exception 'PRIVACY_NONMEDICAL_REQUIRED' using errcode='42501';end if;
 if exists(select 1 from unnest(array['cgu_pro','dpa','privacy']) k where not exists(select 1 from naitea_privacy_private.documents d join naitea_privacy_private.acceptances a on a.document_id=d.id and a.user_id=p_owner and a.content_hash=d.content_hash where d.kind=k and d.published_at is not null and not exists(select 1 from naitea_privacy_private.documents n where n.kind=d.kind and n.published_at>d.published_at))) then raise exception 'PRIVACY_CONTRACTS_REQUIRED' using errcode='42501';end if;
end$$;
create function naitea_privacy_private.family_documents(p_contract uuid,p_contract_hash text,p_notice uuid,p_notice_hash text) returns void language plpgsql security definer set search_path='' as $$begin
 perform naitea_privacy_private.require_enabled();
 perform 1 from naitea_privacy_private.settings where singleton for share;
 if (select count(*) from naitea_privacy_private.documents d where (d.id=p_contract and d.kind='cgu_famille' and d.content_hash=p_contract_hash or d.id=p_notice and d.kind='privacy' and d.content_hash=p_notice_hash) and d.published_at is not null and not exists(select 1 from naitea_privacy_private.documents n where n.kind=d.kind and n.published_at>d.published_at))<>2 then raise exception 'PRIVACY_DOCUMENT_CHANGED' using errcode='22023';end if;
end$$;
create function naitea_privacy_private.book_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text,p_privacy_version text,p_contract_id uuid,p_contract_hash text,p_notice_id uuid,p_notice_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;owner uuid;begin
 perform naitea_privacy_private.family_documents(p_contract_id,p_contract_hash,p_notice_id,p_notice_hash);
 select professional_id into owner from public.naitea_services where booking_link=p_link;if owner is null then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 perform naitea_privacy_private.require_contracts(owner);
 r:=naitea_family_private.book_appointment_with_privacy(p_link,p_rule,p_start,p_modality,p_request,p_email,p_first,p_last,p_phone,p_price,p_duration,p_coparent,p_visit_address,p_policy_version,p_privacy_version);
 if r->>'code'='CONFIRMED' then
  insert into naitea_privacy_private.booking_acceptances(professional_id,entity_kind,entity_id,document_id,content_hash,acknowledgement) values(owner,'appointment',(r->>'id')::uuid,p_contract_id,p_contract_hash,'contract_accepted'),(owner,'appointment',(r->>'id')::uuid,p_notice_id,p_notice_hash,'notice_read') on conflict do nothing;
 end if;return r;
end$$;
create function public.naitea_privacy_book_family_appointment(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_visit_address jsonb,p_policy_version text,p_privacy_version text,p_contract_id uuid,p_contract_hash text,p_notice_id uuid,p_notice_hash text) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.book_appointment(p_link,p_rule,p_start,p_modality,p_request,p_email,p_first,p_last,p_phone,p_price,p_duration,p_coparent,p_visit_address,p_policy_version,p_privacy_version,p_contract_id,p_contract_hash,p_notice_id,p_notice_hash)$$;
revoke all on function naitea_privacy_private.book_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text,uuid,text,uuid,text),public.naitea_privacy_book_family_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.book_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text,uuid,text,uuid,text),public.naitea_privacy_book_family_appointment(uuid,uuid,timestamptz,text,uuid,text,text,text,text,integer,integer,text,jsonb,text,text,uuid,text,uuid,text) to service_role;
create function naitea_privacy_private.book_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer,p_privacy_version text,p_contract_id uuid,p_contract_hash text,p_notice_id uuid,p_notice_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;owner uuid;begin
 perform naitea_privacy_private.family_documents(p_contract_id,p_contract_hash,p_notice_id,p_notice_hash);
 select professional_id into owner from public.naitea_workshops where id=p_workshop_id;if owner is null then raise exception 'PRIVACY_NOT_FOUND' using errcode='42501';end if;
 perform naitea_privacy_private.require_contracts(owner);
 r:=naitea_family_private.book_workshop_with_privacy(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details,p_policy_version,p_price,p_privacy_version);
 if r->>'code'='CONFIRMED' then
  insert into naitea_privacy_private.booking_acceptances(professional_id,entity_kind,entity_id,document_id,content_hash,acknowledgement) values(owner,'workshop',(r->>'id')::uuid,p_contract_id,p_contract_hash,'contract_accepted'),(owner,'workshop',(r->>'id')::uuid,p_notice_id,p_notice_hash,'notice_read') on conflict do nothing;
 end if;return r;
end$$;
create function public.naitea_privacy_book_family_workshop(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb,p_policy_version text,p_price integer,p_privacy_version text,p_contract_id uuid,p_contract_hash text,p_notice_id uuid,p_notice_hash text) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.book_workshop(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details,p_policy_version,p_price,p_privacy_version,p_contract_id,p_contract_hash,p_notice_id,p_notice_hash)$$;
revoke all on function naitea_privacy_private.book_workshop(uuid,text,integer,uuid,text,jsonb,text,integer,text,uuid,text,uuid,text),public.naitea_privacy_book_family_workshop(uuid,text,integer,uuid,text,jsonb,text,integer,text,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.book_workshop(uuid,text,integer,uuid,text,jsonb,text,integer,text,uuid,text,uuid,text),public.naitea_privacy_book_family_workshop(uuid,text,integer,uuid,text,jsonb,text,integer,text,uuid,text,uuid,text) to service_role;
revoke all on function naitea_privacy_private.require_contracts(uuid),naitea_privacy_private.family_documents(uuid,text,uuid,text) from public,anon,authenticated,service_role;

-- Restriction is effective on new reservations, not merely a marketing label.
create function naitea_privacy_private.restriction_booking_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare value jsonb:=to_jsonb(new);owner uuid;family uuid;mail text;begin
 if not(select enabled from naitea_privacy_private.settings where singleton) then return new;end if;
 if value->>'status' not in ('confirmed','pending') then return new;end if;
 if tg_op='UPDATE' and value->>'status' is not distinct from to_jsonb(old)->>'status' and value->>'family_id' is not distinct from to_jsonb(old)->>'family_id' and value->>'starts_at' is not distinct from to_jsonb(old)->>'starts_at' then return new;end if;
 owner:=nullif(value->>'professional_id','')::uuid;family:=nullif(value->>'family_id','')::uuid;mail:=lower(value->>'parent_email');
 if tg_table_name='naitea_bookings' then select professional_id into owner from public.naitea_workshops where id=(value->>'workshop_id')::uuid;end if;
 if exists(select 1 from naitea_privacy_private.restrictions z join public.naitea_families f on f.id=z.family_id and f.professional_id=z.professional_id where z.professional_id=owner and z.released_at is null and (z.family_id=family or f.email=mail)) then raise exception 'PRIVACY_RESTRICTED' using errcode='23514';end if;
 return new;
end$$;
create trigger zz_privacy_restricted_booking before insert or update on public.naitea_bookings for each row execute function naitea_privacy_private.restriction_booking_guard();
create trigger zz_privacy_restricted_appointment before insert or update on public.naitea_appointments for each row execute function naitea_privacy_private.restriction_booking_guard();
revoke all on function naitea_privacy_private.restriction_booking_guard() from public,anon,authenticated,service_role;
create function naitea_privacy_private.public_policy(p_slug text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;begin
 perform naitea_privacy_private.require_enabled();
 if coalesce(p_slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>260 then return null;end if;
 select jsonb_build_object('retentionDays',coalesce(s.family_retention_days,365),'additionalInformation',coalesce(s.notice_details->>'additionalInformation','')) into result from public.naitea_profiles p left join naitea_privacy_private.tenant_settings s on s.professional_id=p.id where p.workshop_catalog_slug=p_slug or p.public_profile_path='/professionnelle/'||p_slug or exists(select 1 from naitea_private.professional_routes a where a.professional_id=p.id and a.route=p_slug) limit 1;return result;
end$$;
create function public.naitea_privacy_public_policy(p_slug text) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.public_policy(p_slug)$$;
revoke all on function naitea_privacy_private.public_policy(text),public.naitea_privacy_public_policy(text) from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.public_policy(text),public.naitea_privacy_public_policy(text) to service_role;
-- Stop free clinical details being placed into participant or cancellation fields.
create function naitea_privacy_private.booking_minimization_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare value jsonb:=to_jsonb(new);previous jsonb:=case when tg_op='UPDATE' then to_jsonb(old) else '{}'::jsonb end;k text;v text;begin
 if not(select enabled from naitea_privacy_private.settings where singleton) then return new;end if;
 foreach k in array array['parent_first_name','parent_last_name','coparent_first_name','coparent_last_name','child_first_name'] loop
  v:=value->>k;if v is not null and v is distinct from previous->>k and (length(v)>120 or v !~ '^[[:alpha:] ''.’-]+$') then raise exception 'PRIVACY_NAMES_ONLY' using errcode='23514';end if;
 end loop;
 v:=value->>'child_age';if v is not null and v is distinct from previous->>'child_age' and v !~ '^[0-9]{1,2} (mois|ans)$' then raise exception 'PRIVACY_CHILD_AGE_ONLY' using errcode='23514';end if;
 v:=value->>'cancellation_reason';if v is not null and v is distinct from previous->>'cancellation_reason' and v not in ('Demande de la famille','Indisponibilité de la professionnelle','Report de l’atelier','Erreur ou doublon d’inscription','Changement d’organisation','Autre motif personnel') then raise exception 'PRIVACY_CONTROLLED_REASON_ONLY' using errcode='23514';end if;return new;
end$$;
create trigger zz_privacy_minimal_booking before insert or update on public.naitea_bookings for each row execute function naitea_privacy_private.booking_minimization_guard();
create trigger zz_privacy_minimal_appointment before insert or update on public.naitea_appointments for each row execute function naitea_privacy_private.booking_minimization_guard();
create trigger zz_privacy_minimal_waitlist before insert or update on public.naitea_workshop_waitlist for each row execute function naitea_privacy_private.booking_minimization_guard();
create trigger zz_privacy_minimal_workshop before insert or update on public.naitea_workshops for each row execute function naitea_privacy_private.booking_minimization_guard();
revoke all on function naitea_privacy_private.booking_minimization_guard() from public,anon,authenticated,service_role;
