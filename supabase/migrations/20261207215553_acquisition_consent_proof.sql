create table naitea_private.acquisition_consent_proofs (
  subject text not null check (subject ~ '^[0-9a-f]{64}$'),
  notice text not null check (notice ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-v[1-9][0-9]*$'),
  accepted_at timestamptz not null default now(),
  primary key (subject, notice)
);
alter table naitea_private.acquisition_consent_proofs enable row level security;
revoke all on naitea_private.acquisition_consent_proofs from public,anon,authenticated,service_role;

create function public.naitea_acquisition_record_consent(p_source text,p_offer text,p_subject text,p_notice text)
returns void language plpgsql security definer set search_path='' as $$
begin
  insert into naitea_private.acquisition_consent_proofs(subject,notice)
  values (p_subject,p_notice) on conflict do nothing;
  if found then
    perform public.naitea_acquisition_increment(p_source,p_offer);
  end if;
end;
$$;
revoke all on function public.naitea_acquisition_record_consent(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.naitea_acquisition_record_consent(text,text,text,text) to service_role;
revoke execute on function public.naitea_acquisition_increment(text,text) from service_role;

create or replace function public.naitea_acquisition_retention()
returns void language sql security definer set search_path='' as $$
  delete from naitea_private.acquisition_daily where day<(now() at time zone 'Europe/Paris')::date-400;
  delete from naitea_private.acquisition_consent_proofs where accepted_at<now()-interval '400 days';
$$;
notify pgrst,'reload schema';
