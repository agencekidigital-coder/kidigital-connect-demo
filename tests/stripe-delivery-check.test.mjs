import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { fixture, A } from './helpers/family-checkout-fixture.mjs';
import { checkStripeDelivery } from '../server/stripe-delivery-check.mjs';
import { STRIPE_LIVE_PLATFORM } from '../server/stripe-live-config.mjs';
import { createStripeLiveWebhook } from '../server/stripe-live-webhooks.mjs';

const schema = 'naitea_live_payments_private.';
const table = schema + 'delivery_check';
const account = 'acct_MerchantA';
const tick = Math.floor(Date.now()/120000)*120000;
const build = {builtAt: tick-60000};

async function setup(t) {
  const f = await fixture({postgrestTransactions:true});
  t.after(() => f.db.close());
  const env = {...f.env, NAITEA_ENVIRONMENT:'production', NAITEA_BOOKING_ORIGIN:'https://naitea.fr',
    NAITEA_STRIPE_LIVE_CONNECT_ENABLED:'true', NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:'false',
    NAITEA_STRIPE_LIVE_SECRET_KEY:'rk_live_'+'x'.repeat(32),
    NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:'whsec_'+'p'.repeat(32),
    NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET:'whsec_'+'c'.repeat(32)};
  await f.q('update '+schema+'settings set platform_account=$1,connect_delivery_at=now()',[STRIPE_LIVE_PLATFORM]);
  await f.q('insert into '+schema+`connections(professional_id,platform_account,account_id,card_status,payout_status,requirements_due)
    values ($1,$2,$3,'active','active',false)`,[A,STRIPE_LIVE_PLATFORM,account]);
  const arm = () => f.q('insert into '+table+'(professional_id) values($1)',[A]);
  const row = async () => (await f.q('select * from '+table))[0];
  const gate = async () => (await f.q('select enabled,snapshot_delivery_at from '+schema+'settings'))[0];
  const calls = [];
  const provider = {platform:STRIPE_LIVE_PLATFORM};
  const fetchImpl = async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== 'api.stripe.com') return f.fetchImpl(input,options);
    const params = Object.fromEntries(new URLSearchParams(options.body));
    calls.push({path:url.pathname, method:options.method, headers:options.headers, params});
    if (url.pathname === '/v1/account') return Response.json({id:provider.platform});
    if (url.pathname === '/v1/checkout/sessions') {
      if (provider.deny) return Response.json({error:{message:'do not persist this'}},{status:403,headers:{'request-id':'req_sample'}});
      provider.session = {object:'checkout.session', id:'cs_live_SyntheticSession', livemode:true, mode:'setup',
        client_reference_id:params.client_reference_id, metadata:{naitea_kind:params['metadata[naitea_kind]']},
        customer:null, payment_intent:null, status:'open', amount_total:null, url:'https://checkout.stripe.com/never-share'};
      return Response.json(provider.session);
    }
    if (url.pathname === '/v1/checkout/sessions/cs_live_SyntheticSession/expire') {
      provider.session.status = 'expired';
      return Response.json(provider.session);
    }
    throw Error('Unexpected request');
  };
  const run = (extra = {}, time = tick) => checkStripeDelivery({...env,...extra},build,time,fetchImpl);
  const handler = createStripeLiveWebhook({fetchImpl,kind:'snapshot'});
  const send = (change = {}, secret = env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET) => {
    const raw = JSON.stringify({id:'evt_Receipt',type:'checkout.session.expired',account,livemode:true,
      data:{object:{...provider.session,...change}}});
    const timestamp = Math.floor(Date.now()/1000);
    const signature = createHmac('sha256', secret).update(timestamp+'.'+raw).digest('hex');
    return handler(new Request('https://naitea.fr/api/family-payment-webhook',{method:'POST',
      headers:{'stripe-signature':'t='+timestamp+',v1='+signature},body:raw}),env);
  };
  return {...f, arm, row, gate, provider, run, send, stripe:calls};
}

test('one operator request expires one unshared setup session and needs a matching signed delivery',async t=>{
  const f = await setup(t);
  await f.run();
  assert.equal(f.stripe.length,0);
  await f.arm();
  await f.run();
  await f.run({},tick+120000);
  const row = await f.row();
  assert.ok(row.expired_at,JSON.stringify(f.calls.filter(c=>c.sqlError)));
  assert.equal(row.failed_stage,null);
  assert.equal(row.received_at,null);
  assert.deepEqual(await f.gate(),{enabled:false,snapshot_delivery_at:null});
  assert.equal(row.session_hash,createHash('sha256').update(f.provider.session.id).digest('hex'));
  assert.doesNotMatch(JSON.stringify(row),/cs_live_|checkout\.stripe|never-share/);
  assert.deepEqual(f.stripe.map(c=>[c.method,c.path]),[['GET','/v1/account'],['POST','/v1/checkout/sessions'],
    ['POST','/v1/checkout/sessions/cs_live_SyntheticSession/expire']]);
  const [identity,create,expire] = f.stripe;
  assert.equal(identity.headers['Stripe-Account'],undefined);
  for (const c of [create,expire]) {
    assert.equal(c.headers['Stripe-Account'],account);
    assert.ok(c.headers['Idempotency-Key'].endsWith(row.request_id));
  }
  assert.notEqual(create.headers['Idempotency-Key'],expire.headers['Idempotency-Key']);
  assert.deepEqual(create.params,{mode:'setup',currency:'eur',success_url:'https://naitea.fr/parametres-paiements',
    client_reference_id:row.request_id,'metadata[naitea_kind]':'naitea_delivery_check_v1',
    expires_at:String(Math.floor(new Date(row.requested_at).getTime()/1000)+2700),
    integration_identifier:'naitea-delivery-ckrgtpqm'});
  assert.deepEqual(expire.params,{});
  assert.equal((await f.send({},'wrong')).status,400);
  assert.deepEqual(await f.gate(),{enabled:false,snapshot_delivery_at:null});
  assert.equal((await f.send({id:'cs_live_Other'})).status,200);
  assert.equal((await f.row()).received_at,null);
  assert.equal((await f.send()).status,200);
  const proof = await f.row();
  assert.ok(proof.received_at);
  assert.equal(proof.event_id,'evt_Receipt');
  assert.equal((await f.send()).status,200);
  assert.deepEqual(await f.row(),proof);
  assert.ok((await f.gate()).snapshot_delivery_at);
  assert.equal((await f.gate()).enabled,false);
  assert.equal(await f.value('select count(*)::int r from '+schema+'orders'),0);
  assert.equal(f.emails.length,0);
});

test('operator request cannot be triggered from a browser, a stale build or an ineligible account',async t=>{
  const f = await setup(t);
  for (const role of ['anon','authenticated','service_role']) {
    assert.equal(await f.value("select has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,SELECT') r",[role,table]),false);
    assert.equal(await f.value("select has_function_privilege($1,'public.naitea_stripe_delivery_check(text,jsonb)','execute') r",[role]),role==='service_role');
  }
  await f.arm();
  for (const extra of [{NAITEA_ENVIRONMENT:'preview'},{NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:'true'},
    {NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:''},{NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET:''}]) await f.run(extra);
  for (const when of [tick-120000,tick+60000,tick+1320000,NaN]) await f.run({},when);
  await f.q('update '+schema+'connections set requirements_due=true');
  await f.run();
  await f.q('update '+schema+'connections set requirements_due=false');
  await f.q('update '+schema+'settings set snapshot_delivery_at=now()');
  await f.run();
  await f.q('update '+schema+'settings set snapshot_delivery_at=null');
  await f.q("update "+table+" set requested_at=now()-interval '11 minutes'");
  await f.run();
  assert.equal((await f.row()).claimed_at,null);
  assert.equal(f.stripe.length,0);
});

test('a different platform or a denied setup never creates a second session or marks a delivery',async t=>{
  const f = await setup(t);
  f.provider.platform = 'acct_Other';
  await f.arm();
  await f.run();
  assert.equal(f.stripe.length,1);
  assert.equal((await f.row()).failed_stage,'identity');
  await f.q('delete from '+table);
  f.provider.platform = STRIPE_LIVE_PLATFORM;
  f.provider.deny = true;
  await f.arm();
  await f.run();
  await f.run({},tick+120000);
  assert.equal(f.stripe.length,3);
  const row = await f.row();
  assert.equal(row.failed_stage,'create');
  assert.equal(row.http_status,403);
  assert.equal(row.stripe_reference,'req_sample');
  assert.doesNotMatch(JSON.stringify(row),/do not persist/);
  assert.equal(row.session_hash,null);
  assert.equal(row.received_at,null);
  assert.deepEqual(await f.gate(),{enabled:false,snapshot_delivery_at:null});
});
