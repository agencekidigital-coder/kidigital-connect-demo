-- One explicitly requested refund notification; no replay of historical emails.
begin;
alter table naitea_payment_test_private.trials
 add column refund_mail_id uuid not null default gen_random_uuid(),
 add column refund_mail_state text not null default 'not_requested' check(refund_mail_state in('not_requested','waiting','sending','accepted','uncertain','failed')),
 add column refund_mail_diagnostic jsonb check(refund_mail_diagnostic is null or jsonb_typeof(refund_mail_diagnostic)='object' and octet_length(refund_mail_diagnostic::text)<=2048);

create function naitea_payment_test_private.refund_mail(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare r naitea_payment_test_private.trials;d jsonb;begin
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4096 or p_action is null or p_action not in('request','claim','result') then raise exception 'INVALID_REQUEST';end if;
 -- Canonical tester, owner, feature and row-lock checks remain authoritative.
 perform naitea_payment_test_private.worker('get',p_owner,p_id,'{}'::jsonb);
 select * into r from naitea_payment_test_private.trials where id=p_id and professional_id=p_owner for update;
 if not found then return null;end if;
 if not exists(select 1 from auth.users u where u.id=p_owner and u.email_confirmed_at is not null and lower(u.email)=r.recipient) or r.state<>'paid' or r.refund_id is null or r.refund_status not in('pending','succeeded') then
  if p_action='claim' then return null;else return to_jsonb(r);end if;
 end if;
 if p_action in('request','claim') and p_input<>'{}'::jsonb then raise exception 'INVALID_REQUEST';end if;
 if p_action='request' then
  if r.refund_mail_state='not_requested' then update naitea_payment_test_private.trials set refund_mail_state='waiting',updated_at=now() where id=r.id returning * into r;end if;
 elsif p_action='claim' then
  if r.refund_status<>'succeeded' or r.refund_mail_state<>'waiting' then return null;end if;
  update naitea_payment_test_private.trials set refund_mail_state='sending',updated_at=now() where id=r.id returning * into r;
 else
  d:=p_input->'diagnostic';
  if (p_input-array['state','diagnostic'])<>'{}'::jsonb or not p_input ?& array['state','diagnostic'] or not coalesce(p_input->>'state' in('accepted','uncertain','failed'),false)
  or jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>2048 or (d-array['stage','code','httpStatus','message'])<>'{}'::jsonb or not d ?& array['stage','code','httpStatus','message']
  or not coalesce(d->>'stage' in('CONFIG','PREPARATION','REQUEST','RESPONSE'),false)
  or not coalesce(d->>'code' in('MAIL_CONFIG_INVALID','MAIL_PREPARATION_FAILED','MAIL_TIMEOUT','MAIL_REQUEST_FAILED','MAIL_ACCEPTED','MAIL_ALREADY_REQUESTED','MAIL_KEY_REJECTED','MAIL_CREDITS_REQUIRED','MAIL_PERMISSION_REQUIRED','MAIL_RATE_LIMITED','MAIL_REJECTED','MAIL_RESPONSE_UNCERTAIN'),false)
  or jsonb_typeof(d->'message') not in('null','string') or length(d->>'message')>300 or coalesce(d->>'message','') ~ '(sk|rk|pk)_(test|live)_[A-Za-z0-9]|sb_secret_[A-Za-z0-9]|whsec_[A-Za-z0-9]'
  then raise exception 'INVALID_REQUEST';end if;
  if jsonb_typeof(d->'httpStatus')<>'null' then
   if jsonb_typeof(d->'httpStatus')<>'number' then raise exception 'INVALID_REQUEST';end if;
   if (d->>'httpStatus')::numeric not between 100 and 599 or mod((d->>'httpStatus')::numeric,1)<>0 then raise exception 'INVALID_REQUEST';end if;
  end if;
  if r.refund_mail_state='sending' then update naitea_payment_test_private.trials set refund_mail_state=p_input->>'state',refund_mail_diagnostic=d,updated_at=now() where id=r.id returning * into r;end if;
 end if;
 return to_jsonb(r);
end$$;

create function naitea_payment_test_private.workspace_with_refund_mail(p_action text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare model jsonb;items jsonb;begin
 model:=naitea_payment_test_private.workspace(p_action,p_input);
 if model ? 'trials' then
  select coalesce(jsonb_agg(item.value||jsonb_build_object('refund_mail_state',coalesce((select t.refund_mail_state from naitea_payment_test_private.trials t where t.id=(item.value->>'id')::uuid and t.professional_id=(model->>'owner')::uuid),'not_requested')) order by item.ordinality),'[]'::jsonb)
  into items from jsonb_array_elements(model->'trials') with ordinality as item(value,ordinality);
  model:=jsonb_set(model,'{trials}',items);
 end if;
 return model;
end$$;
create or replace function public.naitea_payment_test_workspace(p_action text,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select naitea_payment_test_private.workspace_with_refund_mail(p_action,p_input)
$$;
create function public.naitea_payment_test_refund_mail(p_action text,p_owner uuid,p_id uuid,p_input jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select naitea_payment_test_private.refund_mail(p_action,p_owner,p_id,p_input)
$$;
revoke all on function naitea_payment_test_private.refund_mail(text,uuid,uuid,jsonb),public.naitea_payment_test_refund_mail(text,uuid,uuid,jsonb),naitea_payment_test_private.workspace_with_refund_mail(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_payment_test_private.refund_mail(text,uuid,uuid,jsonb),public.naitea_payment_test_refund_mail(text,uuid,uuid,jsonb) to service_role;
grant execute on function naitea_payment_test_private.workspace_with_refund_mail(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
