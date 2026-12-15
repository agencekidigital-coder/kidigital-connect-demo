import test from 'node:test';
import {createHmac,randomUUID} from 'node:crypto';
import {createStripeLiveWebhook} from '../server/stripe-live-webhooks.mjs';
import assert from 'node:assert/strict';
import {fixture,A,B,SERVICE,WORKSHOP} from './helpers/family-checkout-fixture.mjs';
import {createLivePaymentConnectHandler,paymentWorkspace} from '../server/live-payment-connect.mjs';
import {stripeLiveConfig,stripeLiveKeyStatus,STRIPE_LIVE_PLATFORM} from '../server/stripe-live-config.mjs';
const ORIGIN='https://naitea.fr';
test('workspace separates saved setup, notification delivery and actual opening of family payments',()=>{
 const ready={connected:true,cardStatus:'active',payoutStatus:'active',requirementsDue:false,
  billingReady:true,numberingConfirmed:true,familyReady:true,offers:[{kind:'appointment',selected:true,approved:true,available:true}],
  platformVerified:true,snapshotReceived:true,connectReceived:true,paymentsReady:true,enabled:true};
 const config={key:'redacted',connectWebhook:'connect',webhook:'payment'};
 const model=(m={},c={},flag='true')=>paymentWorkspace({...ready,...m},{...config,...c},{NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:flag});
 for(const [changes,expected] of [
  [{connected:false},'account'],[{payoutStatus:'pending'},'account'],[{requirementsDue:true},'account'],
  [{numberingConfirmed:false},'billing'],[{billingReady:false},'billing'],[{familyReady:false},'family'],
  [{offers:[{selected:false}]},'offers'],[{offers:[{selected:true,approved:false,available:true}]},'closed'],[{offers:[{selected:true,approved:true,available:false}]},'closed'],[{platformVerified:false},'notifications'],
  [{snapshotReceived:false},'verification'],[{connectReceived:false},'verification'],
  [{paymentsReady:false},'closed'],[{enabled:false},'closed'],[{},'open']
 ])assert.equal(model(changes).opening,expected);
 assert.equal(model({},{webhook:null}).opening,'notifications');
 assert.equal(model({},{key:null}).opening,'platform');
 assert.equal(model({},{},'false').opening,'closed');
 assert(!JSON.stringify(model()).includes('redacted'));
});
const request=(action=null,{token='a.a.a',extra={},origin=ORIGIN}={})=>new Request(ORIGIN+'/api/live-payment-connect',{method:action?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(action?{Origin:origin,'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify({action,...extra})}:{})});
async function setup(){
 const f=await fixture({postgrestTransactions:true}),env={...f.env,NAITEA_BOOKING_ORIGIN:ORIGIN,NAITEA_STRIPE_LIVE_CONNECT_ENABLED:'true',NAITEA_STRIPE_LIVE_SECRET_KEY:'rk_live_'+'x'.repeat(32)},calls=[],accounts=new Map(),idempotency=new Map(),state={uncertain:false,foreignPlatform:false,unsafeLink:false,active:false,reject:false,failure:null,diagnosticFault:false,requirementsDue:false,events:new Map(),workspaceFault:null,detailsSubmitted:true};
 const fetchImpl=async(input,options={})=>{
  const u=new URL(input);if(u.origin!=='https://api.stripe.com'){if(state.workspaceFault&&u.pathname.endsWith('/rpc/naitea_live_payment_workspace'))return Response.json(state.workspaceFault.body,{status:state.workspaceFault.status});if(state.diagnosticFault&&u.pathname.endsWith('/rpc/naitea_live_connection_diagnostic'))throw Error('Synthetic unavailable diagnostic');return f.fetchImpl(input,options);}
  const headers=new Headers(options.headers);assert.equal(headers.get('Authorization'),'Bearer '+env.NAITEA_STRIPE_LIVE_SECRET_KEY);calls.push({path:u.pathname,method:options.method,body:options.body,idempotency:headers.get('idempotency-key')});
  if(u.pathname==='/v1/account')return Response.json({id:state.foreignPlatform?'acct_WrongPlatform':STRIPE_LIVE_PLATFORM,details_submitted:state.detailsSubmitted,charges_enabled:false,payouts_enabled:false,individual:{email:'private-platform@example.test'},requirements:{currently_due:['individual.dob.day','external_account']}});
  if(u.pathname==='/v2/core/accounts'){
   const body=JSON.parse(options.body);assert.equal(body.dashboard,'full');assert.equal(body.defaults.responsibilities.fees_collector,'stripe');assert.equal(body.defaults.responsibilities.losses_collector,'stripe');assert(!Object.hasOwn(body,'type'));assert.equal(body.identity.country,'FR');
   if(state.reject)return Response.json({error:{message:env.NAITEA_STRIPE_LIVE_SECRET_KEY}},{status:400,headers:{'request-id':'req_LiveConnect'}});
   if(state.failure)return Response.json(state.failure,{status:400,headers:{'request-id':'req_LiveDetails'}});
   const key=headers.get('idempotency-key');let account=idempotency.get(key);
   if(!account){account={id:'acct_Live'+(accounts.size+1),livemode:true,dashboard:'full',defaults:body.defaults,configuration:{merchant:{capabilities:{card_payments:{status:'inactive'},stripe_balance:{payouts:{status:'inactive'}}}}},metadata:body.metadata};accounts.set(account.id,account);idempotency.set(key,account);}
   if(state.uncertain){state.uncertain=false;throw Error('Synthetic lost creation response');}return Response.json(account);
  }
  if(u.pathname.startsWith('/v2/core/events/'))return Response.json(state.events.get(u.pathname.split('/').at(-1)));
  if(u.pathname.startsWith('/v2/core/accounts/')){const a=accounts.get(u.pathname.split('/').at(-1));assert(a);a.configuration.merchant.capabilities.card_payments.status=state.active?'active':'inactive';a.configuration.merchant.capabilities.stripe_balance.payouts.status=state.active?'active':'inactive';a.requirements={summary:{minimum_deadline:{status:state.requirementsDue?'currently_due':'eventually_due'}}};return Response.json(a);}
  if(u.pathname==='/v2/core/account_links'){const input=JSON.parse(options.body);assert(accounts.has(input.account));assert(['account_onboarding','account_dashboard'].includes(input.use_case.type));return Response.json({url:state.unsafeLink?'https://unrelated.example.test/steal':'https://connect.stripe.com/setup/live-account'});}
  throw Error('Unexpected Stripe call');
 };
 return{...f,env,calls,accounts,state,fetchImpl,handler:createLivePaymentConnectHandler({fetchImpl})};
}
test('live configuration accepts only separate live credentials and the canonical production origin',()=>{
 const env={NAITEA_STRIPE_LIVE_CONNECT_ENABLED:'true',NAITEA_AUTH_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_BOOKING_ORIGIN:ORIGIN,SUPABASE_URL:'https://eedbpqawsrkopoonqpbx.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(32),NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'s'.repeat(32)};
 const key='rk_live_'+'x'.repeat(32);
 assert.equal(stripeLiveKeyStatus({}),'missing');
 assert.equal(stripeLiveKeyStatus({NAITEA_STRIPE_LIVE_SECRET_KEY:'rk_test_'+'t'.repeat(32)}),'test_key');
 assert.equal(stripeLiveKeyStatus({NAITEA_STRIPE_LIVE_SECRET_KEY:'pk_live_'+'p'.repeat(32)}),'publishable_key');
 assert.equal(stripeLiveKeyStatus({NAITEA_STRIPE_LIVE_SECRET_KEY:'whsec_'+'w'.repeat(32)}),'webhook_secret');
 for(const value of ['rk_live_••••••••','rk_live_\"'+key+'\"',key+'\ninside'])assert.equal(stripeLiveKeyStatus({NAITEA_STRIPE_LIVE_SECRET_KEY:value}),'invalid_format');
 const normalized=stripeLiveConfig({...env,NAITEA_STRIPE_LIVE_SECRET_KEY:' \n'+key+'\r\n'});assert.equal(normalized.key,key);assert.equal(normalized.keyStatus,'configured');
 const c=stripeLiveConfig({...env,NAITEA_STRIPE_LIVE_SECRET_KEY:'rk_test_'+'t'.repeat(32)});assert(c);assert.equal(c.key,null);assert.equal(stripeLiveConfig({...env,NAITEA_BOOKING_ORIGIN:'https://preview.example.test'}),null);assert.equal(stripeLiveConfig({...env,NAITEA_BETA_SETUP_ONLY:'true'}),null);
});
test('an invited professional explicitly creates a separate live merchant, resumes onboarding and refreshes card status without enabling payments',async()=>{
 const f=await setup();try{
  let r=await f.handler(request(),f.env),m=await r.json();assert.equal(m.owner,A);assert.equal(m.connected,false);assert.equal(m.enabled,false);assert.equal(f.calls.length,0);assert(!JSON.stringify(m).includes('acct_'));
  r=await f.handler(request('platform'),f.env);assert.equal(r.status,200);assert.equal((await r.json()).status,'PLATFORM_VERIFIED');assert.equal(f.accounts.size,0);assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.connection_attempts'),0);
  r=await f.handler(request('connect'),f.env);assert.equal(r.status,200,await r.clone().text());assert.match((await r.json()).url,/^https:\/\/connect.stripe.com/);assert.equal(f.accounts.size,1);
  await f.handler(request('connect'),f.env);assert.equal(f.accounts.size,1);assert.equal(f.calls.filter(c=>c.path==='/v2/core/accounts').length,1);
  f.state.active=true;r=await f.handler(request('refresh'),f.env);assert.equal(r.status,200);m=(await r.json()).model;assert.equal(m.connected,true);assert.equal(m.cardStatus,'active');assert.equal(m.enabled,false);assert.equal(m.numberingConfirmed,false);
  assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.connections'),1);assert.equal(await f.value('select count(*)::int r from public.naitea_stripe_test_accounts'),2);assert.equal(await f.value('select count(*)::int r from public.naitea_stripe_accounts'),0);
  assert.equal((await f.handler(request('dashboard'),f.env)).status,200);assert.equal(f.emails.length,0);assert.equal(f.sessions.size,0);
 }finally{await f.db.close();}
});
test('incomplete platform activation is explained before claiming an account attempt, without blocking existing merchant status checks',async()=>{
 const f=await setup();try{
  f.state.detailsSubmitted=false;
  let r=await f.handler(request('platform'),f.env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{owner:A,status:'PLATFORM_ACTIVATION_REQUIRED'});
  r=await f.handler(request('connect'),f.env);assert.equal(r.status,409);const body=await r.text();assert.equal(JSON.parse(body).code,'PLATFORM_ACTIVATION_REQUIRED');assert(!body.includes('private-platform'));assert(!body.includes('individual.'));assert(!body.includes('external_account'));
  assert.equal(f.calls.filter(c=>c.method!=='GET').length,0);assert.equal(f.accounts.size,0);assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.connection_attempts'),0);assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.connections'),0);
  f.state.detailsSubmitted=true;r=await f.handler(request('connect'),f.env);assert.equal(r.status,200);assert.equal(f.accounts.size,1);
  f.state.detailsSubmitted=false;f.state.active=true;r=await f.handler(request('refresh'),f.env);assert.equal(r.status,200);assert.equal((await r.json()).model.cardStatus,'active');assert.equal(f.accounts.size,1);assert.equal(f.emails.length,0);assert.equal(f.sessions.size,0);
 }finally{await f.db.close();}
});
test('a lost creation response reuses the durable attempt; an unresolved attempt older than Stripe idempotency is never recreated',async()=>{
 const f=await setup();try{
  f.state.uncertain=true;assert.equal((await f.handler(request('connect'),f.env)).status,503);assert.equal(f.accounts.size,1);assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.connections'),0);
  assert.equal((await f.handler(request('connect'),f.env)).status,200);assert.equal(f.accounts.size,1);const creations=f.calls.filter(c=>c.path==='/v2/core/accounts');assert.equal(creations[0].idempotency,creations[1].idempotency);
  await f.q('delete from naitea_live_payments_private.connections where professional_id=$1',[A]);await f.q("update naitea_live_payments_private.connection_attempts set created_at=now()-interval '25 hours',account_id=null where professional_id=$1",[A]);const n=f.calls.filter(c=>c.path==='/v2/core/accounts').length;
  const r=await f.handler(request('connect'),f.env);assert.equal(r.status,409);assert.equal((await r.json()).code,'CONNECTION_REVIEW_REQUIRED');assert.equal(f.calls.filter(c=>c.path==='/v2/core/accounts').length,n);
 }finally{await f.db.close();}
});
test('wrong platform credentials, unsafe onboarding links and provider failures cannot expose secrets or bind an unrelated account',async()=>{
 const f=await setup();try{
  f.state.foreignPlatform=true;assert.equal((await f.handler(request('connect'),f.env)).status,503);assert.equal(f.accounts.size,0);f.state.foreignPlatform=false;f.state.reject=true;
  let r=await f.handler(request('connect'),f.env),body=await r.text();assert.equal(r.status,503);assert(body.includes('req_LiveConnect'));assert(!body.includes(f.env.NAITEA_STRIPE_LIVE_SECRET_KEY));f.state.reject=false;f.state.unsafeLink=true;
  r=await f.handler(request('connect'),f.env);assert.equal(r.status,503);assert(!JSON.stringify(await r.json()).includes('unrelated.example'));assert.equal(f.accounts.size,1);
 }finally{await f.db.close();}
});
test('live connections require the current member session, exact origin and bounded owner-free commands',async()=>{
 const f=await setup();try{
  assert.equal((await f.handler(request('connect',{token:''}),f.env)).status,401);assert.equal((await f.handler(request('connect',{origin:'https://foreign.example.test'}),f.env)).status,403);assert.equal((await f.handler(request('connect',{extra:{professional:A}}),f.env)).status,400);
  await f.q("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);assert.equal((await f.handler(request('connect'),f.env)).status,403);assert.equal(f.calls.length,0);
  const m=await(await f.handler(request(null,{token:'b.b.b'}),f.env)).json();assert.equal(m.owner,B);assert.equal(m.connected,false);assert.equal(m.offers.length,0);
  for(const name of ['connections','connection_attempts','preferences','offers','settings'])await assert.rejects(f.db.transaction(async tx=>{await tx.exec('set local role service_role');return tx.query('select * from naitea_live_payments_private.'+name);}),/permission denied/);
 }finally{await f.db.close();}
});
test('live connection failures retain a redacted private diagnostic without exposing it or changing an uncertain account attempt',async()=>{
 const f=await setup();try{
  f.state.failure={error:{code:'account_create_activation_required',param:'defaults[currency]',message:'provider_detail '+f.env.NAITEA_STRIPE_LIVE_SECRET_KEY+' '+f.env.NAITEA_BOOKING_SUPABASE_SECRET+' private@example.test +33 6 12 34 56 78 https://private.example/token'}};
  let r=await f.handler(request('connect'),f.env),body=await r.text();assert.equal(r.status,503);assert.equal(JSON.parse(body).stripeStatus,400);assert.equal(JSON.parse(body).reference,'req_LiveDetails');assert(!/provider_detail|private@example|rk_live_|sb_secret_/.test(body));
  const [d]=await f.q('select * from naitea_live_payments_private.connection_diagnostics where professional_id=$1',[A]);
  assert.equal(d.stage,'ACCOUNT_CREATE');assert.equal(d.stripe_status,400);assert.equal(d.stripe_code,'account_create_activation_required');assert.equal(d.stripe_parameter,'defaults.currency');assert.equal(d.stripe_request_id,'req_LiveDetails');assert(d.stripe_message.includes('provider_detail'));assert(d.stripe_message.includes('[masqué]'));assert(!/rk_live_|sb_secret_|private@|0612345678|https:/.test(d.stripe_message));
  assert.equal(d.attempt_id,await f.value('select id r from naitea_live_payments_private.connection_attempts where professional_id=$1',[A]));
  const workspace=await(await f.handler(request(),f.env)).text();assert(!/provider_detail|req_LiveDetails|stripe_message/.test(workspace));
  f.state.diagnosticFault=true;r=await f.handler(request('connect'),f.env);assert.equal(r.status,503);assert.equal((await r.json()).reference,'req_LiveDetails');assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.connection_diagnostics'),1);
  const creates=f.calls.filter(c=>c.path==='/v2/core/accounts');assert.equal(creates.length,2);assert.equal(creates[0].idempotency,creates[1].idempotency);assert.equal(f.accounts.size,0);assert.equal(f.emails.length,0);assert.equal(f.sessions.size,0);
  for(const role of ['anon','authenticated','service_role'])await assert.rejects(f.db.transaction(async tx=>{await tx.exec('set local role '+role);return tx.query('select * from naitea_live_payments_private.connection_diagnostics');}),/permission denied/);
  for(const role of ['anon','authenticated'])await assert.rejects(f.db.transaction(async tx=>{await tx.exec('set local role '+role);return tx.query("select public.naitea_live_connection_diagnostic($1,'{}')",[A]);}),/permission denied/);
  const input={stage:'ACCOUNT_CREATE',status:400,code:null,parameter:null,message:'A redacted failure',requestId:'req_Valid'};
  for(const extra of [{message:f.env.NAITEA_STRIPE_LIVE_SECRET_KEY},{status:400.5},{message:'x'.repeat(601)},{unexpected:true}])await assert.rejects(f.q('select public.naitea_live_connection_diagnostic($1,$2)',[A,{...input,...extra}]),/INVALID_REQUEST/);
  await f.q("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);await assert.rejects(f.q('select public.naitea_live_connection_diagnostic($1,$2)',[A,input]),/ACCESS_REQUIRED/);
 }finally{await f.db.close();}
});

test('professional preferences persist numbering and selected owned offers without opening real payments',async()=>{
 const f=await setup();try{
  const settings={invoicePrefix:'FAC',nextSequence:68,resetAnnually:false,numberingConfirmed:true,offers:[{kind:'appointment',id:SERVICE},{kind:'workshop',id:WORKSHOP}]};
  let r=await f.handler(request('configure',{extra:{version:null,settings}}),f.env);assert.equal(r.status,200,await r.clone().text());let m=(await r.json()).model;assert.equal(m.nextSequence,68);assert.equal(m.enabled,false);assert.equal(m.offers.filter(o=>o.selected).length,2);assert.equal(f.calls.length,0);
  assert.equal((await f.handler(request('configure',{extra:{version:null,settings}}),f.env)).status,409);
  assert.equal((await f.handler(request('configure',{extra:{version:m.version,settings:{...settings,offers:[{kind:'appointment',id:B}]}}}),f.env)).status,409);
  assert.equal((await f.handler(request('configure',{extra:{version:m.version,settings:{...settings,invoicePrefix:'TEST'}}}),f.env)).status,400);
  await f.q('update naitea_live_payments_private.preferences set numbering_locked=true where professional_id=$1',[A]);
  assert.equal((await f.handler(request('configure',{extra:{version:m.version,settings:{...settings,nextSequence:1}}}),f.env)).status,409);
  r=await f.handler(request('configure',{extra:{version:m.version,settings:{...settings,offers:[]}}}),f.env);assert.equal(r.status,200);m=(await r.json()).model;assert.equal(m.offers.filter(o=>o.selected).length,0);assert.equal(m.nextSequence,68);assert.equal(f.emails.length,0);
 }finally{await f.db.close();}
});
test('signed live account notifications refresh current capabilities, isolate modes and retain revoked owners without sending mail',async()=>{
 const f=await setup();try{
  await f.handler(request('connect'),f.env);const id=[...f.accounts.keys()][0];
  const env={...f.env,NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET:'whsec_'+'c'.repeat(32),NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:'whsec_'+'p'.repeat(32)};
  const handler=createStripeLiveWebhook({fetchImpl:f.fetchImpl}),snapshot=createStripeLiveWebhook({fetchImpl:f.fetchImpl,kind:'snapshot'});
  const event={id:'evt_'+randomUUID().replaceAll('-',''),type:'v2.core.account[requirements].updated',object:'v2.core.event',livemode:true,related_object:{id,type:'v2.core.account',url:'https://unrelated.example.test'}};f.state.events.set(event.id,event);
  function signed(e,secret=env.NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET,age=0){const raw=JSON.stringify(e),time=Math.floor(Date.now()/1000)-age,signature=createHmac('sha256',secret).update(time+'.'+raw).digest('hex');return new Request(ORIGIN+'/api/stripe-connect-events',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+signature},body:raw});}
  assert.equal((await handler(signed(event,env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET),env)).status,400);assert.equal((await handler(signed(event,undefined,600),env)).status,400);
  f.state.active=true;let r=await handler(signed(event),env);assert.equal(r.status,200,await r.clone().text());assert.equal(await f.value('select card_status r from naitea_live_payments_private.connections where professional_id=$1',[A]),'active');
  f.state.requirementsDue=true;await f.q("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);assert.equal((await handler(signed(event),env)).status,200);assert.equal(await f.value('select requirements_due r from naitea_live_payments_private.connections where professional_id=$1',[A]),true);
  const before=f.calls.length;assert.equal((await handler(signed({...event,livemode:false}),env)).status,200);assert.equal(f.calls.length,before+1);
  const ev={id:'evt_snapshot',livemode:true,type:'checkout.session.completed',account:id,data:{object:{}}};
  r=await snapshot(signed(ev,env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET),env);
  assert.equal(r.status,503);
  assert.equal((await r.json()).error,'LIVE_WEBHOOK_UNCERTAIN');
  assert.equal(f.emails.length,0);assert.equal(f.sessions.size,0);
 }finally{await f.db.close();}
});

test('workspace faults never claim an inactive invitation or expose provider details; expired sessions and suspended members remain refused',async()=>{
 const f=await setup();try{
  const secret=f.env.NAITEA_BOOKING_SUPABASE_SECRET;
  for(const fault of [{status:405,body:{code:'25006',message:'read-only failure '+secret}},{status:403,body:{code:'42501',message:'permission denied for schema '+secret}}]){
   f.state.workspaceFault=fault;const r=await f.handler(request(),f.env),body=await r.text();assert.equal(r.status,503);assert.equal(JSON.parse(body).code,'LIVE_WORKSPACE_UNAVAILABLE');assert(!body.includes(secret));assert(!body.includes('invitation'));assert(!body.includes('schema'));assert.equal(f.calls.length,0);
  }
  f.state.workspaceFault=null;
  await f.q('delete from auth.sessions where user_id=$1',[A]);let r=await f.handler(request(),f.env);assert.equal(r.status,401);assert.equal((await r.json()).code,'AUTH_REQUIRED');
  await f.q("update naitea_access_private.members set status='suspended' where professional_id=$1",[B]);r=await f.handler(request(null,{token:'b.b.b'}),f.env);assert.equal(r.status,403);assert.equal((await r.json()).code,'ACCESS_REQUIRED');assert.equal(f.calls.length,0);assert.equal(f.accounts.size,0);assert.equal(f.emails.length,0);
 }finally{await f.db.close();}
});
