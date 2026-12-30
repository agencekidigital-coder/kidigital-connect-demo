begin;

create table naitea_family_private.booking_page_settings (
 professional_id uuid primary key references public.naitea_profiles(id) on delete cascade,
 content text not null check (content in ('appointments','workshops','both'))
);
alter table naitea_family_private.booking_page_settings enable row level security;
alter table naitea_family_private.booking_page_settings force row level security;
revoke all on naitea_family_private.booking_page_settings from public,anon,authenticated,service_role;

create function naitea_family_private.set_booking_page_content(p_content text)
returns text language plpgsql security definer set search_path='' as $$
begin
 perform naitea_access_private.require_member();
 if p_content is null or p_content not in ('appointments','workshops','both') then
  raise exception 'FAMILY_SETTINGS_INVALID' using errcode='22023';
 end if;
 insert into naitea_family_private.booking_page_settings (professional_id,content)
 values (auth.uid(),p_content)
 on conflict (professional_id) do update set content=excluded.content;
 return p_content;
end $$;

create function public.naitea_set_booking_page_content(p_content text)
returns text language sql security invoker set search_path='' as $$
 select naitea_family_private.set_booking_page_content(p_content);
$$;
revoke all on function naitea_family_private.set_booking_page_content(text),public.naitea_set_booking_page_content(text) from public,anon,authenticated,service_role;
grant execute on function naitea_family_private.set_booking_page_content(text),public.naitea_set_booking_page_content(text) to authenticated;

create or replace function naitea_family_private.my_settings() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();s naitea_family_private.settings%rowtype;p public.naitea_profiles%rowtype;j jsonb;begin
 perform naitea_access_private.require_member();
 select * into p from public.naitea_profiles where id=uid;
 select * into s from naitea_family_private.settings where professional_id=uid;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into j from (select id,entity_kind,event_kind,state,attempts,created_at from naitea_family_private.mail_jobs where professional_id=uid order by created_at desc limit 20) x;
 return jsonb_build_object('ownerId',uid,'enabled',coalesce(s.enabled,false),'public_name',coalesce(s.public_name,''),'public_email',coalesce(s.public_email,''),'revision',s.revision,
 'contract_version','family-beta-2026-12-03','accepted_at',s.accepted_at,'profile_public',coalesce(p.public_details_enabled,false),
 'cancellation_ready',coalesce(p.profile_details->>'cancellation','')<>'' or coalesce(p.profile_details->>'cancellationURL','')<>'','profile_path',case when p.workshop_catalog_slug is not null then '/professionnelle/'||p.workshop_catalog_slug end,'mail_jobs',j,
 'booking_page_content',coalesce((select content from naitea_family_private.booking_page_settings where professional_id=uid),'both'));
end $$;

create or replace function naitea_family_private.links(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid;pol jsonb;s jsonb;w jsonb;paid boolean;begin
 select id into uid from public.naitea_profiles where workshop_catalog_slug=p_slug and public_details_enabled;
 pol:=naitea_family_private.policy(uid);if pol is null then return null;end if;paid:=coalesce(naitea_family_checkout_private.allowed(uid),false);
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',case when booking_slug is not null then '/'||booking_slug else '/accompagnement/'||booking_link::text end,'test_payment',payment_mode not in('onsite','free'))||case when naitea_live_payments_private.can_sell(uid,'appointment',id) then '{"live_payment":true}'::jsonb else '{}'::jsonb end),'[]') into s
 from public.naitea_services where professional_id=uid and status='active' and booking_link is not null and (payment_mode in('onsite','free') or paid or naitea_live_payments_private.can_sell(uid,'appointment',id));
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'path','/atelier/'||public_slug||'/reserver','test_payment',payment_mode not in('onsite','free'))||case when naitea_live_payments_private.can_sell(uid,'workshop',id) then '{"live_payment":true}'::jsonb else '{}'::jsonb end),'[]') into w
 from public.naitea_workshops where professional_id=uid and status='published' and starts_at>now() and public_slug is not null and (payment_mode in('onsite','free') or paid or naitea_live_payments_private.can_sell(uid,'workshop',id));
 return jsonb_build_object('policy',pol,'services',s,'workshops',w,
 'booking_page_content',coalesce((select content from naitea_family_private.booking_page_settings where professional_id=uid),'both'));
end $$;

notify pgrst,'reload schema';
commit;
