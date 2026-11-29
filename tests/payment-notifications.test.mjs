import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaymentNotificationsHandler} from '../server/payment-notifications.mjs';

const origin='https://beta.example.com';
const owner='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',foreign='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const wid='cccccccc-cccc-cccc-cccc-cccccccccccc',bid='dddddddd-dddd-dddd-dddd-dddddddddddd',aid='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+ 'a'.repeat(32),SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+ 'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'fake_secret_123',NAITEA_BOOKING_BREVO_KEY:'fake_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+ 'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+ 'd'.repeat(32)};
const request=(path='/api/payment-notifications',headers={},method='GET')=>new Request(origin+path,{method,headers:{Authorization:'Bearer aa.bb.cc',...headers}});
function workshop(){return {booking_id:bid,state:'paid',amount_cents:2500,currency:'eur',settled_at:'2026-11-29T09:00:00.000000+00:00',naitea_bookings:{id:bid,workshop_id:wid,payment_status:'paid',amount_paid_cents:2500,balance_due_cents:0,naitea_workshops:{id:wid,professional_id:owner,title:'Massage bébé',starts_at:'2026-12-05T09:00:00+00:00'}}};}
function appointment(){return {appointment_id:aid,state:'paid',amount_cents:1500,currency:'eur',settled_at:'2026-11-29T10:00:00Z',naitea_appointments:{id:aid,professional_id:owner,service_title:'Accompagnement sommeil',starts_at:'2026-12-02T09:00:00Z',payment_status:'paid',amount_paid_cents:1500,balance_due_cents:3500}};}
function setup({workshops=[workshop()],appointments=[appointment()],user={id:owner},authStatus=200,providerStatus=200}={}){
  const calls=[];
  const handler=createPaymentNotificationsHandler({fetchImpl:async(input,options)=>{
    const url=new URL(input);calls.push({url,options});
    assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');
    assert.equal(url.origin,env.SUPABASE_URL);assert.equal(options.body,undefined);
    if(url.pathname==='/auth/v1/user')return Response.json(user,{status:authStatus});
    if(url.pathname==='/rest/v1/naitea_workshop_test_payments')return Response.json(workshops,{status:providerStatus});
    if(url.pathname==='/rest/v1/naitea_appointment_test_payments')return Response.json(appointments,{status:providerStatus});
    throw Error('Unexpected API: no mutation, Stripe or email endpoint allowed');
  }});
  return {calls,handler};
}

test('payment feed requires the configured test preview and refuses calls while disabled',async()=>{
  for(const changes of [{NAITEA_AUTH_ENABLED:'false'},{NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'false'},{NAITEA_STRIPE_TEST_ENABLED:'false'},{NAITEA_STRIPE_TEST_SECRET_KEY:'sk_live_'+ 'c'.repeat(32)}]){
    const {handler,calls}=setup();assert.equal((await handler(request(),{...env,...changes})).status,423);assert.equal(calls.length,0);
  }
  const {handler,calls}=setup();assert.equal((await handler(new Request('https://other.example/api/payment-notifications'),env)).status,423);assert.equal(calls.length,0);
});
test('payment feed accepts only GET without caller-supplied identity or filters',async()=>{
  for(const method of ['POST','PATCH','DELETE','OPTIONS']){const {handler,calls}=setup();const r=await handler(request(undefined,{},method),env);assert.equal(r.status,405);assert.equal(r.headers.get('Allow'),'GET');assert.equal(calls.length,0);}
  for(const query of ['?owner='+foreign,'?professional_id='+foreign,'?payment_id='+bid,'?limit=1000','?access_token=aa.bb.cc']){const {handler,calls}=setup();assert.equal((await handler(request('/api/payment-notifications'+query),env)).status,400);assert.equal(calls.length,0);}
});
test('payment feed validates authentication with Supabase before privileged reads',async()=>{
  for(const authorization of ['', 'Bearer forged', 'Bearer '+ 'a'.repeat(8200)+'.b.c']){const {handler,calls}=setup();assert.equal((await handler(request(undefined,{Authorization:authorization}),env)).status,401);assert.equal(calls.length,0);}
  for(const user of [{id:owner,is_anonymous:true},{id:'invalid'},null]){const {handler,calls}=setup({user});assert.equal((await handler(request(),env)).status,401);assert.equal(calls.length,1);}
  const {handler,calls}=setup({authStatus:401});assert.equal((await handler(request(),env)).status,401);assert.equal(calls.length,1);
});
test('payment feed rejects cross-site browser requests without contacting providers',async()=>{
  for(const headers of [{Origin:'https://foreign.example'},{'Sec-Fetch-Site':'cross-site'}]){const {handler,calls}=setup();assert.equal((await handler(request(undefined,headers),env)).status,403);assert.equal(calls.length,0);}
});
test('payment feed filters both private payment tables by verified owner before their limit',async()=>{
  const {handler,calls}=setup();const r=await handler(request(),env);assert.equal(r.status,200);assert.equal(calls.length,3);
  assert.equal(calls[0].options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(calls[0].options.headers.Authorization,'Bearer aa.bb.cc');
  for(const call of calls.slice(1)){
    const q=call.url.searchParams,isWorkshop=call.url.pathname.includes('workshop');
    assert.equal(q.get(isWorkshop?'naitea_bookings.naitea_workshops.professional_id':'naitea_appointments.professional_id'),'eq.'+owner);
    assert.equal(q.get('state'),'eq.paid');assert.equal(q.get('settled_at'),'not.is.null');assert.equal(q.get('limit'),'101');
    assert.equal(q.get('order'),'settled_at.desc,'+(isWorkshop?'booking_id':'appointment_id')+'.asc');
    assert(q.get('select').includes(isWorkshop?'naitea_bookings!inner':'naitea_appointments!inner'));
    if(isWorkshop)assert(q.get('select').includes('naitea_workshops!inner'));
    assert(!/parent_|email|phone|return_hash|session_id|stripe_account_id/.test(q.get('select')));
    assert.equal(call.options.headers.apikey,env.NAITEA_BOOKING_SUPABASE_SECRET);assert.equal(call.options.headers.Authorization,undefined);
  }
});
test('payment feed returns sanitized full payments and deposits in settlement order without provider secrets',async()=>{
  const w=workshop();w.session_id='must-not-leak';w.return_hash='must-not-leak';w.naitea_bookings.parent_email='must-not-leak';
  const {handler}=setup({workshops:[w]});const response=await handler(request(),env),body=await response.json();
  assert.deepEqual(body,{ownerId:owner,mode:'test',hasMore:false,notifications:[
    {id:'appointment:'+aid,kind:'appointment',bookingId:aid,title:'Accompagnement sommeil',amountCents:1500,balanceDueCents:3500,occurredAt:'2026-11-29T10:00:00.000Z',startsAt:'2026-12-02T09:00:00.000Z'},
    {id:'workshop:'+bid,kind:'workshop',bookingId:bid,title:'Massage bébé',amountCents:2500,balanceDueCents:0,occurredAt:'2026-11-29T09:00:00.000Z',startsAt:'2026-12-05T09:00:00.000Z'}
  ]});
  assert(!JSON.stringify(body).includes('must-not-leak'));
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Vary'),'Authorization');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
});
test('payment feed fails closed on foreign or mismatched joined owners and bookings',async()=>{
  const badWorkshop=workshop();badWorkshop.naitea_bookings.naitea_workshops.professional_id=foreign;
  const badAppointment=appointment();badAppointment.naitea_appointments.professional_id=foreign;
  const mismatched=workshop();mismatched.naitea_bookings.workshop_id=aid;
  const missing=workshop();missing.naitea_bookings=null;
  for(const options of [{workshops:[badWorkshop]},{appointments:[badAppointment]},{workshops:[mismatched]},{workshops:[missing]}]){
    const {handler}=setup(options);const r=await handler(request(),env);assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'PAYMENT_NOTIFICATIONS_UNAVAILABLE'});
  }
});
test('pending, failed, expired or unverified rows can never become payment notifications',async()=>{
  for(const state of ['pending','failed','expired',null]){const {handler}=setup({workshops:[{...workshop(),state}]});const r=await handler(request(),env);assert.equal(r.status,503);assert.equal((await r.json()).notifications,undefined);}
  const unpaid=appointment();unpaid.naitea_appointments.payment_status='pending';const {handler}=setup({appointments:[unpaid]});assert.equal((await handler(request(),env)).status,503);
});
test('payment feed rejects malformed dates, amounts, currency and titles',async()=>{
  for(const patch of [{amount_cents:0},{amount_cents:-1},{amount_cents:1.5},{amount_cents:Number.MAX_SAFE_INTEGER},{currency:'usd'},{settled_at:null},{settled_at:'yesterday'},{appointment_id:'invalid'}]){
    const {handler}=setup({appointments:[{...appointment(),...patch}]});assert.equal((await handler(request(),env)).status,503);
  }
  for(const patch of [{balance_due_cents:-1},{balance_due_cents:0.5},{amount_paid_cents:5000},{service_title:''},{service_title:'x'.repeat(251)},{starts_at:'invalid'},{starts_at:null}]){
    const a=appointment();Object.assign(a.naitea_appointments,patch);const {handler}=setup({appointments:[a]});assert.equal((await handler(request(),env)).status,503);
  }
});
test('payment feed deduplicates repeat confirmations and keeps identical settlement ordering',async()=>{
  const a=appointment(),w=workshop();w.settled_at=a.settled_at;
  const {handler}=setup({workshops:[w,w],appointments:[a,a]});
  const first=await (await handler(request(),env)).json(),second=await (await handler(request(),env)).json();
  assert.equal(first.notifications.length,2);assert.deepEqual(first,second);assert.equal(first.notifications[0].kind,'appointment');
  const conflict=appointment();conflict.naitea_appointments.service_title='Different';const broken=setup({appointments:[a,conflict]});assert.equal((await broken.handler(request(),env)).status,503);
});
test('payment feed returns the latest 100 verified notifications and explicitly signals truncation',async()=>{
  const rows=Array.from({length:101},(_,i)=>{const a=appointment(),id=i.toString(16).padStart(8,'0')+'-0000-0000-0000-000000000000';a.appointment_id=id;a.naitea_appointments.id=id;a.settled_at=new Date(Date.UTC(2026,10,29,0,i)).toISOString();return a;});
  const {handler}=setup({appointments:rows,workshops:[]});const r=await handler(request(),env),body=await r.json();assert.equal(r.status,200);assert.equal(body.notifications.length,100);assert.equal(body.hasMore,true);assert.equal(body.notifications[0].bookingId,rows[100].appointment_id);assert.equal(body.notifications.at(-1).bookingId,rows[1].appointment_id);
});
test('empty feed is valid but provider failures never masquerade as an empty history',async()=>{
  const empty=setup({workshops:[],appointments:[]});assert.deepEqual(await (await empty.handler(request(),env)).json(),{ownerId:owner,mode:'test',notifications:[],hasMore:false});
  for(const options of [{providerStatus:500},{authStatus:500},{workshops:{}},{appointments:Array(102).fill(appointment())}]){
    const {handler}=setup(options);const r=await handler(request(),env);assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'PAYMENT_NOTIFICATIONS_UNAVAILABLE'});
  }
});
