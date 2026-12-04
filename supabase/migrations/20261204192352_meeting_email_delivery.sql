create or replace function naitea_family_private.claim_mail(p_owner uuid default null,p_kind text default null,p_entity uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare job naitea_family_private.mail_jobs%rowtype;claim uuid;current_status text;meeting_url text;confirmation naitea_family_private.mail_jobs%rowtype;begin
 -- Retry only inside 12 minutes: shorter than Brevo's minimum documented deduplication window.
 update naitea_family_private.mail_jobs set state='uncertain',finished_at=now() where state='claimed' and first_attempt_at<now()-interval '12 minutes';
 for job in select * from naitea_family_private.mail_jobs j
  where (p_owner is null or j.professional_id=p_owner) and (p_kind is null or j.entity_kind=p_kind) and (p_entity is null or j.entity_id=p_entity)
  and (j.state='pending' or j.state in ('uncertain','claimed') and j.claimed_at<now()-interval '2 minutes' and j.first_attempt_at>now()-interval '12 minutes')
  and j.attempts<3 and naitea_access_private.owner_allowed(j.professional_id)
  order by j.created_at,j.id for update skip locked limit 10 loop
  if job.entity_kind='appointment' then select status into current_status from public.naitea_appointments where id=job.entity_id and professional_id=job.professional_id and not is_test;
  else select b.status into current_status from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.id=job.entity_id and w.professional_id=job.professional_id and not b.is_test;end if;
  if current_status is distinct from (case when job.event_kind='cancelled' then 'cancelled' else 'confirmed' end) then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
  if job.event_kind='video_ready' and exists(select 1 from public.naitea_appointments where id=job.entity_id and ends_at<=now()) then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
  if job.entity_kind='appointment' and job.event_kind<>'cancelled' then
   select m.url into meeting_url from naitea_private.appointment_meetings m where m.appointment_id=job.entity_id and m.professional_id=job.professional_id and m.state='ready';
   if job.event_kind='video_ready' then
    select * into confirmation from naitea_family_private.mail_jobs where entity_kind='appointment' and entity_id=job.entity_id and event_kind='confirmed';
    if confirmation.state='pending' or confirmation.state in ('claimed','uncertain') and confirmation.first_attempt_at>now()-interval '12 minutes' then continue;end if;
    if meeting_url is null or confirmation.state='accepted' and confirmation.model->>'meeting_url'=meeting_url then update naitea_family_private.mail_jobs set state='skipped',finished_at=now() where id=job.id;continue;end if;
   end if;
   job.model:=job.model||jsonb_build_object('meeting_url',meeting_url);
  end if;
  claim:=gen_random_uuid();update naitea_family_private.mail_jobs set model=job.model,state='claimed',claim_id=claim,claimed_at=now(),first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1 where id=job.id;
  return jsonb_build_object('id',job.id,'claim',claim,'professional_id',job.professional_id,'entity_kind',job.entity_kind,'event_kind',job.event_kind,'email',job.email,'first_name',job.first_name,'reply_to',job.reply_to,'model',job.model);
 end loop;
 return null;
end $$;

create or replace function naitea_family_private.appointment_details(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;begin
 perform naitea_access_private.require_member();
 select jsonb_build_object('visit_address',family_visit_address,'is_test',is_test,'terms',family_booking_terms,'meeting_url',(select m.url from naitea_private.appointment_meetings m where m.appointment_id=a.id and m.professional_id=auth.uid()),'meeting_state',(select m.state from naitea_private.appointment_meetings m where m.appointment_id=a.id and m.professional_id=auth.uid())) into r from public.naitea_appointments a where id=p_id and professional_id=auth.uid();
 return r;
end $$;


notify pgrst,'reload schema';
