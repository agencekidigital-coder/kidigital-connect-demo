-- Recovery only after this migration has been explicitly approved and applied.
-- Disable NAITEA_COHORT_ACCESS_ENABLED on the preview before using this script.
-- It restores original functions/ownership policies without deleting customers,
-- invitations, audit records, documents, payments or the saved definitions.
begin;
update naitea_access_private.settings set enforced=false where singleton;
do $$declare r record;begin
 for r in select schemaname,tablename,policyname from pg_policies where policyname='naitea_cohort_gate' and schemaname='public' loop
  execute format('drop policy %I on %I.%I',r.policyname,r.schemaname,r.tablename);
 end loop;
 drop policy if exists naitea_cohort_storage_gate on storage.objects;
 for r in select original_definition from naitea_access_private.guarded_functions order by signature loop
  execute r.original_definition;
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
