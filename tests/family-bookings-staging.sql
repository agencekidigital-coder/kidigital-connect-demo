-- Run only against the otherwise empty recipe project, after schema-only fixtures,
-- inside a transaction which is rolled back. No providers or real people involved.
do $$
declare owner uuid:=gen_random_uuid();session uuid:=gen_random_uuid();service uuid:=gen_random_uuid();rule uuid:=gen_random_uuid();workshop uuid:=gen_random_uuid();link uuid;pol jsonb;result jsonb;aid uuid;bid uuid;job jsonb;nextday date:=(now() at time zone 'Europe/Paris')::date+3;slot record;details jsonb;
begin
 insert into auth.users(id,email,email_confirmed_at) values(owner,'recipe-family-pro@example.invalid',now());
 insert into auth.sessions(id,user_id) values(session,owner);
 insert into public.naitea_profiles(id,business_name,full_name,workshop_catalog_slug,public_details_enabled,profile_details) values(owner,'Recette fictive','Recette fictive','recette-familles',true,'{"cancellation":"Annulation 48 heures avant."}');
 insert into naitea_access_private.members(professional_id,status) values(owner,'active');update naitea_access_private.settings set enforced=true;
 insert into public.naitea_services(id,professional_id,title,duration_minutes,price_cents,status,modality,modalities,location) values(service,owner,'Recette non médicale',60,2500,'active','home',array['home'],'À domicile');
 insert into public.naitea_service_availability(id,professional_id,service_id,weekday,start_minute,end_minute,modality,options) values(rule,owner,service,extract(isodow from nextday),540,720,'home','[{"modality":"home","location_label":"À domicile","location_details":"Lille"}]');
 insert into public.naitea_workshops(id,professional_id,title,description,starts_at,capacity,price_cents,status,category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city) values(workshop,owner,'Atelier fictif','Non médical',now()+interval '10 days',1,2500,'published','Parentalité','Europe/Paris',array['Jeunes parents'],'venue','Maison fictive','1 rue Exemple','59000','Lille');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'session_id',session,'role','authenticated','aal','aal1','is_anonymous',false)::text,true);
 result:=public.naitea_save_family_booking_settings('{"enabled":true,"public_name":"Recette fictive","public_email":"recipe@example.invalid"}',null,true);
 if result->>'code'<>'SAVED' then raise exception 'STAGING_SETTINGS_FAILED';end if;
 select booking_link into link from public.naitea_services where id=service;
 pol:=(public.naitea_family_booking_context('appointment',link::text))->'policy';
 if pol is null then raise exception 'STAGING_POLICY_FAILED';end if;
 select * into slot from naitea_private.appointment_slots_for_owner(owner,service,nextday) limit 1;
 result:=public.naitea_book_family_appointment_with_privacy(link,rule,slot.starts_at,'home',gen_random_uuid(),'parent@example.invalid','Parent','Fictif','+33612345678',2500,60,'no','{"street":"1 rue Exemple","postalCode":"59000","city":"Lille","country":"France"}',pol->>'version','family-privacy-2026-12-03');
 if result->>'code'<>'CONFIRMED' then raise exception 'STAGING_APPOINTMENT_FAILED: %',result->>'code';end if;aid:=(result->>'id')::uuid;
 result:=public.naitea_book_family_appointment_with_privacy(link,rule,slot.starts_at,'home',gen_random_uuid(),'parent@example.invalid','Parent','Fictif','+33612345678',2500,60,'no','{"street":"1 rue Exemple","postalCode":"59000","city":"Lille","country":"France"}',pol->>'version','family-privacy-2026-12-03');
 if result->>'code'<>'FULL' then raise exception 'STAGING_SLOT_CONFLICT_FAILED';end if;
 details:='{"first_name":"Parent","last_name":"Fictif","phone":"+33612345678","coparent":false,"child":false,"newsletter":false}';
 result:=public.naitea_book_family_workshop_with_privacy(workshop,'parent@example.invalid',1,gen_random_uuid(),repeat('a',64),details,pol->>'version',2500,'family-privacy-2026-12-03');
 if result->>'code'<>'CONFIRMED' then raise exception 'STAGING_WORKSHOP_FAILED: %',result->>'code';end if;bid:=(result->>'id')::uuid;
 result:=public.naitea_book_family_workshop_with_privacy(workshop,'other@example.invalid',1,gen_random_uuid(),repeat('b',64),details,pol->>'version',2500,'family-privacy-2026-12-03');
 if result->>'code'<>'FULL' then raise exception 'STAGING_CAPACITY_FAILED';end if;
 if (select count(*) from public.naitea_families where professional_id=owner)<>1 then raise exception 'STAGING_CRM_DUPLICATE';end if;
 if (select is_test from public.naitea_appointments where id=aid) or (select is_test from public.naitea_bookings where id=bid) then raise exception 'STAGING_REAL_MARKER_FAILED';end if;
 perform public.naitea_cancel_manual_appointment(aid);job:=public.naitea_claim_family_mail(owner,'appointment',aid);
 if job->>'event_kind'<>'cancelled' then raise exception 'STAGING_MAIL_ORDER_FAILED';end if;
 if not public.naitea_record_family_mail((job->>'id')::uuid,(job->>'claim')::uuid,'accepted') then raise exception 'STAGING_MAIL_ACK_FAILED';end if;
 if public.naitea_claim_family_mail(owner,'appointment',aid) is not null then raise exception 'STAGING_MAIL_DUPLICATE';end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='naitea_family_private' and has_function_privilege('anon',p.oid,'execute')) then raise exception 'STAGING_ANON_ACCESS';end if;
end $$;
