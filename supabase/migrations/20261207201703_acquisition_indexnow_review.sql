-- Prepared for review. No new public tables or raw contact data.
create table naitea_private.acquisition_daily (
  day date not null, source text not null, offer text not null,
  total bigint not null check (total > 0),
  primary key (day, source, offer),
  check (source in ('inconnue','accueil','instagram','facebook','linkedin','kidigital','partenariat','campagne') or
    length(source) <= 150 and source ~ '^/(blog/[a-z0-9-]+|logiciel-[a-z0-9-]+|ressources(/[a-z0-9-]+)?)$'),
  check (offer in ('non-renseignee','fiche','pro','pro-plus'))
);
alter table naitea_private.acquisition_daily enable row level security;
revoke all on naitea_private.acquisition_daily from public, anon, authenticated, service_role;

create function public.naitea_acquisition_increment(p_source text,p_offer text)
returns void language sql security definer set search_path='' as $$
  insert into naitea_private.acquisition_daily(day,source,offer,total)
  values ((now() at time zone 'Europe/Paris')::date,p_source,p_offer,1)
  on conflict (day,source,offer) do update set total=naitea_private.acquisition_daily.total+1;
$$;
revoke all on function public.naitea_acquisition_increment(text,text) from public,anon,authenticated,service_role;
grant execute on function public.naitea_acquisition_increment(text,text) to service_role;

create function naitea_access_private.acquisition_overview(p_start date,p_end date,p_period text,p_source text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare granularity text;
begin
  perform naitea_access_private.require_founder(true);
  if p_start is null or p_end is null or p_start>p_end or p_end-p_start>366 or p_period is null or
     p_period not in ('jour','semaine','mois') or length(coalesce(p_source,''))>150 then
    raise exception 'PRIVACY_INVALID' using errcode='22023';
  end if;
  granularity:=case p_period when 'jour' then 'day' when 'semaine' then 'week' else 'month' end;
  return jsonb_build_object(
    'sources',coalesce((select jsonb_agg(distinct source order by source) from naitea_private.acquisition_daily where day between p_start and p_end),'[]'),
    'rows',coalesce((select jsonb_agg(to_jsonb(t) order by period,source,offer) from (
      select date_trunc(granularity,day::timestamp)::date as period,source,offer,sum(total)::bigint as count
      from naitea_private.acquisition_daily where day between p_start and p_end and (p_source is null or source=p_source)
      group by 1,2,3) t),'[]'));
end;
$$;
create function public.naitea_acquisition_overview(p_start date,p_end date,p_period text,p_source text)
returns jsonb language sql security invoker set search_path='' as $$
  select naitea_access_private.acquisition_overview(p_start,p_end,p_period,p_source);
$$;
revoke all on function naitea_access_private.acquisition_overview(date,date,text,text),public.naitea_acquisition_overview(date,date,text,text) from public,anon,authenticated,service_role;
grant execute on function naitea_access_private.acquisition_overview(date,date,text,text),public.naitea_acquisition_overview(date,date,text,text) to authenticated;

alter table naitea_private.indexnow_state add column retry_not_before timestamptz;
create table naitea_private.indexnow_attempts (
  path text not null check (path ~ '^/[a-z0-9/-]*$' and length(path)<=280),
  lease_id uuid not null,
  content_revision text not null check (content_revision='removed' or content_revision ~ '^[0-9a-f]{32}([0-9a-f]{32})?$'),
  submitted_at timestamptz not null,
  http_status integer check (http_status between 100 and 599),
  outcome text not null check (outcome='network_error' or outcome ~ '^http_[1-5][0-9][0-9]$'),
  primary key (path,lease_id)
);
create index indexnow_attempts_submitted on naitea_private.indexnow_attempts(submitted_at);
alter table naitea_private.indexnow_attempts enable row level security;
revoke all on naitea_private.indexnow_attempts from public,anon,authenticated,service_role;

create or replace function public.naitea_indexnow_reconcile(p_observed_at timestamptz, p_rows jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare previous timestamptz;
begin
  perform pg_advisory_xact_lock(142670239, 1);
  select observed_at into previous from naitea_private.indexnow_state;
  if previous >= p_observed_at then return false; end if;
  insert into naitea_private.indexnow_urls as urls(path,fingerprint,pending,notify)
  select key,value,true,previous is not null from jsonb_each_text(p_rows)
  on conflict(path) do update set fingerprint=excluded.fingerprint,pending=true,notify=true,
    revision=gen_random_uuid(),
    attempts=case when urls.pending then urls.attempts else 0 end,
    next_attempt=case when urls.pending then greatest(now(),urls.next_attempt) else now() end
  where urls.fingerprint is distinct from excluded.fingerprint;
  update naitea_private.indexnow_urls set fingerprint=null,pending=verified,notify=verified,
    revision=gen_random_uuid(),attempts=case when pending then attempts else 0 end,
    next_attempt=case when pending then greatest(now(),next_attempt) else now() end
  where fingerprint is not null and not (p_rows ? path);
  delete from naitea_private.indexnow_urls where fingerprint is null and not pending;
  insert into naitea_private.indexnow_state(singleton,observed_at) values(true,p_observed_at)
  on conflict(singleton) do update set observed_at=excluded.observed_at;
  return true;
end;
$$;

create or replace function public.naitea_indexnow_claim()
returns table(path text, removed boolean, revision uuid, attempts integer, notify boolean)
language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(142670239,1);
  if exists(select from naitea_private.indexnow_state where retry_not_before>now()) or
     exists(select from naitea_private.indexnow_urls where lease_until>now()) then return; end if;
  return query with candidates as (
    select q.path from naitea_private.indexnow_urls q
    where q.pending and q.next_attempt<=now() order by q.next_attempt,q.path limit 8 for update skip locked
  )
  update naitea_private.indexnow_urls q set lease_until=now()+interval '2 minutes',revision=gen_random_uuid()
  from candidates where q.path=candidates.path
  returning q.path,q.fingerprint is null,q.revision,q.attempts,q.notify;
end;
$$;

create or replace function public.naitea_indexnow_finish(p_results jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare cooldown integer;
begin
  perform pg_advisory_xact_lock(142670239,1);
  with recorded as (insert into naitea_private.indexnow_attempts(path,lease_id,content_revision,submitted_at,http_status,outcome)
  select r.path,r.revision,r.content_revision,r.submitted_at,r.http_status,r.result
  from jsonb_to_recordset(p_results) as r(path text,revision uuid,content_revision text,submitted_at timestamptz,http_status integer,result text)
  where r.submitted_at between now()-interval '10 minutes' and now()+interval '30 seconds'
    and (r.result='network_error' or r.result ~ '^http_[1-5][0-9][0-9]$')
  on conflict do nothing returning path,lease_id,outcome)
  select max(greatest(3600,coalesce(r.delay_seconds,0))) into cooldown
  from recorded a join jsonb_to_recordset(p_results) as r(path text,revision uuid,delay_seconds integer)
    on r.path=a.path and r.revision=a.lease_id
  where a.outcome='http_429';
  if cooldown is not null then
    update naitea_private.indexnow_state set retry_not_before=greatest(retry_not_before,now()+make_interval(secs=>cooldown));
  end if;
  update naitea_private.indexnow_urls q set pending=r.delay_seconds is not null,
    attempts=q.attempts+1,lease_until=null,last_result=left(r.result,32),
    verified=q.verified or coalesce(r.verified,false),next_attempt=now()+make_interval(secs=>coalesce(r.delay_seconds,0))
  from jsonb_to_recordset(p_results) as r(path text,revision uuid,delay_seconds integer,verified boolean,result text)
  where q.path=r.path and q.revision=r.revision and q.lease_until is not null;
  delete from naitea_private.indexnow_urls where fingerprint is null and not pending;
end;
$$;

create function public.naitea_indexnow_retention()
returns void language sql security definer set search_path='' as $$
  delete from naitea_private.indexnow_attempts where submitted_at<now()-interval '90 days';
$$;
create function public.naitea_acquisition_retention()
returns void language sql security definer set search_path='' as $$
  delete from naitea_private.acquisition_daily where day<(now() at time zone 'Europe/Paris')::date-400;
$$;
revoke all on function public.naitea_indexnow_retention(),public.naitea_acquisition_retention() from public,anon,authenticated,service_role;
grant execute on function public.naitea_indexnow_retention(),public.naitea_acquisition_retention() to service_role;
notify pgrst,'reload schema';
