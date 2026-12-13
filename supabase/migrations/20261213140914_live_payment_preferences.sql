-- Owner-scoped preparation. Saving preferences never enables real charges.
begin;
alter table naitea_live_payments_private.preferences add column numbering_locked boolean not null default false;
create function naitea_live_payments_private.configure(p_version uuid,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_access_private.actor();p naitea_live_payments_private.preferences;m jsonb;o jsonb;begin
 perform naitea_access_private.require_member();
 if not naitea_live_payments_private.member(uid) then raise exception 'ACCESS_REQUIRED';end if;
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>32768 or not p_input ?& array['invoicePrefix','nextSequence','resetAnnually','numberingConfirmed','offers'] or (p_input-array['invoicePrefix','nextSequence','resetAnnually','numberingConfirmed','offers'])<>'{}'::jsonb
 or jsonb_typeof(p_input->'invoicePrefix') is distinct from 'string' or not coalesce(p_input->>'invoicePrefix' ~ '^[A-Z0-9][A-Z0-9-]{0,19}$',false) or p_input->>'invoicePrefix' ~ '^TEST' or jsonb_typeof(p_input->'nextSequence') is distinct from 'number' or not coalesce((p_input->>'nextSequence')::numeric between 1 and 999999,false) or (p_input->>'nextSequence')::numeric<>trunc((p_input->>'nextSequence')::numeric)
 or jsonb_typeof(p_input->'resetAnnually') is distinct from 'boolean' or p_input->'numberingConfirmed' is distinct from 'true'::jsonb or jsonb_typeof(p_input->'offers') is distinct from 'array' or jsonb_array_length(p_input->'offers')>200 then raise exception 'INVALID_REQUEST';end if;
 perform pg_advisory_xact_lock(hashtextextended('stripe-live-preferences:'||uid::text,0));
 select * into p from naitea_live_payments_private.preferences where professional_id=uid for update;
 if p.version is distinct from p_version then raise exception 'VERSION_CHANGED';end if;
 if p.numbering_locked and (p.invoice_prefix is distinct from p_input->>'invoicePrefix' or p.next_sequence is distinct from (p_input->>'nextSequence')::integer or p.reset_annually is distinct from (p_input->>'resetAnnually')::boolean) then raise exception 'NUMBERING_LOCKED';end if;
 m:=naitea_live_payments_private.workspace();
 for o in select value from jsonb_array_elements(p_input->'offers') loop
  if jsonb_typeof(o) is distinct from 'object' or (o-array['kind','id'])<>'{}'::jsonb or not o ?& array['kind','id'] or not exists(select 1 from jsonb_array_elements(m->'offers') x where x->>'kind'=o->>'kind' and x->>'id'=o->>'id') then raise exception 'OFFER_CHANGED';end if;
 end loop;
 if (select count(*)<>count(distinct value) from jsonb_array_elements(p_input->'offers')) then raise exception 'INVALID_REQUEST';end if;
 insert into naitea_live_payments_private.preferences(professional_id,invoice_prefix,next_sequence,reset_annually,numbering_confirmed)
 values(uid,p_input->>'invoicePrefix',(p_input->>'nextSequence')::integer,(p_input->>'resetAnnually')::boolean,true)
 on conflict(professional_id) do update set invoice_prefix=excluded.invoice_prefix,next_sequence=excluded.next_sequence,reset_annually=excluded.reset_annually,numbering_confirmed=true,version=gen_random_uuid(),updated_at=clock_timestamp();
 update naitea_live_payments_private.offers set enabled=false where professional_id=uid;
 insert into naitea_live_payments_private.offers(professional_id,kind,offer_id,enabled) select uid,x->>'kind',(x->>'id')::uuid,true from jsonb_array_elements(p_input->'offers') x
 on conflict(professional_id,kind,offer_id) do update set enabled=true;
 return naitea_live_payments_private.workspace();
end$$;
alter function naitea_live_payments_private.workspace() rename to workspace_without_preparation;
create function naitea_live_payments_private.workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m jsonb;s naitea_live_payments_private.settings;begin
 m:=naitea_live_payments_private.workspace_without_preparation();
 select * into s from naitea_live_payments_private.settings where singleton;
 return m||jsonb_build_object('numberingLocked',coalesce((select numbering_locked from naitea_live_payments_private.preferences where professional_id=naitea_access_private.actor()),false),'platformVerified',s.platform_account is not null,'snapshotReceived',s.snapshot_delivery_at is not null,'connectReceived',s.connect_delivery_at is not null,'paymentsReady',s.enabled);
end$$;
create function naitea_live_payments_private.connection_event(p_account text,p_input jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare c naitea_live_payments_private.connections;begin
 if not coalesce(p_account ~ '^acct_[A-Za-z0-9]+$',false) then raise exception 'INVALID_REQUEST';end if;
 select * into c from naitea_live_payments_private.connections where account_id=p_account for update;
 if not found then return null;end if;
 if p_input is not null then
  if jsonb_typeof(p_input) is distinct from 'object' or (p_input-array['cardStatus','payoutStatus','requirementsDue'])<>'{}'::jsonb or not p_input ?& array['cardStatus','payoutStatus','requirementsDue'] or not coalesce(p_input->>'cardStatus' in ('inactive','pending','active','restricted'),false) or not coalesce(p_input->>'payoutStatus' in ('inactive','pending','active','restricted'),false) or jsonb_typeof(p_input->'requirementsDue') is distinct from 'boolean' then raise exception 'INVALID_REQUEST';end if;
  update naitea_live_payments_private.connections set card_status=p_input->>'cardStatus',payout_status=p_input->>'payoutStatus',requirements_due=(p_input->>'requirementsDue')::boolean,last_checked_at=clock_timestamp(),updated_at=clock_timestamp() where professional_id=c.professional_id returning * into c;
 end if;
 return to_jsonb(c);
end$$;
create function public.naitea_live_payment_configure(p_version uuid,p_input jsonb) returns jsonb language sql security invoker set search_path='' as $$select naitea_live_payments_private.configure($1,$2)$$;
create function public.naitea_live_connection_event(p_account text,p_input jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select naitea_live_payments_private.connection_event($1,$2)$$;
revoke all on function naitea_live_payments_private.configure(uuid,jsonb),naitea_live_payments_private.workspace_without_preparation(),naitea_live_payments_private.workspace(),naitea_live_payments_private.connection_event(text,jsonb),public.naitea_live_payment_configure(uuid,jsonb),public.naitea_live_connection_event(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function naitea_live_payments_private.configure(uuid,jsonb),naitea_live_payments_private.workspace(),public.naitea_live_payment_configure(uuid,jsonb) to authenticated;
grant execute on function naitea_live_payments_private.connection_event(text,jsonb),public.naitea_live_connection_event(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
