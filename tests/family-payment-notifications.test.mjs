import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/gift-checkout-fixture.mjs';
import {fixture as familyFixture, A, B, ORIGIN, SERVICE, WORKSHOP} from './helpers/family-checkout-fixture.mjs';
import {createPaymentNotificationsHandler} from '../server/payment-notifications.mjs';
import Notifications from '../assets/pro-notifications.js';

const request=(origin=ORIGIN,token='a.a.a')=>new Request(origin+'/api/payment-notifications',{headers:{Authorization:'Bearer '+token}});
async function confirm(f,s) {
  Object.assign(s,{status:'complete',payment_status:'paid',payment_intent:'pi_'+s.client_reference_id.replaceAll('-','')});
  assert.equal((await f.event(s)).status,200);
}
function reader(f){
  const handler=createPaymentNotificationsHandler({fetchImpl:(input,opts)=>{
    const u=new URL(input);
    assert.equal(u.origin,f.env.SUPABASE_URL);
    assert.equal(opts.headers.apikey,f.env.SUPABASE_PUBLISHABLE_KEY);
    assert.match(opts.headers.Authorization,/^Bearer (a.a.a|b.b.b)$/);
    if(u.pathname!=='/auth/v1/user') {
      assert.equal(u.pathname,'/rest/v1/rpc/naitea_my_family_notifications');
      assert.deepEqual(Object.keys(JSON.parse(opts.body)).sort(),['p_bookings','p_gifts','p_live','p_payments','p_workshop_trials']);
    }
    return f.fetchImpl(input,opts);
  }});
  return async(token='a.a.a',patch={})=>{
    const r=await handler(request(ORIGIN,token),{...f.env,...patch});
    assert.equal(r.status,200,JSON.stringify(f.calls.filter(x=>x.sqlError)));
    assert.equal(r.headers.get('Cache-Control'),'private, no-store');
    const data=await r.json();
    assert.equal(data.ownerId,token==='a.a.a'?A:B);
    assert.equal(data.mode,'test');
    assert.doesNotMatch(JSON.stringify(data),/example\.test|cs_test_|acct_|TEST-|pi_|return_hash|message|recipient/i);
    return Notifications.validatePayload(data,data.ownerId).notifications;
  };
}

test('family bell reads only the member’s settled payments and separates a confirmed refund from the original read status',async()=>{
  const f=await fixture();
  try{
    f.env.NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED='false';
    f.env.NAITEA_STRIPE_TEST_ENABLED='false';
    const feed=reader(f);
    const gift=await (await f.start()).json();
    const g=[...f.sessions.values()].find(s=>s.url===gift.url);
    const appointment=await f.submit('appointment');
    const a=[...f.sessions.values()].find(s=>s.url===appointment.headers.get('Location'));
    const workshop=await f.submit('workshop');
    const w=[...f.sessions.values()].find(s=>s.url===workshop.headers.get('Location'));
    assert.ok(a&&w&&g);
    assert.deepEqual(await feed(),[]);
    for(const s of [a,w,g])await confirm(f,s);
    const emails=f.emails.length;
    const rows=await feed();
    assert.equal(rows.length,3);
    assert.deepEqual(rows.map(r=>r.kind).sort(),['appointment','gift','workshop']);
    assert.equal(rows.find(r=>r.kind==='gift').startsAt,null);
    const deposit=rows.find(r=>r.kind==='appointment');
    assert.equal(deposit.amountCents,2700);
    assert.equal(deposit.balanceDueCents,6300);
    assert.equal(deposit.isDeposit,true);
    assert.equal(deposit.bookingConfirmed,true);
    assert.equal(rows.find(r=>r.kind==='workshop').bookingConfirmed,true);
    assert.deepEqual(await feed(),rows);
    assert.deepEqual(await feed('b.b.b'),[]);
    assert.equal((await feed('a.a.a',{NAITEA_GIFT_CHECKOUT_TEST_ENABLED:'false'})).length,2);
    assert.equal(f.emails.length,emails);
    const response=await f.ownerHandler(new Request(ORIGIN+'/api/family-booking-payments',{
      method:'POST',headers:{Authorization:'Bearer a.a.a',Origin:ORIGIN,'Content-Type':'application/json'},
      body:JSON.stringify({action:'refund',id:deposit.bookingId})}),f.env);
    assert.equal(response.status,200);
    const updated=await feed();
    const refund=updated.find(r=>r.kind==='appointment');
    assert.equal(refund.refunded,true);
    assert.equal(refund.balanceDueCents,0);
    assert.equal(Notifications.unreadCount(updated,rows.map(r=>r.id)),1);
    assert.deepEqual(Notifications.readIdentifiers([refund.id]),[refund.id]);
  }finally{await f.db.close()}
});

test('the notification RPC verifies active sessions in a PostgREST transaction and ignores trials that did not settle',async()=>{
  const f=await familyFixture({postgrestTransactions:true});
  try{
    const feed=reader(f);
    await f.q(`insert into naitea_payment_test_private.trials(professional_id,request_id,title,starts_at,duration_minutes,total_cents,amount_cents,scenario,recipient,stripe_account,session_id,payment_intent,state)
      select $1,gen_random_uuid(),'Essai',now(),60,9000,9000,'full','example@example.test','acct_Trial','cs_test_'||v,'pi_'||v,v from unnest(array['paid','expired','failed']) v`,[A]);
    const rows=await feed();assert.equal(rows.length,1);assert.equal(rows[0].kind,'trial');
    assert.deepEqual(await feed('b.b.b'),[]);
    assert.equal(await f.value("select has_function_privilege('anon','public.naitea_my_family_notifications(boolean,boolean,boolean,boolean,boolean)','execute') r"),false);
    await f.q('delete from auth.sessions where user_id=$1',[A]);
    const r=await createPaymentNotificationsHandler({fetchImpl:f.fetchImpl})(request(),f.env);
    assert.ok([401,403].includes(r.status));
    assert.equal((await r.json()).notifications,undefined);
  }finally{await f.db.close()}
});

test('confirmed on-site appointments and workshops appear in the bell without Stripe credentials',async()=>{
  const f=await familyFixture({postgrestTransactions:true});
  try{
    await f.q("update public.naitea_services set payment_mode='onsite',deposit_cents=null where id=$1",[SERVICE]);
    await f.q("update public.naitea_workshops set payment_mode='onsite',deposit_cents=null where id=$1",[WORKSHOP]);
    for(const kind of ['appointment','workshop']){
      const response=await f.submit(kind,{payment_method:'onsite',payment_quote:'onsite:',payment_test_ack:'no'});
      assert.equal(response.status,200,JSON.stringify(f.calls.filter(x=>x.sqlError)));
    }
    const feed=reader(f);
    const disabled={NAITEA_FAMILY_STRIPE_TEST_ENABLED:'false',NAITEA_STRIPE_TEST_SECRET_KEY:''};
    const rows=await feed('a.a.a',disabled);
    assert.deepEqual(rows.map(row=>row.kind).sort(),['appointment','workshop']);
    for(const row of rows){
      assert.equal(row.type,'booking');
      assert.equal(row.isTest,false);
      assert.equal(row.id,'live:booking:'+row.kind+':'+row.bookingId);
      assert.equal(row.amountCents,undefined);
      assert.equal(Notifications.readIdentifiers([row.id]).length,1);
    }
    assert.deepEqual(await feed('b.b.b',disabled),[]);
    await f.q("update public.naitea_bookings set status='cancelled' where id=$1",[rows.find(row=>row.kind==='workshop').bookingId]);
    assert.deepEqual((await feed('a.a.a',disabled)).map(row=>row.kind),['appointment']);
    assert.equal(f.sessions.size,0);
  }finally{await f.db.close();}
});
