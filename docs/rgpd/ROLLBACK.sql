-- SAFE rollback: keep all data, proofs and provider identifiers.
-- Also set NAITEA_PRIVACY_ENABLED=false and NAITEA_PRIVACY_PURGES_ENABLED=false,
-- then restore the preceding application version. No DROP / DELETE is needed.
begin;
update naitea_privacy_private.settings set enabled=false,destructive_enabled=false,purges_enabled=false,updated_at=now() where singleton;
commit;
