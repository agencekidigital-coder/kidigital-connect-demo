import test from 'node:test';import assert from 'node:assert/strict';
import {createFamilyPaymentTestHandler,createFamilyPaymentTestWebhook,familyTrialCheckoutParams} from '../server/family-payment-test.mjs';import {stripeSandboxConfig} from '../server/stripe-sandbox-config.mjs';
const owner='aaaaaaaa-1111-4111-8111-111111111111',foreign='bbbbbbbb-1111-4111-8111-111111111111',id='cccccccc-1111-4111-8111-111111111111',svc='dddddddd-1111-4111-8111-111111111111',origin='https://beta.example.test';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_FAMILY_STRIPE_TEST_ENABLED:'true',NAITEA_FAMILY_BOOKINGS_ENABLED:'true',SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30),NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(30),NAITEA_BOOKING_ORIGIN:origin,NAITEA_STRIPE_TEST_SECRET_KEY:'rk_test_'+'a'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'a'.repeat(32)};
const row=()=>({id,professional_id:owner,title:'Accompagnement public',starts_at:new Date(Date.now()+86400000).toISOString(),duration_minutes:60,total_cents:9000,amount_cents:2700,scenario:'deposit',recipient:'pro@example.test',send_email:false,stripe_account:'acct_Professional',session_id:null,payment_intent:null,state:'creating',creation_attempts:1,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+2100000).toISOString(),refund_status:null,refund_id:null,mail_state:'not_requested'});
const account=()=>({id:'acct_Professional',livemode:false,dashboard:'full',defaults:{responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},configuration:{merchant:{capabilities:{card_payments:{status:'active'}}}}});
const session=r=>({id:'cs_test_Trial',livemode:false,mode:'payment',currency:'eur',amount_total:r.amount_cents,client_reference_id:r.id,metadata:{naitea_kind:'naitea_family_trial_v1',naitea_trial_id:r.id},status:'open',payment_status:'unpaid',payment_intent:null,url:'https://checkout.stripe.com/c/pay/cs_test_Trial'});
const req=(body,headers={},method=body?'POST':'GET')=>new Request(origin+'/api/family-payment-test',{method,headers:{Authorization:'Bearer a.a.a',...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
function fixture(extra={}){const calls=[],r=row();let s=session(r);const transport=async(url,options={})=>{calls.push({url,options});const u=new URL(url),input=typeof options.body==='string'?JSON.parse(options.body):null;
 if(extra.fetch)return extra.fetch(url,options);
 if(u.pathname==='/auth/v1/user')return Response.json({id:owner});
 if(u.pathname==='/rest/v1/rpc/naitea_payment_test_workspace'){if(input.p_action==='read')return Response.json({owner:extra.owner||owner,account:'acct_Professional',services:[],trials:[]});return Response.json({owner,trial:r});}
 if(u.pathname==='/rest/v1/rpc/naitea_payment_test_worker'){
  if(input.p_action==='claim')return Response.json(r);if(input.p_action==='bind'){r.session_id=s.id;r.state='pending';return Response.json(r);}if(input.p_action==='get'||input.p_action==='event_get')return Response.json(r);if(input.p_action==='settle'){r.state=input.p_input.outcome;r.session_id=input.p_input.session;r.payment_intent=input.p_input.paymentIntent;return Response.json(r);}if(input.p_action==='abort')return Response.json({...r,state:'failed'});throw Error('Unexpected worker');
 }
 if(u.pathname.startsWith('/v2/core/accounts/'))return Response.json(account());
 if(u.pathname==='/v1/checkout/sessions'){if(extra.stripeError)throw Error('PRIVATE_provider_network');return Response.json(extra.session?extra.session(s):s);}
 if(u.pathname==='/v1/checkout/sessions/'+s.id)return Response.json(extra.session?extra.session(s):s);
 throw Error('Unexpected request');
 };return{calls,r,getSession:()=>s,setSession:v=>s=v,handler:createFamilyPaymentTestHandler({fetchImpl:transport}),webhook:createFamilyPaymentTestWebhook({fetchImpl:transport})};}
const create={action:'create',serviceId:svc,scenario:'deposit',startsAt:new Date(Date.now()+86400000).toISOString(),requestId:owner,sendEmail:false};
test('new Stripe sandbox configuration is independent of family bookings, accepts restricted test keys and rejects live keys, setup mode and production credentials in previews',()=>{
 assert(stripeSandboxConfig(env));for(const changed of [{NAITEA_FAMILY_STRIPE_TEST_ENABLED:'false'},{NAITEA_BETA_SETUP_ONLY:'true'},{NAITEA_COHORT_ACCESS_ENABLED:'false'},{NAITEA_STRIPE_TEST_SECRET_KEY:'sk_live_'+'a'.repeat(32)},{NAITEA_STRIPE_TEST_SECRET_KEY:'rk_live_'+'a'.repeat(32)},{VERCEL_ENV:'preview',SUPABASE_URL:'https://eedbpqawsrkopoonqpbx.supabase.co'}])assert.equal(stripeSandboxConfig({...env,...changed}),null);
});
test('hosted family trial Checkout uses canonical cents and connected direct charges without commissions or caller-selected account metadata',()=>{
 const p=familyTrialCheckoutParams(row(),origin);assert.equal(p.get('line_items[0][price_data][unit_amount]'),'2700');assert.equal(p.get('customer_email'),'pro@example.test');assert.equal(p.get('metadata[naitea_kind]'),'naitea_family_trial_v1');assert.equal(p.get('integration_identifier'),'naitea-family-test-qtsvlmzn');assert(!p.has('application_fee_amount'));assert(!p.has('payment_intent_data[transfer_data][destination]'));assert(!p.has('payment_method_types[0]'));assert.equal(new URL(p.get('success_url')).searchParams.get('retour'),id);
});
test('authenticated trial creation forwards the user JWT, checks the mapped account and creates one stable Checkout on that account',async()=>{
 const f=fixture(),response=await f.handler(req(create),env);assert.equal(response.status,200);const out=await response.json();assert.equal(out.trial.amount_cents,2700);assert(out.url.startsWith('https://checkout.stripe.com/'));assert(!JSON.stringify(out).includes('acct_Professional'));assert(!JSON.stringify(out).includes('pro@example.test'));
 const prepare=f.calls.find(c=>String(c.options.body||'').includes('"prepare"'));assert.equal(prepare.options.headers.Authorization,'Bearer a.a.a');assert.equal(prepare.options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
 const checkout=f.calls.find(c=>new URL(c.url).pathname==='/v1/checkout/sessions');assert.equal(checkout.options.headers['Stripe-Account'],'acct_Professional');assert.equal(checkout.options.headers['Idempotency-Key'],'naitea-family-trial-'+id);assert.equal(checkout.options.headers.Authorization,'Bearer '+env.NAITEA_STRIPE_TEST_SECRET_KEY);
});
test('wrong origins, extra price/account/owner selectors, invalid credentials and oversized payloads stop before providers',async()=>{
 for(const r of [req({...create,amount:1}),req({...create,owner:foreign}),req({...create,account:'acct_Foreign'}),req(create,{Origin:'https://foreign.test'}),req(create,{'Content-Type':'text/plain'}),req(create,{Authorization:''}),req(undefined,{'Sec-Fetch-Site':'cross-site'}),new Request(origin+'/api/family-payment-test?owner='+foreign,{headers:{Authorization:'Bearer a.a.a'}}),req({...create,startsAt:'invalid'})]){const f=fixture();assert((await f.handler(r,env)).status>=400);assert.equal(f.calls.length,0);}
});
test('unconfigured features and missing webhook prevent external payment creation',async()=>{
 const f=fixture();assert.equal((await f.handler(req(create),{...env,NAITEA_FAMILY_STRIPE_TEST_ENABLED:'false'})).status,423);assert.equal(f.calls.length,0);const r=await f.handler(req(create),{...env,NAITEA_STRIPE_TEST_WEBHOOK_SECRET:''});assert.equal(r.status,423);assert(!f.calls.some(c=>new URL(c.url).pathname==='/v1/checkout/sessions'));
});
test('provider account mismatches and foreign owner responses cannot reach a Checkout or leak provider details',async()=>{
 const f=fixture({owner:foreign}),r=await f.handler(req(create),env);assert.equal(r.status,503);assert(!f.calls.some(c=>c.url.includes('api.stripe.com')));assert(!/PRIVATE|acct_|sb_secret|rk_test/.test(await r.text()));
 for(const mutation of [s=>({...s,livemode:true}),s=>({...s,amount_total:1}),s=>({...s,url:'https://foreign.test/'})]){const g=fixture({session:mutation}),response=await g.handler(req(create),env);assert.equal(response.status,503);assert(!g.calls.some(c=>String(c.options.body||'').includes('"p_action":"bind"')));}
});
test('an uncertain Stripe creation keeps its trial for verification instead of releasing it',async()=>{
 const f=fixture({stripeError:true}),r=await f.handler(req(create),env);assert.equal(r.status,503);assert(!f.calls.some(c=>String(c.options.body||'').includes('"p_action":"abort"')));assert(!/PRIVATE_provider/.test(await r.text()));
});
test('only a signed test event and a freshly verified matching paid session can settle a trial',async()=>{
 const f=fixture(),e={id:'evt_Test',type:'checkout.session.completed',livemode:false,account:'acct_Professional',data:{object:session(f.r)}};
 const signed=async(event,secret=env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET)=>{const raw=JSON.stringify(event),time=Math.floor(Date.now()/1000),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(time+'.'+raw))).toString('hex');return new Request(origin+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+signature},body:raw});};
 let r=await f.webhook(await signed(e,'whsec_wrong'),env);assert.equal(r.status,400);assert.equal(f.calls.length,0);
 r=await f.webhook(await signed(e),env);assert.equal(r.status,200);assert.equal(f.r.state,'creating','complete but unpaid is not settled');
 f.setSession({...session(f.r),status:'complete',payment_status:'paid',payment_intent:'pi_Test'});r=await f.webhook(await signed(e),env);assert.equal(r.status,200);assert.equal(f.r.state,'paid');assert.equal(f.r.payment_intent,'pi_Test');
 const g=fixture({session:s=>({...s,livemode:true})});assert.equal((await g.webhook(await signed(e),env)).status,503);assert(!g.calls.some(c=>String(c.options.body||'').includes('"p_action":"settle"')));
});

test('refund notifications verify their signature, account, original payment and exact amount before updating the test ledger',async()=>{
 const paid={...row(),state:'paid',session_id:'cs_test_Trial',payment_intent:'pi_Test',refund_id:'re_Test',refund_status:'pending'},calls=[];let amount=paid.amount_cents;
 const h=createFamilyPaymentTestWebhook({fetchImpl:async(url,o)=>{const u=new URL(url);if(u.origin==='https://api.stripe.com'){assert.equal(o.headers['Stripe-Account'],paid.stripe_account);return Response.json({id:'re_Test',amount,currency:'eur',payment_intent:'pi_Test',status:'succeeded'});}const args=JSON.parse(o.body);calls.push(args);if(args.p_action==='event_get')return Response.json(paid);assert.equal(args.p_action,'refund_event');assert.equal(args.p_owner,null);assert.equal(args.p_input.account,paid.stripe_account);return Response.json({...paid,refund_status:'succeeded'});}});
 const event={type:'refund.updated',livemode:false,account:paid.stripe_account,data:{object:{id:'re_Test',metadata:{naitea_trial_id:id}}}};
 const request=async()=>{const raw=JSON.stringify(event),time=Math.floor(Date.now()/1000),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']),sig=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(time+'.'+raw))).toString('hex');return new Request(origin+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+sig},body:raw});};
 assert.equal((await h(await request(),env)).status,200);assert.equal(calls.filter(x=>x.p_action==='refund_event').length,1);amount=1;assert.equal((await h(await request(),env)).status,503);assert.equal(calls.filter(x=>x.p_action==='refund_event').length,1);
});

test('connection failures identify the exact stage and safe Stripe reference without exposing provider bodies or creating another account',async()=>{
 for(const [status,code] of [[401,'STRIPE_KEY_INVALID'],[403,'STRIPE_PERMISSIONS'],[409,'STRIPE_REQUEST_CONFLICT'],[400,'STRIPE_CONNECTION_UNAVAILABLE']]){
  const calls=[];
  const handler=createFamilyPaymentTestHandler({fetchImpl:async(url,o)=>{const u=new URL(url);calls.push({path:u.pathname,body:o.body});if(u.pathname==='/auth/v1/user')return Response.json({id:owner});if(u.pathname==='/rest/v1/rpc/naitea_payment_test_workspace')return Response.json({owner,account:null,services:[],trials:[]});assert.equal(u.pathname,'/v2/core/accounts');assert.equal(o.headers['Idempotency-Key'],'naitea-test-connect-v2-'+owner);return Response.json({error:{type:'invalid_request_error',message:'PRIVATE_provider_body '+env.NAITEA_STRIPE_TEST_SECRET_KEY}},{status,headers:{'Request-Id':'req_ConnectionTest'}});}});
  const response=await handler(req({action:'connect'}),env),result=await response.json();assert.equal(response.status,503);assert.equal(result.code,code);assert.deepEqual(result.diagnostic,{stage:'STRIPE_CREATE',stripe_status:status,stripe_request_id:'req_ConnectionTest'});assert(!/PRIVATE|rk_test_|sk_test_|acct_|Bearer/.test(JSON.stringify(result)));assert.equal(calls.filter(c=>c.path==='/v2/core/accounts').length,1);assert(!calls.some(c=>c.path.includes('naitea_payment_test_worker')));
 }
});

test('a failed account binding reports storage rather than an earlier successful Stripe response and never starts another create',async()=>{
 const calls=[];
 const handler=createFamilyPaymentTestHandler({fetchImpl:async(url,o)=>{const path=new URL(url).pathname;calls.push(path);if(path==='/auth/v1/user')return Response.json({id:owner});if(path==='/rest/v1/rpc/naitea_payment_test_workspace')return Response.json({owner,account:null,services:[],trials:[]});if(path==='/v2/core/accounts')return Response.json(account(),{status:201,headers:{'Request-Id':'req_CreateSuccess'}});if(path==='/rest/v1/rpc/naitea_payment_test_worker')return Response.json({message:'PRIVATE_database_details'},{status:403});throw Error('Unexpected follow-up');}});
 const response=await handler(req({action:'connect'}),env),result=await response.json();assert.equal(response.status,503);assert.equal(result.code,'STRIPE_CONNECTION_UNAVAILABLE');assert.deepEqual(result.diagnostic,{stage:'ACCOUNT_BIND'});assert(!JSON.stringify(result).includes('PRIVATE'));assert.equal(calls.filter(p=>p==='/v2/core/accounts').length,1);
});

test('non-JSON Stripe errors retain bounded diagnostics while invalid request references and unauthenticated callers reveal nothing extra',async()=>{
 const handler=createFamilyPaymentTestHandler({fetchImpl:async(url)=>{const path=new URL(url).pathname;return path==='/auth/v1/user'?Response.json({id:owner}):path==='/rest/v1/rpc/naitea_payment_test_workspace'?Response.json({owner,account:null,services:[],trials:[]}):new Response('PRIVATE upstream document',{status:401,headers:{'Request-Id':'https://private.example/secret'}});}});
 let response=await handler(req({action:'connect'}),env),result=await response.json();assert.equal(result.code,'STRIPE_KEY_INVALID');assert.deepEqual(result.diagnostic,{stage:'STRIPE_CREATE',stripe_status:401});assert(!/PRIVATE|private\.example/.test(JSON.stringify(result)));
 response=await handler(req({action:'connect'},{Authorization:''}),env);result=await response.json();assert.equal(response.status,401);assert.equal(result.diagnostic,undefined);
});

test('a refused connection saves only a redacted private last result and returns a public reason without the provider message',async()=>{
 let saved;
 const handler=createFamilyPaymentTestHandler({fetchImpl:async(url,o)=>{const path=new URL(url).pathname;if(path==='/auth/v1/user')return Response.json({id:owner});if(path==='/rest/v1/rpc/naitea_payment_test_workspace')return Response.json({owner,account:null,services:[],trials:[]});if(path==='/rest/v1/rpc/naitea_payment_test_connection_diagnostic'){saved=JSON.parse(o.body);assert.equal(o.headers.apikey,env.NAITEA_BOOKING_SUPABASE_SECRET);assert.equal(o.headers.Authorization,undefined);return Response.json(true);}assert.equal(path,'/v2/core/accounts');return Response.json({error:{code:'connect_profile_not_submitted',param:'defaults[currency]',message:'PRIVATE detail '+env.NAITEA_STRIPE_TEST_SECRET_KEY+' pro@example.test'}},{status:400,headers:{'Request-Id':'req_PrivateDiagnostic'}});}});
 const response=await handler(req({action:'connect'}),env),result=await response.json();assert.equal(response.status,503);assert.match(result.error,/profil Stripe Connect/);assert.equal(result.diagnostic.stripe_error_code,'connect_profile_not_submitted');assert.equal(result.diagnostic.stripe_parameter,'defaults.currency');assert(!/PRIVATE|rk_test_|example\.test/.test(JSON.stringify(result)));assert.equal(saved.p_owner,owner);assert.equal(saved.p_input.stage,'STRIPE_CREATE');assert.equal(saved.p_input.code,'connect_profile_not_submitted');assert(saved.p_input.message.includes('PRIVATE'));assert(!/rk_test_|example\.test/.test(saved.p_input.message));
});

test('failure to save the private diagnostic cannot hide or overwrite the original Stripe refusal',async()=>{
 const handler=createFamilyPaymentTestHandler({fetchImpl:async(url)=>{const path=new URL(url).pathname;if(path==='/auth/v1/user')return Response.json({id:owner});if(path==='/rest/v1/rpc/naitea_payment_test_workspace')return Response.json({owner,account:null,services:[],trials:[]});if(path==='/rest/v1/rpc/naitea_payment_test_connection_diagnostic')return Response.json({message:'PRIVATE storage failure'},{status:503});return Response.json({error:{code:'parameter_unknown',param:'defaults.currency',message:'PRIVATE native error'}},{status:400,headers:{'Request-Id':'req_OriginalStripe'}});}});
 const response=await handler(req({action:'connect'}),env),result=await response.json();assert.equal(response.status,503);assert.equal(result.diagnostic.stage,'STRIPE_CREATE');assert.equal(result.diagnostic.stripe_status,400);assert.equal(result.diagnostic.stripe_request_id,'req_OriginalStripe');assert.equal(result.diagnostic.stripe_error_code,'parameter_unknown');assert(!JSON.stringify(result).includes('PRIVATE'));
});
