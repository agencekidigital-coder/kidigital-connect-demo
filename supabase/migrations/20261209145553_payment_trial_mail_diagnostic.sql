-- Bounded, redacted last send result for the isolated payment-test ledger.
-- Existing uncertain attempts are never reset or retried by this migration.
begin;
alter table naitea_payment_test_private.trials add column mail_diagnostic jsonb
 check(mail_diagnostic is null or jsonb_typeof(mail_diagnostic)='object' and octet_length(mail_diagnostic::text)<=2048);

create function naitea_payment_test_private.mail_result(p_owner uuid,p_id uuid,p_state text,p_diagnostic jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
 declare r jsonb;begin
 if not coalesce(p_state in('accepted','uncertain','failed'),false)
 or jsonb_typeof(p_diagnostic) is distinct from 'object'
 or octet_length(p_diagnostic::text)>2048
 or (p_diagnostic-array['stage','code','httpStatus','message'])<>'{}'::jsonb
 or not p_diagnostic ?& array['stage','code','httpStatus','message']
 or not coalesce(p_diagnostic->>'stage' in('CONFIG','PREPARATION','REQUEST','RESPONSE'),false)
 or not coalesce(p_diagnostic->>'code' in('MAIL_CONFIG_INVALID','MAIL_PREPARATION_FAILED','MAIL_TIMEOUT','MAIL_REQUEST_FAILED','MAIL_ACCEPTED','MAIL_ALREADY_REQUESTED','MAIL_KEY_REJECTED','MAIL_CREDITS_REQUIRED','MAIL_PERMISSION_REQUIRED','MAIL_RATE_LIMITED','MAIL_REJECTED','MAIL_RESPONSE_UNCERTAIN'),false)
 or jsonb_typeof(p_diagnostic->'message') not in('null','string')
 or length(p_diagnostic->>'message')>300
 or coalesce(p_diagnostic->>'message','') ~ '(sk|rk|pk)_(test|live)_[A-Za-z0-9]|sb_secret_[A-Za-z0-9]|whsec_[A-Za-z0-9]'
 then raise exception 'INVALID_REQUEST';end if;
 if jsonb_typeof(p_diagnostic->'httpStatus')<>'null' then
  if jsonb_typeof(p_diagnostic->'httpStatus')<>'number' then raise exception 'INVALID_REQUEST';end if;
  if (p_diagnostic->>'httpStatus')::numeric not between 100 and 599 or mod((p_diagnostic->>'httpStatus')::numeric,1)<>0 then raise exception 'INVALID_REQUEST';end if;
 end if;
 -- Reuse the canonical active-tester, owner and row-lock checks. A second
 -- acknowledgement cannot change either the first result or its diagnostic.
 r:=naitea_payment_test_private.worker('get',p_owner,p_id,'{}'::jsonb);
 if r is null or r->>'mail_state'<>'sending' then return r;end if;
 perform naitea_payment_test_private.worker('mail_result',p_owner,p_id,jsonb_build_object('status',p_state));
 update naitea_payment_test_private.trials set mail_diagnostic=p_diagnostic where id=p_id and professional_id=p_owner returning to_jsonb(trials.*) into r;
 return r;
 end;$$;
create function public.naitea_payment_test_mail_result(p_owner uuid,p_id uuid,p_state text,p_diagnostic jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select naitea_payment_test_private.mail_result(p_owner,p_id,p_state,p_diagnostic)
$$;
revoke all on function naitea_payment_test_private.mail_result(uuid,uuid,text,jsonb),public.naitea_payment_test_mail_result(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_payment_test_private.mail_result(uuid,uuid,text,jsonb),public.naitea_payment_test_mail_result(uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
