-- Execute only after the seven reviewed migrations and draft seed.
-- Founder document review only; public/pro rights and destructive flags stay off.
begin;
do $$begin
 if not exists(select 1 from naitea_privacy_private.settings where singleton and not enabled and not destructive_enabled and not purges_enabled and not medical_processing_enabled) then raise exception 'PRIVACY_PREPARATION_STATE_CHANGED';end if;
 update naitea_privacy_private.settings set admin_preparation_enabled=true where singleton;
end$$;
commit;
