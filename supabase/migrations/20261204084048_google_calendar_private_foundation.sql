-- Calendar credentials are application-encrypted before reaching these private tables.
-- No customer identities, Google event titles, or attendees are imported.
create table naitea_private.calendar_connections(
 professional_id uuid primary key references auth.users(id) on delete cascade,
 generation uuid not null default gen_random_uuid(),tokens text not null check(length(tokens) between 40 and 30000),
 calendar_id text not null check(length(calendar_id) between 5 and 300),
 created_at timestamptz not null default now(),busy_checked_at timestamptz,busy_from timestamptz,busy_until timestamptz,
 last_sync_at timestamptz,next_sync_at timestamptz not null default now(),sync_error text,
 lease uuid,lease_until timestamptz
);
create table naitea_private.calendar_busy(
 professional_id uuid not null references naitea_private.calendar_connections(professional_id) on delete cascade,
 starts_at timestamptz not null,ends_at timestamptz not null,check(ends_at>starts_at),primary key(professional_id,starts_at,ends_at)
);
create index naitea_calendar_busy_owner on naitea_private.calendar_busy(professional_id,starts_at,ends_at);
create table naitea_private.calendar_oauth_flows(
 nonce_hash text primary key check(nonce_hash~'^[a-f0-9]{64}$'),professional_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,created_at timestamptz not null default now(),expires_at timestamptz not null default(now()+interval '10 minutes'),consumed boolean not null default false
);
create index naitea_calendar_oauth_owner on naitea_private.calendar_oauth_flows(professional_id,created_at);
alter table naitea_private.calendar_connections enable row level security;
alter table naitea_private.calendar_busy enable row level security;
alter table naitea_private.calendar_oauth_flows enable row level security;
revoke all on naitea_private.calendar_connections,naitea_private.calendar_busy,naitea_private.calendar_oauth_flows from public,anon,authenticated,service_role;

create function naitea_private.calendar_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();c naitea_private.calendar_connections%rowtype;
begin
 perform naitea_access_private.require_member();
 select * into c from naitea_private.calendar_connections where professional_id=uid;
 return jsonb_build_object('ownerId',uid,'connected',found,'busy_checked_at',c.busy_checked_at,'last_sync_at',c.last_sync_at,'sync_error',c.sync_error);
end $$;
create function naitea_private.calendar_begin(p_nonce_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 perform naitea_access_private.require_member();
 if p_nonce_hash is null or p_nonce_hash!~'^[a-f0-9]{64}$' or sid is null then raise exception 'INVALID_FLOW' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('naitea-calendar-oauth:'||uid::text,0));
 delete from naitea_private.calendar_oauth_flows where expires_at<now()-interval '1 hour';
 if (select count(*) from naitea_private.calendar_oauth_flows where professional_id=uid and created_at>now()-interval '15 minutes')>=5 then raise exception 'CALENDAR_RATE_LIMIT' using errcode='22023';end if;
 insert into naitea_private.calendar_oauth_flows(nonce_hash,professional_id,session_id) values(p_nonce_hash,uid,sid);
 return jsonb_build_object('ownerId',uid,'sessionId',sid);
end $$;
create function naitea_private.calendar_disconnect() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 perform naitea_access_private.require_member();
 perform naitea_private.schedule_lock(uid);
 delete from naitea_private.calendar_connections where professional_id=uid;
 delete from naitea_private.calendar_oauth_flows where professional_id=uid;
 return jsonb_build_object('code','DISCONNECTED');
end $$;
create function public.naitea_calendar_state() returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_state()$$;
create function public.naitea_calendar_begin(p_nonce_hash text) returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_begin($1)$$;
create function public.naitea_calendar_disconnect() returns jsonb language sql security invoker set search_path='' as $$select naitea_private.calendar_disconnect()$$;
revoke all on function naitea_private.calendar_state(),naitea_private.calendar_begin(text),naitea_private.calendar_disconnect(),public.naitea_calendar_state(),public.naitea_calendar_begin(text),public.naitea_calendar_disconnect() from public,anon,authenticated,service_role;
grant execute on function naitea_private.calendar_state(),naitea_private.calendar_begin(text),naitea_private.calendar_disconnect(),public.naitea_calendar_state(),public.naitea_calendar_begin(text),public.naitea_calendar_disconnect() to authenticated;
