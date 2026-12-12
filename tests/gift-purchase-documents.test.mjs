import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {fixture} from './helpers/gift-checkout-fixture.mjs';
import {A,B,ORIGIN} from './helpers/family-checkout-fixture.mjs';
import {emptyBillingProfile} from '../server/test-invoice-model.mjs';
import {giftPurchaseDocument} from '../server/gift-purchase-document.mjs';
const address={street:'12 rue Exemple',postalCode:'75001',city:'Paris',country:'France',addressOpposed:false};
const seller={...emptyBillingProfile(),name:'Camille Exemple',entity:'ei',street:'1 rue Fictive',postalCode:'69001',city:'Lyon',email:'seller@example.test',siren:'732829320',taxRegime:'taxed',vatId:'FR44732829320'};
async function configure(f,{mode='single',known=true,enabled=true,token='a.a.a'}={}){return f.owner(new Request(ORIGIN+'/api/gift-booking-payments',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({action:'billing',enabled,mode,known})}),f.env);}
async function buy(f,changes={}){const input=f.input(changes),response=await f.start(input);assert.equal(response.status,200,await response.clone().text());const r=await response.json();assert(r.url,JSON.stringify(r));const session=[...f.sessions.values()].find(s=>s.url===r.url);return{input,session,id:session.client_reference_id,token:new URL(r.tracking,ORIGIN).searchParams.get('suivi')};}
async function pay(f,p){Object.assign(p.session,{status:'complete',payment_status:'paid',payment_intent:'pi_'+p.id.replaceAll('-','')});const r=await f.event(p.session);assert.equal(r.status,200,JSON.stringify(f.calls.filter(c=>c.sqlError)));}
test('gift invoice is snapshotted, numbered and attached once only after verified payment; refund attaches an immutable credit',async()=>{
 const f=await fixture();try{
  assert.equal((await configure(f)).status,409,'missing legal identity cannot issue a document');
  await f.q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[A,seller]);
  assert.equal((await configure(f)).status,200);
  const context=await(await f.handler(f.publicRequest(null,{'X-Naitea-Gift-Model':f.slug}),f.env)).json();assert.equal(context.invoice,true);assert(!JSON.stringify(context).includes(seller.street));
  assert.equal((await f.start(f.input())).status,409,'billing address is required before Checkout');
  const p=await buy(f,{billing:address});assert.equal(f.emails.length,0);assert.equal(await f.value('select count(*)::int r from naitea_gift_checkout_private.documents'),0);
  await f.q("update public.naitea_billing_profiles set details=jsonb_set(details,'{name}','\"Modified later\"'),version=gen_random_uuid() where professional_id=$1",[A]);
  await pay(f,p);const email=f.emails[0];assert.equal(f.emails.length,1,JSON.stringify(f.calls.filter(c=>c.sqlError)));assert.equal(email.attachment.length,1);assert.match(email.attachment[0].name,/^TEST-\d{4}-000001.pdf$/);assert.match(email.textContent,/Facture de bon cadeau de test/);assert.equal(email.to[0].email,'pro@example.test');
  const row=await f.value("select to_jsonb(d) r from naitea_gift_checkout_private.documents d where purchase_id=$1 and event='confirmed'",[p.id]),doc=giftPurchaseDocument(row,A,p.id,'confirmed');assert.equal(doc.seller.name,seller.name);assert.equal(doc.legal.tax.netCents,8333);assert.equal(doc.legal.tax.vatCents,1667);assert.equal(row.pdf,email.attachment[0].content);
  const pdf=Buffer.from(row.pdf,'base64');assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.equal(row.sha256,createHash('sha256').update(pdf).digest('hex'));assert.equal(row.pdf.length<262144,true);
  await pay(f,p);await f.receipt(p.token,'verify');assert.equal(f.emails.length,1);assert.equal(await f.value('select count(*)::int r from naitea_gift_checkout_private.documents'),1);
  const publicReceipt=await(await f.receipt(p.token)).json();assert(!JSON.stringify(publicReceipt).includes(address.street));assert(!JSON.stringify(publicReceipt).includes(seller.street));assert(!JSON.stringify(publicReceipt).includes('billing_snapshot'));
  const r=await f.ownerRequest('refund',p.id);assert.equal(r.status,200);assert.equal(f.emails.length,2);assert.match(f.emails[1].textContent,/Avoir de bon cadeau/);const credit=await f.value("select to_jsonb(d) r from naitea_gift_checkout_private.documents d where purchase_id=$1 and event='refunded'",[p.id]);assert.equal(credit.original_number,row.number);assert.notEqual(credit.number,row.number);assert.deepEqual(credit.snapshot,row.snapshot);assert.equal(giftPurchaseDocument(credit,A,p.id,'refunded').legal.tax.vatCents,1667);assert.equal(credit.pdf,f.emails[1].attachment[0].content);
  await f.ownerRequest('refund',p.id);assert.equal(f.emails.length,2);assert.equal(await f.value('select count(*)::int r from naitea_gift_checkout_private.documents'),2);
  const own=await(await f.ownerRequest()).json();assert.deepEqual(own.metrics,{created:1,offeredCents:10000,refundedCents:10000,usedCents:0});assert.equal(own.purchases[0].document_number,row.number);assert(!JSON.stringify(own).includes(address.street));
  assert.throws(()=>giftPurchaseDocument({...row,professional_id:B},A,p.id,'confirmed'));assert.throws(()=>giftPurchaseDocument(row,A,B,'confirmed'));
 }finally{await f.db.close();}
});
test('multiple-purpose receipts omit VAT, address opposition is explicit, uncertain delivery and rejected archival never resend',async()=>{
 const f=await fixture();try{
  await f.q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[A,seller]);assert.equal((await configure(f,{mode:'multiple',known:false})).status,200);
  const opposed={street:'',postalCode:'',city:'',country:'France',addressOpposed:true},p=await buy(f,{billing:opposed});
  const changed=await f.start({...p.input,billing:address});assert.equal(changed.status,503);assert.equal(f.sessions.size,1);
  f.state.mailUncertain=true;await pay(f,p);assert.equal(f.emails.length,1);const row=await f.value("select to_jsonb(d) r from naitea_gift_checkout_private.documents d where purchase_id=$1",[p.id]),doc=giftPurchaseDocument(row,A,p.id,'confirmed');assert.equal(doc.legal.tax.netCents,null);assert.equal(doc.legal.tax.vatCents,null);assert.equal(doc.buyer.addressOpposed,true);assert.match(f.emails[0].textContent,/Reçu d’achat/);
  await f.receipt(p.token,'verify');assert.equal(f.emails.length,1);assert.equal((await(await f.receipt(p.token)).json()).emailState,'uncertain');
  f.state.mailUncertain=false;const p2=await buy(f,{billing:address});f.override((url,options,base)=>String(url).endsWith('/naitea_gift_checkout_document')&&JSON.parse(options.body).p_pdf?Response.json({error:'Synthetic archive failure'},{status:503}):base(url,options));Object.assign(p2.session,{status:'complete',payment_status:'paid',payment_intent:'pi_ArchiveBlocked'});assert.equal((await f.receipt(p2.token,'verify')).status,200);assert.equal(f.emails.length,1,'no confirmation may claim an attachment that was not archived');assert.equal((await(await f.receipt(p2.token)).json()).emailState,'waiting');await f.receipt(p2.token,'verify');assert.equal(f.emails.length,1);f.override(null);await f.receipt(p2.token,'verify');assert.equal(f.emails.length,2);assert.equal(f.emails[1].attachment.length,1);await f.receipt(p2.token,'verify');assert.equal(f.emails.length,2);
  for(const role of ['anon','authenticated','service_role'])for(const table of ['documents','billing_settings'])assert.equal(await f.value("select has_table_privilege($1,$2,'select,insert,update,delete') r",[role,'naitea_gift_checkout_private.'+table]),false);
  for(const role of ['anon','authenticated'])assert.equal(await f.value("select has_function_privilege($1,'public.naitea_gift_checkout_document(uuid,text,text,text)','execute') r",[role]),false);
  for(const name of ['context_v1(uuid)','prepare_v1(jsonb)','billing_status(uuid)'])assert.equal(await f.value("select has_function_privilege('authenticated',$1,'execute') r",['naitea_gift_checkout_private.'+name]),false);
  assert.equal((await configure(f,{mode:'single',known:false})).status,409);
 }finally{await f.db.close();}
});
test('gift metrics cover the complete owner ledger, count only paid purchases and isolate accounts',async()=>{
 const f=await fixture();try{
  const p=await buy(f);await pay(f,p);const before=(await(await f.ownerRequest()).json());assert.equal(before.metrics.created,1);
  await f.q(`insert into naitea_gift_checkout_private.purchases(professional_id,model_slug,model_revision,document,request_id,request_fingerprint,return_hash,recipient,sender_name,recipient_name,message,title,amount_cents,months,stripe_account,state,code,paid_at,gift_expires_at,payment_intent,mail_state)
   select professional_id,model_slug,model_revision,document,gen_random_uuid(),repeat('a',64),encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),recipient,sender_name,recipient_name,message,title,amount_cents,months,stripe_account,'paid','TEST-'||upper(replace(gen_random_uuid()::text,'-','')),paid_at,gift_expires_at,payment_intent,'accepted' from naitea_gift_checkout_private.purchases cross join generate_series(1,35) where id=$1`,[p.id]);
  const own=await(await f.ownerRequest()).json();assert.equal(own.purchases.length,30);assert.equal(own.metrics.created,36);assert.equal(own.metrics.offeredCents,360000);const other=await(await f.ownerRequest(null,null,'b.b.b')).json();assert.equal(other.metrics.created,0);assert.deepEqual(other.purchases,[]);assert(!JSON.stringify(other).includes(p.id));
  assert.equal(f.emails.length,1,'loading counters never sends mail');assert.equal(f.sessions.size,1);
 }finally{await f.db.close();}
});
