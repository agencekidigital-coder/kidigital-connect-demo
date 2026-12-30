import {createRequire} from 'node:module';
import {randomUUID,createHmac} from 'node:crypto';
import {createPublicAppointmentHandler} from '../../server/public-appointments.mjs';
import {createBookingHandler} from '../../server/bookings.mjs';
import {createFamilyCheckoutReturnHandler,createFamilyCheckoutOwnerHandler} from '../../server/family-checkout.mjs';
import {createFamilyPaymentTestWebhook} from '../../server/family-payment-test.mjs';
import {env as baseEnv} from './family-booking-fixture.mjs';
const require=createRequire(import.meta.url),{setup}=require('./privacy-database.cjs');
export const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const SERVICE='cccccccc-cccc-4ccc-8ccc-000000000001',LINK='cccccccc-cccc-4ccc-8ccc-000000000002',RULE='cccccccc-cccc-4ccc-8ccc-000000000003',WORKSHOP='cccccccc-cccc-4ccc-8ccc-000000000004';
export const ORIGIN='https://family-checkout.example.test';
const sid=id=>id.slice(0,8)+'-2222-4222-8222-'+id.slice(-12);
export async function fixture({database=null,email:testEmail='pro@example.test',postgrestTransactions=false}={}){
 const db=database||await setup(),q=async(sql,args=[])=>(await db.query(sql,args)).rows,value=async(sql,args=[])=>(await q(sql,args))[0]?.r;
 const env={...baseEnv,NAITEA_BOOKING_ORIGIN:ORIGIN,NAITEA_FAMILY_STRIPE_TEST_ENABLED:'true',NAITEA_FAMILY_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'rk_test_'+'s'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'s'.repeat(32)};
 const calls=[],emails=[],sessions=new Map(),refunds=new Map(),idempotency=new Map(),accounts=new Map([['acct_FamilyA',true],['acct_FamilyB',true]]);
 const state={uncertainCreate:false,rejectCreate:false,failBindOnce:false,payDuringExpire:false,mailUncertain:false,refundPending:false,lookupIncomplete:false};
 for(const [id,email,slug,account]of [[A,testEmail,'cabinet-a','acct_FamilyA'],[B,'other@example.test','cabinet-b','acct_FamilyB']]){
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email]);await q('insert into auth.sessions(id,user_id) values($1,$2)',[sid(id),id]);
  await q("insert into public.naitea_profiles(id,business_name,workshop_catalog_slug,public_details_enabled,profile_details) values($1,'Activité de test',$2,true,$3)",[id,slug,{cancellation:'Annulation possible 48 heures avant.'}]);
  await q("insert into naitea_access_private.members(professional_id,status) values($1,'active')",[id]);await q('insert into naitea_payment_test_private.testers(professional_id) values($1)',[id]);
  await q('insert into public.naitea_stripe_test_accounts(professional_id,stripe_account_id) values($1,$2)',[id,account]);
  await q("insert into naitea_family_private.settings(professional_id,enabled,public_name,public_email,contract_version,accepted_at) values($1,true,'Activité de test',$2,'family-beta-2026-12-03',now())",[id,email]);
 }
 await db.exec('update naitea_payment_test_private.settings set enabled=true;update naitea_family_checkout_private.settings set enabled=true;update naitea_access_private.settings set enforced=true');
 await q("insert into public.naitea_services(id,professional_id,title,description,duration_minutes,buffer_minutes,price_cents,status,modality,modalities,location,booking_link,payment_mode,deposit_cents) values($1,$2,'Soutien parental','Accompagnement public de test',60,0,9000,'active','practice',array['practice'],'Cabinet de test',$3,'deposit',2700)",[SERVICE,A,LINK]);
 const day=await value("select ((now() at time zone 'Europe/Paris')::date+3)::text r"),weekday=await value('select extract(isodow from $1::date)::integer r',[day]);
 await q("insert into public.naitea_service_availability(id,professional_id,service_id,weekday,start_minute,end_minute,modality,options) values($1,$2,$3,$4,540,1020,'practice',$5)",[RULE,A,SERVICE,weekday,[{modality:'practice',location_label:'Cabinet de test',location_details:'Lille'}]]);
 await q("insert into public.naitea_workshops(id,professional_id,title,description,starts_at,capacity,price_cents,payment_mode,deposit_cents,status,public_slug,category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city) values($1,$2,'Atelier parental','Atelier public de test',now()+interval '10 days',2,5000,'deposit',1500,'published','atelier-test','Parentalité','Europe/Paris',array['Jeunes parents'],'venue','Maison de test','1 rue Exemple','59000','Lille')",[WORKSHOP,A]);
 const workshopSlug=await value('select public_slug r from public.naitea_workshops where id=$1',[WORKSHOP]),originalPolicy=await value('select naitea_family_private.policy($1) r',[A]);
 const slot=(await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,SERVICE,day]))[0];if(!slot)throw Error('No synthetic slot');
 const definitions={
  naitea_access_state:[],naitea_family_booking_settings:[],naitea_set_booking_page_content:['p_content'],
  naitea_live_checkout:['p_action','p_input'],
  naitea_live_checkout_check:['p_order','p_outcome'],
  naitea_live_connection_diagnostic:['p_owner','p_input'],
  naitea_live_payment_event:['p_account','p_order','p_session','p_intent','p_update'],
  naitea_stripe_environment_check:['p_request','p_verdict'],
  naitea_stripe_delivery_check:['p_action','p_input'],
  naitea_my_payment_notifications:['p_live','p_bookings','p_gifts'],
  naitea_my_family_notifications:['p_live','p_payments','p_bookings','p_gifts','p_workshop_trials'],
  naitea_live_gift_workspace:[],
  naitea_live_payment_workspace:[],naitea_live_payment_configure:['p_version','p_input'],naitea_live_connection_event:['p_account','p_input'],naitea_live_connection_worker:['p_action','p_owner','p_input'],naitea_family_booking_context:['p_kind','p_link'],naitea_family_booking_links:['p_slug'],naitea_family_checkout_context:['p_kind','p_link'],naitea_prepare_family_checkout:['p_kind','p_input'],naitea_family_checkout_worker:['p_action','p_owner','p_id','p_input'],naitea_family_checkout_lookup:['p_hash'],naitea_family_checkout_workspace:[],naitea_family_checkout_billing:['p_enabled','p_version','p_profile_version'],naitea_family_checkout_document:['p_id','p_event','p_pdf','p_sha'],
  naitea_payment_test_workspace:['p_action','p_input'],naitea_payment_test_worker:['p_action','p_owner','p_id','p_input'],
  naitea_gift_checkout_context:['p_slug'],naitea_prepare_gift_checkout:['p_input'],naitea_gift_checkout_worker:['p_action','p_owner','p_id','p_input'],naitea_gift_checkout_lookup:['p_hash'],naitea_gift_checkout_workspace:[],naitea_gift_redemption_context:['p_code','p_link'],naitea_cancel_gift_appointment:['p_id'],naitea_gift_checkout_billing:['p_enabled','p_mode','p_known'],naitea_gift_checkout_document:['p_id','p_event','p_pdf','p_sha'],
  naitea_resolve_appointment_link:['p_path'],naitea_public_appointment_service:['p_link','p_day'],naitea_public_appointment_month:['p_link','p_month'],naitea_public_workshop_slug:['p_slug'],naitea_available_workshop_seats:['p_id'],
  naitea_book_family_appointment_with_privacy:['p_link','p_rule','p_start','p_modality','p_request','p_email','p_first','p_last','p_phone','p_price','p_duration','p_coparent','p_visit_address','p_policy_version','p_privacy_version'],
  naitea_book_family_workshop_with_privacy:['p_workshop_id','p_parent_email','p_seats','p_request_key','p_hash','p_details','p_policy_version','p_price','p_privacy_version'],naitea_claim_family_mail:['p_owner','p_kind','p_entity'],naitea_record_family_mail:['p_id','p_claim','p_state']
 };
 const fetchImpl=async(input,options={})=>{
  const u=new URL(input),headers=new Headers(options.headers),name=u.pathname.split('/').at(-1);calls.push({path:u.pathname,method:options.method||'GET'});
  if(u.origin===env.SUPABASE_URL){
   const owner=headers.get('authorization')==='Bearer a.a.a'?A:headers.get('authorization')==='Bearer b.b.b'?B:null;
   if(u.pathname==='/auth/v1/user')return Response.json(owner?{id:owner,email:owner===A?testEmail:'other@example.test',email_confirmed_at:new Date().toISOString()}:{error:'invalid'},{status:owner?200:401});
   const args=JSON.parse(options.body||'{}');
   if(name==='naitea_family_checkout_document'&&args.p_pdf&&state.invoiceArchiveFailure){state.invoiceArchiveFailure=false;return Response.json({message:'Synthetic archive failure'},{status:503});}
   if(name==='naitea_family_checkout_worker'&&args.p_action==='bind'&&state.failBindOnce){state.failBindOnce=false;return Response.json({message:'Synthetic storage failure'},{status:503});}
   const keys=definitions[name];if(!keys)throw Error('Unexpected SQL RPC '+name);
   try{
    const volatility=postgrestTransactions?await value("select p.provolatile r from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1 and p.pronargs=$2",[name,keys.length]):'v';
    if(!volatility)throw Error('Missing RPC declaration');
    const result=await db.transaction(async tx=>{
     if(volatility!=='v')await tx.exec('set transaction read only');
     const server=headers.get('apikey')===env.NAITEA_BOOKING_SUPABASE_SECRET,anonymous=headers.get('apikey')===env.SUPABASE_PUBLISHABLE_KEY;
     if(!owner&&!server&&!anonymous)throw Error('Wrong provider credential');
     await tx.query("select set_config('request.jwt.claims',$1,true)",[owner?JSON.stringify({sub:owner,session_id:sid(owner),role:'authenticated',aal:'aal1',is_anonymous:false}):JSON.stringify({role:server?'service_role':'anon'})]);
     await tx.exec(owner?'set local role authenticated':server?'set local role service_role':'set local role anon');
     return(await tx.query('select public.'+name+'('+keys.map((_,i)=>'$'+(i+1)).join(',')+') r',keys.map(k=>args[k]??null))).rows[0].r;
    });return Response.json(result);
   }catch(error){calls.push({sqlError:name,code:error.code,message:error.message,where:error.where});return Response.json({code:error.code||null,message:error.message},{status:error.code==='42501'?403:400});}
  }
  if(u.hostname==='challenges.cloudflare.com')return Response.json({success:true,hostname:new URL(ORIGIN).hostname,action:({'appointment-challenge':'appointment_booking','gift-challenge':'gift_checkout'})[new URLSearchParams(options.body).get('response')]||'workshop_booking'});
  if(u.origin==='https://api.brevo.com'){
   const body=JSON.parse(options.body);if(body.to?.length!==1||body.to[0].email!==testEmail||!body.headers?.idempotencyKey||headers.get('accept')!=='application/json')throw Error('Unsafe test email');emails.push(body);if(state.mailUncertain)throw Error('Synthetic mail uncertainty');return Response.json({messageId:'synthetic-mail'},{status:201});
  }
  if(u.origin!=='https://api.stripe.com')throw Error('External call forbidden: '+u.origin);
  if(headers.get('authorization')!=='Bearer '+env.NAITEA_STRIPE_TEST_SECRET_KEY)throw Error('Wrong Stripe credential');
  const account=headers.get('stripe-account'),key=headers.get('idempotency-key'),params=options.body instanceof URLSearchParams?options.body:null;
  if(key&&idempotency.has(key))return Response.json(idempotency.get(key));
  let result;
  if(u.pathname.startsWith('/v2/core/accounts/')){const id=u.pathname.split('/').at(-1);return Response.json({id,livemode:false,dashboard:'full',defaults:{responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},configuration:{merchant:{capabilities:{card_payments:{status:accounts.get(id)?'active':'pending'}}}}});}
  if(u.pathname==='/v1/checkout/sessions'&&options.method==='POST'){
   if(state.rejectCreate){state.rejectCreate=false;return Response.json({error:{type:'invalid_request_error',message:'Synthetic Stripe rejection'}},{status:400});}
   if(account!=='acct_FamilyA'||params.get('customer_email')!==testEmail||params.has('payment_method_types[0]')||params.has('application_fee_amount'))throw Error('Unsafe direct checkout');
   const id='cs_test_Family'+(sessions.size+1);result={id,livemode:false,mode:'payment',currency:'eur',amount_total:Number(params.get('line_items[0][price_data][unit_amount]'))*Number(params.get('line_items[0][quantity]')),client_reference_id:params.get('client_reference_id'),metadata:{naitea_kind:params.get('metadata[naitea_kind]'),naitea_family_checkout_id:params.get('metadata[naitea_family_checkout_id]'),naitea_gift_purchase_id:params.get('metadata[naitea_gift_purchase_id]')},status:'open',payment_status:'unpaid',payment_intent:null,url:'https://checkout.stripe.com/c/pay/'+id,_account:account,_back:params.get('success_url'),_cancel:params.get('cancel_url')};sessions.set(id,result);if(key)idempotency.set(key,result);
   if(state.uncertainCreate){state.uncertainCreate=false;throw Error('Synthetic lost Stripe response');}
  }else if(u.pathname==='/v1/checkout/sessions')return Response.json({data:[...sessions.values()].filter(s=>s._account===account),has_more:state.lookupIncomplete});
  else if(u.pathname.startsWith('/v1/checkout/sessions/')){
   const parts=u.pathname.split('/'),s=sessions.get(parts[4]);if(!s||s._account!==account)throw Error('Foreign session');
   if(parts[5]==='expire'){if(state.payDuringExpire){s.status='complete';s.payment_status='paid';s.payment_intent='pi_Concurrent';state.payDuringExpire=false;}else{s.status='expired';s.payment_status='unpaid';}}
   return Response.json(s);
  }else if(u.pathname==='/v1/refunds'&&options.method==='POST'){
   const s=[...sessions.values()].find(s=>s._account===account&&s.payment_intent===params.get('payment_intent')&&s.payment_status==='paid');if(!s)throw Error('Foreign refund');
   result={id:'re_Family'+(refunds.size+1),amount:Number(params.get('amount')),currency:'eur',payment_intent:s.payment_intent,status:state.refundPending?'pending':'succeeded',metadata:{naitea_kind:params.get('metadata[naitea_kind]'),naitea_family_checkout_id:params.get('metadata[naitea_family_checkout_id]'),naitea_gift_purchase_id:params.get('metadata[naitea_gift_purchase_id]')}};refunds.set(result.id,result);
  }else if(u.pathname.startsWith('/v1/refunds/'))return Response.json(refunds.get(u.pathname.split('/').at(-1)));
  else throw Error('Unexpected Stripe call '+u.pathname);
  if(key)idempotency.set(key,result);return Response.json(result);
 };
 const appointment=createPublicAppointmentHandler({fetchImpl}),workshop=createBookingHandler({fetchImpl}),tracking=createFamilyCheckoutReturnHandler({fetchImpl}),ownerHandler=createFamilyCheckoutOwnerHandler({fetchImpl}),webhook=createFamilyPaymentTestWebhook({fetchImpl});
 async function event(object,type='checkout.session.completed',account=object._account||'acct_FamilyA'){
  const raw=JSON.stringify({id:'evt_'+randomUUID().replace(/-/g,''),type,livemode:false,account,data:{object}}),time=Math.floor(Date.now()/1000),signature=createHmac('sha256',env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
  return webhook(new Request(ORIGIN+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+signature},body:raw}),env);
 }
 async function fields(kind,overrides={}){
  const policy=(await value('select naitea_family_private.policy($1) r',[A]))||originalPolicy;
  const shared={first_name:'Parent',last_name:'Exemple',parent_email:testEmail,phone:'06 12 34 56 78',request_key:randomUUID(),ack:'yes',privacy_ack:'yes',privacy_version:'family-privacy-2026-12-06',policy_ack:'yes',policy_version:policy.version,payment_test_ack:'yes',payment_method:'online',mode:'booking'};
  return new URLSearchParams({...shared,...(kind==='appointment'?{slot:slot.rule_id+'|'+slot.modality+'|'+new Date(slot.starts_at).toISOString(),price:'9000',duration:'60',payment_quote:'deposit:2700',coparent:'unsure','cf-turnstile-response':'appointment-challenge'}:{seats:'1',price:'5000',payment_quote:'deposit:1500','cf-turnstile-response':'workshop-challenge'}),...overrides});
 }
 async function submit(kind,overrides={}){const body=await fields(kind,overrides),path=kind==='appointment'?'/accompagnement/'+LINK:'/atelier/'+workshopSlug+'/reserver',request=new Request(ORIGIN+path,{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/x-www-form-urlencoded'},body});return kind==='appointment'?appointment(request,env,LINK):workshop(request,env,workshopSlug);}
 return{db,env,q,value,day,slot,workshopSlug,calls,emails,sessions,refunds,state,accounts,fetchImpl,appointment,workshop,tracking,ownerHandler,webhook,event,fields,submit};
}
