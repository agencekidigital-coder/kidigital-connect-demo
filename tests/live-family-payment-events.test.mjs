import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { fixture, A, B, SERVICE, WORKSHOP } from './helpers/family-checkout-fixture.mjs';
import { STRIPE_LIVE_PLATFORM } from '../server/stripe-live-config.mjs';
import { createStripeLiveWebhook } from '../server/stripe-live-webhooks.mjs';
import { LIVE_ORDER_KIND } from '../server/live-payment-event.mjs';

const origin = 'https://naitea.fr';
const account = 'acct_MerchantA';
const secret = 'whsec_' + 'm'.repeat(32);
async function setup(kind = 'appointment') {
  const f = await fixture({ postgrestTransactions: true });
  const env = {
    ...f.env, NAITEA_BOOKING_ORIGIN: origin, NAITEA_STRIPE_LIVE_CONNECT_ENABLED: 'true',
    NAITEA_STRIPE_LIVE_SECRET_KEY: 'rk_live_' + 'x'.repeat(32),
    NAITEA_STRIPE_LIVE_WEBHOOK_SECRET: secret,
    NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET: 'whsec_' + 'c'.repeat(32)
  };
  await f.q('update naitea_live_payments_private.settings set platform_account=$1',[STRIPE_LIVE_PLATFORM]);
  await f.q(`insert into naitea_live_payments_private.connections(professional_id,platform_account,account_id)
    values ($1,$2,$3),($4,$2,'acct_MerchantB')`,[A,STRIPE_LIVE_PLATFORM,account,B]);
  const id = randomUUID();
  await f.q(`insert into naitea_live_payments_private.orders
    (id,professional_id,stripe_account,kind,offer_id,request_id,fingerprint,return_hash,
      recipient,title,total_cents,amount_cents,billing,session_id)
    values ($1,$2,$3,$6,$4,$5,repeat('a',64),repeat('b',64),
      'parent@example.test','Commande',$7,2700,'{}','cs_live_Family1')`,
      [id,A,account,kind==='workshop'?WORKSHOP:SERVICE,randomUUID(),kind,kind==='gift'?2700:9000]);
  const metadata = { naitea_kind: LIVE_ORDER_KIND, naitea_order_id: id };
  const charge = { id:'ch_Live', livemode:true, payment_intent:'pi_Live', paid:true, captured:true,
    amount:2700, amount_captured:2700, amount_refunded:0, currency:'eur', disputed:false };
  const intent = { id:'pi_Live', livemode:true, metadata, amount:2700, currency:'eur',
    status:'succeeded', amount_received:2700, latest_charge:charge };
  const session = { id:'cs_live_Family1', object:'checkout.session', livemode:true, mode:'payment',
    currency:'eur', client_reference_id:id, amount_total:2700, metadata, payment_intent:intent,
    status:'complete', payment_status:'paid' };
  const refunds = [];
  const fetchImpl = async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== 'api.stripe.com') return f.fetchImpl(input,options);
    assert.equal(options.method,'GET');
    assert.equal(options.headers.Authorization,'Bearer '+env.NAITEA_STRIPE_LIVE_SECRET_KEY);
    if (url.pathname === '/v1/account') return Response.json({id:STRIPE_LIVE_PLATFORM});
    assert.equal(options.headers['Stripe-Account'],account);
    if (url.pathname === '/v1/payment_intents/pi_Live') return Response.json(intent);
    if (url.pathname === '/v1/checkout/sessions/cs_live_Family1') return Response.json(session);
    if (url.pathname === '/v1/refunds') return Response.json({data:refunds,has_more:false});
    throw Error('Unexpected request');
  };
  const handler = createStripeLiveWebhook({fetchImpl,kind:'snapshot'});
  const send = async (type, item = session, overrides = {}, key = secret) => {
    const object = {...item, customer_email:'never-copy@example.test'};
    if (item === session) object.payment_intent = session.payment_intent?.id ?? null;
    const raw = JSON.stringify({id:'evt_'+randomUUID().replaceAll('-',''), type, livemode:true,
      account, data:{object}, ...overrides});
    const timestamp = Math.floor(Date.now()/1000);
    const signature = createHmac('sha256',key).update(timestamp+'.'+raw).digest('hex');
    return handler(new Request(origin+'/api/family-payment-webhook',{method:'POST',
      headers:{'stripe-signature':'t='+timestamp+',v1='+signature},body:raw}),env);
  };
  const read = async () => (await f.q('select * from naitea_live_payments_private.orders where id=$1',[id]))[0];
  return {...f,env,send,read,session,charge,intent,refunds,id};
}

test('live snapshots require a distinct signature, the owner, the session, and exact payment evidence',async()=>{
  const f=await setup();
  try {
    const completed='checkout.session.completed';
    assert.equal((await f.send(completed,f.session,{},f.env.NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET)).status,400);
    const delivery=()=>f.value('select (snapshot_delivery_at is not null) r from naitea_live_payments_private.settings');
    assert.equal(await delivery(),false);
    f.env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET=f.env.NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET;
    assert.equal((await f.send(completed)).status,423);
    f.env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET=secret;
    f.env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET=secret;
    assert.equal((await f.send(completed)).status,423);
    f.env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET='';
    assert.equal((await f.send(completed,f.session,{account:STRIPE_LIVE_PLATFORM})).status,400);
    assert.equal((await f.send(completed,f.session,{account:'acct_Unrelated'})).status,200);
    await f.q('update naitea_live_payments_private.orders set session_id=null where id=$1',[f.id]);
    assert.equal((await f.send(completed)).status,503);
    assert.equal(await delivery(),false);
    await f.q('update naitea_live_payments_private.orders set session_id=$2 where id=$1',[f.id,f.session.id]);
    assert.equal((await f.send(completed,f.session,{livemode:false})).status,200);
    assert.equal(await delivery(),true);
    assert.equal((await f.send(completed,f.session,{account:'acct_MerchantB'})).status,503);
    assert.equal((await f.send(completed,{...f.session,id:'cs_test_Gift'})).status,503);
    assert.equal((await f.send(completed,{...f.session,id:'cs_live_Unrelated',metadata:{}})).status,200);
    for(const [item,field,bad] of [[f.session,'currency','usd'],[f.session,'amount_total',200],
      [f.intent,'livemode',false],[f.intent,'amount_received',2699],[f.charge,'captured',false]]) {
      const was=item[field];item[field]=bad;
      assert.equal((await f.send(completed)).status,503);
      item[field]=was;
    }
    assert.equal((await f.read()).state,'pending');
    assert.equal((await f.send(completed,f.session,{id:'evt_Same'})).status,200,JSON.stringify(f.calls.filter(c=>c.sqlError)));
    assert.equal((await f.send(completed,f.session,{id:'evt_Same'})).status,200);
    const paid=await f.read();
    assert.equal(paid.state,'paid');
    assert.equal(paid.session_id,f.session.id);
    assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.payment_events'),1);
    assert.equal(await f.value("select count(*)::int r from naitea_live_payments_private.payment_events e where to_jsonb(e)::text like '%never-copy%'"),0);
    assert.equal(f.sessions.size,0);
    for(const role of ['anon','authenticated','service_role']) {
      await assert.rejects(f.db.transaction(async tx=>{
        await tx.exec('set local role '+role);
        await tx.query('select * from naitea_live_payments_private.orders');
      }),/permission denied/);
    }
    for(const role of ['anon','authenticated']) {
      await assert.rejects(f.db.transaction(async tx=>{
        await tx.exec('set local role '+role);
        await tx.query("select public.naitea_live_payment_event('acct_MerchantA',$1,null,null,null)",[f.id]);
      }),/permission denied/);
    }
  } finally {await f.db.close();}
});

test('async payments stay pending until paid, and refunds and disputes reconcile against current Stripe data',async()=>{
  const f=await setup('workshop');
  try {
    f.session.payment_status='unpaid';f.intent.status='processing';
    assert.equal((await f.send('checkout.session.completed')).status,200);
    assert.equal((await f.read()).state,'processing');
    assert.equal((await f.send('checkout.session.async_payment_failed')).status,503);
    f.session.payment_status='paid';f.intent.status='succeeded';
    assert.equal((await f.send('checkout.session.async_payment_succeeded')).status,200);
    const paid=await f.read();
    const refund={id:'re_First',object:'refund',payment_intent:f.intent.id,charge:f.charge.id,currency:'eur',status:'pending',amount:2700};
    f.refunds.push(refund);
    assert.equal((await f.send('refund.created',refund)).status,200);
    assert.equal((await f.read()).refund_pending,true);
    assert.equal((await f.read()).refunded_cents,0);
    refund.status='succeeded';f.charge.amount_refunded=2700;
    assert.equal((await f.send('refund.updated',refund)).status,200);
    assert.equal((await f.read()).refunded_cents,2700);
    assert.equal((await f.send('charge.refunded',{...f.charge,object:'charge'})).status,200);
    assert.equal((await f.send('checkout.session.completed')).status,200);
    assert.equal((await f.read()).paid_at.toISOString(),paid.paid_at.toISOString());
    assert.equal((await f.read()).refunded_cents,2700);
    assert.equal((await f.send('charge.dispute.created',{object:'dispute',id:'dp_One',livemode:true,charge:f.charge.id,payment_intent:f.intent.id})).status,200);
    assert.equal((await f.read()).review_required,true);
    assert.equal(f.emails.length,0);
  } finally {await f.db.close();}
});

test('gift refund before completion, partial refund and out-of-order snapshots cannot release a paid order',async()=>{
  const f=await setup('gift');
  try {
    const refund={id:'re_Partial',object:'refund',payment_intent:f.intent.id,charge:f.charge.id,currency:'eur',status:'succeeded',amount:1200};
    f.charge.amount_refunded=1200;
    f.refunds.push(refund);
    assert.equal((await f.send('refund.updated',refund)).status,200);
    const order=await f.read();
    assert.equal(order.state,'paid');
    assert.equal(order.refunded_cents,1200);
    assert.equal(order.review_required,true);
    f.charge.amount_refunded=0;
    assert.equal((await f.send('checkout.session.completed')).status,200);
    assert.equal((await f.read()).refunded_cents,1200);
    assert.equal((await f.send('refund.failed',refund)).status,503);
    assert.equal((await f.read()).revision,order.revision);
    const stale={event:'evt_Concurrent',type:'checkout.session.completed',amount:2700,currency:'eur',
      state:'paid',refunded:1200,refundPending:false,review:false,revision:0};
    await assert.rejects(f.q('select public.naitea_live_payment_event($1,$2,$3,$4,$5)',
      [account,f.id,f.session.id,f.intent.id,JSON.stringify(stale)]),/RECHECK_PAYMENT/);
    assert.equal(await f.value("select count(*)::int r from naitea_live_payments_private.payment_events where event_id='evt_Concurrent'"),0);
    assert.equal((await f.read()).review_required,true);
  } finally {await f.db.close();}
});

test('failure and expiration do not settle an order, a late payment requires review',async()=>{
  const f=await setup();
  try {
    f.session.payment_status='unpaid';f.session.status='expired';f.session.payment_intent=null;
    assert.equal((await f.send('checkout.session.expired')).status,200);
    assert.equal((await f.read()).state,'expired');
    assert.equal((await f.read()).paid_at,null);
    f.session.status='complete';f.session.payment_intent=f.intent;
    f.session.payment_status='paid';
    assert.equal((await f.send('checkout.session.completed')).status,200);
    assert.equal((await f.read()).state,'paid');
    assert.equal((await f.read()).review_required,true);
    f.session.payment_status='unpaid';f.intent.status='requires_payment_method';
    assert.equal((await f.send('checkout.session.async_payment_failed')).status,200);
    assert.equal((await f.read()).state,'paid');
    assert.equal(f.emails.length,0);
  } finally {await f.db.close();}
});
