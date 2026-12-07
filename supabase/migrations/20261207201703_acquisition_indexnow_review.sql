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

create function public.naitea_acquisition_retention()
returns void language sql security definer set search_path='' as $$
  delete from naitea_private.acquisition_daily where day<(now() at time zone 'Europe/Paris')::date-400;
$$;
revoke all on function public.naitea_acquisition_retention() from public,anon,authenticated,service_role;
grant execute on function public.naitea_acquisition_retention() to service_role;
notify pgrst,'reload schema';
