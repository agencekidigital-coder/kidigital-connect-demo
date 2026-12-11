import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/gift-checkout-fixture.mjs';
import {A,B,SERVICE,ORIGIN} from './helpers/family-checkout-fixture.mjs';
import {giftCheckoutEnabled,giftCheckoutParams,GIFT_CHECKOUT_KIND} from '../server/gift-checkout.mjs';
import giftTools from '../assets/berceau-tools.js';
async function purchase(f,changes={}){const r=await f.start(f.input(changes));assert.equal(r.status,200,await r.clone().text());const result=await r.json();assert(result.url,result);const session=[...f.sessions.values()].find(s=>s.url===result.url);assert(session);return{...result,session,token:new URL(result.tracking,ORIGIN).searchParams.get('suivi'),id:session.client_reference_id};}
async function pay(f,p){p.session.status='complete';p.session.payment_status='paid';p.session.payment_intent='pi_'+p.id.replace(/-/g,'');const r=await f.event(p.session);assert.equal(r.status,200,await r.clone().text());}
test('gift test purchase: server pricing, immutable imported design, one issued code and branded confirmation, then refund and invalidation',async()=>{
 const f=await fixture();try{
  assert(giftCheckoutEnabled(f.env));const context=await f.handler(f.publicRequest(null,{'X-Naitea-Gift-Model':f.slug}),f.env);assert.equal(context.status,200);const c=await context.json();assert(c.available);assert(!JSON.stringify(c).includes('pro@example.test'));assert(!JSON.stringify(c).includes('acct_FamilyA'));
  const p=await purchase(f),row=await f.value('select to_jsonb(p)-\'document\' r from naitea_gift_checkout_private.purchases p where id=$1',[p.id]);
  assert.equal(row.state,'pending');assert.equal(row.code,null);const before=await(await f.receipt(p.token)).json();assert.equal(before.gift,null);assert.equal(f.emails.length,0);
  const params=giftCheckoutParams(row,ORIGIN,p.token);assert.equal(params.get('line_items[0][price_data][unit_amount]'),'10000');assert(!params.has('payment_method_types[0]'));assert(!params.has('application_fee_amount'));assert(!JSON.stringify([...params]).includes('Léa Exemple'));
  await f.q("update naitea_gift_private.models set document=jsonb_set(document,'{business}','\"Nouvelle activité\"'),published=false where professional_id=$1",[A]);
  await pay(f,p);const first=await(await f.receipt(p.token)).json();assert.equal(first.state,'paid');assert.equal(first.gift.recipient,'Léa Exemple');assert.equal(first.gift.buyerName,'Alex Exemple');assert.equal(first.gift.valueCents,10000);assert.match(first.gift.code,/^TEST-[A-F0-9]{32}$/);assert.equal(first.document.business,'Atelier public');assert.equal(first.document.design.imported.fonts.length,2);
  await pay(f,p);const second=await(await f.receipt(p.token,'verify')).json();assert.equal(second.gift.code,first.gift.code);assert.equal(f.emails.length,1);const email=f.emails[0];assert.match(email.subject,/bon cadeau de test/);assert.match(email.htmlContent,/email-logo/);assert.match(email.htmlContent,/email-button/);assert.match(email.textContent,/Léa Exemple/);assert.match(email.textContent,/TEST-/);assert.equal(email.to[0].email,'pro@example.test');assert(!email.htmlContent.includes('@@'));
  const own=await(await f.ownerRequest()).json();assert.equal(own.owner,A);assert.equal(own.purchases.length,1);assert.equal(new URL(own.purchases[0].path,ORIGIN).searchParams.get('suivi'),p.token);assert(!JSON.stringify(own).includes('return_hash'));
  const refund=await f.ownerRequest('refund',p.id);assert.equal(refund.status,200,await refund.clone().text());const receipt=await(await f.receipt(p.token)).json();assert.equal(receipt.refund,'succeeded');assert.equal(receipt.gift.balanceCents,0);assert.equal(f.refunds.size,1);assert.equal(f.emails.length,2);assert.match(f.emails[1].subject,/remboursement/);
  assert.equal((await f.ownerRequest('refund',p.id)).status,200);assert.equal(f.refunds.size,1);assert.equal(f.emails.length,2);
 }finally{await f.db.close();}
});
test('a paid receipt is usable in the gift simulator, keeps its stored value and stays blocked after refund',async()=>{
 const f=await fixture();try{
  const p=await purchase(f);await pay(f,p);const receipt=await(await f.receipt(p.token)).json(),gift=receipt.gift,now=new Date(),item={id:SERVICE,kind:'offer',priceCents:5000};
  assert.equal(gift.status,'active');assert(Number.isFinite(Date.parse(gift.issuedAt)));assert.deepEqual(gift.transactions,[]);
  assert.deepEqual(giftTools.quoteGift(gift,item,now),{ok:true,discountCents:5000,dueCents:0,balanceAfterCents:5000});
  const partial=giftTools.redeemGift(gift,item,'simulated-first',now),spent=giftTools.redeemGift(partial,item,'simulated-second',now);assert.equal(partial.balanceCents,5000);assert.equal(spent.balanceCents,0);assert.match(giftTools.quoteGift(spent,item,now).reason,/utilisé en totalité/);
  assert.equal((await(await f.receipt(p.token)).json()).gift.balanceCents,10000,'the use step remains a simulation and never changes the stored purchase');assert.equal(f.sessions.size,1);assert.equal(f.emails.length,1);
  assert.equal((await f.ownerRequest('refund',p.id)).status,200);const refunded=(await(await f.receipt(p.token)).json()).gift;assert.equal(refunded.status,'cancelled');assert.equal(giftTools.quoteGift(refunded,item,now).ok,false);
  const specific=await purchase(f,{offer:SERVICE,amount:9000});await pay(f,specific);const bound=(await(await f.receipt(specific.token)).json()).gift;
  assert.equal(giftTools.quoteGift(bound,{...item,priceCents:9000},now).ok,true);assert.match(giftTools.quoteGift(bound,{...item,id:B},now).reason,/réservé à l’accompagnement/);
 }finally{await f.db.close();}
});
test('gift retries reuse the exact request, survive an unbound Stripe response and never create a second session',async()=>{
 const f=await fixture();try{
  f.state.uncertainCreate=true;const input=f.input(),r=await f.start(input);assert.equal(r.status,200);const result=await r.json();assert(result.uncertain);assert(!result.url);assert.equal(f.sessions.size,1);const token=new URL(result.tracking,ORIGIN).searchParams.get('suivi');
  const retry=await(await f.start(input)).json();assert(retry.url);assert.equal(f.sessions.size,1);
  assert.equal((await f.start(f.input())).status,409);assert.equal(f.sessions.size,1);
  const session=[...f.sessions.values()][0];session.status='complete';session.payment_status='unpaid';assert.equal((await(await f.receipt(token,'verify')).json()).state,'pending');assert.equal(f.emails.length,0);
  session.payment_status='paid';session.payment_intent='pi_RecoveredGift';const paid=await(await f.receipt(token,'verify')).json();assert.equal(paid.state,'paid');assert(paid.gift.code);assert.equal(f.emails.length,1);
 }finally{await f.db.close();}
});
test('a definite Stripe rejection closes that purchase without silently retrying a payment',async()=>{
 const f=await fixture();try{
  f.state.rejectCreate=true;const input=f.input(),response=await(await f.start(input)).json(),token=new URL(response.tracking,ORIGIN).searchParams.get('suivi');assert.equal((await(await f.receipt(token)).json()).state,'failed');assert.equal(f.sessions.size,0);
  assert.equal((await f.start(input)).status,200);assert.equal(f.sessions.size,0);assert.equal(f.emails.length,0);
 }finally{await f.db.close();}
});
test('gift checkout rejects foreign identity, stale and forged prices, unsupported data and failed challenges before Stripe writes',async()=>{
 const f=await fixture();try{
  for(const changes of [{email:'parent@example.test'},{revision:B},{amount:100},{offer:B,amount:9000},{offer:SERVICE,amount:6000},{test:false},{privacy:'forged'},{account:'acct_Foreign'},{recipient:'<script>\u0000'},{challenge:'wrong'}]){const r=await f.start(f.input(changes));assert(r.status>=400,JSON.stringify(changes));}
  assert.equal(f.sessions.size,0);assert.equal(await f.value('select count(*)::integer r from naitea_gift_checkout_private.purchases'),0);
  const p=await purchase(f,{offer:SERVICE,amount:9000});assert.equal(p.session.amount_total,9000);assert.equal(p.session.metadata.naitea_kind,GIFT_CHECKOUT_KIND);
  const foreign=await f.ownerRequest('refund',p.id,'b.b.b');assert.equal(foreign.status,404);assert.equal(f.refunds.size,0);
  const invalid=new Request(ORIGIN+'/api/gift-payments',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json'},body:JSON.stringify(f.input())});assert.equal((await f.handler(invalid,f.env)).status,403);
  for(const [key,value]of [['NAITEA_GIFT_CHECKOUT_TEST_ENABLED','false'],['NAITEA_BETA_SETUP_ONLY','true'],['NAITEA_STRIPE_TEST_SECRET_KEY','sk_live_'+'x'.repeat(32)]])assert(!giftCheckoutEnabled({...f.env,[key]:value}));
 }finally{await f.db.close();}
});
test('signed notifications verify the connected account and actual session; a return or an unpaid session cannot issue a gift',async()=>{
 const f=await fixture();try{
  const p=await purchase(f);const originals={...p.session};
  for(const changes of [{livemode:true},{amount_total:1},{currency:'usd'},{metadata:{naitea_kind:GIFT_CHECKOUT_KIND,naitea_gift_purchase_id:B}},{client_reference_id:B}]){Object.assign(p.session,originals,changes,{status:'complete',payment_status:'paid',payment_intent:'pi_Invalid'});const r=await f.event({...p.session,metadata:originals.metadata});assert.equal(r.status,503);assert.equal(f.emails.length,0);}
  Object.assign(p.session,originals);assert.equal((await f.event(p.session,'checkout.session.completed','acct_FamilyB')).status,200);
  const forged=new Request(ORIGIN+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t=1,v1='+'a'.repeat(64)},body:JSON.stringify({livemode:false,account:'acct_FamilyA',data:{object:p.session}})});assert.equal((await f.webhook(forged,f.env)).status,400);
  assert.equal((await(await f.receipt(p.token)).json()).gift,null);await pay(f,p);assert.equal(f.emails.length,1);
 }finally{await f.db.close();}
});
test('explicit abandonment expires only the matching unpaid session; ambiguous lookups preserve a pending purchase',async()=>{
 const f=await fixture();try{
  const p=await purchase(f);f.state.payDuringExpire=true;const conflict=await(await f.receipt(p.token,'abandon')).json();assert.equal(conflict.state,'paid');assert(conflict.gift);assert.equal(f.emails.length,1);
  const p2=await purchase(f);assert.equal((await(await f.receipt(p2.token,'abandon')).json()).state,'expired');assert.equal(f.sessions.size,2);
  f.state.uncertainCreate=true;const r=await(await f.start(f.input())).json(),token=new URL(r.tracking,ORIGIN).searchParams.get('suivi');f.state.lookupIncomplete=true;assert.equal((await f.receipt(token,'abandon')).status,503);assert.equal(f.sessions.size,3);assert.equal((await(await f.receipt(token)).json()).state,'pending');
 }finally{await f.db.close();}
});
test('mail uncertainty and pending refunds never produce duplicate emails or a valid refunded gift',async()=>{
 const f=await fixture();try{
  f.state.mailUncertain=true;const p=await purchase(f);await pay(f,p);assert.equal(f.emails.length,1);await f.receipt(p.token,'verify');await pay(f,p);assert.equal(f.emails.length,1);assert.equal((await(await f.receipt(p.token)).json()).emailState,'uncertain');
  f.state.mailUncertain=false;f.state.refundPending=true;assert.equal((await f.ownerRequest('refund',p.id)).status,200);const pending=await(await f.receipt(p.token)).json();assert.equal(pending.refund,'pending');assert.equal(pending.gift.balanceCents,0);assert.equal(f.emails.length,1);
  const refund=[...f.refunds.values()][0];refund.status='succeeded';assert.equal((await f.event(refund,'refund.updated')).status,200);assert.equal(f.emails.length,2);assert.equal((await(await f.receipt(p.token)).json()).refund,'succeeded');
 }finally{await f.db.close();}
});
test('gift ledger grants no anonymous access or direct table writes and stops new purchases on revocation',async()=>{
 const f=await fixture();try{
  for(const role of ['anon','authenticated','service_role']){
   const can=await f.value("select has_table_privilege($1,'naitea_gift_checkout_private.purchases','select,insert,update,delete') r",[role]);assert.equal(can,false);
  }
  const granted=await f.value("select has_function_privilege('anon','public.naitea_prepare_gift_checkout(jsonb)','execute') r");assert.equal(granted,false);
  await f.q("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);assert.equal((await f.start(f.input())).status,409);assert.equal(f.sessions.size,0);
 }finally{await f.db.close();}
});
