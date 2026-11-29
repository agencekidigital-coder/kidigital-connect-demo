import test from 'node:test';
import assert from 'node:assert/strict';
import {createManualReceiptsHandler,receiptArguments,validReceiptDate} from '../server/manual-receipts.mjs';
import {declaredBalance} from '../server/manual-balance.mjs';
import {summarizeFinancialRecords,monthBounds} from '../server/financial-summary.mjs';
import editor from '../assets/pro-manual-receipts.js';
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',rid='cccccccc-cccc-4ccc-8ccc-cccccccccccc',tid='dddddddd-dddd-4ddd-8ddd-dddddddddddd',correction='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32),NAITEA_MANUAL_RECEIPTS_ENABLED:'true'};
const body={kind:'appointment',booking_id:id,amount_cents:3500,received_on:'2026-11-29',method:'cash',expected_due_cents:3500,request_id:rid};
const request=(payload=body,path='/api/manual-receipts',headers={},method='POST')=>new Request(origin+path,{method,headers:{Origin:origin,Authorization:'Bearer a.b.c','Content-Type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(payload)}:{})});
function fixture(options={}){
 const calls=[];
 const handler=createManualReceiptsHandler({fetchImpl:async(input,init)=>{
  const url=new URL(input);calls.push({url,init});assert.equal(url.origin,env.SUPABASE_URL);assert.equal(init.redirect,'manual');assert.equal(init.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(init.headers.Authorization,'Bearer a.b.c');
  if(url.pathname==='/auth/v1/user'){assert.equal(init.method,'GET');return Response.json(options.user===undefined?{id:owner}:options.user,{status:options.authStatus||200});}
  assert.equal(init.method,'POST');assert(url.pathname.startsWith('/rest/v1/rpc/naitea_'));assert(!JSON.stringify(init).includes(env.NAITEA_BOOKING_SUPABASE_SECRET));
  if(options.networkError)throw Error('Unknown commit state');
  return Response.json(options.result||{code:'RECORDED',entry_id:rid},{status:options.status||200});
 }});return {handler,calls,run:async(req=request(),config=env)=>{const r=await handler(req,config);return{status:r.status,body:await r.json(),headers:r.headers};}};
}
test('money parsing preserves cents and rejects negative, exponent, empty or over-precise values',()=>{
 for(const [text,value] of [['35',3500],['35,50',3550],['0.01',1],['10,1',1010],['10000000',1_000_000_000]])assert.equal(editor.cents(text),value);
 for(const value of ['', '-1','1e3','35,001','10000000.01','0'])assert.throws(()=>editor.cents(value));
});
test('receipt arguments accept no owner, price, bank-verification or server-status overrides',()=>{
 assert.deepEqual(receiptArguments(body),{p_kind:'appointment',p_booking:id,p_amount:3500,p_received_on:'2026-11-29',p_method:'cash',p_expected_due:3500,p_request:rid});
 for(const values of [{...body,professional_id:owner},{...body,is_test:false},{...body,amount_cents:1.2},{...body,amount_cents:-1},{...body,received_on:'2026-02-31'},{...body,method:'stripe'},{...body,booking_id:'invalid'},{...body,kind:'gift'}])assert.throws(()=>receiptArguments(values));
 assert.equal(validReceiptDate('2028-02-29'),true);assert.equal(validReceiptDate('2026-02-29'),false);
 assert.deepEqual(receiptArguments({entry_id:rid,reason:'amount_error',request_id:correction},true),{p_entry:rid,p_reason:'amount_error',p_request:correction});
 assert.throws(()=>receiptArguments({entry_id:rid,reason:'A free medical note',request_id:correction},true));
});
test('manual receipt API forwards only the validated user JWT into its owner-checking database RPC',async()=>{
 const f=fixture(),r=await f.run();assert.equal(r.status,200);assert.deepEqual(r.body,{code:'RECORDED',entryId:rid,mode:'test'});assert.equal(f.calls.length,2);assert.equal(f.calls[1].url.pathname,'/rest/v1/rpc/naitea_record_manual_receipt');assert.deepEqual(JSON.parse(f.calls[1].init.body),receiptArguments(body));assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.headers.get('Vary'),'Authorization');
 const replay=fixture({result:{code:'ALREADY_RECORDED',entry_id:rid}});assert.equal((await replay.run()).body.code,'ALREADY_RECORDED');
 const c=fixture({result:{code:'CORRECTED',entry_id:correction}});assert.equal((await c.run(request({entry_id:rid,reason:'amount_error',request_id:correction},'/api/manual-receipts/correct'))).status,200);assert.equal(c.calls[1].url.pathname,'/rest/v1/rpc/naitea_correct_manual_receipt');
});
test('manual receipt API refuses missing authentication and anonymous identities before any write',async()=>{
 for(const headers of [{Authorization:''},{Authorization:'Bearer forged'}]){const f=fixture();assert.equal((await f.run(request(body,undefined,headers))).status,401);assert.equal(f.calls.length,0);}
 for(const options of [{user:null},{user:{id:owner,is_anonymous:true}},{authStatus:401}]){const f=fixture(options);assert.equal((await f.run()).status,401);assert.equal(f.calls.length,1);}
});
test('manual receipt API rejects cross-site, non-JSON, invalid-field and non-POST calls',async()=>{
 for(const [req,status] of [[request(body,undefined,{Origin:'https://other.example'}),403],[request(body,undefined,{'Sec-Fetch-Site':'cross-site'}),403],[request(body,undefined,{'Content-Type':'text/plain'}),415],[request({...body,owner}),400],[request(body,'/api/manual-receipts?owner='+owner),400],[request(body,undefined,{},'GET'),405]]){const f=fixture();assert.equal((await f.run(req)).status,status);assert.equal(f.calls.length,0);}
});
test('manual declarations remain disabled unless explicitly enabled in the configured test preview',async()=>{
 for(const changes of [{NAITEA_MANUAL_RECEIPTS_ENABLED:'false'},{NAITEA_STRIPE_TEST_ENABLED:'false'},{NAITEA_STRIPE_TEST_SECRET_KEY:'sk_live_'+'x'.repeat(32)},{NAITEA_BOOKINGS_ENABLED:'false'}]){const f=fixture();assert.equal((await f.run(request(),{...env,...changes})).status,423);assert.equal(f.calls.length,0);}
});
test('database conflicts are mapped to static errors and unknown provider details never leak',async()=>{
 for(const [message,status] of [['MANUAL_BALANCE_CHANGED',409],['MANUAL_UNAVAILABLE',404],['MANUAL_RATE_LIMIT',429],['MANUAL_INVALID',400]]){const f=fixture({status:400,result:{message,details:'must-not-leak'}});assert.deepEqual((await f.run()).body,{error:message});assert.equal((await f.run()).status,status);}
 for(const options of [{networkError:true},{status:500,result:{message:'secret query must-not-leak'}},{result:{code:'RECORDED',entry_id:'invalid'}},{result:{code:'unexpected',entry_id:rid}}]){const f=fixture(options),r=await f.run();assert.equal(r.status,503);assert.deepEqual(r.body,{error:'MANUAL_RECEIPT_UNAVAILABLE'});}
});
const target=(amount=3500)=>({id:tid,professional_id:owner,workshop_booking_id:null,appointment_id:id,quoted_total_cents:5000,manual_paid_cents:amount,is_test:true});
function a(amount=3500){return {id,professional_id:owner,service_title:'Séance de test',starts_at:'2026-12-03T09:00:00Z',price_cents:5000,status:'confirmed',payment_status:'paid',amount_paid_cents:1500,balance_due_cents:3500,naitea_appointment_test_payments:{state:'paid',amount_cents:1500,currency:'eur',settled_at:'2026-11-29T10:00:00Z'},naitea_manual_payment_targets:target(amount),naitea_families:{professional_id:owner,first_name:'Camille',last_name:'Exemple'}};}
const args=()=>({owner,period:monthBounds('2026-11'),workshops:[],appointments:[],workshopPayments:[],appointmentPayments:[{appointment_id:id,...a().naitea_appointment_test_payments,naitea_appointments:a()}],imports:[],manualEnabled:true});
function entry(amount=3500){return {id:rid,target_id:tid,professional_id:owner,created_by:owner,entry_type:'receipt',amount_cents:3500,method:'cash',received_on:'2026-11-29',created_at:'2026-11-29T11:00:00Z',reversed_at:null,reverses_id:null,reason:null,is_test:true,naitea_manual_payment_targets:{...target(amount),naitea_appointments:a(amount),naitea_bookings:null}};}
test('manual amounts close the outstanding balance without changing verified Stripe totals or deposit classification',()=>{
 const november=summarizeFinancialRecords({...args(),manualEntries:[entry()]});assert.equal(november.summary.receivedCents,1500);assert.equal(november.summary.depositsReceivedCents,1500);assert.equal(november.summary.manualReceivedCents,3500);assert.equal(november.payments[0].balanceDueCents,0);assert.equal(november.payments[0].amountCents,1500);assert.equal(november.payments[0].paidCents,5000);
 const december=summarizeFinancialRecords({...args(),period:monthBounds('2026-12'),appointments:[a()],appointmentPayments:[]});assert.equal(december.summary.bookedCents,5000);assert.equal(december.summary.paidForBookingsCents,5000);assert.equal(december.summary.balanceDueCents,0);assert.equal(december.summary.manualReceivedCents,0);
});
test('a linked correction excludes the old declaration and preserves both history rows',()=>{
 const original=entry(0);original.reversed_at='2026-11-29T12:00:00Z';const reverse={...entry(0),id:correction,entry_type:'correction',created_at:'2026-11-29T12:00:00Z',reverses_id:rid,reason:'amount_error'};
 const payload=summarizeFinancialRecords({...args(),appointmentPayments:[],manualEntries:[original,reverse]});assert.equal(payload.summary.manualReceivedCents,0);assert.equal(payload.summary.manualEntryCount,2);assert.equal(payload.manualEntries.length,2);
 assert.throws(()=>summarizeFinancialRecords({...args(),manualEntries:[original]}));assert.throws(()=>summarizeFinancialRecords({...args(),manualEntries:[{...reverse,amount_cents:1},original]}));
});
test('disabling new declarations keeps the existing ledger and its balances visible',()=>{
 const p=summarizeFinancialRecords({...args(),manualEnabled:false,manualEntries:[entry()]});assert.equal(p.manualReceiptsEnabled,false);assert.equal(p.manualReceiptsAvailable,true);assert.equal(p.summary.manualReceivedCents,3500);assert.equal(p.payments[0].balanceDueCents,0);assert.equal(p.manualEntries.length,1);
});
test('foreign targets, changed locked totals, non-test records or overpayments cannot enter a read model',()=>{
 for(const patch of [{professional_id:rid},{appointment_id:rid},{workshop_booking_id:rid},{quoted_total_cents:6000},{manual_paid_cents:3501},{is_test:false}])assert.throws(()=>declaredBalance({...target(),...patch},{owner,kind:'appointment',bookingId:id,totalCents:5000,onlinePaidCents:1500}));
 const foreign=entry();foreign.professional_id=rid;assert.throws(()=>summarizeFinancialRecords({...args(),manualEntries:[foreign]}));
});
