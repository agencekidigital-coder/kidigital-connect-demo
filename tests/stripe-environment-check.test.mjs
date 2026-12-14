import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './helpers/family-checkout-fixture.mjs';
import { checkStripeEnvironment } from '../server/stripe-environment-check.mjs';
import { STRIPE_LIVE_PLATFORM } from '../server/stripe-live-config.mjs';

const table='naitea_live_payments_private.environment_check';
const tick=Math.floor(Date.now()/180000)*180000;
const build={builtAt:tick-60000};
function config(env){
  return {...env,NAITEA_ENVIRONMENT:'production',NAITEA_BOOKING_ORIGIN:'https://naitea.fr',
    NAITEA_STRIPE_LIVE_CONNECT_ENABLED:'true',NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:'false',
    NAITEA_STRIPE_LIVE_SECRET_KEY:'rk_live_'+'x'.repeat(32),
    NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:'whsec_'+'p'.repeat(32),
    NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET:'whsec_'+'c'.repeat(32)};
}

test('operator-only Stripe comparison checks the two platform keys once, never a customer or charge',async()=>{
  const f=await fixture({postgrestTransactions:true});
  try {
    const env=config(f.env);
    const calls=[];
    let testPlatform=STRIPE_LIVE_PLATFORM;
    const fetchImpl=(url,options)=>{
      if(new URL(url).origin===env.SUPABASE_URL)return f.fetchImpl(url,options);
      calls.push({url,method:options.method,redirect:options.redirect,headers:new Headers(options.headers)});
      const live=options.headers.Authorization==='Bearer '+env.NAITEA_STRIPE_LIVE_SECRET_KEY;
      return Response.json({object:'account',id:live?STRIPE_LIVE_PLATFORM:testPlatform,email:'private@example.test'});
    };
    const run=(input=env,when=tick)=>checkStripeEnvironment(input,build,when,fetchImpl);
    const result=async()=>await f.value('select verdict r from '+table);
    await run();
    assert.equal(calls.length,0);
    await f.q('insert into '+table+' default values');
    const before=f.calls.length;
    for(const input of [{NAITEA_ENVIRONMENT:'preview'},{NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:'true'},
      {NAITEA_STRIPE_TEST_SECRET_KEY:env.NAITEA_STRIPE_LIVE_SECRET_KEY},{NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:''},
      {NAITEA_STRIPE_LIVE_WEBHOOK_SECRET:env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET}])await run({...env,...input});
    for(const when of [tick-180000,tick+60000,tick+1800000,NaN])await run(env,when);
    assert.equal(f.calls.length,before);
    assert.equal(calls.length,0);
    await run();await run(env,tick+180000);
    assert.equal(await result(),'same_platform',JSON.stringify(f.calls.filter(c=>c.sqlError)));
    assert.equal(calls.length,2);
    for(const [i,c] of calls.entries()){
      assert.equal(c.url,'https://api.stripe.com/v1/account');
      assert.equal(c.headers.get('Stripe-Account'),null);
      assert.equal(c.headers.get('Authorization'),'Bearer '+(i===0?env.NAITEA_STRIPE_LIVE_SECRET_KEY:env.NAITEA_STRIPE_TEST_SECRET_KEY));
      assert.equal(c.method,'GET');assert.equal(c.redirect,'manual');
    }
    await f.q('delete from '+table);
    await f.q('insert into '+table+' default values');
    testPlatform='acct_SeparateSandbox';
    await run();
    assert.equal(await result(),'separate_platforms');
    assert.doesNotMatch(await f.value('select to_jsonb(c)::text r from '+table+' c'),/acct_|private@|rk_|whsec_/);
    assert.equal(await f.value('select snapshot_delivery_at r from naitea_live_payments_private.settings'),null);
    assert.equal(await f.value('select enabled r from naitea_live_payments_private.settings'),false);
    assert.equal(await f.value('select count(*)::int r from naitea_live_payments_private.orders'),0);
    assert.equal(f.emails.length,0);
    for(const role of ['anon','authenticated']){
      for(const sql of ['select * from '+table,'select public.naitea_stripe_environment_check(null,null)']){
        await assert.rejects(f.db.transaction(async tx=>{await tx.exec('set local role '+role);await tx.query(sql);}),/permission denied/);
      }
    }
    await assert.rejects(f.db.transaction(async tx=>{
      await tx.exec('set local role service_role');await tx.query('update '+table+' set request_id=gen_random_uuid()');
    }),/permission denied/);
  } finally {await f.db.close();}
});

test('refusals and malformed responses cannot certify the platform or expose Stripe details',async()=>{
  const f=await fixture({postgrestTransactions:true});
  try{
    const env=config(f.env);
    for(const [liveStatus,testStatus,expected] of [[403,200,'live_access_denied'],[500,200,'live_unavailable'],
      [200,401,'test_access_denied'],[200,500,'test_unavailable'],[200,0,'test_unavailable'],[-1,200,'unexpected_live_platform']]){
      await f.q('delete from '+table);
      await f.q('insert into '+table+' default values');
      const calls=[];
      await checkStripeEnvironment(env,build,tick,(url,options)=>{
        if(new URL(url).origin===env.SUPABASE_URL)return f.fetchImpl(url,options);
        const status=calls.length===0?liveStatus:testStatus;calls.push(url);
        if(!status)throw Error('private');
        if(status===-1)return Response.json({object:'account',id:'acct_WrongPlatform'});
        if(status===500)return Response.json({object:'customer',id:'acct_WrongObject'});
        return Response.json({object:'account',id:STRIPE_LIVE_PLATFORM,error:'private'},{status});
      });
      assert.equal(await f.value('select verdict r from '+table),expected);
      assert.equal(calls.length,liveStatus===200?2:1);
    }
    await f.q('delete from '+table);
    await f.q("insert into "+table+"(requested_at) values(now()-interval '3 hours')");
    assert.equal(await f.value('select public.naitea_stripe_environment_check(null,null) r'),null);
    await f.q('update '+table+' set requested_at=now()');
    const claim=await f.value('select public.naitea_stripe_environment_check(null,null) r');
    const finish=(id,verdict)=>f.value('select public.naitea_stripe_environment_check($1,$2) r',[id,verdict]);
    assert.equal((await finish(randomUUID(),'same_platform')).recorded,false);
    await assert.rejects(finish(claim.request,'private'),/check constraint/);
    assert.equal((await finish(claim.request,'live_unavailable')).recorded,true);
    assert.equal((await finish(claim.request,'same_platform')).recorded,false);
  }finally{await f.db.close();}
});
