-- Preserve every old address; new canonical slugs use hyphens only.
alter table naitea_private.professional_routes drop constraint professional_routes_route_check;
alter table naitea_private.professional_routes add constraint professional_routes_route_check check(length(route)<=260 and route ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*){0,2}$');
-- Reserve legacy catalog names before allocating new single-segment aliases.
insert into naitea_private.professional_routes(route,professional_id)
 select workshop_catalog_slug,id from public.naitea_profiles where workshop_catalog_slug is not null
 on conflict(route) do nothing;

create or replace function naitea_private.profile_route() returns trigger language plpgsql security definer set search_path='' as $$
declare business text;job text;city text;base text;candidate text;registered text;attempt integer;begin
 business:=naitea_private.profile_slug(new.business_name);job:=naitea_private.profile_slug(new.profile_details->>'job');city:=naitea_private.profile_slug(new.profile_details->>'city');
 if new.workshop_catalog_slug is null and business<>'' then new.workshop_catalog_slug:=business||'-'||replace(gen_random_uuid()::text,'-','');end if;
 if tg_op='UPDATE' and old.public_profile_path ~ '^/professionnelle/[^/]+/[^/]+/[^/]+$'
  and new.business_name is not distinct from old.business_name and new.profile_details->>'job' is not distinct from old.profile_details->>'job' and new.profile_details->>'city' is not distinct from old.profile_details->>'city' then
  base:=replace(substr(old.public_profile_path,length('/professionnelle/')+1),'/','-');
 elsif business<>'' and job<>'' and city<>'' then base:=business||'-'||job||'-'||city;
 else
  if tg_op='INSERT' then new.public_profile_path:=null;else new.public_profile_path:=old.public_profile_path;end if;return new;
 end if;
 if exists(select 1 from naitea_private.professional_routes where route=base and professional_id=new.id)
  and not exists(select 1 from public.naitea_profiles where workshop_catalog_slug=base and id<>new.id) then new.public_profile_path:='/professionnelle/'||base;return new;end if;
 if tg_op='UPDATE' and old.public_profile_path ~ '^/professionnelle/[a-z0-9-]+$'
  and new.business_name is not distinct from old.business_name and new.profile_details->>'job' is not distinct from old.profile_details->>'job' and new.profile_details->>'city' is not distinct from old.profile_details->>'city' then new.public_profile_path:=old.public_profile_path;return new;end if;
 for attempt in 0..12 loop
  candidate:=base||case when attempt=0 then '' else '-'||left(replace(gen_random_uuid()::text,'-',''),8) end;
  if exists(select 1 from public.naitea_profiles where workshop_catalog_slug=candidate and id<>new.id) then continue;end if;
  insert into naitea_private.professional_routes(route,professional_id) values(candidate,new.id) on conflict do nothing returning route into registered;
  if registered is not null then new.public_profile_path:='/professionnelle/'||registered;return new;end if;
 end loop;
 raise exception 'PROFILE_ROUTE_UNAVAILABLE';
end$$;

-- Only routing metadata is rewritten. Business details and old aliases stay put.
update public.naitea_profiles set public_profile_path=public_profile_path
 where public_profile_path is not null or coalesce(business_name,'')<>'';

create or replace function naitea_private.read_routed_professional_page(p_route text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare slug text;canonical text;result jsonb;begin
 if length(p_route)>260 or p_route !~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*){0,2}$' then return null;end if;
 -- Legacy addresses retain precedence and cannot be stolen by a new alias.
 select workshop_catalog_slug,public_profile_path into slug,canonical from public.naitea_profiles where workshop_catalog_slug=p_route;
 if not found then
  select p.workshop_catalog_slug,p.public_profile_path into slug,canonical from naitea_private.professional_routes r join public.naitea_profiles p on p.id=r.professional_id where r.route=p_route;
 end if;
 if slug is null then return null;end if;
 result:=naitea_private.read_professional_family_page(slug);
 if result is null then return null;end if;
 return jsonb_set(result,'{profile,public_profile_path}',to_jsonb(coalesce(canonical,'/professionnelle/'||slug)))||jsonb_build_object('resolved_route',p_route);
end$$;
notify pgrst,'reload schema';
