import test from 'node:test';
import assert from 'node:assert/strict';
import {createTestInvoicesHandler} from '../server/test-invoices.mjs';
import {emptyBillingProfile,validBillingProfile,missingBillingFields,validBuyerAddress,invoiceRow,invoiceDocument,invoicePdf} from '../server/test-invoice-model.mjs';
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',version='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32),NAITEA_TEST_INVOICES_ENABLED:'true'};
const profile=()=>({...emptyBillingProfile(),name:'Camille Exemple',entity:'ei',street:'1 rue du Test',postalCode:'59000',city:'Lille',email:'pro@example.test',siren:'732829320',taxRegime:'franchise'});
const buyer=()=>({street:'2 rue Exemple',postalCode:'59000',city:'Lille',country:'France',addressOpposed:false});
const row=()=>({id,professional_id:owner,created_by:owner,year:2026,sequence:1,number:'TEST-2026-000001',source_kind:'appointment',source_id:id,document_type:'deposit',original_id:null,amount_cents:1500,net_cents:1500,vat_cents:0,created_at:'2026-11-29T12:00:00Z',is_test:true,snapshot:{seller:profile(),sellerVersion:version,buyer:{...buyer(),name:'Famille Exemple',email:'family@example.test'},source:{kind:'appointment',bookingId:id,title:'Massage bébé',startsAt:'2026-12-03T09:00:00Z',amountCents:1500,serviceTotalCents:5000,previousPaidCents:0,receivedOn:'2026-11-29',method:'stripe_test'}}});
const body=()=>({source_kind:'appointment',source_id:id,buyer_address:buyer(),expected_version:version,request_id:version});
const request=(path='/api/test-invoices',payload,headers={},method=payload?'POST':'GET')=>new Request(origin+path,{method,headers:{Origin:origin,Authorization:'Bearer a.b.c','Content-Type':'application/json',...headers},...(payload?{body:JSON.stringify(payload)}:{})});
function fixture(options={}){
 const calls=[];const handler=createTestInvoicesHandler({fetchImpl:async(input,init)=>{
  const u=new URL(input);calls.push({u,init});assert.equal(u.origin,env.SUPABASE_URL);assert.equal(init.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(init.headers.Authorization,'Bearer a.b.c');assert.equal(init.redirect,'manual');assert(!JSON.stringify(init).includes(env.NAITEA_BOOKING_SUPABASE_SECRET));
  if(u.pathname==='/auth/v1/user')return Response.json(options.user||{id:owner},{status:options.authStatus||200});
  if(init.method==='POST')return Response.json(options.result||{code:u.pathname.endsWith('profile')?'SAVED':'CREATED',version,id},{status:options.status||200});
  assert.equal(u.searchParams.get('professional_id'),'eq.'+owner);
  return Response.json(options.rows|| (u.pathname.endsWith('profiles')?[{professional_id:owner,details:profile(),version}]:[row()]));
 }});return {calls,handler,run:(r=request(),config=env)=>handler(r,config)};
}
test('billing identity has no invented business or tax regime and rejects hidden owner fields',()=>{
 const p=emptyBillingProfile();assert.equal(p.name,'');assert.equal(p.siren,'');assert.equal(p.entity,'unset');assert.equal(p.taxRegime,'unset');assert(validBillingProfile(p));assert(missingBillingFields(p).includes('Régime de TVA'));assert.deepEqual(missingBillingFields(profile()),[]);
 for(const changes of [{professional_id:owner},{siren:'123456789'},{siret:'73282932000000'},{city:'Lille\nprivate note'},{vatRate:19},{country:'Belgique'},{vatOnDebits:'true'}])assert(!validBillingProfile({...profile(),...changes}));
 assert(missingBillingFields({...profile(),taxRegime:'taxed'}).length);assert(missingBillingFields({...profile(),taxRegime:'exempt'}).length);
});
test('buyer address opposition is explicit and cannot smuggle other family or health data',()=>{
 assert(validBuyerAddress(buyer()));assert(validBuyerAddress({street:'',postalCode:'',city:'',country:'France',addressOpposed:true}));
 for(const b of [{...buyer(),addressOpposed:true},{...buyer(),childName:'Not allowed'},{...buyer(),postalCode:''},{...buyer(),country:'UK'}])assert(!validBuyerAddress(b));
});
test('document model preserves canonical amounts, tax, labels and strictly private details',()=>{
 const d=invoiceRow(row(),owner);assert.equal(d.amountCents,1500);assert.equal(d.type,'deposit');assert(!d.snapshot);assert(!JSON.stringify(d).includes('family@example.test'));assert(!JSON.stringify(d).includes('rue'));
 const pdfDoc=invoiceDocument(row(),owner);assert.equal(pdfDoc.totalCents,1500);assert.equal(pdfDoc.serviceTotalCents,5000);assert.equal(pdfDoc.connectedTest,true);assert.equal(pdfDoc.legal.live,false);
 const bytes=invoicePdf(row(),owner);assert(Buffer.from(bytes).subarray(0,8).toString().startsWith('%PDF-1.4'));assert(bytes.length>10000);
 for(const patch of [{professional_id:id},{is_test:false},{vat_cents:1},{amount_cents:5000},{sequence:2},{original_id:id}])assert.throws(()=>invoiceRow({...row(),...patch},owner));
 for(const patch of [{seller:{...profile(),taxRegime:'unset'}},{source:{...row().snapshot.source,amountCents:5000}},{buyer:{...row().snapshot.buyer,child:'Not allowed'}}])assert.throws(()=>invoiceRow({...row(),snapshot:{...row().snapshot,...patch}},owner));
});
test('billing APIs require explicit test flags, valid origin and verified user authentication',async()=>{
 for(const changes of [{NAITEA_TEST_INVOICES_ENABLED:'false'},{NAITEA_STRIPE_TEST_ENABLED:'false'},{NAITEA_STRIPE_TEST_SECRET_KEY:'sk_live_'+'x'.repeat(32)}]){const f=fixture();assert.equal((await f.run(request(undefined,body()),{...env,...changes})).status,423);assert.equal(f.calls.length,0);}
 const disabled=fixture();assert.equal((await disabled.run(request(),{...env,NAITEA_TEST_INVOICES_ENABLED:'false'})).status,200);
 for(const [headers,status]of [[{Authorization:''},401],[{Origin:'https://other.example'},403],[{'Sec-Fetch-Site':'cross-site'},403]]){const f=fixture();assert.equal((await f.run(request(undefined,body(),headers))).status,status);assert.equal(f.calls.length,0);}
 for(const options of [{authStatus:401},{user:{id:owner,is_anonymous:true}}]){const f=fixture(options);assert.equal((await f.run()).status,401);assert.equal(f.calls.length,1);}
});
test('profile and invoice lists apply RLS through the user JWT and return no source provider secrets',async()=>{
 const f=fixture(),p=await f.run(request('/api/billing-profile'));assert.equal(p.status,200);assert.equal((await p.json()).ownerId,owner);assert.match(p.headers.get('cache-control'),/private, no-store/);
 const docs=await (await f.run()).json();assert.equal(docs.documents.length,1);assert.equal(docs.documents[0].amountCents,1500);assert(!JSON.stringify(docs).includes('buyerEmail'));
 const detail=await (await f.run(request('/api/test-invoices/'+id))).json();assert.equal(detail.document.snapshot.buyer.email,'family@example.test');
 const pdf=await f.run(request('/api/test-invoices/'+id+'/pdf'));assert.equal(pdf.headers.get('content-type'),'application/pdf');assert.match(pdf.headers.get('content-disposition'),/TEST-2026-000001.pdf/);
 const wrong=fixture({rows:[{...row(),professional_id:id}]});assert.equal((await wrong.run()).status,503);
});
test('creating documents sends no client price or seller identity and repeats safely',async()=>{
 const f=fixture(),r=await f.run(request(undefined,body()));assert.equal(r.status,200);assert.equal((await r.json()).id,id);assert.deepEqual(JSON.parse(f.calls[1].init.body),{p_kind:'appointment',p_source:id,p_buyer:buyer(),p_expected_version:version,p_request:version});
 for(const patch of [{amount_cents:5000},{professional_id:owner},{source_kind:'gift'},{request_id:'invalid'},{expected_version:null}]){const x=fixture();assert.equal((await x.run(request(undefined,{...body(),...patch}))).status,400);assert.equal(x.calls.length,0);}
 const replay=fixture({result:{code:'ALREADY_CREATED',id}});assert.equal((await (await replay.run(request(undefined,body()))).json()).code,'ALREADY_CREATED');
 const save=fixture();assert.equal((await save.run(request('/api/billing-profile',{details:profile(),expected_version:null}))).status,200);
});
test('unsupported methods, parameters and formats do not reach a provider',async()=>{
 for(const [r,status]of [[request('/api/test-invoices?owner='+id),400],[request('/api/test-invoices/'+id+'/pdf',body()),405],[request(undefined,body(),{'Content-Type':'text/plain'}),415],[request('/api/billing-profile',{details:{...profile(),name:'x'.repeat(200)},expected_version:null}),400]]){const f=fixture();assert.equal((await f.run(r)).status,status);assert.equal(f.calls.length,0);}
});
test('database errors are mapped statically and do not disclose SQL or private provider data',async()=>{
 for(const [code,status]of [['BILLING_INCOMPLETE',409],['INVOICE_SOURCE_UNAVAILABLE',404],['INVOICE_RATE_LIMIT',429],['BILLING_INVALID',400]]){const f=fixture({status:400,result:{message:code,details:'must-not-leak'}}),r=await f.run(request(undefined,body()));assert.equal(r.status,status);assert.deepEqual(await r.json(),{error:code});}
 const f=fixture({status:500,result:{message:'secret must-not-leak'}}),r=await f.run(request(undefined,body()));assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'INVOICE_UNAVAILABLE'});
});
