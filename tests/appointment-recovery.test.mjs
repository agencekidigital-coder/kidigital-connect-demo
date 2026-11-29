import test from 'node:test';
import assert from 'node:assert/strict';
import {createAppointmentPaymentHandler} from '../server/appointment-checkout.mjs';
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',account='acct_Test',sid='cs_test_Existing';
const origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(32),NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'x'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'test_site_123456',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123456',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123456',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'x'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'x'.repeat(32)};
const request=(expire=false,headers={})=>new Request(origin+'/api/appointment-payment-sync',{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.b.c','Content-Type':'application/json',...headers},body:JSON.stringify({appointment_id:id,...(expire?{expire_test:true}:{})})});
function fixture(options={}){
 const calls=[];
 const payment={appointment_id:id,stripe_account_id:account,session_id:options.unbound?null:sid,amount_cents:1500,currency:'eur',state:options.state||'pending',created_at:'2026-11-29T14:44:16.071319+00:00'};
 let session={id:sid,livemode:false,mode:'payment',currency:'eur',amount_total:1500,client_reference_id:id,metadata:{naitea_kind:'appointment_test',naitea_appointment_id:id},status:'open',payment_status:'unpaid',...options.session};
 const handler=createAppointmentPaymentHandler({fetchImpl:async(url,opts={})=>{
  const u=new URL(url),method=opts.method||'GET';calls.push({url:u,method,headers:opts.headers,body:opts.body});
  if(u.pathname==='/auth/v1/user')return Response.json(options.auth||{id:owner});
  if(u.pathname==='/rest/v1/naitea_appointments'){
   assert.equal(u.searchParams.get('professional_id'),'eq.'+owner);
   return Response.json(options.foreign?[]:u.searchParams.get('select').includes('naitea_families')?[{id,naitea_families:{email:options.email||'contact@naitea.fr'}}]:[{id,professional_id:owner}]);
  }
  if(u.pathname==='/rest/v1/naitea_appointment_test_payments')return Response.json([{...payment}]);
  if(u.pathname==='/rest/v1/rpc/naitea_bind_appointment_checkout'){
   const body=JSON.parse(opts.body);assert.deepEqual(body,{p_appointment_id:id,p_account:account,p_session:sid});
   if(options.bindingRace){payment.state='paid';return Response.json(false);}
   payment.session_id=body.p_session;return Response.json(true);
  }
  if(u.pathname==='/rest/v1/rpc/naitea_settle_appointment_checkout'){
   const body=JSON.parse(opts.body);assert.equal(body.p_appointment_id,id);assert.equal(body.p_account,account);assert.equal(body.p_session,sid);assert.equal(body.p_amount,1500);assert.equal(body.p_currency,'eur');payment.state=body.p_outcome;
   return Response.json({code:body.p_outcome==='paid'?'ALREADY_SETTLED':'RELEASED'});
  }
  if(u.origin==='https://api.stripe.com'){
   assert.equal(opts.headers['Stripe-Account'],account);
   if(method==='GET'&&u.pathname==='/v1/checkout/sessions')return Response.json(options.list||{data:[session],has_more:false});
   if(method==='GET'&&u.pathname==='/v1/checkout/sessions/'+sid)return Response.json(session);
   if(method==='POST'&&u.pathname==='/v1/checkout/sessions/'+sid+'/expire'){
    if(options.expiryRace)return new Response(JSON.stringify({error:{type:'invalid_request_error'}}),{status:400});
    session={...session,status:'expired'};return Response.json(session);
   }
  }
  throw Error('Unexpected provider call');
 }});
 return {handler,calls,payment,run:async(expire=false)=>{const response=await handler(request(expire),env,'/api/appointment-payment-sync');return {status:response.status,body:await response.json()};}};
}
const stripeWrites=f=>f.calls.filter(c=>c.url.origin==='https://api.stripe.com'&&c.method==='POST');
const dbWrites=f=>f.calls.filter(c=>c.url.pathname.startsWith('/rest/v1/rpc/'));
test('unpaid bound Checkout exposes expiration without creating any session',async()=>{
 const f=fixture();assert.deepEqual(await f.run(),{status:200,body:{state:'pending',reason:'checkout_open',can_expire:true}});assert.equal(stripeWrites(f).length,0);assert.equal(dbWrites(f).length,0);
});
test('explicit abandonment expires only the existing unpaid test session and releases its reservation once',async()=>{
 const f=fixture();assert.deepEqual(await f.run(true),{status:200,body:{state:'expired'}});assert.equal(stripeWrites(f).length,1);assert.equal(stripeWrites(f)[0].url.pathname,'/v1/checkout/sessions/'+sid+'/expire');assert.equal(f.payment.state,'expired');
 assert.deepEqual(await f.run(true),{status:200,body:{state:'expired'}});assert.equal(stripeWrites(f).length,1);assert.equal(dbWrites(f).length,1);
});
test('a missing binding is repaired from one strictly matching existing Stripe session',async()=>{
 const f=fixture({unbound:true});assert.equal((await f.run()).body.can_expire,true);assert.equal(f.payment.session_id,sid);assert.equal(stripeWrites(f).length,0);
 const query=f.calls.find(c=>c.url.origin==='https://api.stripe.com'&&c.url.pathname==='/v1/checkout/sessions').url.searchParams;assert.equal(query.get('limit'),'20');assert.equal(query.get('created[gte]'),String(Math.floor(Date.parse(f.payment.created_at)/1000)-120));assert.equal(dbWrites(f).length,1);
});
test('an unbound recovered unpaid session can be explicitly expired without a second Checkout creation',async()=>{
 const f=fixture({unbound:true});assert.deepEqual(await f.run(true),{status:200,body:{state:'expired'}});assert.equal(stripeWrites(f).length,1);assert(stripeWrites(f)[0].url.pathname.endsWith('/expire'));assert.equal(f.payment.state,'expired');
});
test('no matching session never implies nonpayment and cannot release an unbound hold',async()=>{
 const f=fixture({unbound:true,list:{data:[],has_more:false}});assert.deepEqual(await f.run(true),{status:200,body:{state:'pending',reason:'session_missing',can_expire:false}});assert.equal(dbWrites(f).length,0);assert.equal(stripeWrites(f).length,0);
});
test('incomplete, ambiguous, foreign, live or wrong-amount session matches never enable cancellation',async()=>{
 const good={id:sid,livemode:false,mode:'payment',currency:'eur',amount_total:1500,client_reference_id:id,metadata:{naitea_kind:'appointment_test',naitea_appointment_id:id},status:'open',payment_status:'unpaid'};
 for(const list of [{data:[good],has_more:true},{data:[good,{...good,id:'cs_test_Other'}],has_more:false},{data:[{...good,amount_total:5000}],has_more:false},{data:[{...good,livemode:true}],has_more:false},{data:[{...good,client_reference_id:owner}],has_more:false},{data:[{...good,metadata:{naitea_kind:'workshop_test',naitea_appointment_id:id}}],has_more:false}]){
  const f=fixture({unbound:true,list});const r=await f.run(true);assert.equal(r.body.can_expire,false);assert.equal(dbWrites(f).length,0);assert.equal(stripeWrites(f).length,0);
 }
});
test('a concurrently paid session or appointment cannot be abandoned',async()=>{
 const paid=fixture({session:{status:'complete',payment_status:'paid'}});assert.deepEqual(await paid.run(true),{status:200,body:{state:'paid'}});assert.equal(stripeWrites(paid).length,0);
 const already=fixture({state:'paid'});assert.equal((await already.run(true)).body.state,'paid');assert.equal(stripeWrites(already).length,0);assert.equal(dbWrites(already).length,0);
 const racing=fixture({unbound:true,bindingRace:true});assert.equal((await racing.run(true)).body.state,'paid');assert.equal(stripeWrites(racing).length,0);
});
test('Stripe processing and expiration failures never release the appointment',async()=>{
 const processing=fixture({session:{status:'complete',payment_status:'unpaid'}});assert.deepEqual((await processing.run(true)).body,{state:'pending',reason:'stripe_pending',can_expire:false});assert.equal(stripeWrites(processing).length,0);assert.equal(dbWrites(processing).length,0);
 const racing=fixture({expiryRace:true});assert.equal((await racing.run(true)).status,503);assert.equal(dbWrites(racing).length,0);assert.equal(racing.payment.state,'pending');
});
test('unauthenticated, foreign-owner and non-test-family attempts cannot search or expire Stripe sessions',async()=>{
 const unauth=fixture();assert.equal((await unauth.handler(request(false,{Authorization:''}),env,'/api/appointment-payment-sync')).status,401);assert.equal(unauth.calls.length,0);
 for(const options of [{foreign:true},{email:'other@example.test'}]){const f=fixture({...options,unbound:true});assert([403,404].includes((await f.run(true)).status));assert.equal(f.calls.filter(c=>c.url.origin==='https://api.stripe.com').length,0);assert.equal(dbWrites(f).length,0);}
});
