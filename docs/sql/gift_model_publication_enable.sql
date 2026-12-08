-- Run only after approval, migration review and deployment readiness.
-- The server flag must be enabled separately, on production only.
begin;
do $$begin
 if not has_function_privilege('authenticated','public.naitea_gift_model_command(text,jsonb,uuid)','execute')
 or not has_function_privilege('authenticated','public.naitea_brand_workspace(uuid,jsonb,uuid)','execute')
 or not has_function_privilege('anon','public.naitea_public_gift_model(uuid)','execute') then
  raise exception 'Review and restore the gift model migration grants before activation';
 end if;
end$$;
update naitea_gift_private.settings set enabled=true where singleton;
commit;
