-- One explicitly published, replaceable gift model per active professional.
-- No family, reservation, payment or issued voucher table is read or written.
begin;
create schema naitea_gift_private;
revoke all on schema naitea_gift_private from public,anon,authenticated,service_role;
create table naitea_gift_private.settings(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into naitea_gift_private.settings values(true,false);
create table naitea_gift_private.models(
 professional_id uuid primary key references auth.users(id) on delete cascade,
 public_slug uuid not null unique default gen_random_uuid(),
 revision uuid not null default gen_random_uuid(), based_on_revision uuid,
 document jsonb not null check(octet_length(document::text)<=4194304),
 published boolean not null default true,
 updated_at timestamptz not null default statement_timestamp()
);
alter table naitea_gift_private.settings enable row level security;
alter table naitea_gift_private.models enable row level security;
revoke all on all tables in schema naitea_gift_private from public,anon,authenticated,service_role;

create function naitea_gift_private.keys(v jsonb,k text[]) returns boolean language sql immutable set search_path='' as $$
 select jsonb_typeof(v)='object' and not exists(select 1 from jsonb_object_keys(v) x where not x=any(k))
 and (select count(*) from jsonb_object_keys(v))=cardinality(k)
$$;
create function naitea_gift_private.image(v text) returns boolean language plpgsql immutable set search_path='' as $$
 declare b bytea;kind text;
 begin
 if v ~ '^/assets/photos/(family-([1-7]|9)|parentalite-([1-5]|[7-9]|1[0-2]))\.jpg$' or v='/assets/gift-art/eucalyptus.jpg' or v ~ '^/assets/berceau/transparent/(preparer-la-naissance|portage|alimentation-de-bebe|sommeil-de-bebe|retour-a-la-maison|prendre-soin-de-soi|massage-bebe|atelier-collectif|seance-individuelle|consultation-en-visio|accompagnement-a-domicile|ressources|pres-de-chez-moi|favoris|creneaux-disponibles|messagerie|rappels|avis|agenda|inscriptions|suivi-des-familles|profil-public|automatisations|statistiques)\.png$' then return true;end if;
 if v is null or length(v)>1500000 or v !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$' then return false;end if;
 kind:=split_part(split_part(v,';',1),'/',2);b:=decode(split_part(v,',',2),'base64');
 return case kind when 'png' then substring(b from 1 for 8)=decode('89504e470d0a1a0a','hex') when 'jpeg' then substring(b from 1 for 3)=decode('ffd8ff','hex') when 'webp' then substring(b from 1 for 4)=convert_to('RIFF','UTF8') and substring(b from 9 for 4)=convert_to('WEBP','UTF8') else false end;
 exception when others then return false;end;$$;
create function naitea_gift_private.layout(v jsonb,imported boolean default false) returns boolean language plpgsql immutable set search_path='' as $$
 declare k text;lo numeric;hi numeric;
 begin
 if jsonb_typeof(v)<>'object' then return false;end if;
 foreach k in array array['id','font','align','color','background'] loop if jsonb_typeof(v->k)<>'string' then return false;end if;end loop;
 foreach k in array array['x','y','width','height','fontSize'] loop
  if jsonb_typeof(v->k)<>'number' then return false;end if;
  lo:=case k when 'width' then case when imported then 8 else 4 end when 'height' then case when imported then 4 else 3 end when 'fontSize' then case when imported then 12 else 10 end else 0 end;
  hi:=case k when 'width' then case when imported then 90 else 96 end when 'height' then case when imported then 50 else 80 end when 'fontSize' then case when imported then 72 else 90 end else 100 end;
  if (v->>k)::numeric not between lo and hi then return false;end if;
 end loop;
 return (v->>'x')::numeric+(v->>'width')::numeric<=100.001 and (v->>'y')::numeric+(v->>'height')::numeric<=case when imported then 100.001 else 86.001 end
 and v->>'font' in('sans','serif') and v->>'align' in('left','center','right')
 and jsonb_typeof(v->'bold')='boolean' and jsonb_typeof(v->'opaque')='boolean'
 and v->>'color' ~ '^#[a-fA-F0-9]{6}$' and v->>'background' ~ '^#[a-fA-F0-9]{6}$';
 exception when others then return false;end;$$;
create function naitea_gift_private.valid_fonts(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare f jsonb;src text;seen text[]:='{}';b bytea;
 begin
 if jsonb_typeof(v)<>'array' or jsonb_array_length(v)>2 then return false;end if;
 for f in select * from jsonb_array_elements(v) loop
  if not naitea_gift_private.keys(f,array['role','family','src']) or jsonb_typeof(f->'role')<>'string' or f->>'role' not in('serif','sans') or f->>'role'=any(seen) or jsonb_typeof(f->'family')<>'string' or length(f->>'family') not between 1 and 80 or f->>'family' ~ '[<>;"\\]' then return false;end if;seen:=array_append(seen,f->>'role');src:=f->>'src';
  if src is null or length(src)>2800000 then return false;end if;
  if src in('/assets/berceau/typographie/NaiteaTitres-Semibold.ttf','/assets/landing/SourceSans3-Variable.woff2') or src ~ '^/api/font\?family=[A-Za-z0-9%+_.-]+&weight=(400|500|600|700)$' then continue;end if;
  if src !~ '^data:font/(woff2?|otf|ttf);base64,[A-Za-z0-9+/]+={0,2}$' then return false;end if;
  b:=decode(split_part(src,',',2),'base64');if substring(b from 1 for 4) not in(convert_to('wOF2','UTF8'),convert_to('wOFF','UTF8'),convert_to('OTTO','UTF8'),convert_to('true','UTF8'),decode('00010000','hex')) then return false;end if;
 end loop;
 return true;
 exception when others then return false;end;$$;
create function naitea_gift_private.valid_document(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare d jsonb;c jsonb;f jsonb;l jsonb;o jsonb;common text[]:=array['id','type','x','y','width','height','fontSize','font','bold','align','color','background','opaque'];ids text[]:='{}';k text;
 begin
 if not naitea_gift_private.keys(v,array['version','business','config','offers','design']) or v->'version'<>'2'::jsonb or jsonb_typeof(v->'business')<>'string' or length(v->>'business')>150 or octet_length(v::text)>4194304 then return false;end if;
 c:=v->'config';d:=v->'design';f:=d->'format';
 if not naitea_gift_private.keys(c,array['amounts','months','offers','workshops']) or jsonb_typeof(c->'amounts')<>'array' or jsonb_array_length(c->'amounts')>8 or jsonb_typeof(c->'months')<>'number' or (c->>'months')::numeric not between 1 and 24 or (c->>'months')::numeric<>trunc((c->>'months')::numeric) or jsonb_typeof(c->'offers')<>'boolean' or jsonb_typeof(c->'workshops')<>'boolean' then return false;end if;
 for o in select * from jsonb_array_elements(c->'amounts') loop if jsonb_typeof(o)<>'number' or o::numeric not between 5 and 1000 then return false;end if;end loop;
 if jsonb_typeof(v->'offers')<>'array' or jsonb_array_length(v->'offers')>40 then return false;end if;
 for o in select * from jsonb_array_elements(v->'offers') loop
  if not naitea_gift_private.keys(o,array['id','title','price']) or jsonb_typeof(o->'id')<>'string' or length(o->>'id')>80 or jsonb_typeof(o->'title')<>'string' or length(o->>'title')>100 or jsonb_typeof(o->'price')<>'number' or (o->>'price')::numeric not between 0 and 1000 then return false;end if;
 end loop;
 if not naitea_gift_private.keys(f,array['id','width','height']) or jsonb_typeof(f->'width')<>'number' or jsonb_typeof(f->'height')<>'number' then return false;end if;
 if not(case f->>'id' when 'a6-landscape' then f->>'width'='148' and f->>'height'='105' when 'a6-portrait' then f->>'width'='105' and f->>'height'='148' when 'square' then f->>'width'='148' and f->>'height'='148' when 'dl' then f->>'width'='210' and f->>'height'='99' when 'original' then d->>'template'='imported' and f->>'width'='148' and f->>'height'='105' when 'custom' then (f->>'width')::numeric between 50 and 250 and (f->>'height')::numeric between 50 and 250 else false end) then return false;end if;
 if d->>'template'='imported' then
  if not naitea_gift_private.keys(d,array['template','format','imported']) then return false;end if;
  c:=d->'imported';
  if not naitea_gift_private.keys(c,array['version','image','width','height','fields']) or c->'version'<>'1'::jsonb or not naitea_gift_private.image(c->>'image') or jsonb_typeof(c->'width')<>'number' or jsonb_typeof(c->'height')<>'number' or (c->>'width')::numeric not between 1 and 1600 or (c->>'height')::numeric not between 1 and 1600 or (c->>'width')::numeric/(c->>'height')::numeric not between .5 and 2.5 or jsonb_typeof(c->'fields')<>'array' or jsonb_array_length(c->'fields')>7 then return false;end if;
  for l in select * from jsonb_array_elements(c->'fields') loop
   if not naitea_gift_private.keys(l,array['id','x','y','width','height','fontSize','font','bold','align','color','background','opaque']) or not naitea_gift_private.layout(l,true) or l->>'id' not in('sender','recipient','service','amount','message','code','expires') or l->>'id'=any(ids) then return false;end if;ids:=array_append(ids,l->>'id');
  end loop;
 elsif d->>'template'='custom' then
  if not naitea_gift_private.keys(d,array['template','format','studio']) then return false;end if;
  c:=d->'studio';
  if not naitea_gift_private.keys(c,array['version','baseTemplate','background','motif','accent','layers']||case when c ? 'fonts' then array['fonts'] else '{}'::text[] end) or not naitea_gift_private.valid_fonts(coalesce(c->'fonts','[]'::jsonb)) or c->'version'<>'1'::jsonb or c->'baseTemplate'<>'null'::jsonb or jsonb_typeof(c->'background')<>'string' or jsonb_typeof(c->'accent')<>'string' or jsonb_typeof(c->'motif')<>'string' or c->>'background' !~ '^#[a-fA-F0-9]{6}$' or c->>'accent' !~ '^#[a-fA-F0-9]{6}$' or c->>'motif' not in('none','arch','ribbon','botanical','sunrise','festive','frame') or jsonb_typeof(c->'layers')<>'array' or jsonb_array_length(c->'layers')>24 then return false;end if;
  for l in select * from jsonb_array_elements(c->'layers') loop
   if not naitea_gift_private.layout(l) or l->>'id' !~ '^[a-z0-9-]{1,36}$' or l->>'id'=any(ids) then return false;end if;ids:=array_append(ids,l->>'id');
   case l->>'type'
    when 'text' then if not naitea_gift_private.keys(l,common||array['text']) or jsonb_typeof(l->'text')<>'string' or length(l->>'text')>400 then return false;end if;
    when 'field' then if not naitea_gift_private.keys(l,common||array['field','prefix']) or jsonb_typeof(l->'field')<>'string' or l->>'field' not in('sender','recipient','service','amount','message','code','expires') or jsonb_typeof(l->'prefix')<>'string' or length(l->>'prefix')>60 then return false;end if;
    when 'shape' then if not naitea_gift_private.keys(l,common||array['shape']) or jsonb_typeof(l->'shape')<>'string' or l->>'shape' not in('rect','circle','line') then return false;end if;
    when 'image' then
     if not naitea_gift_private.keys(l,common||array['role','src','fit','zoom','panX','panY','imageWidth','imageHeight']) or not naitea_gift_private.image(l->>'src') or jsonb_typeof(l->'role')<>'string' or jsonb_typeof(l->'fit')<>'string' or l->>'role' not in('logo','photo') or l->>'fit' not in('cover','contain') then return false;end if;
     foreach k in array array['zoom','panX','panY','imageWidth','imageHeight'] loop if jsonb_typeof(l->k)<>'number' then return false;end if;end loop;
     if (l->>'zoom')::numeric not between 1 and 3 or (l->>'panX')::numeric not between 0 and 100 or (l->>'panY')::numeric not between 0 and 100 or (l->>'imageWidth')::numeric not between 1 and 10000 or (l->>'imageHeight')::numeric not between 1 and 10000 then return false;end if;
    else return false;
   end case;
  end loop;
 else return false;end if;
 return true;
 exception when others then return false;end;$$;

create function naitea_gift_private.command(p_action text,p_document jsonb default null,p_revision uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=naitea_access_private.actor();r naitea_gift_private.models;result jsonb;
 begin
 perform naitea_access_private.require_member();
 perform 1 from naitea_access_private.members where professional_id=uid and status='active' for share;
 if not found then raise exception 'BETA_ACCESS_REQUIRED' using errcode='42501';end if;
 if not(select enabled from naitea_gift_private.settings where singleton) then raise exception 'GIFT_DISABLED' using errcode='42501';end if;
 if p_action is null or p_action not in('get','publish','unpublish') or p_action<>'publish' and p_document is not null then raise exception 'GIFT_INVALID';end if;
 perform pg_advisory_xact_lock(hashtextextended('gift-model:'||uid::text,0));
 select * into r from naitea_gift_private.models where professional_id=uid for update;
 if p_action='get' then
  if p_revision is not null then raise exception 'GIFT_INVALID';end if;
 elsif p_action='publish' then
  if not coalesce(naitea_gift_private.valid_document(p_document),false) then raise exception 'GIFT_INVALID';end if;
  if r.professional_id is not null and r.published and r.document=p_document and (p_revision=r.revision or p_revision is not distinct from r.based_on_revision) then null;
  else
   if r.revision is distinct from p_revision then raise exception 'GIFT_CHANGED';end if;
   if r.professional_id is not null and r.updated_at>statement_timestamp()-interval '5 seconds' then raise exception 'GIFT_RATE_LIMIT';end if;
   insert into naitea_gift_private.models(professional_id,document,based_on_revision) values(uid,p_document,p_revision)
   on conflict(professional_id) do update set document=excluded.document,published=true,based_on_revision=excluded.based_on_revision,revision=gen_random_uuid(),updated_at=statement_timestamp()
   returning * into r;
  end if;
 elsif p_action='unpublish' then
  if r.professional_id is null or r.revision is distinct from p_revision then raise exception 'GIFT_CHANGED';end if;
  update naitea_gift_private.models set published=false,document='{}',public_slug=gen_random_uuid(),based_on_revision=revision,revision=gen_random_uuid(),updated_at=statement_timestamp() where professional_id=uid returning * into r;
 end if;
 if r.professional_id is null then return jsonb_build_object('owner',uid,'model',null);end if;
 result:=jsonb_build_object('slug',case when r.published then r.public_slug else null end,'revision',r.revision,'published',r.published,'updatedAt',r.updated_at,'document',case when r.published then r.document else null end);
 return jsonb_build_object('owner',uid,'model',result);
 end;$$;
create function naitea_gift_private.resolve(p_slug uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select m.document from naitea_gift_private.models m where m.public_slug=p_slug and m.published
 and (select enabled from naitea_gift_private.settings where singleton)
 and naitea_access_private.owner_allowed(m.professional_id)
 and exists(select 1 from naitea_access_private.members a where a.professional_id=m.professional_id and a.status='active')
$$;
create function public.naitea_gift_model_command(p_action text,p_document jsonb default null,p_revision uuid default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_gift_private.command(p_action,p_document,p_revision)$$;
create function public.naitea_public_gift_model(p_slug uuid) returns jsonb language sql stable security invoker set search_path='' as $$select naitea_gift_private.resolve(p_slug)$$;
revoke all on all functions in schema naitea_gift_private from public,anon,authenticated,service_role;
revoke all on function public.naitea_gift_model_command(text,jsonb,uuid),public.naitea_public_gift_model(uuid) from public,anon,authenticated,service_role;
grant usage on schema naitea_gift_private to anon,authenticated;
grant execute on function naitea_gift_private.command(text,jsonb,uuid),public.naitea_gift_model_command(text,jsonb,uuid) to authenticated;
grant execute on function naitea_gift_private.resolve(uuid),public.naitea_public_gift_model(uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
