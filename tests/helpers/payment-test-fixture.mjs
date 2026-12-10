import {createRequire} from 'node:module';import {createHmac,randomUUID} from 'node:crypto';
import {createFamilyPaymentTestHandler,createFamilyPaymentTestWebhook} from '../../server/family-payment-test.mjs';
const require=createRequire(import.meta.url),{setup}=require('./privacy-database.cjs');
export const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',SERVICE='cccccccc-cccc-4ccc-8ccc-000000000021';
export const BASE='https://payment-test.example.test';
export async function fixture(){
 const db=await setup(),sid=id=>id.slice(0,8)+'-2222-4222-8222-'+id.slice(-12),accounts=new Map(),sessions=new Map(),idempotency=new Map(),refunds=new Map(),mail=[],calls=[];
 const env={NAITEA_AUTH_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_FAMILY_STRIPE_TEST_ENABLED:'true',NAITEA_FAMILY_BOOKINGS_ENABLED:'true',SUPABASE_URL:'https://synthetic-payments.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30),NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'s'.repeat(30),NAITEA_BOOKING_ORIGIN:BASE,NAITEA_STRIPE_TEST_SECRET_KEY:'rk_test_'+'s'.repeat(30),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'s'.repeat(30),NAITEA_BOOKING_BREVO_KEY:'synthetic-mail-provider',NAITEA_BOOKING_SENDER:'contact@naitea.fr'};
 for(const id of [A,B]){await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id===A?'pro@example.test':'other@example.test']);await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid(id),id]);await db.query("insert into public.naitea_profiles(id,business_name) values($1,'Professionnelle fictive')",[id]);await db.query("insert into naitea_access_private.members(professional_id,status) values($1,'active')",[id]);await db.query('insert into naitea_payment_test_private.testers(professional_id) values($1)',[id]);}
 await db.query("insert into public.naitea_services(id,professional_id,title,description,duration_minutes,price_cents,status,modality,location) values($1,$2,'Accompagnement de test','Description publique',60,9000,'draft','video','Visio')",[SERVICE,A]);await db.exec('update naitea_payment_test_private.settings set enabled=true');
 const state={failBindOnce:false,holdRead:null,mailUncertain:false,refundPending:false,denyAccountCreateOnce:false};
 const value=async(tx,sql,args)=>(await tx.query(sql,args)).rows[0].r;
 const accountObject=(id)=>({id,livemode:false,dashboard:'full',defaults:{responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},configuration:{merchant:{capabilities:{card_payments:{status:accounts.get(id).active?'active':'pending'}}}}});
 const fetchImpl=async(url,o={})=>{
  const u=new URL(url);calls.push({path:u.pathname,method:o.method||'GET'});
  if(u.origin===env.SUPABASE_URL){const bearer=o.headers.Authorization,owner=bearer==='Bearer a.a.a'?A:bearer==='Bearer b.b.b'?B:null;
   if(u.pathname==='/auth/v1/user')return Response.json(owner?{id:owner,email:owner===A?'pro@example.test':'other@example.test'}:{error:'invalid'},{status:owner?200:401});
   const args=JSON.parse(o.body),worker=u.pathname.endsWith('naitea_payment_test_worker'),diagnostic=u.pathname.endsWith('naitea_payment_test_connection_diagnostic'),mailResult=u.pathname.endsWith('naitea_payment_test_mail_result'),refundMail=u.pathname.endsWith('naitea_payment_test_refund_mail');if(worker&&args.p_action==='bind'&&state.failBindOnce){state.failBindOnce=false;return Response.json({message:'Provider unavailable'},{status:503});}
   if(!worker&&args.p_action==='read'&&state.holdRead){const hold=state.holdRead;state.holdRead=null;await hold;}
   try{const result=await db.transaction(async tx=>{if(worker||diagnostic||mailResult||refundMail){if(o.headers.apikey!==env.NAITEA_BOOKING_SUPABASE_SECRET)throw Error('wrong server credential');await tx.exec('set local role service_role');if(refundMail)return value(tx,'select public.naitea_payment_test_refund_mail($1,$2,$3,$4) r',[args.p_action,args.p_owner,args.p_id,args.p_input]);if(diagnostic)return value(tx,'select public.naitea_payment_test_connection_diagnostic($1,$2) r',[args.p_owner,args.p_input]);if(mailResult)return value(tx,'select public.naitea_payment_test_mail_result($1,$2,$3,$4) r',[args.p_owner,args.p_id,args.p_state,args.p_diagnostic]);return value(tx,'select public.naitea_payment_test_worker($1,$2,$3,$4) r',[args.p_action,args.p_owner,args.p_id,args.p_input]);}
    await tx.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:owner,session_id:sid(owner),role:'authenticated',aal:'aal1',is_anonymous:false})]);await tx.exec('set local role authenticated');return value(tx,'select public.naitea_payment_test_workspace($1,$2) r',[args.p_action,args.p_input]);});return Response.json(result);}catch(e){return Response.json({message:e.message},{status:400});}
  }
  if(u.origin==='https://api.brevo.com'){const m=JSON.parse(o.body);if(m.to[0].email!=='pro@example.test'||!m.headers.idempotencyKey||new Headers(o.headers).get('accept')!=='application/json')throw Error('Unsafe test mail');mail.push(m);if(state.mailUncertain)throw Error('uncertain');return Response.json({messageId:'synthetic-email'},{status:201});}
  if(u.origin!=='https://api.stripe.com')throw Error('External call forbidden');
  if(o.headers.Authorization!=='Bearer '+env.NAITEA_STRIPE_TEST_SECRET_KEY)throw Error('Wrong Stripe credential');
  const params=o.headers['Content-Type']==='application/json'?JSON.parse(o.body||'null'):o.body instanceof URLSearchParams?o.body:null,key=o.headers['Idempotency-Key'];
  if(key&&idempotency.has(key))return Response.json(idempotency.get(key));
  const account=o.headers['Stripe-Account'];let result;
  if(u.pathname==='/v2/core/accounts'&&o.method==='POST'){if(state.denyAccountCreateOnce){state.denyAccountCreateOnce=false;return Response.json({error:{type:'authentication_error',message:'PRIVATE synthetic Stripe failure'}},{status:401,headers:{'Request-Id':'req_BrowserCreateTest'}});}const id='acct_Test'+(accounts.size+1);accounts.set(id,{active:false});result=accountObject(id);}
  else if(u.pathname.startsWith('/v2/core/accounts/')){const id=u.pathname.split('/').pop();if(!accounts.has(id))throw Error('Unknown Stripe account');return Response.json(accountObject(id));}
  else if(u.pathname==='/v2/core/account_links'){if(!accounts.has(params.account))throw Error('Wrong account');return Response.json({url:'https://accounts.stripe.com/test-onboarding/'+params.account});}
  else if(u.pathname==='/v1/checkout/sessions'&&o.method==='POST'){
   if(!accounts.get(account)?.active)throw Error('Inactive Stripe account');const id='cs_test_Trial'+(sessions.size+1);result={id,livemode:false,mode:'payment',currency:'eur',amount_total:Number(params.get('line_items[0][price_data][unit_amount]')),client_reference_id:params.get('client_reference_id'),metadata:{naitea_kind:params.get('metadata[naitea_kind]'),naitea_trial_id:params.get('metadata[naitea_trial_id]')},status:'open',payment_status:'unpaid',payment_intent:null,url:'https://checkout.stripe.com/c/pay/'+id,created:Math.floor(Date.now()/1000),_account:account,_back:params.get('success_url'),_cancel:params.get('cancel_url')};sessions.set(id,result);
  }else if(u.pathname==='/v1/checkout/sessions')return Response.json({data:[...sessions.values()].filter(s=>s._account===account),has_more:false});
  else if(u.pathname.startsWith('/v1/checkout/sessions/')){const parts=u.pathname.split('/'),s=sessions.get(parts[4]);if(!s||s._account!==account)throw Error('Foreign session');if(parts[5]==='expire'){s.status='expired';s.payment_status='unpaid';}return Response.json(s);}
  else if(u.pathname==='/v1/refunds'&&o.method==='POST'){const s=[...sessions.values()].find(s=>s._account===account&&s.payment_intent===params.get('payment_intent')&&s.payment_status==='paid');if(!s)throw Error('Foreign payment');result={id:'re_Test'+(refunds.size+1),amount:Number(params.get('amount')),currency:'eur',payment_intent:s.payment_intent,status:state.refundPending?'pending':'succeeded',metadata:{naitea_trial_id:params.get('metadata[naitea_trial_id]')},_account:account};refunds.set(result.id,result);}
  else if(u.pathname.startsWith('/v1/refunds/'))return Response.json(refunds.get(u.pathname.split('/').pop()));
  else throw Error('Unexpected Stripe call '+u.pathname);
  if(key)idempotency.set(key,result);return Response.json(result);
 };
 const handler=createFamilyPaymentTestHandler({fetchImpl}),webhook=createFamilyPaymentTestWebhook({fetchImpl});
 async function event(session,type='checkout.session.completed'){
  const raw=JSON.stringify({id:'evt_'+randomUUID().replace(/-/g,''),type,livemode:false,account:session._account,data:{object:session}}),time=Math.floor(Date.now()/1000),signature=createHmac('sha256',env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
  const response=await webhook(new Request(BASE+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+signature},body:raw}),env);if(!response.ok)throw Error('Webhook failed '+await response.text());return response;
 }
 return{db,env,state,accounts,sessions,refunds,mail,calls,handler,event,webhook};
}
