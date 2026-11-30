import test from 'node:test';
import assert from 'node:assert/strict';
import {createBillingAddressHandler} from '../server/billing-address.mjs';
import refs from '../assets/billing-tax-references.js';
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',revision='c'.repeat(32),origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32),NAITEA_TEST_INVOICES_ENABLED:'true'};
const address={street:'1 rue du Test',postalCode:'59000',city:'Lille',country:'France',addressOpposed:false};
const payload={family_id:id,details:address,expected_revision:revision};
const request=(query='?family_id='+id,body,headers={})=>new Request(origin+'/api/billing-address'+query,{method:body?'POST':'GET',headers:{Authorization:'Bearer a.b.c',Origin:origin,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
function fixture(options={}){const calls=[];const handler=createBillingAddressHandler({fetchImpl:async(input,init)=>{const u=new URL(input);calls.push({u,init});assert.equal(u.origin,env.SUPABASE_URL);assert.equal(init.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(init.headers.Authorization,'Bearer a.b.c');assert(!JSON.stringify(init).includes(env.NAITEA_BOOKING_SUPABASE_SECRET));if(u.pathname==='/auth/v1/user')return Response.json(options.user||{id:owner});assert.equal(init.method,'POST');return Response.json(options.data||(u.pathname.endsWith('save_family_billing_address')?{code:'SAVED',revision}:{familyId:id,details:address,revision,source:'family',updatedAt:'2026-11-30T10:00:00Z'}),{status:options.status||200});}});return{calls,run:(r=request(),config=env)=>handler(r,config)};}
test('legal references separate the franchise from conditional exemptions and link to official texts',()=>{
 assert.equal(refs.find(r=>r.id==='franchise').regime,'franchise');assert.match(refs.find(r=>r.id==='franchise').mention,/293 B/);for(const r of refs){assert(['www.legifrance.gouv.fr','bofip.impots.gouv.fr'].includes(new URL(r.url).hostname));assert(r.mention.length<300);if(r.id!=='franchise')assert.equal(r.regime,'exempt');}assert.match(refs.find(r=>r.id==='training').note,/attestation/);
});
test('address reads and writes forward the verified user identity and strictly scoped arguments',async()=>{
 const f=fixture(),r=await f.run();assert.equal(r.status,200);assert.deepEqual((await r.json()).details,address);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(JSON.parse(f.calls[1].init.body),{p_kind:'family',p_source:id});
 const s=fixture();assert.equal((await s.run(request('',payload))).status,200);assert.deepEqual(JSON.parse(s.calls[1].init.body),{p_family:id,p_details:address,p_expected_revision:revision});const p=fixture();assert.equal((await p.run(request('?source_kind=manual&source_id='+id))).status,200);
});
test('cross-origin calls, forged identities and unexpected data never reach a write RPC',async()=>{
 for(const [r,status]of [[request('',payload,{Origin:'https://other.test'}),403],[request('',payload,{Authorization:''}),401],[request('',{...payload,professional_id:owner}),400],[request('',{...payload,details:{...address,child:'private'}}),400],[request('?family_id='+id+'&owner='+owner),400],[request('?source_kind=family&source_id='+id),400]]){const f=fixture();assert.equal((await f.run(r)).status,status);assert.equal(f.calls.length,0);}
 const a=fixture({user:{id:owner,is_anonymous:true}});assert.equal((await a.run()).status,401);assert.equal(a.calls.length,1);
});
test('disabling invoice writes preserves private address reads and refuses updates',async()=>{
 const f=fixture(),config={...env,NAITEA_TEST_INVOICES_ENABLED:'false'};assert.equal((await f.run(request(),config)).status,200);const s=fixture();assert.equal((await s.run(request('',payload),config)).status,423);assert.equal(s.calls.length,0);
});
test('invalid or unrelated address responses and provider details do not leak',async()=>{
 for(const data of [{familyId:owner,details:address,revision,source:'family',updatedAt:null},{familyId:id,details:{...address,child:'private'},revision,source:'family',updatedAt:null}])assert.equal((await fixture({data}).run()).status,503);
 const e=await fixture({status:400,data:{message:'BILLING_ADDRESS_CHANGED',details:'must-not-leak'}}).run(request('',payload));assert.equal(e.status,409);assert.deepEqual(await e.json(),{error:'BILLING_ADDRESS_CHANGED'});const x=await fixture({status:500,data:{message:'secret',details:'private'}}).run();assert.equal(x.status,503);assert.deepEqual(await x.json(),{error:'BILLING_ADDRESS_UNAVAILABLE'});
});

test('Owned reservation address is returned privately with its source',async()=>{const r=await fixture({data:{familyId:id,details:address,revision,source:'reservation',updatedAt:'2026-11-30T10:00:00Z'}}).run(request('?source_kind=appointment&source_id='+id));assert.equal(r.status,200);assert.equal((await r.json()).source,'reservation');assert.match(r.headers.get('cache-control'),/private, no-store/);});
