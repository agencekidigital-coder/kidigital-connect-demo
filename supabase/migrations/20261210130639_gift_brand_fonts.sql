-- Preserve the validated brand font assets on imported gift cards.
begin;
create or replace function naitea_gift_private.valid_document(v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare d jsonb;c jsonb;f jsonb;l jsonb;o jsonb;common text[]:=array['id','type','x','y','width','height','fontSize','font','bold','align','color','background','opaque'];ids text[]:='{}';k text;
 begin
 if not naitea_gift_private.keys(v,array['version','business','config','offers','design']) or v->'version'<>'2'::jsonb or jsonb_typeof(v->'business')<>'string' or length(v->>'business')>150 or octet_length(v::text)>4194304 then return false;end if;
 c:=v->'config';d:=v->'design';f:=d->'format';
 if not (naitea_gift_private.keys(c,array['amounts','months','offers','workshops']) or naitea_gift_private.keys(c,array['amounts','months','offers','workshops','enabled','custom','min','max'])) or jsonb_typeof(c->'amounts')<>'array' or jsonb_array_length(c->'amounts')>8 or jsonb_typeof(c->'months')<>'number' or (c->>'months')::numeric not between 1 and 24 or (c->>'months')::numeric<>trunc((c->>'months')::numeric) or jsonb_typeof(c->'offers')<>'boolean' or jsonb_typeof(c->'workshops')<>'boolean' then return false;end if;
 if c ? 'enabled' and (jsonb_typeof(c->'enabled')<>'boolean' or jsonb_typeof(c->'custom')<>'boolean' or jsonb_typeof(c->'min')<>'number' or jsonb_typeof(c->'max')<>'number' or (c->>'min')::numeric<5 or (c->>'max')::numeric>1000 or (c->>'min')::numeric>(c->>'max')::numeric) then return false;end if;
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
  if not naitea_gift_private.keys(c,array['version','image','width','height','fields']||case when c ? 'fonts' then array['fonts'] else '{}'::text[] end) or not naitea_gift_private.valid_fonts(coalesce(c->'fonts','[]'::jsonb)) or c->'version'<>'1'::jsonb or not naitea_gift_private.image(c->>'image') or jsonb_typeof(c->'width')<>'number' or jsonb_typeof(c->'height')<>'number' or (c->>'width')::numeric not between 1 and 1600 or (c->>'height')::numeric not between 1 and 1600 or (c->>'width')::numeric/(c->>'height')::numeric not between .5 and 2.5 or jsonb_typeof(c->'fields')<>'array' or jsonb_array_length(c->'fields')>7 then return false;end if;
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

notify pgrst,'reload schema';
commit;
