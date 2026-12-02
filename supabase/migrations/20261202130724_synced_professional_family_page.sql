-- Additive storage only. Existing accounts, offer IDs, portraits and bookings remain intact.
alter table public.naitea_profiles
  add column profile_details jsonb not null default '{}'::jsonb,
  add column profile_revision uuid not null default gen_random_uuid();

create function naitea_private.valid_profile_details(p_details jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; n integer;
begin
  if jsonb_typeof(p_details) is distinct from 'object' or octet_length(p_details::text)>24000 then return false; end if;
  for k,v in select key,value from jsonb_each(p_details) loop
    if k in ('specialties','audiences','languages') then
      if jsonb_typeof(v)<>'array' or jsonb_array_length(v)>30 then return false; end if;
      if exists(select 1 from jsonb_array_elements(v) item where jsonb_typeof(item)<>'string'
        or length(item #>> '{}')>100 or (item #>> '{}') ~ '[[:cntrl:]]') then return false; end if;
    else
      n:=case k when 'job' then 160 when 'city' then 160 when 'headline' then 200
        when 'approach' then 3000 when 'hours' then 2000 when 'areas' then 1000
        when 'qualifications' then 3000 when 'accessibility' then 1000 when 'cancellation' then 2000
        when 'cancellationURL' then 1000 when 'instagram' then 1000 when 'facebook' then 1000
        when 'tiktok' then 1000 when 'linkedin' then 1000 when 'whatsapp' then 30 else null end;
      if n is null or jsonb_typeof(v)<>'string' or length(v #>> '{}')>n
        or (v #>> '{}') ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]' then return false; end if;
    end if;
  end loop;
  return true;
end;$$;
revoke all on function naitea_private.valid_profile_details(jsonb) from public,anon,authenticated;

create function naitea_private.guard_profile_details()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not naitea_private.valid_profile_details(new.profile_details) then
    raise exception 'INVALID_PROFILE_DETAILS' using errcode='23514';
  end if;
  new.profile_revision:=gen_random_uuid();
  return new;
end;$$;
revoke all on function naitea_private.guard_profile_details() from public,anon,authenticated;
create trigger naitea_profile_details_guard before insert or update on public.naitea_profiles
  for each row execute function naitea_private.guard_profile_details();
-- Keep the existing owner/cohort RLS policies and column restrictions.
grant select(profile_details,profile_revision),update(profile_details) on public.naitea_profiles to authenticated;

-- An explicit public projection, callable only by the server, never a customer/account export.
create function naitea_private.read_professional_family_page(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.naitea_profiles; s jsonb; w jsonb;
begin
  if length(p_slug)>180 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return null; end if;
  select * into p from public.naitea_profiles where workshop_catalog_slug=p_slug and public_details_enabled;
  if not found or not naitea_access_private.owner_allowed(p.id) then return null; end if;
  select coalesce(jsonb_agg(x.item order by x.created_at,x.id),'[]'::jsonb) into s from (
    select id,created_at,jsonb_build_object('id',id,'title',title,'description',description,
      'duration_minutes',duration_minutes,'price_cents',price_cents,'status',status,
      'modalities',modalities,'modality',modality,'audience',audience,
      'location',location,'booking_city',booking_city,'has_cover',exists(select 1 from storage.objects o
        where o.bucket_id='naitea-service-covers' and o.name=p.id::text||'/'||s.id::text||'.jpg')) item
    from public.naitea_services s where professional_id=p.id and status='active' order by created_at,id limit 100
  ) x;
  select coalesce(jsonb_agg(x.item order by x.starts_at,x.id),'[]'::jsonb) into w from (
    select id,starts_at,jsonb_build_object('id',id,'title',title,'description',description,
      'starts_at',starts_at,'price_cents',price_cents,'pricing_unit',pricing_unit,'status',status,
      'category',category,'duration_label',duration_label,'timezone_name',timezone_name,
      'modality',modality,'venue_name',venue_name,'venue_street',venue_street,
      'venue_postal_code',venue_postal_code,'venue_city',venue_city,'video_platform',video_platform,
      'target_audiences',target_audiences,'has_cover',exists(select 1 from storage.objects o
        where o.bucket_id='naitea-workshop-covers' and o.name=p.id::text||'/'||w.id::text||'.jpg')) item
    from public.naitea_workshops w where professional_id=p.id and status='published'
      and starts_at>=statement_timestamp() order by starts_at,id limit 100
  ) x;
  return jsonb_build_object('owner_id',p.id,'has_portrait',exists(select 1 from storage.objects o
    where o.bucket_id='naitea-professional-portraits' and o.name=p.id::text||'/profile.jpg'),'profile',jsonb_build_object(
    'business_name',p.business_name,'public_details_enabled',p.public_details_enabled,
    'public_email',p.public_email,'public_phone',p.public_phone,'public_website',p.public_website,
    'public_google_url',p.public_google_url,'google_reviews_visible',p.google_reviews_visible,
    'google_rating',case when p.google_reviews_visible then p.google_rating end,
    'google_review_count',case when p.google_reviews_visible then p.google_review_count end,
    'google_reviews_updated_at',case when p.google_reviews_visible then p.google_reviews_updated_at end,
    'workshop_catalog_slug',p.workshop_catalog_slug,'profile_details',p.profile_details),
    'services',s,'workshops',w);
end;$$;
revoke all on function naitea_private.read_professional_family_page(text) from public,anon,authenticated;
grant execute on function naitea_private.read_professional_family_page(text) to service_role;
create function public.naitea_professional_family_page(p_slug text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select naitea_private.read_professional_family_page(p_slug);
$$;
revoke all on function public.naitea_professional_family_page(text) from public,anon,authenticated;
grant execute on function public.naitea_professional_family_page(text) to service_role;
notify pgrst,'reload schema';
