import test from 'node:test';
import assert from 'node:assert/strict';
import {createFinancialSummaryHandler,monthBounds,summarizeFinancialRecords} from '../server/financial-summary.mjs';
import finance from '../assets/pro-finance.js';
const origin='https://beta.example.com',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',foreign='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const bid='cccccccc-cccc-4ccc-8ccc-cccccccccccc',aid='dddddddd-dddd-4ddd-8ddd-dddddddddddd',wid='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',other='ffffffff-ffff-4fff-8fff-ffffffffffff';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32)};
const paid=(amount=1500)=>({state:'paid',currency:'eur',amount_cents:amount,settled_at:'2026-11-29T10:00:00Z'});
function appointment(){return {id:aid,professional_id:owner,service_title:'Accompagnement sommeil',starts_at:'2026-12-02T09:00:00Z',price_cents:5000,status:'confirmed',payment_status:'paid',amount_paid_cents:1500,balance_due_cents:3500,naitea_appointment_test_payments:paid()};}
function workshop(){return {id:bid,workshop_id:wid,seats:1,status:'confirmed',payment_status:'paid',amount_paid_cents:2500,balance_due_cents:0,naitea_workshops:{id:wid,professional_id:owner,title:'Massage bébé',starts_at:'2026-11-29T09:00:00Z',price_cents:2500},naitea_workshop_test_payments:paid(2500)};}
function onsite(){const w=workshop();return {...w,id:other,seats:2,payment_status:'not_applicable',amount_paid_cents:0,balance_due_cents:0,naitea_workshops:{...w.naitea_workshops,price_cents:1000},naitea_workshop_test_payments:null};}
const receipt=(booking,kind)=>kind==='workshop'?{booking_id:booking.id,...booking.naitea_workshop_test_payments,naitea_bookings:booking}:{appointment_id:booking.id,...booking.naitea_appointment_test_payments,naitea_appointments:booking};
function records(){return {owner,period:monthBounds('2026-11'),workshops:[workshop(),onsite()],appointments:[],workshopPayments:[receipt(workshop(),'workshop')],appointmentPayments:[receipt(appointment(),'appointment')],imports:[{family_id:bid,professional_id:owner,amount_cents:12000,activity_date:'2026-11-12'},{family_id:aid,professional_id:owner,amount_cents:5000,activity_date:null}]};}
const req=(query='?month=2026-11',headers={},method='GET')=>new Request(origin+'/api/financial-summary'+query,{method,headers:{Authorization:'Bearer a.b.c',...headers}});
function fixture(options={}){
 const data=options.records||records(),calls=[];
 const tables={naitea_bookings:data.workshops,naitea_appointments:data.appointments,naitea_workshop_test_payments:data.workshopPayments,naitea_appointment_test_payments:data.appointmentPayments,naitea_family_import_history:data.imports,naitea_manual_receipts:data.manualEntries||[]};
 const handler=createFinancialSummaryHandler({fetchImpl:async(input,init)=>{
  const url=new URL(input);calls.push({url,init});assert.equal(init.method,'GET');assert.equal(url.origin,env.SUPABASE_URL);assert.equal(init.redirect,'manual');assert.equal(init.body,undefined);
  if(url.pathname==='/auth/v1/user')return Response.json(options.user===undefined?{id:owner}:options.user,{status:options.authStatus||200});
  const table=url.pathname.split('/').at(-1),rows=tables[table];assert(Array.isArray(rows),'No external provider or write allowed');
  const count=options.count===undefined?rows.length:options.count;
  return Response.json(rows,{status:options.providerStatus||200,headers:options.noCount?{}:{'Content-Range':(rows.length?'0-'+(rows.length-1):'*')+'/'+count}});
 }});
 return {handler,calls,run:async(request=req(),config=env)=>{const r=await handler(request,config);return {status:r.status,headers:r.headers,body:await r.json()};}};
}
test('financial periods follow Paris month boundaries across both daylight-saving changes',()=>{
 assert.deepEqual(monthBounds('2026-03'),{month:'2026-03',startDay:'2026-03-01',endDay:'2026-04-01',start:'2026-02-28T23:00:00.000Z',end:'2026-03-31T22:00:00.000Z'});
 assert.equal(monthBounds('2026-10').start,'2026-09-30T22:00:00.000Z');assert.equal(monthBounds('2026-10').end,'2026-10-31T23:00:00.000Z');assert.equal(monthBounds('2026-12').endDay,'2027-01-01');
 for(const value of ['2026-00','2026-13','2026-1','1999-12','2026-11&owner=x',null])assert.throws(()=>monthBounds(value));
});
test('payments and scheduled services use their own months without double-counting a deposit',()=>{
 const november=summarizeFinancialRecords(records());
 assert.equal(november.summary.receivedCents,4000);assert.equal(november.summary.depositsReceivedCents,1500);assert.equal(november.summary.bookedCents,4500);assert.equal(november.summary.paidForBookingsCents,2500);assert.equal(november.summary.balanceDueCents,2000);assert.equal(november.summary.estimatedCount,1);
 const december=summarizeFinancialRecords({...records(),period:monthBounds('2026-12'),appointments:[appointment()],workshops:[],appointmentPayments:[],workshopPayments:[],imports:[]});
 assert.equal(december.summary.receivedCents,0);assert.equal(december.summary.bookedCents,5000);assert.equal(december.summary.paidForBookingsCents,1500);assert.equal(december.summary.balanceDueCents,3500);assert.equal(december.summary.depositBalanceCents,3500);assert.equal(december.summary.onsiteDueCents,0);
 assert.equal(november.payments.find(p=>p.kind==='appointment').balanceDueCents,3500);
});
test('a paid workshop keeps its agreed total even after the current workshop price changes',()=>{
 const r=records();r.workshops[0].naitea_workshops.price_cents=9900;r.workshopPayments[0].naitea_bookings.naitea_workshops.price_cents=9900;
 const payload=summarizeFinancialRecords(r);assert.equal(payload.summary.bookedCents,4500);assert.equal(payload.payments.find(p=>p.kind==='workshop').totalCents,2500);
 const deposit=workshop();deposit.amount_paid_cents=1500;deposit.balance_due_cents=3500;deposit.naitea_workshop_test_payments=paid();deposit.naitea_workshops.price_cents=9900;
 assert.equal(summarizeFinancialRecords({...records(),workshops:[deposit],imports:[]}).summary.bookedCents,5000);
});
test('onsite and imported amounts never become verified Stripe receipts',()=>{
 const payload=summarizeFinancialRecords({...records(),workshops:[onsite()],workshopPayments:[],appointmentPayments:[]});
 assert.equal(payload.summary.receivedCents,0);assert.equal(payload.summary.bookedCents,2000);assert.equal(payload.summary.onsiteDueCents,2000);assert.equal(payload.summary.importedCents,12000);assert.equal(payload.summary.undatedImportedCents,5000);assert.equal(payload.payments.length,0);
 const current=onsite();current.balance_due_cents=1600;current.naitea_workshops.price_cents=1200;
 const saved=summarizeFinancialRecords({...records(),workshops:[current]});assert.equal(saved.summary.bookedCents,1600);assert.equal(saved.summary.estimatedCount,0);
});
test('free confirmed bookings count as reservations with no balance or paid transaction',()=>{
 const free=onsite();free.naitea_workshops.price_cents=0;
 const payload=summarizeFinancialRecords({...records(),workshops:[free],appointmentPayments:[],workshopPayments:[],imports:[]});assert.equal(payload.summary.confirmedCount,1);assert.equal(payload.summary.bookedCents,0);assert.equal(payload.summary.balanceCount,0);assert.equal(payload.payments.length,0);
});
test('confirmed-paid rows require their private verified payment and exact original amounts',()=>{
 for(const change of [w=>w.naitea_workshop_test_payments=null,w=>w.naitea_workshop_test_payments.state='pending',w=>w.naitea_workshop_test_payments.currency='usd',w=>w.amount_paid_cents=2600,w=>w.balance_due_cents=-1,w=>w.seats=0]){const r=records();change(r.workshops[0]);assert.throws(()=>summarizeFinancialRecords(r));}
 const a=appointment();a.price_cents=9900;assert.throws(()=>summarizeFinancialRecords({...records(),period:monthBounds('2026-12'),workshops:[],appointments:[a],imports:[]}));
});
test('pending and cancelled bookings never become confirmed revenue forecasts',()=>{
 for(const status of ['pending','cancelled','waiting']){const r=records();r.workshops[0].status=status;assert.throws(()=>summarizeFinancialRecords(r));}
 for(const state of ['pending','expired','failed']){const r=records();r.appointmentPayments[0].state=state;assert.throws(()=>summarizeFinancialRecords(r));}
});
test('foreign owners, broken relationships, duplicate rows and wrong periods fail closed',()=>{
 const cases=[r=>r.workshops[0].naitea_workshops.professional_id=foreign,r=>r.appointmentPayments[0].naitea_appointments.professional_id=foreign,r=>r.workshops[0].workshop_id=aid,r=>r.workshops.push(r.workshops[0]),r=>r.workshopPayments.push(r.workshopPayments[0]),r=>r.appointmentPayments[0].settled_at='2026-12-01T12:00:00Z',r=>r.workshops[0].naitea_workshops.starts_at='2026-12-01T12:00:00Z',r=>r.imports[0].professional_id=foreign,r=>r.imports[0].activity_date='2026-12-01'];
 for(const change of cases){const r=records();change(r);assert.throws(()=>summarizeFinancialRecords(r));}
});
test('financial API authenticates before all six reads and applies owner filters before their limits',async()=>{
 const f=fixture(),r=await f.run();assert.equal(r.status,200);assert.equal(f.calls.length,7);
 assert.equal(f.calls[0].init.headers.Authorization,'Bearer a.b.c');
 for(const c of f.calls.slice(1)){
  const table=c.url.pathname.split('/').at(-1),q=c.url.searchParams;
  assert.equal(q.get('limit'),'501');assert.equal(c.init.headers.Prefer,'count=exact');assert.equal(c.init.headers.apikey,env.NAITEA_BOOKING_SUPABASE_SECRET);assert(!/email|phone|child_|return_hash|session_id|stripe_account_id/.test(q.get('select')));
  const filter=table==='naitea_bookings'?'naitea_workshops.professional_id':table==='naitea_workshop_test_payments'?'naitea_bookings.naitea_workshops.professional_id':table==='naitea_appointment_test_payments'?'naitea_appointments.professional_id':'professional_id';assert.equal(q.get(filter),'eq.'+owner);
  if(table.includes('_test_payments')){assert.equal(q.get('state'),'eq.paid');assert(q.get('and').includes('settled_at.gte.2026-10-31T23:00:00.000Z'));assert(q.get('select').includes('!inner'));}
 }
 assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.headers.get('Vary'),'Authorization');assert.equal(r.body.mode,'test');
 assert.deepEqual(finance.validatePayload(r.body,owner,'2026-11'),r.body);
});
test('financial API rejects caller-selected owners, invalid periods, cross-site calls and write methods',async()=>{
 for(const query of ['', '?month=2026-11&owner='+foreign,'?month=2026-11&month=2026-12','?month=2026-13','?month=2026-11&limit=999']){const f=fixture();assert.equal((await f.run(req(query))).status,400);assert.equal(f.calls.length,0);}
 for(const headers of [{Origin:'https://other.example'},{'Sec-Fetch-Site':'cross-site'}]){const f=fixture();assert.equal((await f.run(req(undefined,headers))).status,403);assert.equal(f.calls.length,0);}
 for(const method of ['POST','PUT','PATCH','DELETE']){const f=fixture(),r=await f.run(req(undefined,{},method));assert.equal(r.status,405);assert.equal(r.headers.get('Allow'),'GET');assert.equal(f.calls.length,0);}
});
test('financial API rejects absent, forged or anonymous authentication before privileged reads',async()=>{
 for(const Authorization of ['', 'Bearer forged', 'Bearer '+'a'.repeat(8200)+'.b.c']){const f=fixture();assert.equal((await f.run(req(undefined,{Authorization}))).status,401);assert.equal(f.calls.length,0);}
 for(const options of [{authStatus:401},{user:{id:owner,is_anonymous:true}},{user:null},{user:{id:'invalid'}}]){const f=fixture(options);assert.equal((await f.run()).status,401);assert.equal(f.calls.length,1);}
});
test('financial API stays closed outside the configured test preview',async()=>{
 for(const changes of [{NAITEA_AUTH_ENABLED:'false'},{NAITEA_STRIPE_TEST_ENABLED:'false'},{NAITEA_BOOKINGS_ENABLED:'false'},{NAITEA_STRIPE_TEST_SECRET_KEY:'sk_live_'+'a'.repeat(32)}]){const f=fixture();assert.equal((await f.run(req(),{...env,...changes})).status,423);assert.equal(f.calls.length,0);}
 const f=fixture();assert.equal((await f.run(new Request('https://foreign.example/api/financial-summary?month=2026-11'))).status,423);
});
test('missing exact counts, truncated pages and provider errors cannot produce partial or zero totals',async()=>{
 for(const options of [{noCount:true},{count:501},{count:1000},{providerStatus:500},{authStatus:500}]){const f=fixture(options),r=await f.run();assert.equal(r.status,503);assert.equal(r.body.summary,undefined);assert.equal(JSON.stringify(r.body).includes(env.NAITEA_BOOKING_SUPABASE_SECRET),false);}
});
test('frontend rejects another account, another month, contradictory totals and duplicated payment rows',()=>{
 const payload=summarizeFinancialRecords(records());assert.throws(()=>finance.validatePayload(payload,foreign,'2026-11'));assert.throws(()=>finance.validatePayload(payload,owner,'2026-12'));
 const wrong=structuredClone(payload);wrong.summary.balanceDueCents++;assert.throws(()=>finance.validatePayload(wrong,owner,'2026-11'));
 const duplicate=structuredClone(payload);duplicate.payments.push(duplicate.payments[0]);assert.throws(()=>finance.validatePayload(duplicate,owner,'2026-11'));
});
test('frontend month navigation and month selection are stable across Paris midnight and year boundaries',()=>{
 assert.equal(finance.monthNow('2026-11-30T23:30:00Z'),'2026-12');assert.equal(finance.monthNow('2026-06-30T22:30:00Z'),'2026-07');assert.equal(finance.moveMonth('2026-12',1),'2027-01');assert.equal(finance.moveMonth('2027-01',-1),'2026-12');
});
