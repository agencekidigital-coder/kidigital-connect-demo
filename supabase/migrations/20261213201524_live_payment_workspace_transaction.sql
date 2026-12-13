-- require_member() takes FOR SHARE on the current active membership.
-- PostgREST runs STABLE RPCs in READ ONLY transactions even for POST, which
-- rejects this lock with 25006 before any payment settings can be returned.
-- Keep the existing session, invitation checks and grants; classify the public
-- POST entrypoint for the transaction it requires.
begin;
alter function public.naitea_live_payment_workspace() volatile;
notify pgrst,'reload schema';
commit;
