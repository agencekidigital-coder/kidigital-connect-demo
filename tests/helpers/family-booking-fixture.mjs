export const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',ID='cccccccc-cccc-4ccc-8ccc-cccccccccccc',RULE='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const origin='https://beta.example.test';
export const env={NAITEA_AUTH_ENABLED:'true',NAITEA_PROFILE_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_FAMILY_PROFILE_ENABLED:'true',NAITEA_FAMILY_BOOKINGS_ENABLED:'true',NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED:'true',NAITEA_FAMILY_TERMS_VERSION:'family-beta-2026-12-03',NAITEA_BOOKINGS_ENABLED:'true',SUPABASE_URL:'https://fixtureproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30),NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'s'.repeat(30),NAITEA_TURNSTILE_SITE_KEY:'1x00000000000000000000AA',NAITEA_TURNSTILE_SECRET_KEY:'fixtureSecret123',NAITEA_BOOKING_BREVO_KEY:'fixtureBrevo123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin};
export const policy={version:'a'.repeat(64),contract_version:env.NAITEA_FAMILY_TERMS_VERSION,controller_name:'Camille Accompagnement',contact_email:'pro@example.test',cancellation:'Annulation 48 heures avant.',cancellation_url:'',notice_path:'/professionnelle/cabinet-a/confidentialite',profile_path:'/professionnelle/cabinet-a',retention_months:12};
export const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10),start=day+'T09:00:00.000Z',end=day+'T10:00:00.000Z';
export const workshop={id:ID,slug:'atelier-parentalite',title:'Atelier parentalité',description:'Un atelier non médical',starts_at:start,capacity:4,price_cents:2500,pricing_unit:'person',status:'published',modality:'venue',timezone_name:'Europe/Paris',category:'Parentalité',venue_name:'Maison des parents',venue_street:'1 rue Fictive',venue_postal_code:'59000',venue_city:'Lille',payment_mode:'onsite'};
export const slot={rule_id:RULE,modality:'home',location_label:'À domicile',location_details:'Lille',starts_at:start,ends_at:end};
export const service={id:ID,title:'Soutien parental',description:'Un accompagnement non médical',price_cents:4500,duration_minutes:60,payment_mode:'onsite',deposit_cents:null,slots:[slot]};
export const fields={first_name:'Parent',last_name:'Exemple',parent_email:'parent@example.test',phone:'06 12 34 56 78',request_key:ID,ack:'yes',privacy_ack:'yes',privacy_version:'family-privacy-2026-12-06',policy_ack:'yes',policy_version:policy.version,'cf-turnstile-response':'synthetic-challenge'};
export function fixture({responses={},configuration=env}={}){
 const calls=[],writes=[];let owner=A;
 const fetchImpl=async(input,options={})=>{
  const u=new URL(input),name=u.pathname.split('/').at(-1),args=options.body&&typeof options.body==='string'&&options.body.startsWith('{')?JSON.parse(options.body):null;calls.push({u,options,args,name});
  if(Object.hasOwn(responses,name)){const value=responses[name];return typeof value==='function'?value({u,options,args}):Response.json(value);}
  if(u.hostname==='challenges.cloudflare.com')return Response.json({success:true,hostname:new URL(configuration.NAITEA_BOOKING_ORIGIN).hostname,action:args?.action||'workshop_booking'});
  if(u.hostname==='api.brevo.com')return Response.json({messageId:'synthetic-message'},{status:201});
  if(u.pathname==='/auth/v1/user')return Response.json({id:owner,email:'pro@example.test'});
  if(name==='naitea_access_state')return Response.json({ownerId:owner,status:'active'});
  if(name==='naitea_calendar_server')return Response.json(null);
  if(name==='naitea_family_booking_context')return Response.json({kind:args.p_kind,offer_id:ID,policy});
  if(name==='naitea_public_workshop_slug')return Response.json(workshop);
  if(name==='naitea_available_workshop_seats')return Response.json(4);
  if(name==='naitea_resolve_appointment_link')return Response.json({link:ID,slug:'accompagnement-parentalite-lille'});
  if(name==='naitea_public_appointment_month')return Response.json([{date:day,modalities:['home']}]);
  if(name==='naitea_public_appointment_service')return Response.json(service);
  if(name==='naitea_book_family_workshop_with_privacy'){writes.push({name,args});return Response.json({code:'CONFIRMED',send:true,id:ID});}
  if(name==='naitea_book_family_appointment_with_privacy'){writes.push({name,args});return Response.json({code:'CONFIRMED',id:ID,title:service.title,starts_at:start,ends_at:end,modality:'home',price_cents:4500,visit_address:args.p_visit_address});}
  if(name==='naitea_claim_family_mail')return Response.json(null);
  if(name==='naitea_record_family_mail')return Response.json(true);
  if(name==='naitea_cleanup_family_mail')return Response.json(0);
  if(name==='naitea_family_booking_notice')return Response.json({controller_name:policy.controller_name,contact_email:policy.contact_email,profile_path:policy.profile_path});
  if(name==='naitea_family_booking_settings')return Response.json({ownerId:owner,enabled:false,public_name:'',public_email:'',revision:null,profile_public:true,cancellation_ready:true,profile_path:'/professionnelle/cabinet-a',mail_jobs:[]});
  if(name==='naitea_save_family_booking_settings'){writes.push({name,args});return Response.json({code:'SAVED',revision:ID});}
  throw Error('Unexpected fixture request '+u.origin+u.pathname);
 };
 return{fetchImpl,calls,writes,setOwner:id=>{owner=id;}};
}
