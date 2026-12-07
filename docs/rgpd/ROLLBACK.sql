-- SAFE rollback: keep all data, proofs and provider identifiers.
-- Also set NAITEA_PRIVACY_ENABLED=false and NAITEA_PRIVACY_PURGES_ENABLED=false,
-- NAITEA_PRIVACY_ADMIN_PREPARATION_ENABLED=false and NAITEA_PRIVACY_PROFESSIONAL_PREPARATION_ENABLED=false.
-- then restore the preceding application version. No DROP / DELETE is needed.
begin;
update naitea_privacy_private.settings set enabled=false,destructive_enabled=false,purges_enabled=false,updated_at=now() where singleton;
do $$begin
 if exists(select 1 from pg_catalog.pg_attribute a where a.attrelid='naitea_privacy_private.settings'::regclass and a.attname='admin_preparation_enabled' and not a.attisdropped) then
  execute 'update naitea_privacy_private.settings set admin_preparation_enabled=false where singleton';
 end if;
 if exists(select 1 from pg_catalog.pg_attribute a where a.attrelid='naitea_privacy_private.settings'::regclass and a.attname='professional_preparation_enabled' and not a.attisdropped) then
  execute 'update naitea_privacy_private.settings set professional_preparation_enabled=false where singleton';
 end if;
end$$;
commit;
