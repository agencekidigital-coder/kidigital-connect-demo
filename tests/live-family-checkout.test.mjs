import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {fixture} from './helpers/gift-checkout-fixture.mjs';
import {A,B,SERVICE,WORKSHOP,LINK} from './helpers/family-checkout-fixture.mjs';
import {emptyBillingProfile} from '../server/test-invoice-model.mjs';
import {STRIPE_LIVE_PLATFORM as platform} from '../server/stripe-live-config.mjs';

const origin='https://naitea.fr',account='acct_LiveSeller';
const address={street:'12 rue Exemple',postalCode:'75001',city:'Paris',country:'France',addressOpposed:false};
const seller={...emptyBillingProfile(),name:'Camille Exemple',entity:'ei',street:'1 rue Fictive',postalCode:'69001',city:'Lyon',email:'seller@example.test',siren:'732829320',taxRegime:'taxed',vatId:'FR44732829320'};
async function setup(){
 const f=await fixture();
 const {q,value,db}=f;
 await q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[A,seller]);
 await q("insert into naitea_gift_checkout_private.billing_settings(professional_id,enabled,tax_mode,tax_known) values($1,true,'multiple',false)",[A]);
 await q('update naitea_live_payments_private.settings set enabled=true,platform_account=$1,connect_delivery_at=now(),snapshot_delivery_at=now()',[platform]);
 await q("insert into naitea_live_payments_private.connections(professional_id,platform_account,account_id,card_status,payout_status,requirements_due) values ($1,$2,$3,'active','active',false)",[A,platform,account]);
 await q("insert into naitea_live_payments_private.preferences(professional_id,enabled,invoice_prefix,next_sequence,numbering_confirmed) values ($1,true,'FAC',1,true)",[A]);
 await q("insert into naitea_live_payments_private.offers(professional_id,kind,offer_id,enabled,approved) values ($1,'appointment',$2,true,true),($1,'workshop',$3,true,true),($1,'gift',$4,true,true)",[A,SERVICE,WORKSHOP,f.slug]);
 const rpc=(act,x={})=>value('select public.naitea_live_checkout($1,$2) r',[act,x]);
 const policy=(await value('select naitea_family_private.policy($1) r',[A])).version;
 const draft=(kind,x={})=>({kind,input:{request:randomUUID(),email:'parent@example.test',returnHash:randomUUID().replaceAll('-','')+'a'.repeat(32),billing:address,liveAck:true,
  ...(kind==='gift'?{slug:f.slug,revision:f.revision,amount:6000,offer:null,recipient:'Léa',sender:'Marie',message:'Pour toi',privacy:'gift-live-v1'}:
   {offer:kind==='appointment'?LINK:WORKSHOP,policy,legal:null,privacy:'family-privacy-2026-12-06',mode:'deposit',
   ...(kind==='appointment'?{rule:f.slot.rule_id,start:new Date(f.slot.starts_at).toISOString(),modality:f.slot.modality,duration:60,first:'Alex',last:'Exemple',phone:'+33612345678',coparent:'unsure',visitAddress:null,deposit:2700,price:9000}:
   {seats:2,price:5000,deposit:1500,details:{first_name:'Alex',last_name:'Exemple',phone:'+33612345678',coparent:false,coparent_first_name:null,coparent_last_name:null,child:false,child_first_name:null,child_age:null,newsletter:false}})}),...x}});
 const hold=async d=>{const held=await rpc('prepare',d);assert.equal(held?.code,'HELD',JSON.stringify(held?.code));return held.order};
 const pay=async (o,ev='paid')=>{
  const id=o.id.replaceAll('-',''),session='cs_live_'+id,intent=ev==='expired'?null:'pi_'+id;
  await rpc('bind',{id:o.id,account,session,amount:o.amount_cents});
  const revision=await value('select revision r from naitea_live_payments_private.orders where id=$1',[o.id]);
  return value('select public.naitea_live_payment_event($1,$2,$3,$4,$5) r',[account,o.id,session,intent,{event:'evt_'+randomUUID().replaceAll('-',''),type:ev==='refund'?'charge.refunded':ev==='expired'?'checkout.session.expired':'checkout.session.completed',amount:o.amount_cents,revision,currency:'eur',state:ev==='expired'?'expired':'paid',refunded:ev==='refund'?o.amount_cents:0,refundPending:false,review:false}]);
 };
 return {...f,rpc,draft,hold,pay};
}

test('live holds, verified deposits, owner refunds and invoice sequence stay distinct from test payments',async()=>{
 const f=await setup();
 try {
  for(const kind of ['appointment','workshop']){
   const draft=f.draft(kind);const o=await f.hold(draft);
   assert.equal((await f.hold(draft)).id,o.id);
   assert.equal(o.amount_cents,kind==='appointment'?2700:3000);
   const from=' from public.naitea_'+(kind==='appointment'?'appointments':'bookings')+' where id=$1';
   assert.equal(await f.value('select (status=\'pending\' and not is_test) r'+from,[o.id]),true);
   await f.pay(o);await f.pay(o);
   assert.equal(await f.value('select balance_due_cents r'+from,[o.id]),o.total_cents-o.amount_cents);
   assert.equal(await f.rpc('refund',{owner:B,id:o.id,amount:o.amount_cents}),null);
   assert.ok(await f.rpc('refund',{owner:A,id:o.id,amount:o.amount_cents}));
   await f.pay(o,'refund');
   assert.equal(await f.value('select status r'+from,[o.id]),'cancelled');
  }
  assert.equal(await f.value('select count(*)::int r from naitea_family_private.mail_jobs where model ? \'live_order\''),4);
  assert.deepEqual((await f.q('select number from naitea_live_payments_private.documents order by number')).map(x=>x.number),['FAC-000001','FAC-000002','FAC-000003','FAC-000004']);
  assert.equal(await f.value('select count(*)::int r from naitea_family_checkout_private.checkouts'),0);
 }finally{await f.db.close()}
});

test('gift balance, expired hold release, on-site complement and cancellation without a charge',async()=>{
 const f=await setup();
 try{
  const {env,fetchImpl}=mock(f);
  const handler=createLivePaymentConnectHandler({fetchImpl});
  const giftView=(authorization,method='GET')=>handler(new Request(origin+'/api/live-payment-connect?view=gifts',{
   method,headers:authorization?{Authorization:authorization}:{}
  }),env);
  const dashboard=async(authorization='Bearer a.a.a')=>{
   const response=await giftView(authorization);
   assert.equal(response.status,200,errors(f));
   const data=await response.json();
   assert.doesNotMatch(JSON.stringify(data),/cs_live_|acct_|pi_|NTA-|example\.test|suivi=/i);
   return data;
  };
  assert.equal((await giftView()).status,401);
  assert.equal((await giftView('Bearer a.a.a','POST')).status,400);
  const buy=await f.hold(f.draft('gift'));await f.pay(buy);
  const code=await f.value('select gift_code r from naitea_live_payments_private.sales where id=$1',[buy.id]);
  assert.match(code,/^NTA-/);
  const balance=async()=>(await f.rpc('gift',{code})).balanceCents;
  const book=method=>f.hold(f.draft('appointment',{giftCode:code,giftMethod:method,giftExpected:6000}));
  const held=await book('online');assert.equal(held.amount_cents,3000);assert.equal(await balance(),0);
  assert.equal((await dashboard()).metrics.usedCents,0);
  assert.equal(await f.rpc('refund',{id:buy.id,amount:6000,owner:A}),null);
  await f.pay(held,'expired');assert.equal(await balance(),6000);
  const reserved=await book('onsite');assert.equal(reserved.state,'paid');assert.equal(reserved.amount_cents,0);
  assert.equal(await f.value('select balance_due_cents r from public.naitea_appointments where id=$1',[reserved.id]),3000);
  const confirmed=await dashboard();
  assert.deepEqual(confirmed.metrics,{created:1,offeredCents:6000,refundedCents:0,usedCents:6000});
  assert.equal(confirmed.purchases[0].allocated,true);
  assert.deepEqual((await dashboard('Bearer b.b.b')).purchases,[]);
  assert.ok(await f.rpc('refund',{id:reserved.id,amount:0,owner:A}));assert.equal(await balance(),6000);
  await f.pay(buy,'refund');assert.equal(await f.rpc('gift',{code}),null);
  const refunded=await dashboard();
  assert.equal(refunded.purchases[0].refundedCents,6000);
  assert.deepEqual(refunded.metrics,{created:1,offeredCents:6000,refundedCents:6000,usedCents:0});
 }finally{await f.db.close()}
});

import {createPaymentNotificationsHandler} from '../server/payment-notifications.mjs';
import Notifications from '../assets/pro-notifications.js';
import {createGiftCheckoutHandler} from '../server/gift-checkout.mjs';
import {createBookingHandler} from '../server/bookings.mjs';
import {createPublicAppointmentHandler} from '../server/public-appointments.mjs';
import {createFamilyCheckoutReturnHandler} from '../server/family-checkout.mjs';
import {createLivePaymentConnectHandler} from '../server/live-payment-connect.mjs';
import {createStripeLiveWebhook} from '../server/stripe-live-webhooks.mjs';
import {scheduledLiveGifts} from '../server/live-payment-documents.mjs';
import {scheduledFamilyMail} from '../server/family-mail.mjs';
import {LIVE_ORDER_KIND} from '../server/live-payment-event.mjs';
import {createRequire} from 'node:module';
import {liveCheckoutConfig,liveContext,startLiveCheckout,recoverLiveCheckout,checkLiveCheckoutLink} from '../server/live-checkout.mjs';

// All third parties are intercepted. The test only talks to its private SQL fixture.
function mock(f,{rejectCheckout=false}={}){
 const secret='whsec_'+'m'.repeat(32);
 const env={...f.env,NAITEA_ENVIRONMENT:'production',NAITEA_BOOKING_ORIGIN:origin,NAITEA_COHORT_ACCESS_ENABLED:'true',
  NAITEA_STRIPE_LIVE_CONNECT_ENABLED:'true',NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:'true',
  NAITEA_STRIPE_LIVE_SECRET_KEY:'rk_live_'+'x'.repeat(32),NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:secret,
  NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET:'whsec_'+'c'.repeat(32)};
 const sessions=[],posts=[],mails=[],refunds=[];
 const fetchImpl=async(input,opts={})=>{
  const u=new URL(input),path=u.pathname;
  if(u.origin===env.SUPABASE_URL)return f.fetchImpl(input,opts);
  if(u.hostname==='challenges.cloudflare.com')return Response.json({...await (await f.fetchImpl(input,opts)).json(),hostname:'naitea.fr'});
  if(u.hostname==='api.brevo.com'){mails.push(JSON.parse(opts.body));return Response.json({messageId:'synthetic'},{status:201})}
  assert.equal(u.hostname,'api.stripe.com');assert.equal(opts.headers.Authorization,'Bearer '+env.NAITEA_STRIPE_LIVE_SECRET_KEY);
  if(path==='/v1/account')return Response.json({id:platform});
  if(path==='/v2/core/accounts/'+account)return Response.json({id:account,livemode:true,dashboard:'full',
   defaults:{responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},
   configuration:{merchant:{capabilities:{card_payments:{status:'active'},stripe_balance:{payouts:{status:'active'}}}}}});
  assert.equal(opts.headers['Stripe-Account'],account);
  if(opts.method==='POST'){
   assert.ok(opts.headers['Idempotency-Key']);const p=new URLSearchParams(opts.body);posts.push(p);
   if(path==='/v1/checkout/sessions'){
    // Endive rejects this legacy request field, even though it still appears in responses.
    if(rejectCheckout||[...p.keys()].some(k=>k==='payment_method_types'||k.startsWith('payment_method_types[')))
     return Response.json({error:{code:'parameter_unknown',param:'payment_method_types',message:'private Stripe detail'}},{status:400,headers:{'request-id':'req_EndiveExample'}});
    assert.deepEqual(p.getAll('allowed_payment_method_types[0]'),['card']);
    assert.match(p.get('integration_identifier'),/^naitea-family-live-[a-z]{8}$/);
    const id='cs_live_Trial'+(sessions.length+1),ref=p.get('client_reference_id');
    assert.equal(p.get('payment_intent_data[metadata][naitea_order_id]'),ref);
    assert.equal(p.get('metadata[naitea_kind]'),LIVE_ORDER_KIND);
    const s={id,object:'checkout.session',status:'open',payment_status:'unpaid',payment_intent:null,mode:'payment',livemode:true,
     amount_total:Number(p.get('line_items[0][price_data][unit_amount]')),currency:'eur',client_reference_id:ref,
     metadata:{naitea_order_id:ref,naitea_kind:LIVE_ORDER_KIND},url:'https://checkout.stripe.com/c/pay/opaque'+(sessions.length+1)+'?lang=fr#stripe%2Bdata'};
    sessions.push(s);return Response.json(s);
   }
   assert.equal(path,'/v1/refunds');
   const r={object:'refund',livemode:true,payment_intent:p.get('payment_intent'),id:'re_Synth',charge:'ch_Synth',amount:Number(p.get('amount')),currency:'eur',status:'succeeded'};
   refunds.push(r);return Response.json(r);
  }
  if(path==='/v1/checkout/sessions')return Response.json({data:sessions,has_more:false});
  if(path==='/v1/refunds')return Response.json({data:refunds,has_more:false});
  const s=sessions.find(a=>path==='/v1/checkout/sessions/'+a.id);
  if(s)return Response.json(s);
  throw Error('Unhandled mock path '+path);
 };
 const send=async(s,refund=false)=>{
  const amount=s.amount_total,charge={id:'ch_Synth',object:'charge',paid:true,captured:true,disputed:false,livemode:true,amount,amount_captured:amount,amount_refunded:refund?amount:0,currency:'eur',payment_intent:'pi_Synth'};
  s.status='complete';s.payment_status='paid';
  s.payment_intent={id:'pi_Synth',livemode:true,status:'succeeded',metadata:s.metadata,currency:'eur',amount,amount_received:amount,latest_charge:charge};
  const item=refund?refunds[0]:{...s,payment_intent:'pi_Synth'};
  const raw=JSON.stringify({id:'evt_'+randomUUID().replaceAll('-',''),type:refund?'refund.created':'checkout.session.completed',livemode:true,account,data:{object:item}});
  const t=Math.floor(Date.now()/1000),signature=createHmac('sha256',secret).update(t+'.'+raw).digest('hex');
  const r=await createStripeLiveWebhook({fetchImpl,kind:'snapshot'})(new Request(origin+'/api/family-payment-webhook',{method:'POST',headers:{'stripe-signature':'t='+t+',v1='+signature},body:raw}),env);
  assert.equal(r.status,200,JSON.stringify([await r.json(),f.calls.filter(x=>x.sqlError)]));
 };
 const pro=async(input,other=false)=>createLivePaymentConnectHandler({fetchImpl})(new Request(origin+'/api/live-payment-connect',
  {method:input?'POST':'GET',headers:{Origin:origin,Authorization:other?'Bearer b.b.b':'Bearer a.a.a','Content-Type':'application/json'},body:input?JSON.stringify(input):undefined}),env);
 const gift=(body=null,token=null)=>createGiftCheckoutHandler({fetchImpl})(new Request(origin+'/api/gift-payments',
  {method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...(token?{'X-Naitea-Gift-Receipt':token}:body?{}:{'X-Naitea-Gift-Model':f.slug})},body:body?JSON.stringify(body):undefined}),env);
 const submit=async(kind,overrides={})=>{
  const ap=kind==='appointment',path=ap?'/accompagnement/'+LINK:'/atelier/'+f.workshopSlug+'/reserver';
  const body=await f.fields(kind,{parent_email:'parent@example.test',payment_live_ack:'yes',billing_opposed:'yes',...overrides});
  body.delete('payment_test_ack');
  return (ap?createPublicAppointmentHandler:createBookingHandler)({fetchImpl})(new Request(origin+path,
   {method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body}),env,ap?LINK:f.workshopSlug);
 };
 return {env,mails,sessions,posts,refunds,send,fetchImpl,pro,gift,submit};
}
const errors=f=>JSON.stringify(f.calls.filter(x=>x.sqlError));
const pdfText=file=>[...Buffer.from(file.content,'base64').toString('latin1').matchAll(/<([0-9A-Fa-f]+)> Tj/g)].map(m=>new TextDecoder('windows-1252').decode(Buffer.from(m[1],'hex'))).join(' ');
test('real gift routes with simulated Stripe, signed events, private receipt, PDF, refund, credit and no duplicate mail',async()=>{
 const f=await setup();
 try{
  const {env,fetchImpl,gift,send,sessions,posts,mails,pro}=mock(f);
  assert.ok(liveCheckoutConfig(env));
  assert.equal(liveCheckoutConfig({...env,NAITEA_ENVIRONMENT:'preview'}),null);
  const model=await (await gift()).json();assert.equal(model.live,true,errors(f));assert.equal(model.invoice,true);
  const body=f.input({amount:6000,privacy:model.privacy,billing:address,email:'parent@example.test',test:false});
  assert.equal((await gift({...body,test:true})).status,400);
  const start=await (await gift(body)).json();assert.ok(start.url,JSON.stringify(start)+errors(f));
  const s=sessions[0],id=s.client_reference_id,token=new URL(start.tracking,origin).searchParams.get('suivi');
  assert.equal(s.amount_total,6000);assert.equal(start.url,s.url);assert.ok(!posts[0].toString().includes('transfer_data'));
  const read=async()=> (await gift(null,token)).json();
  const pending=await read();
  assert.equal(pending.gift,null);assert.equal(pending.canManageCheckout,true);assert.equal(pending.missingSession,false);
  assert.equal((await (await gift({action:'resume'},token)).json()).url,s.url);
  assert.equal(posts.length,1);
  await send(s);await send(s);
  const receipt=await read();assert.match(receipt.gift.code,/^NTA-/);assert.equal(receipt.gift.recipient,body.recipient);
  assert.equal((await (await gift({action:'redemption',link:null,code:receipt.gift.code})).json()).balanceCents,6000);
  assert.equal(await scheduledLiveGifts(env,fetchImpl),'accepted');
  await scheduledLiveGifts(env,fetchImpl);assert.equal(mails.length,1);
  assert.equal(mails[0].to[0].email,body.email);assert.ok(mails[0].textContent.includes(token));
  const file=mails[0].attachment[0];assert.match(pdfText(file),/Reçu/);assert.doesNotMatch(pdfText(file),/simulé|monstration|fiscale|de test/i);
  const doc={action:'document',id,event:'confirmed'},refund={action:'refund',id,amount:6000};
  assert.equal((await pro(doc,true)).status,404);
  assert.deepEqual((await (await pro(doc)).json()).file,file);
  assert.equal((await pro(refund,true)).status,409);assert.equal((await pro({...refund,amount:5999})).status,409);
  assert.equal((await (await pro()).json()).sales[0].id,id);
  assert.equal((await (await pro(refund)).json()).pending,true,errors(f));
  assert.equal((await read()).refund,'pending');assert.equal((await read()).gift,null);
  await send(s,true);assert.equal((await read()).refund,'succeeded');
  assert.equal(await scheduledLiveGifts(env,fetchImpl),'accepted');
  assert.equal(mails.length,2);assert.match(pdfText(mails[1].attachment[0]),/Avoir.*FAC-000001/s);
  assert.equal((await pro(refund)).status,409);
 }finally{await f.db.close()}
});
for(const kind of ['appointment','workshop'])test('family form, direct checkout, signed settlement and refund with branded mail · '+kind,async()=>{
 const f=await setup();
 try{
  const {env,fetchImpl,submit,send,sessions,posts,mails,pro}=mock(f);
  const r=await submit(kind);
  assert.equal(r.status,303,(await r.text()).replace(/<[^>]*>/g,' ').slice(-390)+errors(f));
  const s=sessions[0],url=posts[0].get('success_url');
  assert.equal(s.amount_total,kind==='appointment'?2700:1500);
  assert.equal(r.headers.get('Location'),s.url);
  const tracking=async()=> (await createFamilyCheckoutReturnHandler({fetchImpl})(new Request(url),env)).text();
  assert.match(await tracking(),/Confirmation en attente/);
  const resume=await createFamilyCheckoutReturnHandler({fetchImpl})(new Request(url,{method:'POST',headers:{Origin:origin},body:new URLSearchParams({operation:'resume'})}),env);
  assert.equal(resume.status,303);assert.equal(resume.headers.get('Location'),s.url);assert.equal(posts.length,1);
  await send(s);assert.match(await tracking(),/Réservation confirmée/);
  const flush=()=>scheduledFamilyMail(env,{fetchImpl});
  await flush();assert.equal(mails.length,1,errors(f));assert.equal(mails[0].to[0].email,'parent@example.test');
  assert.match(pdfText(mails[0].attachment[0]),/Facture d.acompte/);assert.match(mails[0].textContent,/Solde à régler/);
  const result=await pro({action:'refund',id:s.client_reference_id,amount:s.amount_total});assert.equal(result.status,200,errors(f));
  await send(s,true);await flush();
  assert.match(await tracking(),/Remboursement confirmé/);assert.equal(mails.length,2,errors(f));
  assert.match(mails[1].subject,/remboursement/);assert.match(pdfText(mails[1].attachment[0]),/Avoir/);
 }finally{await f.db.close()}
});


test('closed live checkout never falls back to test, including when a delivery or seller selection is missing',async()=>{
 const f=await setup();
 try{
  const {env,posts,gift,submit}=mock(f);
  await f.q('update naitea_live_payments_private.settings set snapshot_delivery_at=null');
  assert.equal((await (await gift()).json()).available,false);
  assert.equal((await submit('workshop')).status,423);
  await f.q('update naitea_live_payments_private.settings set snapshot_delivery_at=now()');
  await f.q("update naitea_live_payments_private.offers set enabled=false where kind='appointment'");
  assert.equal((await (await gift()).json()).available,false);
  assert.equal((await submit('appointment')).status,423);
  env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET=env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET;
  assert.equal((await gift()).status,423);
  assert.equal((await submit('workshop')).status,423);
  assert.equal(posts.length,0);
  assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.orders'),0);
  for(const role of ['anon','authenticated'])assert.equal(await f.value("select has_function_privilege($1,'public.naitea_live_checkout(text,jsonb)','execute') r",[role]),false);
 }finally{await f.db.close()}
});

test('full online payment, no price override and reusing a request never creates a second Stripe session',async()=>{
 const f=await setup();
 try{
  const {submit,send,env,fetchImpl,posts,sessions,mails}=mock(f);
  await f.q("update public.naitea_services set payment_mode='online',deposit_cents=null where id=$1",[SERVICE]);
  const data={request_key:randomUUID(),payment_quote:'online:'};
  for(const forged of [{payment_live_ack:'no'},{price:'100'},{payment_quote:'deposit:2700'}]){
   assert.notEqual((await submit('appointment',{...data,...forged})).status,303);
  }
  assert.equal(posts.length,0);
  const a=await submit('appointment',data),b=await submit('appointment',data);
  assert.equal(a.status,303,errors(f));assert.equal(b.headers.get('Location'),a.headers.get('Location'),errors(f));
  assert.equal(sessions.length,1);assert.equal(sessions[0].amount_total,9000);
  assert.equal(a.headers.get('Location'),sessions[0].url);
  await send(sessions[0]);await scheduledFamilyMail(env,{fetchImpl});
  assert.equal(mails.length,1);assert.doesNotMatch(pdfText(mails[0].attachment[0]),/acompte|simul|démonstration/i);
  assert.equal(await f.value("select balance_due_cents r from public.naitea_appointments where id=$1",[sessions[0].client_reference_id]),0);
 }finally{await f.db.close()}
});

test('selected service gift, no second card operation, correct tax treatment and refund recredits voucher',async()=>{
 const f=await setup();
 try{
  const {gift,submit,pro,env,fetchImpl,posts,mails}=mock(f);
  await f.q("update naitea_gift_checkout_private.billing_settings set tax_mode='single',tax_known=true");
  const order=await f.hold(f.draft('gift',{offer:SERVICE,amount:9000}));
  await f.pay(order);
  const code=await f.value('select gift_code r from naitea_live_payments_private.sales where id=$1',[order.id]);
  const redeem=async()=> (await gift({action:'redemption',link:null,code})).json();
  const offer=await redeem();assert.equal(offer.offerId,SERVICE);assert.equal(offer.services.length,1);
  const data={gift_code:code,gift_balance_method:'onsite',gift_expected:'9000'};
  assert.notEqual((await submit('appointment',{...data,gift_expected:'8999'})).status,303);
  const r=await submit('appointment',data);
  assert.equal(r.status,303,(await r.text()).slice(-320)+errors(f));
  assert.equal(posts.length,0);assert.equal((await redeem()).balanceCents,0);
  const id=await f.value('select id r from naitea_live_payments_private.sales where gift_source=$1',[order.id]);
  await scheduledFamilyMail(env,{fetchImpl});assert.equal(mails.length,1,errors(f));
  assert.match(pdfText(mails[0].attachment[0]),/Attestation d.utilisation du bon/);
  const cancel=await pro({action:'refund',amount:0,id});
  assert.equal(cancel.status,200);assert.equal(posts.length,0);assert.equal((await redeem()).balanceCents,9000);
  await scheduledFamilyMail(env,{fetchImpl});assert.match(mails[1].subject,/recrédit/);
 }finally{await f.db.close()}
});

test('live publication and family booking links do not require a Stripe test account',async()=>{
 const f=await setup();
 try{
  const {pro}=mock(f);
  await f.q('update naitea_family_checkout_private.settings set enabled=false');
  await f.q('delete from public.naitea_stripe_test_accounts where professional_id=$1',[A]);
  const m=await (await pro()).json();assert.equal(m.mayPublish,true,errors(f));
  const links=await f.value("select naitea_family_private.links('cabinet-a') r");
  assert.ok(links.services[0].live_payment);assert.ok(links.workshops[0].live_payment);
  await f.db.transaction(async db=>{
   await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:A,session_id:'aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa',role:'authenticated',aal:'aal1',is_anonymous:false})]);
   await db.exec('set local role authenticated');
   const permissions=(await db.query('select naitea_live_payments_private.may_publish($1) as own, naitea_live_payments_private.may_publish($2) as foreign',[A,B])).rows[0];
   assert.deepEqual(permissions,{own:true,foreign:false});
   await db.query('update public.naitea_workshops set title=title where id=$1',[WORKSHOP]);
  });
 }finally{await f.db.close()}
});

test('resume requires a trusted Stripe origin, the exact recorded session and an open unpaid order',async()=>{
 const f=await setup();
 try{
  const {gift,sessions,posts}=mock(f);
  const start=await (await gift(f.input({amount:6000,privacy:'gift-live-v1',billing:address,email:'parent@example.test',test:false}))).json();
  const token=new URL(start.tracking,origin).searchParams.get('suivi');
  const resume=async()=> (await gift({action:'resume'},token)).json();
  const s=sessions[0],id=s.id;
  for(const url of ['https://checkout.stripe.com.evil.example/pay','https://checkout.stripe.com@evil.example/pay',
    'https://user@checkout.stripe.com/pay','http://checkout.stripe.com/pay','https://checkout.stripe.com:8080/pay',
    'blob:https://checkout.stripe.com/fake','javascript:void(0)','/relative','',null]){
   s.url=url;assert.equal((await resume()).url,undefined);
  }
  s.url='https://checkout.stripe.com/pay/'+id+'#fragment';
  assert.equal((await resume()).url,s.url);
  s.url='https://checkout.stripe.com/c/pay/'+id;
  assert.equal((await resume()).url,s.url);
  s.amount_total++;assert.equal((await resume()).url,undefined);s.amount_total--;
  s.status='expired';assert.equal((await resume()).url,undefined);
  s.status='open';s.payment_status='paid';assert.equal((await resume()).url,undefined);
  s.payment_status='unpaid';s.id='cs_live_Elsewhere';assert.equal((await resume()).url,undefined);
  assert.equal(posts.length,1);
 }finally{await f.db.close()}
});

test('one operator check only reads the bound session and stores a verdict without a checkout URL',async()=>{
 const f=await setup();
 try{
  const {env,fetchImpl,submit,sessions,posts}=mock(f);
  await submit('appointment');const s=sessions[0],id=s.client_reference_id;
  const reads=[],run=(age=0)=>checkLiveCheckoutLink(env,{builtAt:1000},1000+age,async(url,opts)=>{
   if(new URL(url).hostname==='api.stripe.com')reads.push([opts.method,new URL(url).pathname]);
   return fetchImpl(url,opts);
  });
  for(const role of ['anon','authenticated']){
   assert.equal(await f.value("select has_function_privilege($1,'public.naitea_live_checkout_check(uuid,text)','execute') r",[role]),false);
  }
  assert.equal(await f.value("select has_table_privilege('service_role','naitea_live_payments_private.checkout_checks','insert') r"),false);
  await run();assert.equal(reads.length,0);
  await f.q('insert into naitea_live_payments_private.checkout_checks(order_id) values($1)',[id]);
  await run(21*60_000);assert.equal(reads.length,0);
  await run();await run();
  assert.deepEqual(reads,[['GET','/v1/account'],['GET','/v1/checkout/sessions/'+s.id]]);
  const record=await f.value('select to_jsonb(c) r from naitea_live_payments_private.checkout_checks c where order_id=$1',[id]);
  assert.equal(record.outcome,'ready_opaque');assert.ok(record.checked_at);
  assert.doesNotMatch(JSON.stringify(record),/stripe\.com|cs_live_|acct_|@/);
  assert.equal(await f.value('select state r from naitea_live_payments_private.orders where id=$1',[id]),'pending');
  assert.equal(posts.length,1);
 }finally{await f.db.close()}
});

test('a refused Checkout does not invite a second purchase, expose Stripe data or offer a missing session',async t=>{
 const f=await setup();
 const warnings=t.mock.method(console,'warn',()=>{});
 try{
  const {env,fetchImpl,submit,gift,sessions,posts,mails}=mock(f,{rejectCheckout:true});
  await f.q("update public.naitea_services set payment_mode='online',deposit_cents=null where id=$1",[SERVICE]);
  const res=await submit('appointment',{payment_quote:'online:'});
  assert.equal(res.status,303,errors(f));
  const follow=new URL(res.headers.get('Location'),origin);
  assert.equal(follow.origin,origin);
  const html=await (await createFamilyCheckoutReturnHandler({fetchImpl})(new Request(follow),env)).text();
  assert.match(html,/Lien de paiement indisponible/);
  assert.match(html,/Montant prévu par carte/);
  assert.match(html,/Actualiser le suivi/);
  assert.doesNotMatch(html,/Reprendre le paiement|req_EndiveExample|private Stripe detail/);
  await f.q("update naitea_gift_private.models set document=jsonb_set(document,'{config,min}','10') where public_slug=$1",[f.slug]);
  const body=f.input({amount:1000,privacy:'gift-live-v1',billing:address,email:'parent@example.test',test:false});
  const start=await (await gift(body)).json();
  assert.equal(start.uncertain,true,errors(f));
  const token=new URL(start.tracking,origin).searchParams.get('suivi');
  for(const action of ['verify','resume','abandon']){
   const row=await (await gift({action},token)).json();
   assert.equal(row.state,'pending');assert.equal(row.gift,null);
   assert.equal(row.canManageCheckout,false);assert.equal(row.missingSession,true);
   assert.equal(row.url,undefined);assert.doesNotMatch(JSON.stringify(row),/req_EndiveExample|private Stripe detail/);
  }
  assert.deepEqual(posts.map(p=>p.get('line_items[0][price_data][unit_amount]')),['9000','1000']);
  assert.equal(sessions.length,0);assert.equal(mails.length,0);
  assert.deepEqual(warnings.mock.calls.map(c=>c.arguments[1]),Array(2).fill({stage:'create',status:400,reference:'req_EndiveExample',code:'parameter_unknown'}));
 }finally{await f.db.close()}
});

test('a lost Stripe response is reconciled without a second order or early delivery',async()=>{
 const f=await setup();
 try{
  const {env,fetchImpl,send,sessions,posts}=mock(f);
  const ctx=await liveContext(env,fetchImpl,'gift',f.slug);
  const disconnected=async(url,options)=>{
   const response=await fetchImpl(url,options);
   if(new URL(url).pathname==='/v1/checkout/sessions'&&options?.method==='POST')throw Error('connection lost');
   return response;
  };
  const result=await startLiveCheckout(env,disconnected,'gift',ctx,f.draft('gift').input);
  assert.ok(result.uncertain,errors(f));assert.equal(sessions.length,1);
  const state=()=>f.value("select jsonb_build_array(o.state,o.session_id,s.gift_code is not null) r from naitea_live_payments_private.orders o join naitea_live_payments_private.sales s using(id)");
  assert.deepEqual(await state(),['pending',null,false]);
  await f.q("update naitea_live_payments_private.sales set recovery_at=now()");
  await recoverLiveCheckout(env,fetchImpl);
  assert.deepEqual(await state(),['pending',sessions[0].id,false]);
  await send(sessions[0]);
  assert.deepEqual(await state(),['paid',sessions[0].id,true]);
  assert.equal(posts.length,1);
 }finally{await f.db.close()}
});

test('native PostgreSQL serializes competing redemptions of a live gift',async t=>{
 const f=await setup();const clients=[];
 try{
  if(!f.db.nativeConfig){t.skip('Requires the disposable native PostgreSQL fixture');return}
  const {Client}=createRequire(import.meta.url)('pg');
  const o=await f.hold(f.draft('gift'));await f.pay(o);
  const code=await f.value("select gift_code r from naitea_live_payments_private.sales where id=$1",[o.id]);
  for(let i=0;i<2;i++){
   const client=new Client(f.db.nativeConfig);await client.connect();clients.push(client);
   await client.query('set role service_role');
  }
  await f.q('begin');
  await f.q('select naitea_private.schedule_lock($1)',[A]);
  const requests=clients.map((client,i)=>client.query("select public.naitea_live_checkout('prepare',$1) r",[
   f.draft('appointment',{giftCode:code,giftMethod:'onsite',giftExpected:6000,start:new Date(Date.parse(f.slot.starts_at)+i*120*60000).toISOString()})
  ]));
  await new Promise(resolve=>setTimeout(resolve,80));
  await f.q('commit');
  const codes=(await Promise.all(requests)).map(r=>r.rows[0].r.code);
  assert.deepEqual(codes.sort(),['GIFT_UNAVAILABLE','HELD']);
  assert.equal(await f.value("select count(*)::int r from public.naitea_appointments where status='confirmed'"),1);
  assert.equal((await f.rpc('gift',{code})).balanceCents,0);
 }finally{await Promise.all(clients.map(c=>c.end()));await f.db.close()}
});

test('live bell includes gift-only bookings without depicting a card payment',async()=>{
 const f=await setup();
 try{
  const {env,fetchImpl}=mock(f);
  const handler=createPaymentNotificationsHandler({fetchImpl});
  const get=async(token='a.a.a')=>{
   const r=await handler(new Request(origin+'/api/payment-notifications',{headers:{Authorization:'Bearer '+token}}),env);
   assert.equal(r.status,200,errors(f));
   const data=await r.json();assert.equal(data.mode,'live');
   assert.doesNotMatch(JSON.stringify(data),/cs_live_|acct_|pi_|NTA-|example\.test/);
   return Notifications.validatePayload(data,token==='a.a.a'?A:B).notifications;
  };
  const buy=await f.hold(f.draft('gift'));assert.deepEqual(await get(),[]);
  await f.pay(buy);
  const code=await f.value('select gift_code r from naitea_live_payments_private.sales where id=$1',[buy.id]);
  const booking=await f.hold(f.draft('appointment',{giftCode:code,giftMethod:'onsite',giftExpected:6000}));
  const single=await get();
  assert.deepEqual(single.map(x=>x.id),['live:booking:appointment:'+booking.id,'live:gift:'+buy.id]);
  assert.equal(single[0].type,'booking');
  assert.equal(single[0].amountCents,undefined);
  assert.deepEqual(await get('b.b.b'),[]);
  await f.rpc('refund',{owner:A,id:booking.id,amount:0});
  await f.pay(buy,'refund');
  const refunded=await get();assert.equal(refunded.length,1);
  assert.deepEqual(Notifications.readIdentifiers([refunded[0].id]),['live:refund:gift:'+buy.id]);
  assert.equal(refunded[0].refunded,true);
 }finally{await f.db.close()}
});

test('only approved offers can go live, including after saving new selections',async()=>{
 const f=await setup();
 try{
  const {env,pro,gift,submit,posts,fetchImpl}=mock(f);
  await f.q("delete from naitea_live_payments_private.offers where kind='workshop'");
  const initial=await (await pro()).json();
  assert.equal(initial.opening,'open',errors(f));
  const settings={invoicePrefix:'FAC',nextSequence:1,resetAnnually:false,numberingConfirmed:true,
   offers:[{id:SERVICE,kind:'appointment'},{id:f.slug,kind:'gift'},{id:WORKSHOP,kind:'workshop'}]};
  const result=await pro({action:'configure',version:initial.version,settings});
  assert.equal(result.status,200,errors(f));
  const m=(await result.json()).model;
  assert.equal(m.offers.find(o=>o.kind==='workshop').selected,true);
  assert.deepEqual(m.offers.filter(o=>o.available).map(o=>o.kind).sort(),['appointment','gift']);
  assert.equal((await (await pro(null,true)).json()).offers.some(o=>o.available),false);
  assert.equal(await liveContext(env,fetchImpl,'workshop',f.workshopSlug),null);
  assert.equal((await submit('workshop')).status,423);
  assert.equal((await (await gift()).json()).live,true);
  assert.equal((await (await gift()).json()).available,true);
  assert.equal((await liveContext(env,fetchImpl,'appointment',LINK)).offer,SERVICE);
  for(const role of ['anon','authenticated','service_role']){
   assert.equal(await f.value("select has_column_privilege($1,'naitea_live_payments_private.offers','approved','UPDATE') r",[role]),false);
  }
  await f.q("update naitea_live_payments_private.offers set approved=false where kind='appointment'");
  assert.equal((await (await pro()).json()).opening,'closed');
  assert.equal((await (await gift()).json()).available,false);
  assert.equal((await submit('appointment')).status,423);
  assert.equal(posts.length,0);
 }finally{await f.db.close()}
});

test('the separate workshop trial never requests a live payment or changes the live appointment and gift',async()=>{
 const f=await setup();
 try{
  const {env,pro,gift,submit,posts,fetchImpl}=mock(f);
  env.NAITEA_FAMILY_WORKSHOPS_TEST_ONLY='true';
  const w=(await (await pro()).json()).offers.find(o=>o.kind==='workshop');
  assert.equal(w.available,false);
  assert.equal(w.testOnly,true);
  assert.equal(await liveContext(env,fetchImpl,'workshop',f.workshopSlug),null);
  const page=await createBookingHandler({fetchImpl})(new Request(origin+'/atelier/'+f.workshopSlug+'/reserver'),env,f.workshopSlug);
  const html=await page.text();
  assert.equal(page.status,200,errors(f));
  assert.match(html,/payment_test_ack/);
  assert.doesNotMatch(html,/payment_live_ack/);
  assert.notEqual((await submit('workshop')).status,303);
  assert.equal((await liveContext(env,fetchImpl,'appointment',LINK)).live,true);
  assert.equal((await (await gift()).json()).live,true);
  assert.equal(posts.length,0);
  assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.orders'),0);
  const trial=await f.submit('workshop');
  assert.equal(trial.status,303,errors(f));
  const checkout=[...f.sessions.values()][0];
  assert.ok(checkout);
  Object.assign(checkout,{status:'complete',payment_status:'paid',payment_intent:'pi_WorkshopTest'});
  assert.equal((await f.event(checkout)).status,200);
  const handler=createPaymentNotificationsHandler({fetchImpl});
  const feed=await handler(new Request(origin+'/api/payment-notifications',{headers:{Authorization:'Bearer a.a.a'}}),env);
  assert.equal(feed.status,200,errors(f));
  const [reservation]=Notifications.validatePayload(await feed.json(),A).notifications;
  assert.equal(reservation.kind,'workshop');
  assert.equal(reservation.type,'booking');
  assert.equal(reservation.isTest,true);
  delete env.NAITEA_FAMILY_WORKSHOPS_TEST_ONLY;
  const liveFeed=await handler(new Request(origin+'/api/payment-notifications',{headers:{Authorization:'Bearer a.a.a'}}),env);
  assert.equal(liveFeed.status,200,errors(f));
  assert.deepEqual(Notifications.validatePayload(await liveFeed.json(),A).notifications,[reservation]);
  assert.equal(posts.length,0);
 }finally{await f.db.close()}
});

test('workshop rollout moves a second approved professional from test to live without bypassing individual approval',async()=>{
 const f=await setup();
 try{
  const {env,pro,fetchImpl,submit,sessions,posts,send}=mock(f);
  env.NAITEA_FAMILY_WORKSHOPS_TEST_ONLY='true';
  env.NAITEA_FAMILY_LIVE_WORKSHOP_ID=WORKSHOP;
  const other=randomUUID();
  const otherAccount='acct_SecondLiveSeller';
  await f.q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[B,seller]);
  await f.q("insert into naitea_live_payments_private.connections(professional_id,platform_account,account_id,card_status,payout_status,requirements_due) values ($1,$2,$3,'active','active',false)",[B,platform,otherAccount]);
  await f.q("insert into naitea_live_payments_private.preferences(professional_id,enabled,invoice_prefix,next_sequence,numbering_confirmed) values ($1,true,'FAC',1,true)",[B]);
  await f.q("update public.naitea_workshops set price_cents=2500,deposit_cents=500,capacity=6 where id=$1",[WORKSHOP]);
  await f.q(`insert into public.naitea_workshops(id,professional_id,title,description,starts_at,capacity,price_cents,
    payment_mode,deposit_cents,status,public_slug,category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city)
    select $1,$4,'Autre atelier',description,starts_at+interval '7 days',capacity,price_cents,
    payment_mode,deposit_cents,status,$2,category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city
    from public.naitea_workshops where id=$3`,[other,'autre-atelier-pilote-synthetique',WORKSHOP,B]);
  const otherSlug=await f.value('select public_slug r from public.naitea_workshops where id=$1',[other]);
  await f.q("insert into naitea_live_payments_private.offers(professional_id,kind,offer_id,enabled,approved) values ($1,'workshop',$2,true,true)",[B,other]);

  const handler=createBookingHandler({fetchImpl});
  const link=slug=>origin+'/atelier/'+slug+'/reserver';
  const form=slug=>handler(new Request(link(slug)),env,slug);
  const read=(await (await pro()).json()).offers;
  assert.equal(read.find(o=>o.id===WORKSHOP).available,true);
  assert.equal(read.find(o=>o.id===WORKSHOP).testOnly,false);
  assert.equal(read.some(o=>o.id===other),false);
  const readOther=async()=>(await (await pro(null,true)).json()).offers.find(o=>o.id===other);
  const otherTest=await readOther();
  assert.equal(otherTest.available,false);
  assert.equal(otherTest.testOnly,true);
  const pilot=await form(f.workshopSlug);
  assert.equal(pilot.status,200,errors(f));
  const pilotHtml=await pilot.text();
  assert.match(pilotHtml,/payment_live_ack/);
  assert.match(pilotHtml,/data-unit="500" data-total="2500"/);
  assert.match(pilotHtml,/Acompte à régler maintenant<\/span>\s*<strong data-workshop-payment-amount>5,00\s€<\/strong>/);
  assert.match(pilotHtml,/Tarif total de l’atelier<\/span><strong data-workshop-payment-total>25,00\s€<\/strong>/);
  assert.match(pilotHtml,/Solde à régler le jour de l’atelier<\/span><strong data-workshop-payment-balance>20,00\s€<\/strong>/);
  assert.doesNotMatch(pilotHtml,/payment_test_ack|aucun argent réel débité|version de test|réservations de test/i);
  const sandbox=await form(otherSlug);
  const sandboxHtml=await sandbox.text();
  assert.equal(sandbox.status,200,sandboxHtml.match(/<h1>.*?<\/h1>/)?.[0]||errors(f));
  assert.match(sandboxHtml,/payment_test_ack/);
  assert.doesNotMatch(sandboxHtml,/payment_live_ack/);

  const terms={seats:'2',price:'2500',payment_quote:'deposit:500'};
  const stale=await f.fields('workshop',{...terms,billing_opposed:'yes'});
  const refused=await handler(new Request(link(f.workshopSlug),{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:stale}),env,f.workshopSlug);
  assert.equal(refused.status,409);
  assert.equal(posts.length,0);

  const routed=await submit('workshop',terms);
  assert.equal(routed.status,303,errors(f));
  assert.equal(posts.length,1);
  assert.equal(sessions[0].amount_total,1000);
  assert.equal(routed.headers.get('Location'),sessions[0].url);
  await send(sessions[0]);
  const [booked]=await f.q("select status,is_test,amount_paid_cents,balance_due_cents from public.naitea_bookings where id=$1",[sessions[0].client_reference_id]);
  assert.deepEqual(booked,{status:'confirmed',is_test:false,amount_paid_cents:1000,balance_due_cents:4000});

  await f.q("update naitea_live_payments_private.offers set approved=false where professional_id=$1 and kind='workshop' and offer_id=$2",[A,WORKSHOP]);
  const closed=await form(f.workshopSlug);
  assert.equal(closed.status,423);
  assert.doesNotMatch(await closed.text(),/payment_test_ack/);

  delete env.NAITEA_FAMILY_LIVE_WORKSHOP_ID;
  delete env.NAITEA_FAMILY_WORKSHOPS_TEST_ONLY;
  const liveOther=await form(otherSlug);
  assert.equal(liveOther.status,200,errors(f));
  const otherHtml=await liveOther.text();
  assert.match(otherHtml,/payment_live_ack/);
  assert.doesNotMatch(otherHtml,/payment_test_ack/);
  assert.equal((await readOther()).available,true);
  const context=await liveContext(env,fetchImpl,'workshop',otherSlug,undefined,other);
  assert.equal(context.owner,B);
  assert.equal(context.account,otherAccount);
  await f.q("update naitea_live_payments_private.offers set approved=false where professional_id=$1 and offer_id=$2",[B,other]);
  assert.equal((await readOther()).available,false);
  assert.equal((await form(otherSlug)).status,423);
  assert.equal(posts.length,1);
 }finally{await f.db.close()}
});
