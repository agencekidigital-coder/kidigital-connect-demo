-- Keep only the last redacted connection result per authorized test professional.
-- Browser roles cannot read or write this private diagnostic.
begin;
create table naitea_payment_test_private.connection_diagnostics(
 professional_id uuid primary key references auth.users(id) on delete cascade,
 stage text not null check(stage in('STRIPE_CREATE','STRIPE_STATUS','STRIPE_ONBOARDING','CONNECTED')),
 stripe_status integer check(stripe_status between 100 and 599),
 stripe_code text check(char_length(stripe_code)<=120),
 stripe_parameter text check(char_length(stripe_parameter)<=160),
 stripe_message text check(char_length(stripe_message)<=600),
 stripe_request_id text check(stripe_request_id ~ '^req_[A-Za-z0-9]{1,100}$'),
 updated_at timestamptz not null default now()
);
alter table naitea_payment_test_private.connection_diagnostics enable row level security;
revoke all on naitea_payment_test_private.connection_diagnostics from public,anon,authenticated,service_role;
create function naitea_payment_test_private.connection_diagnostic(p_owner uuid,p_input jsonb) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not naitea_payment_test_private.allowed(p_owner) then raise exception 'PAYMENT_TEST_FORBIDDEN';end if;
 if jsonb_typeof(p_input)<>'object' or octet_length(p_input::text)>4096 or (p_input-array['stage','status','code','parameter','message','requestId'])<>'{}'::jsonb or not p_input ?& array['stage','status','code','parameter','message','requestId']
 or not coalesce(p_input->>'stage' in('STRIPE_CREATE','STRIPE_STATUS','STRIPE_ONBOARDING','CONNECTED'),false)
 or jsonb_typeof(p_input->'status') not in('number','null') or p_input->>'status' is not null and ((p_input->>'status')::numeric not between 100 and 599 or trunc((p_input->>'status')::numeric)<>(p_input->>'status')::numeric)
 or p_input->>'code' is not null and not coalesce(p_input->>'code' ~ '^[a-z][a-z0-9_]{0,119}$',false)
 or p_input->>'parameter' is not null and not coalesce(p_input->>'parameter' ~ '^[a-z][a-z0-9_.]{0,159}$',false)
 or jsonb_typeof(p_input->'message') not in('string','null') or char_length(p_input->>'message')>600
 or coalesce(p_input->>'message','') ~ '(sk|rk|pk)_(test|live)_[A-Za-z0-9]|sb_secret_[A-Za-z0-9]|whsec_[A-Za-z0-9]'
 or p_input->>'requestId' is not null and not coalesce(p_input->>'requestId' ~ '^req_[A-Za-z0-9]{1,100}$',false)
 then raise exception 'INVALID_REQUEST';end if;
 if p_input->>'stage'='CONNECTED' and (p_input-'stage')<>jsonb_build_object('status',null,'code',null,'parameter',null,'message',null,'requestId',null) then raise exception 'INVALID_REQUEST';end if;
 insert into naitea_payment_test_private.connection_diagnostics(professional_id,stage,stripe_status,stripe_code,stripe_parameter,stripe_message,stripe_request_id)
 values(p_owner,p_input->>'stage',(p_input->>'status')::integer,p_input->>'code',p_input->>'parameter',p_input->>'message',p_input->>'requestId')
 on conflict(professional_id) do update set stage=excluded.stage,stripe_status=excluded.stripe_status,stripe_code=excluded.stripe_code,stripe_parameter=excluded.stripe_parameter,stripe_message=excluded.stripe_message,stripe_request_id=excluded.stripe_request_id,updated_at=now();
 return true;
 exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'INVALID_REQUEST';
end;$$;
create function public.naitea_payment_test_connection_diagnostic(p_owner uuid,p_input jsonb) returns boolean language sql security invoker set search_path='' as $$select naitea_payment_test_private.connection_diagnostic(p_owner,p_input)$$;
revoke all on function naitea_payment_test_private.connection_diagnostic(uuid,jsonb),public.naitea_payment_test_connection_diagnostic(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_payment_test_private.connection_diagnostic(uuid,jsonb),public.naitea_payment_test_connection_diagnostic(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
