-- Canonical business/job/city routes, with permanent aliases on renaming.
alter table public.naitea_profiles add column public_profile_path text;
grant select(public_profile_path) on public.naitea_profiles to authenticated;
create table naitea_private.professional_routes(
 route text primary key check(length(route)<=260 and route ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*){2}$'),
 professional_id uuid not null references public.naitea_profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table naitea_private.professional_routes enable row level security;
revoke all on naitea_private.professional_routes from public,anon,authenticated,service_role;
create index naitea_professional_routes_owner on naitea_private.professional_routes(professional_id);
create function naitea_private.profile_slug(p_text text) returns text language sql immutable set search_path='' as $$
 select trim(both '-' from left(regexp_replace(translate(replace(replace(lower(coalesce(p_text,'')),'œ','oe'),'æ','ae'),'àáâäãåçèéêëìíîïñòóôöõùúûüýÿ','aaaaaaceeeeiiiinooooouuuuyy'),'[^a-z0-9]+','-','g'),80))
$$;
revoke all on function naitea_private.profile_slug(text) from public,anon,authenticated,service_role;
create function naitea_private.profile_route() returns trigger language plpgsql security definer set search_path='' as $$
declare business text;job text;city text;candidate text;registered text;attempt integer;begin
 business:=naitea_private.profile_slug(new.business_name);job:=naitea_private.profile_slug(new.profile_details->>'job');city:=naitea_private.profile_slug(new.profile_details->>'city');
 if new.workshop_catalog_slug is null and business<>'' then new.workshop_catalog_slug:=business||'-'||replace(gen_random_uuid()::text,'-','');end if;
 if business='' or job='' or city='' then
  if tg_op='INSERT' then new.public_profile_path:=null;else new.public_profile_path:=old.public_profile_path;end if;return new;
 end if;
 if job='photo' then job:='photo-professionnel';end if;
 candidate:=business||'/'||job||'/'||city;
 -- Reuse a route already held by this account, including a previous name.
 if exists(select 1 from naitea_private.professional_routes where route=candidate and professional_id=new.id) then new.public_profile_path:='/professionnelle/'||candidate;return new;end if;
 if tg_op='UPDATE' and new.business_name is not distinct from old.business_name and new.profile_details->>'job' is not distinct from old.profile_details->>'job' and new.profile_details->>'city' is not distinct from old.profile_details->>'city' and old.public_profile_path is not null then new.public_profile_path:=old.public_profile_path;return new;end if;
 for attempt in 0..12 loop
  candidate:=business||case when attempt=0 then '' else '-'||left(replace(gen_random_uuid()::text,'-',''),8) end||'/'||job||'/'||city;
  insert into naitea_private.professional_routes(route,professional_id) values(candidate,new.id) on conflict do nothing returning route into registered;
  if registered is not null then new.public_profile_path:='/professionnelle/'||registered;return new;end if;
 end loop;
 raise exception 'PROFILE_ROUTE_UNAVAILABLE';
end$$;
revoke all on function naitea_private.profile_route() from public,anon,authenticated,service_role;
-- AFTER INSERT creates aliases only once the profile FK exists. The second update
-- runs the regular validation/revision trigger and assigns the canonical path.
create function naitea_private.profile_route_insert() returns trigger language plpgsql security definer set search_path='' as $$begin update public.naitea_profiles set public_profile_path=null where id=new.id;return new;end$$;
revoke all on function naitea_private.profile_route_insert() from public,anon,authenticated,service_role;
create trigger naitea_profile_route before update on public.naitea_profiles for each row execute function naitea_private.profile_route();
create trigger naitea_profile_route_insert after insert on public.naitea_profiles for each row execute function naitea_private.profile_route_insert();
update public.naitea_profiles set public_profile_path=null where coalesce(business_name,'')<>'' and coalesce(profile_details->>'job','')<>'' and coalesce(profile_details->>'city','')<>'';

create function naitea_private.read_routed_professional_page(p_route text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare slug text;canonical text;result jsonb;begin
 if length(p_route)>260 or p_route !~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*){0,2}$' then return null;end if;
 if position('/' in p_route)>0 then
  select p.workshop_catalog_slug,p.public_profile_path into slug,canonical from naitea_private.professional_routes r join public.naitea_profiles p on p.id=r.professional_id where r.route=p_route;
 else select workshop_catalog_slug,public_profile_path into slug,canonical from public.naitea_profiles where workshop_catalog_slug=p_route;end if;
 if slug is null then return null;end if;
 result:=naitea_private.read_professional_family_page(slug);
 if result is null then return null;end if;
 return jsonb_set(result,'{profile,public_profile_path}',to_jsonb(coalesce(canonical,'/professionnelle/'||slug)));
end$$;
revoke all on function naitea_private.read_routed_professional_page(text) from public,anon,authenticated,service_role;
grant execute on function naitea_private.read_routed_professional_page(text) to service_role;
create or replace function public.naitea_professional_family_page(p_slug text) returns jsonb language sql stable security invoker set search_path='' as $$select naitea_private.read_routed_professional_page($1)$$;
notify pgrst,'reload schema';
