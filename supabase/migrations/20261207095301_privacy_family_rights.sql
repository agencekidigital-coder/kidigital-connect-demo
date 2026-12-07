-- Service-only gateway. Family identity is demonstrated by a single-use email
-- link, then a short session bound to ONE request/tenant, never a browser owner ID.
create or replace function naitea_privacy_private.family_gateway(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r naitea_privacy_private.requests;f public.naitea_families;owner uuid;mail text;v_kind text;key uuid;v_hash text;controller text;d naitea_privacy_private.documents;outcome jsonb;begin
 perform naitea_privacy_private.require_enabled();
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
 if p_action='start' then
  mail:=lower(btrim(p_data->>'email'));v_kind:=p_data->>'kind';key:=(p_data->>'requestKey')::uuid;v_hash:=p_data->>'hash';
  if key is null or coalesce(v_hash,'') !~ '^[a-f0-9]{64}$' or mail is null or length(mail)>254 or mail !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$' or mail ~ '[[:cntrl:]]' or coalesce(v_kind,'') not in ('access','rectification','portability','erasure','restriction','objection','marketing') or coalesce(p_data->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_data->>'slug')>260 then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  select p.id,coalesce(nullif(p.business_name,''),'Votre professionnelle') into owner,controller from public.naitea_profiles p where p.workshop_catalog_slug=p_data->>'slug' or p.public_profile_path='/professionnelle/'||(p_data->>'slug') or exists(select 1 from naitea_private.professional_routes a where a.professional_id=p.id and a.route=p_data->>'slug') limit 1;
  if owner is null then return jsonb_build_object('code','RECEIVED','send',false);end if;
  perform 1 from public.naitea_profiles where id=owner for update;
  select * into r from naitea_privacy_private.requests where controller_id=owner and contact_email=mail and request_key=key;
  if found then return jsonb_build_object('code','RECEIVED','send',false);end if;
  if(select count(*) from naitea_privacy_private.requests where controller_id=owner and contact_email=mail and received_at>now()-interval '1 hour')>=3 then return jsonb_build_object('code','RECEIVED','send',false);end if;
  select * into f from public.naitea_families x where x.professional_id=owner and x.email=mail;
  insert into naitea_privacy_private.requests(controller_id,family_id,contact_email,kind,due_at,verification_hash,verification_expires_at,request_key)
  values(owner,f.id,mail,v_kind,naitea_privacy_private.deadline(now()),v_hash,now()+interval '2 days',key) returning * into r;
  perform naitea_privacy_private.record_event('family.link_requested',owner,r.id);
  return jsonb_build_object('code','RECEIVED','send',true,'id',r.id,'recipient',mail,'controllerName',controller);
 end if;
 if p_action='verify' then
  select * into r from naitea_privacy_private.requests where id=(p_data->>'id')::uuid for update;
  if not found or r.controller_id is null or r.verification_hash is null or r.verification_hash is distinct from p_data->>'hash' or r.verification_consumed_at is not null or r.verification_expires_at is null or r.verification_expires_at<=now() or coalesce(p_data->>'sessionHash','') !~ '^[a-f0-9]{64}$' then raise exception 'PRIVACY_LINK_INVALID' using errcode='42501';end if;
  update naitea_privacy_private.requests set verification_hash=null,verification_consumed_at=now(),verified_at=now(),state='open',session_hash=p_data->>'sessionHash',session_expires_at=now()+interval '15 minutes',version=gen_random_uuid() where id=r.id returning * into r;
  insert into naitea_privacy_private.jobs(request_id,kind) values(r.id,'request_opened') on conflict do nothing;
  perform naitea_privacy_private.record_event('family.identity_verified',r.controller_id,r.id);
 else
  select * into r from naitea_privacy_private.requests where id=(p_data->>'id')::uuid for update;
  if not found or r.controller_id is null or r.verified_at is null or r.session_hash is null or r.session_hash is distinct from p_data->>'sessionHash' or r.session_expires_at is null or r.session_expires_at<=now() or coalesce(p_data->>'sessionHash','') !~ '^[a-f0-9]{64}$' then raise exception 'PRIVACY_SESSION_INVALID' using errcode='42501';end if;
 end if;
 select coalesce(nullif(p.business_name,''),'Votre professionnelle') into controller from public.naitea_profiles p where p.id=r.controller_id;
 select * into f from public.naitea_families x where x.id=r.family_id and x.professional_id=r.controller_id and x.email=r.contact_email for update;
 if p_action in ('verify','read') then
  return naitea_privacy_private.case_view(r,false)||jsonb_build_object('controllerName',controller,'decisionNote',r.decision_note,'responseReference',r.response_reference,'recordAvailable',f.id is not null,'sessionExpiresAt',r.session_expires_at,'marketingAllowed',exists(select 1 from naitea_privacy_private.consents c where c.professional_id=r.controller_id and c.family_id=f.id and c.withdrawn_at is null),'marketingNotice',(select jsonb_build_object('id',id,'version',version,'hash',content_hash,'body',body) from naitea_privacy_private.documents where kind='marketing' and published_at is not null order by published_at desc limit 1));
 elsif p_action='export' then
  if f.id is null then return jsonb_build_object('code','NO_MATCHING_RECORD','requestId',r.id);end if;
  if (select count(*) from public.naitea_appointments a where a.family_id=f.id and a.professional_id=r.controller_id)>2000 or (select count(*) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=r.controller_id)>2000 then raise exception 'PRIVACY_EXPORT_LARGE' using errcode='54000';end if;
  perform naitea_privacy_private.record_event('family.export_downloaded',r.controller_id,r.id);
  select jsonb_build_object('format','naitea-family-rights','version',1,'exportedAt',now(),'requestId',r.id,
   'contact',jsonb_build_object('firstName',f.first_name,'lastName',f.last_name,'email',f.email,'phone',f.phone),
   'appointments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.service_title,'startsAt',a.starts_at,'endsAt',a.ends_at,'status',a.status,'modality',a.modality,'priceCents',a.price_cents,'paymentStatus',a.payment_status)) from public.naitea_appointments a where a.family_id=f.id and a.professional_id=r.controller_id),'[]'),
   'workshops',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',w.title,'startsAt',w.starts_at,'seats',b.seats,'status',b.status,'priceCents',w.price_cents,'paymentStatus',b.payment_status)) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where b.family_id=f.id and w.professional_id=r.controller_id),'[]'),
   'preferences',coalesce((select jsonb_agg(jsonb_build_object('purpose',c.purpose,'grantedAt',c.granted_at,'withdrawnAt',c.withdrawn_at,'documentId',c.document_id,'hash',c.content_hash)) from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=r.controller_id),'[]'),
   'scope','Données de contact et réservations liées à votre adresse vérifiée. Les données concernant les autres participants et les éventuelles notes historiques nécessitent un examen des droits des tiers par la professionnelle. Ce téléchargement ne clôture pas automatiquement votre demande.') into outcome;
  return outcome;
 elsif p_action='consent' then
  if jsonb_typeof(p_data->'granted') is distinct from 'boolean' then raise exception 'PRIVACY_INVALID' using errcode='22023';end if;
  if f.id is null then return jsonb_build_object('code','NO_MATCHING_RECORD','requestId',r.id);end if;
  if(p_data->>'granted')::boolean then
   if exists(select 1 from naitea_privacy_private.restrictions z where z.family_id=f.id and z.professional_id=r.controller_id and z.released_at is null) then raise exception 'PRIVACY_RESTRICTED' using errcode='42501';end if;
   select * into d from naitea_privacy_private.documents where id=(p_data->>'documentId')::uuid and content_hash=p_data->>'hash' and kind='marketing' and published_at is not null;
   if not found or exists(select 1 from naitea_privacy_private.documents n where n.kind='marketing' and n.published_at>d.published_at) then raise exception 'PRIVACY_DOCUMENT_CHANGED' using errcode='22023';end if;
   insert into naitea_privacy_private.consents(professional_id,family_id,purpose,document_id,content_hash,proof_request_id) values(r.controller_id,f.id,'professional_newsletter',d.id,d.content_hash,r.id) on conflict do nothing;
   perform naitea_privacy_private.record_event('consent.granted',r.controller_id,r.id);
  else
   update naitea_privacy_private.consents set withdrawn_at=now() where professional_id=r.controller_id and family_id=f.id and withdrawn_at is null;
   update public.naitea_families set newsletter_opt_out=true where id=f.id and professional_id=r.controller_id;
   perform naitea_privacy_private.record_event('consent.withdrawn',r.controller_id,r.id);
  end if;
  return jsonb_build_object('code','PREFERENCE_SAVED','granted',(p_data->>'granted')::boolean);
 elsif p_action='withdraw_request' then
  if r.state in ('completed','refused','withdrawn') then return jsonb_build_object('code','ALREADY_CLOSED');end if;
  update naitea_privacy_private.requests set state='withdrawn',resolved_at=now(),session_hash=null,session_expires_at=null,version=gen_random_uuid() where id=r.id;
  perform naitea_privacy_private.record_event('family.request_withdrawn',r.controller_id,r.id);return jsonb_build_object('code','WITHDRAWN');
 end if;
 raise exception 'PRIVACY_INVALID' using errcode='22023';end$$;

create or replace function naitea_privacy_private.marketing_audience() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);result jsonb;begin
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'email',f.email,'firstName',f.first_name,'proofId',c.id)),'[]') into result from naitea_privacy_private.consents c join public.naitea_families f on f.id=c.family_id and f.professional_id=c.professional_id join naitea_privacy_private.documents d on d.id=c.document_id where c.professional_id=uid and c.withdrawn_at is null and d.published_at is not null and not exists(select 1 from naitea_privacy_private.restrictions z where z.family_id=f.id and z.professional_id=uid and z.released_at is null);
 perform naitea_privacy_private.record_event('marketing.audience_read',uid,null,uid);return jsonb_build_object('ownerId',uid,'contacts',result,'legacyDeclarationsAccepted',false);
end$$;

create or replace function naitea_privacy_private.export_tenant() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=naitea_privacy_private.actor(true);result jsonb;begin
 if (select count(*) from public.naitea_families where professional_id=uid)>2000 or (select count(*) from public.naitea_appointments where professional_id=uid)>5000 or (select count(*) from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=uid)>5000 then raise exception 'PRIVACY_EXPORT_LARGE' using errcode='54000';end if;
 perform naitea_privacy_private.record_event('tenant.export_downloaded',uid,null,uid);
 select jsonb_build_object('format','naitea-controller-portability','version',1,'ownerId',uid,'exportedAt',now(),
 'families',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'firstName',f.first_name,'lastName',f.last_name,'email',f.email,'phone',f.phone,'coparent',f.coparent,'children',case when naitea_privacy_private.safe_children(f.children) then f.children else null end,'notes',case when naitea_privacy_private.safe_notes(f.notes) then f.notes else null end,'legacyReviewRequired',not naitea_privacy_private.safe_children(f.children) or not naitea_privacy_private.safe_notes(f.notes),'createdAt',f.created_at,'legacyMarketingOptOutDeclared',f.newsletter_opt_out,'marketingConsentVerified',exists(select 1 from naitea_privacy_private.consents c where c.family_id=f.id and c.professional_id=uid and c.withdrawn_at is null))) from public.naitea_families f where f.professional_id=uid),'[]'),
 'appointments',coalesce((select jsonb_agg(to_jsonb(a)-'request_id'-'rule_id'-'professional_id') from public.naitea_appointments a where a.professional_id=uid),'[]'),
 'workshopBookings',coalesce((select jsonb_agg(to_jsonb(b)-'confirmation_hash'-'request_key') from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=uid),'[]'),
 'waitlist',coalesce((select jsonb_agg(to_jsonb(b)-'request_key') from public.naitea_workshop_waitlist b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=uid),'[]'),
 'billingAddresses',coalesce((select jsonb_agg(jsonb_build_object('familyId',b.family_id,'details',b.details)) from public.naitea_family_billing_addresses b where b.professional_id=uid),'[]'),
 'invoices',coalesce((select jsonb_agg(to_jsonb(i)-'request_id'-'request_payload'-'created_by'-'professional_id') from public.naitea_test_invoices i where i.professional_id=uid),'[]'),
 'consents',coalesce((select jsonb_agg(to_jsonb(c)-'professional_id') from naitea_privacy_private.consents c where c.professional_id=uid),'[]'),
 'bookingAcceptances',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id') from naitea_privacy_private.booking_acceptances a where a.professional_id=uid),'[]'),
 'accountAcceptances',coalesce((select jsonb_agg(to_jsonb(a)-'user_id') from naitea_privacy_private.acceptances a where a.user_id=uid),'[]'),
 'privacyRequests',coalesce((select jsonb_agg(naitea_privacy_private.case_view(r,true)) from naitea_privacy_private.requests r where r.controller_id=uid and r.verified_at is not null),'[]'),
 'restrictions',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id') from naitea_privacy_private.restrictions a where a.professional_id=uid),'[]'),
 'legalHolds',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id'-'created_by') from naitea_privacy_private.holds a where a.professional_id=uid),'[]'),
 'contactProvenance',coalesce((select jsonb_agg(to_jsonb(a)-'professional_id'-'declaration_by') from naitea_privacy_private.contact_provenance a where a.professional_id=uid),'[]'),
 'note','Export confidentiel réservé au responsable du traitement. Les sauvegardes fournisseur, pièces externes et données Stripe/Google sont à traiter séparément. La configuration et les photos se restituent par leurs exports dédiés.') into result;
 return result;
end$$;

create or replace function public.naitea_privacy_family_gateway(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.family_gateway(p_action,p_data)$$;
create or replace function public.naitea_privacy_marketing_audience() returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.marketing_audience()$$;
create or replace function public.naitea_privacy_export() returns jsonb language sql security invoker set search_path='' as $$select naitea_privacy_private.export_tenant()$$;
revoke all on function naitea_privacy_private.family_gateway(text,jsonb),naitea_privacy_private.marketing_audience(),naitea_privacy_private.export_tenant() from public,anon,authenticated,service_role;
revoke all on function public.naitea_privacy_family_gateway(text,jsonb),public.naitea_privacy_marketing_audience(),public.naitea_privacy_export() from public,anon,authenticated,service_role;
grant execute on function naitea_privacy_private.family_gateway(text,jsonb),public.naitea_privacy_family_gateway(text,jsonb) to service_role;
grant execute on function naitea_privacy_private.marketing_audience(),naitea_privacy_private.export_tenant(),public.naitea_privacy_marketing_audience(),public.naitea_privacy_export() to authenticated;
