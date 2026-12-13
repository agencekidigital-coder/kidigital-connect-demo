import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fixture,A,B,LINK,WORKSHOP,ORIGIN} from './helpers/family-checkout-fixture.mjs';
import {fixture as giftFixture} from './helpers/gift-checkout-fixture.mjs';
import {emptyBillingProfile,invoiceDocument} from '../server/test-invoice-model.mjs';
const address={street:'12 rue Exemple',postalCode:'75001',city:'Paris',country:'France',addressOpposed:false};
const seller={...emptyBillingProfile(),name:'Camille Exemple',entity:'ei',street:'1 rue Fictive',postalCode:'69001',city:'Lyon',email:'seller@example.test',siren:'732829320',taxRegime:'taxed',vatId:'FR44732829320'};
const formAddress={billing_street:address.street,billing_postal_code:address.postalCode,billing_city:address.city};
const ownerRequest=(body=null,token='a.a.a')=>new Request(ORIGIN+'/api/family-booking-payments',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{Origin:ORIGIN,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
async function configure(f,enabled=true){const m=await(await f.ownerHandler(ownerRequest(),f.env)).json();return f.ownerHandler(ownerRequest({action:'billing',enabled,version:m.billing.version,profileVersion:m.billing.profileVersion}),f.env);}
async function identity(f,details=seller){await f.q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[A,details]);assert.equal((await configure(f)).status,200);}
async function checkout(f,kind='appointment',overrides={}){const r=await f.submit(kind,{...formAddress,...overrides});assert.equal(r.status,303,await r.clone().text());const s=[...f.sessions.values()].find(s=>s.url===r.headers.get('Location'));assert(s);return s;}
async function pay(f,s){Object.assign(s,{status:'complete',payment_status:'paid',payment_intent:'pi_'+s.client_reference_id.replaceAll('-','')});const r=await f.event(s);assert.equal(r.status,200,JSON.stringify(f.calls.filter(c=>c.sqlError)));}
const row=(f,id,event='confirmed')=>f.value('select to_jsonb(i) r from naitea_family_checkout_private.documents d join public.naitea_test_invoices i on i.id=d.document_id where d.checkout_id=$1 and d.event=$2',[id,event]);

test('appointment deposit invoice freezes both identities, exact tax and PDF, attaches once, then credits only a verified refund',async()=>{
 const f=await fixture();try{
  assert.equal((await configure(f)).status,409);await identity(f);
  const s=await checkout(f);assert.equal(f.emails.length,0);assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),0);
  await f.q("update public.naitea_billing_profiles set details=jsonb_set(details,'{name}','\"Modified later\"'),version=gen_random_uuid() where professional_id=$1",[A]);
  await pay(f,s);assert.equal(f.emails.length,1,JSON.stringify(f.calls.filter(c=>c.sqlError)));assert.equal(f.emails[0].attachment.length,1);assert.match(f.emails[0].textContent,/Facture d’acompte de test/);
  const d=await row(f,s.client_reference_id),doc=invoiceDocument(d,A);assert.equal(d.document_type,'deposit');assert.equal(d.amount_cents,2700);assert.equal(d.net_cents,2250);assert.equal(d.vat_cents,450);assert.equal(d.snapshot.seller.name,seller.name);assert.equal(d.snapshot.buyer.street,address.street);assert.equal(d.snapshot.source.serviceTotalCents,9000);assert.equal(doc.serviceTotalCents,9000);
  const pdf=Buffer.from(f.emails[0].attachment[0].content,'base64');assert.equal(pdf.subarray(0,5).toString(),'%PDF-');const archive=await f.value('select jsonb_build_object(\'sha\',sha256,\'pdf\',encode(pdf,\'base64\')) r from naitea_invoice_private.pdf_archives where document_id=$1',[d.id]);assert.equal(archive.sha,createHash('sha256').update(pdf).digest('hex'));assert.equal(Buffer.from(archive.pdf,'base64').equals(pdf),true);
  await pay(f,s);assert.equal(f.emails.length,1);assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),1);
  const download=await f.ownerHandler(ownerRequest({action:'document',id:s.client_reference_id,event:'confirmed'}),f.env);assert.equal(download.status,200);assert.equal(Buffer.from(await download.arrayBuffer()).equals(pdf),true);assert.equal(download.headers.get('cache-control'),'private, no-store');assert.equal((await f.ownerHandler(ownerRequest({action:'document',id:s.client_reference_id,event:'confirmed'},'b.b.b'),f.env)).status,404);
  f.state.refundPending=true;assert.equal((await f.ownerHandler(ownerRequest({action:'refund',id:s.client_reference_id}),f.env)).status,200);assert.equal(await row(f,s.client_reference_id,'cancelled'),undefined);assert.equal(f.emails.length,1);
  const refund=[...f.refunds.values()][0];refund.status='succeeded';assert.equal((await f.event(refund,'refund.updated')).status,200);const credit=await row(f,s.client_reference_id,'cancelled');assert.equal(credit.original_id,d.id);assert.equal(credit.amount_cents,2700);assert.equal(credit.net_cents,2250);assert.equal(credit.snapshot.seller.name,seller.name);assert.equal(credit.snapshot.originalNumber,d.number);assert.equal(f.emails.length,2);assert.match(f.emails[1].textContent,/Avoir de test/);assert.match(f.emails[1].attachment[0].name,/000002.pdf$/);assert.equal(invoiceDocument(credit,A).type,'credit');
  await f.event(refund,'refund.updated');assert.equal(f.emails.length,2);assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),2);
  const workspace=await(await f.ownerHandler(ownerRequest(),f.env)).json();assert.deepEqual(new Set(workspace.checkouts[0].documents.map(d=>d.event)),new Set(['confirmed','cancelled']));assert(!JSON.stringify(workspace).includes(address.street));assert(!JSON.stringify(workspace).includes(seller.street));
 }finally{await f.db.close();}
});

test('workshop full payment and multi-seat deposits invoice only the agreed Stripe amount; onsite choice collects no billing address',async()=>{
 const f=await fixture();try{
  await identity(f,{...seller,taxRegime:'franchise',vatId:''});
  const s=await checkout(f,'workshop',{seats:'2'});assert.equal(s.amount_total,3000);await pay(f,s);const d=await row(f,s.client_reference_id);assert.equal(d.document_type,'deposit');assert.equal(d.amount_cents,3000);assert.equal(d.net_cents,3000);assert.equal(d.vat_cents,0);assert.equal(d.snapshot.source.serviceTotalCents,10000);
  assert.equal((await f.ownerHandler(ownerRequest({action:'refund',id:s.client_reference_id}),f.env)).status,200);
  await f.q("update public.naitea_workshops set payment_mode='online',deposit_cents=null where id=$1",[WORKSHOP]);const full=await checkout(f,'workshop',{seats:'2',payment_quote:'online:'});await pay(f,full);assert.equal((await row(f,full.client_reference_id)).document_type,'invoice');assert.equal((await row(f,full.client_reference_id)).amount_cents,10000);
  await f.ownerHandler(ownerRequest({action:'refund',id:full.client_reference_id}),f.env);
  await f.q("update public.naitea_workshops set payment_mode='choice' where id=$1",[WORKSHOP]);assert.equal((await f.submit('workshop',{payment_method:'onsite',payment_quote:'choice:',payment_test_ack:'no'})).status,200);assert.equal(f.sessions.size,2);
 }finally{await f.db.close();}
});

test('billing address, settings version and ownership fail closed, retries cannot change buyer address and old payments are not backfilled',async()=>{
 const f=await fixture();try{
  const old=await f.submit('appointment');assert.equal(old.status,303);const oldSession=[...f.sessions.values()][0];await pay(f,oldSession);assert.equal(f.emails[0].attachment,undefined);
  await f.q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[A,seller]);const initial=await(await f.ownerHandler(ownerRequest(),f.env)).json();await configure(f);
  assert.equal((await f.ownerHandler(ownerRequest({action:'billing',enabled:false,version:initial.billing.version,profileVersion:initial.billing.profileVersion}),f.env)).status,409);
  const nextSlot=f.slot.rule_id+'|'+f.slot.modality+'|'+new Date(Date.parse(f.slot.starts_at)+120*60000).toISOString();assert.equal((await f.submit('appointment',{slot:nextSlot})).status,400);assert.equal(f.sessions.size,1);
  const request=randomUUID(),post={slot:nextSlot,request_key:request},s=await checkout(f,'appointment',post);assert.equal((await f.submit('appointment',{...post,...formAddress})).status,303);assert.equal(f.sessions.size,2);
  assert.equal((await f.submit('appointment',{...post,...formAddress,billing_street:'13 rue Autre'})).status,503);assert.equal(f.sessions.size,2);
  await pay(f,oldSession);assert.equal(f.emails.length,1);assert.equal(await row(f,oldSession.client_reference_id),undefined);
  await configure(f,false);await pay(f,s);assert.equal(f.emails.length,2);assert.equal(f.emails[1].attachment.length,1,'an accepted checkout retains its original document after the setting is disabled');
  for(const name of ['billing_settings','documents'])await assert.rejects(f.db.transaction(async tx=>{await tx.exec('set local role service_role');return tx.query('select * from naitea_family_checkout_private.'+name);}),/permission denied/);
 }finally{await f.db.close();}
});

test('PDF archival can recover before an email attempt; provider uncertainty never resends or reissues a document',async()=>{
 const f=await fixture();try{
  await identity(f);const s=await checkout(f);f.state.invoiceArchiveFailure=true;await pay(f,s);assert.equal(f.emails.length,0);assert.equal(await f.value('select mail_state r from naitea_family_checkout_private.checkouts where id=$1',[s.client_reference_id]),'waiting');assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),1);
  f.state.mailUncertain=true;assert.equal((await f.ownerHandler(ownerRequest({action:'verify',id:s.client_reference_id}),f.env)).status,200);assert.equal(f.emails.length,1);assert.equal(await f.value('select mail_state r from naitea_family_checkout_private.checkouts where id=$1',[s.client_reference_id]),'uncertain');assert.equal(await f.value('select count(*)::int r from naitea_invoice_private.pdf_archives'),1);
  f.state.mailUncertain=false;await pay(f,s);await f.ownerHandler(ownerRequest({action:'verify',id:s.client_reference_id}),f.env);assert.equal(f.emails.length,1);assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),1);
 }finally{await f.db.close();}
});

test('a late payment held for review issues no booking invoice but still sends its refund confirmation',async()=>{
 const f=await fixture();try{
  await identity(f);const s=await checkout(f);await f.ownerHandler(ownerRequest({action:'expire',id:s.client_reference_id}),f.env);await pay(f,s);
  assert.equal(await f.value('select review_required r from naitea_family_checkout_private.checkouts where id=$1',[s.client_reference_id]),true);assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),0);assert.equal(f.emails.length,0);
  assert.equal((await f.ownerHandler(ownerRequest({action:'refund',id:s.client_reference_id}),f.env)).status,200);assert.equal(f.emails.length,1);assert.equal(f.emails[0].attachment,undefined);assert.match(f.emails[0].subject,/remboursement/);
 }finally{await f.db.close();}
});

test('using a gift invoices only an online complement, and a fully covered booking creates no second purchase invoice',async()=>{
 const f=await giftFixture();try{
  f.env.NAITEA_GIFT_REDEMPTION_TEST_ENABLED='true';await f.db.exec('update naitea_gift_redeem_private.settings set enabled=true');await identity(f);
  async function gift(amount){const input=f.input({amount}),r=await(await f.start(input)).json(),s=[...f.sessions.values()].find(s=>s.url===r.url);await pay(f,s);return(await(await f.receipt(new URL(r.tracking,ORIGIN).searchParams.get('suivi'))).json()).gift.code;}
  const code=await gift(5000),s=await checkout(f,'appointment',{gift_code:code,gift_expected:'5000',gift_balance_method:'online'});await pay(f,s);const d=await row(f,s.client_reference_id);assert.equal(d.amount_cents,4000);assert.equal(d.document_type,'complement');assert.equal(d.snapshot.source.previousPaidCents,5000);assert.equal(invoiceDocument(d,A).previousPaidCents,5000);
  const covered=await gift(10000),slot=f.slot.rule_id+'|'+f.slot.modality+'|'+new Date(Date.parse(f.slot.starts_at)+120*60000).toISOString();const r=await f.submit('appointment',{slot,gift_code:covered,gift_expected:'9000',gift_balance_method:'onsite'});assert.equal(r.status,303,await r.clone().text());assert.equal(await f.value('select count(*)::int r from naitea_family_checkout_private.documents'),1);assert.equal(f.sessions.size,3,'no cash session and no second invoice for a fully covered booking');
 }finally{await f.db.close();}
});

test('the older invoice outbox cannot rediscover a booking invoice or its refund and send a second email',async()=>{
 const f=await fixture({email:'contact@naitea.fr'});try{
  await identity(f);await f.q('insert into naitea_invoice_private.automation_settings(professional_id,enabled,approved_profile_version,activated_at) select professional_id,true,version,now()-interval \'1 minute\' from public.naitea_billing_profiles where professional_id=$1',[A]);
  const s=await checkout(f);await pay(f,s);
  const claim=()=>f.db.transaction(async tx=>{await tx.exec('set local role service_role');return(await tx.query("select public.naitea_claim_invoice_delivery('contact@naitea.fr') r")).rows[0].r;});
  assert.equal(await claim(),null);assert.equal(await f.value('select count(*)::int r from naitea_invoice_private.delivery_jobs'),0);
  await f.ownerHandler(ownerRequest({action:'refund',id:s.client_reference_id}),f.env);assert.equal(await claim(),null);assert.equal(await f.value('select count(*)::int r from naitea_invoice_private.delivery_jobs'),0);assert.equal(f.emails.length,2);
 }finally{await f.db.close();}
});

test('native PostgreSQL serializes duplicate payment confirmations into one invoice number and archive',async t=>{
 const f=await fixture();let clients=[];try{
  if(!f.db.nativeConfig){t.skip('Requires the disposable native PostgreSQL fixture');return;}
  await identity(f);const s=await checkout(f),{Client}=createRequire(import.meta.url)('pg');
  clients=[new Client(f.db.nativeConfig),new Client(f.db.nativeConfig)];for(const c of clients){await c.connect();await c.query('set role service_role');}
  await f.q('begin');await f.q('select naitea_private.schedule_lock($1)',[A]);
  const input={account:s._account,session:s.id,amount:s.amount_total,currency:'eur',outcome:'paid',paymentIntent:'pi_NativeBooking'};
  const pending=clients.map(c=>c.query("select public.naitea_family_checkout_worker('settle',null,$1,$2) r",[s.client_reference_id,input]));
  await new Promise(resolve=>setTimeout(resolve,80));await f.q('commit');const replies=await Promise.all(pending);assert(replies.every(r=>r.rows[0].r.state==='paid'));
  assert.equal(await f.value('select count(*)::int r from public.naitea_test_invoices'),1);assert.equal(await f.value('select sequence r from naitea_invoice_private.counters'),1);
  await f.ownerHandler(ownerRequest({action:'verify',id:s.client_reference_id}),f.env);assert.equal(f.emails.length,1);assert.equal(await f.value('select count(*)::int r from naitea_invoice_private.pdf_archives'),1);
 }finally{await Promise.all(clients.map(c=>c.end()));await f.db.close();}
});
