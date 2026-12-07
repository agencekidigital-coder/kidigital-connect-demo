-- Reversible emergency/rollback switch. Keeps all existing business records and models.
begin;
update naitea_gift_private.settings set enabled=false where singleton;
revoke execute on function public.naitea_gift_model_command(text,jsonb,uuid) from authenticated;
revoke execute on function public.naitea_public_gift_model(uuid) from anon,authenticated;
revoke execute on function naitea_gift_private.command(text,jsonb,uuid) from authenticated;
revoke execute on function naitea_gift_private.resolve(uuid) from anon,authenticated;
notify pgrst,'reload schema';
commit;
-- Also set the server flag NAITEA_GIFT_MODELS_ENABLED=false.
-- Re-enabling requires restoring the explicit grants from the reviewed migration.
