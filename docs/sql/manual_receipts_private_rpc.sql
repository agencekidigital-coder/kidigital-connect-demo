-- Keep privileged mutators outside PostgREST's exposed schemas. Public RPCs
-- execute with the caller role and delegate only to these owner-checking bodies.
create schema naitea_manual_private;
revoke all on schema naitea_manual_private from public,anon,authenticated,service_role;
grant usage on schema naitea_manual_private to authenticated;

alter function public.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid) set schema naitea_manual_private;
alter function public.naitea_correct_manual_receipt(uuid,text,uuid) set schema naitea_manual_private;
revoke all on function naitea_manual_private.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid),naitea_manual_private.naitea_correct_manual_receipt(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function naitea_manual_private.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid),naitea_manual_private.naitea_correct_manual_receipt(uuid,text,uuid) to authenticated;

create function public.naitea_record_manual_receipt(p_kind text,p_booking uuid,p_amount integer,p_received_on date,p_method text,p_expected_due integer,p_request uuid)
 returns jsonb language sql security invoker set search_path to '' as $$
 select naitea_manual_private.naitea_record_manual_receipt($1,$2,$3,$4,$5,$6,$7)
$$;
create function public.naitea_correct_manual_receipt(p_entry uuid,p_reason text,p_request uuid)
 returns jsonb language sql security invoker set search_path to '' as $$
 select naitea_manual_private.naitea_correct_manual_receipt($1,$2,$3)
$$;
revoke all on function public.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid),public.naitea_correct_manual_receipt(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.naitea_record_manual_receipt(text,uuid,integer,date,text,integer,uuid),public.naitea_correct_manual_receipt(uuid,text,uuid) to authenticated;
notify pgrst,'reload schema';
