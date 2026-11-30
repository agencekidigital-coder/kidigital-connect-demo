import test from 'node:test';
import assert from 'node:assert/strict';
import Period from '../assets/finance-period.js';
import finance from '../assets/pro-finance.js';
import {periodBounds,createFinancialSummaryHandler} from '../server/financial-summary.mjs';
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32)};
test('day, week, month, annual, rolling and inclusive custom calendar periods',()=>{
 assert.deepEqual(Period.selection('day','2026-11-30'),{from:'2026-11-30',to:'2026-11-30'});assert.deepEqual(Period.selection('week','2027-01-01'),{from:'2026-12-28',to:'2027-01-03'});assert.deepEqual(Period.selection('month','2028-02-29'),{from:'2028-02-01',to:'2028-02-29'});assert.deepEqual(Period.selection('year','2028-11-30'),{from:'2028-01-01',to:'2028-12-31'});assert.deepEqual(Period.selection('last30','2026-11-30'),{from:'2026-11-01',to:'2026-11-30'});assert.deepEqual(Period.selection('custom','2026-11-30','2026-10-25','2026-11-30'),{from:'2026-10-25',to:'2026-11-30'});
 assert.equal(Period.today('2026-11-30T23:10:00Z'),'2026-12-01');for(const values of [['2026-02-29','2026-03-01'],['2026-11-30','2026-11-29'],['2026-01-01','2027-01-02'],['bad','2026-11-30']])assert.throws(()=>Period.range(...values));
});
test('Paris midnight bounds include 23-hour and 25-hour days and preserve inclusive end day',()=>{
 const spring=periodBounds('2026-03-29','2026-03-29');assert.equal(spring.start,'2026-03-28T23:00:00.000Z');assert.equal(spring.end,'2026-03-29T22:00:00.000Z');assert.equal(Date.parse(spring.end)-Date.parse(spring.start),23*3600000);const autumn=periodBounds('2026-10-25','2026-10-25');assert.equal(Date.parse(autumn.end)-Date.parse(autumn.start),25*3600000);assert.equal(periodBounds('2026-12-31','2026-12-31').endDay,'2027-01-01');
});
function fixture({total=1200,changed=false,duplicate=false}={}){
 const calls=[],rows=Array.from({length:Math.min(total,2001)},(_,i)=>({family_id:(i+1).toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000',professional_id:owner,amount_cents:100,activity_date:'2026-02-12'}));
 const handler=createFinancialSummaryHandler({fetchImpl:async(input,init)=>{
  const u=new URL(input);calls.push({u,init});assert.equal(init.method,'GET');assert.equal(u.origin,env.SUPABASE_URL);if(u.pathname==='/auth/v1/user')return Response.json({id:owner});const table=u.pathname.split('/').at(-1),offset=Number(u.searchParams.get('offset'));assert.equal(u.searchParams.get('limit'),'500');const dataset=table==='naitea_family_import_history'?rows:[],n=dataset.length;
  const page=dataset.slice(duplicate&&offset?0:offset,(duplicate&&offset?0:offset)+500);return Response.json(page,{headers:{'Content-Range':(page.length?offset+'-'+(offset+page.length-1):'*')+'/'+(changed&&offset?n-1:n)}});
 }});return{calls,run:(query='?from=2026-01-01&to=2026-12-31')=>handler(new Request(origin+'/api/financial-summary'+query,{headers:{Authorization:'Bearer a.b.c'}}),env)};
}
test('annual reads paginate all verified records without adding imports to collected revenue',async()=>{
 const f=fixture(),response=await f.run(),data=await response.json();assert.equal(response.status,200);assert.equal(data.summary.importedCents,120000);assert.equal(data.summary.collectedCents,0);assert.deepEqual(data.period,{from:'2026-01-01',to:'2026-12-31'});assert.equal(f.calls.length,9);assert.deepEqual(finance.validatePayload(data,owner,data.period),data);assert.throws(()=>finance.validatePayload(data,owner,{from:'2026-11-01',to:'2026-11-30'}));assert.throws(()=>finance.validatePayload({...data,summary:{...data.summary,collectedCents:1}},owner,data.period));
 const imports=f.calls.filter(c=>c.u.pathname.endsWith('/naitea_family_import_history'));assert.deepEqual(imports.map(c=>c.u.searchParams.get('offset')),['0','500','1000']);for(const c of imports)assert.equal(c.u.searchParams.get('professional_id'),'eq.'+owner);
});
test('changed, duplicated and oversized period results fail visibly instead of returning partial figures',async()=>{
 for(const options of [{changed:true},{duplicate:true}]){const r=await fixture(options).run();assert.equal(r.status,503);assert.equal((await r.json()).summary,undefined);}const r=await fixture({total:2001}).run();assert.equal(r.status,409);assert.deepEqual(await r.json(),{error:'FINANCIAL_PERIOD_TOO_LARGE'});
});
test('malformed, mixed or out-of-range period parameters never call a provider',async()=>{
 for(const query of ['?from=2026-01-01','?from=2026-01-01&to=2026-12-31&owner=x','?month=2026-11&from=2026-01-01&to=2026-12-31','?from=2026-01-01&from=2026-02-01&to=2026-12-31','?from=2026-02-31&to=2026-12-31']){const f=fixture();assert.equal((await f.run(query)).status,400);assert.equal(f.calls.length,0);}
});
