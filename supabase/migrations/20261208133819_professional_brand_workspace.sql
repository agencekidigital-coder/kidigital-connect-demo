-- Private account branding; explicitly separate from the public profile and gift models.
begin;
create table naitea_gift_private.brands(
 professional_id uuid primary key references auth.users(id) on delete cascade,
 value jsonb not null check(octet_length(value::text)<=4194304),
 revision uuid not null default gen_random_uuid(),based_on_revision uuid,
 updated_at timestamptz not null default statement_timestamp()
);
alter table naitea_gift_private.brands enable row level security;
revoke all on naitea_gift_private.brands from public,anon,authenticated,service_role;
create function naitea_gift_private.valid_brand(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare k text;p jsonb;ids text[]:='{}';
 begin
 if not naitea_gift_private.keys(v,array['name','accent','background','text','secondary','third','titleFont','bodyFont','logo','pictograms','fontAssets']) or octet_length(v::text)>4194304 or jsonb_typeof(v->'name')<>'string' or length(v->>'name')>160 then return false;end if;
 foreach k in array array['accent','background','text','secondary','third'] loop if jsonb_typeof(v->k)<>'string' or v->>k !~ '^#[a-fA-F0-9]{6}$' then return false;end if;end loop;
 foreach k in array array['titleFont','bodyFont'] loop if jsonb_typeof(v->k)<>'string' or length(v->>k) not between 1 and 80 or v->>k ~ '[<>;"\\]' then return false;end if;end loop;
 if jsonb_typeof(v->'logo')<>'string' or v->>'logo'<>'' and not naitea_gift_private.image(v->>'logo') or not naitea_gift_private.valid_fonts(v->'fontAssets') or jsonb_typeof(v->'pictograms')<>'array' or jsonb_array_length(v->'pictograms')>24 then return false;end if;
 for p in select * from jsonb_array_elements(v->'pictograms') loop
  if not naitea_gift_private.keys(p,array['id','name','src']) or jsonb_typeof(p->'id')<>'string' or p->>'id' !~ '^[A-Za-z0-9_-]{1,60}$' or p->>'id'=any(ids) or jsonb_typeof(p->'name')<>'string' or length(p->>'name')>100 or not naitea_gift_private.image(p->>'src') then return false;end if;ids:=array_append(ids,p->>'id');
 end loop;
 return true;
 exception when others then return false;end;$$;
create function naitea_gift_private.brand_workspace(p_owner uuid,p_brand jsonb default null,p_revision uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();r naitea_gift_private.brands;
 begin
 perform naitea_access_private.require_member();
 if uid is null or p_owner is distinct from uid then raise exception 'BRAND_OWNER_CHANGED' using errcode='42501';end if;
 perform 1 from naitea_access_private.members where professional_id=uid and status='active' for share;if not found then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 if not(select enabled from naitea_gift_private.settings where singleton) then raise exception 'GIFT_DISABLED' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('brand:'||uid::text,0));
 select * into r from naitea_gift_private.brands where professional_id=uid for update;
 if p_brand is null then if p_revision is not null then raise exception 'BRAND_INVALID';end if;
 else
  if not coalesce(naitea_gift_private.valid_brand(p_brand),false) then raise exception 'BRAND_INVALID';end if;
  if r.professional_id is not null and r.value=p_brand and (p_revision=r.revision or p_revision is not distinct from r.based_on_revision) then null;
  else
   if r.revision is distinct from p_revision then raise exception 'BRAND_CHANGED';end if;
   insert into naitea_gift_private.brands(professional_id,value,based_on_revision) values(uid,p_brand,p_revision)
   on conflict(professional_id) do update set value=excluded.value,based_on_revision=excluded.based_on_revision,revision=gen_random_uuid(),updated_at=statement_timestamp() returning * into r;
  end if;
 end if;
 return jsonb_build_object('owner',uid,'brand',case when r.professional_id is null then null else jsonb_build_object('value',r.value,'revision',r.revision,'updatedAt',r.updated_at) end);
 end;$$;
create function public.naitea_brand_workspace(p_owner uuid,p_brand jsonb default null,p_revision uuid default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_private.brand_workspace(p_owner,p_brand,p_revision)$$;
revoke all on function naitea_gift_private.valid_brand(jsonb),naitea_gift_private.brand_workspace(uuid,jsonb,uuid),public.naitea_brand_workspace(uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function naitea_gift_private.brand_workspace(uuid,jsonb,uuid),public.naitea_brand_workspace(uuid,jsonb,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
