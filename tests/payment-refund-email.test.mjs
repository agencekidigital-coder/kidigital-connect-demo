import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {paymentTestEmail} from '../server/workshop-email.mjs';
import {fixture,A,B,SERVICE,BASE} from './helpers/payment-test-fixture.mjs';

const request=(body,token='a.a.a')=>new Request(BASE+'/api/family-payment-test',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:BASE,'Content-Type':'application/json'},body:JSON.stringify(body)});
async function command(f,body){const r=await f.handler(request(body),f.env);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function paid(f){
 await command(f,{action:'connect'});for(const a of f.accounts.values())a.active=true;
 const result=await command(f,{action:'create',serviceId:SERVICE,scenario:'deposit',startsAt:new Date(Date.now()+86400000).toISOString(),requestId:randomUUID(),sendEmail:true});
 const s=[...f.sessions.values()][0];s.status='complete';s.payment_status='paid';s.payment_intent='pi_RefundTest';await f.event(s);return{id:result.trial.id,session:s};
}
test('payment and refund emails reuse the established Naïtea shell with escaped recap, logo, button and explicit test scope',()=>{
 const row={title:'Atelier <script>alert(1)</script>',starts_at:'2026-12-14T09:00:00Z',amount_cents:2700,total_cents:9000};
 for(const booking of [false,true])for(const event of ['confirmed','refunded','cancelled']){
  const m=paymentTestEmail(row,{booking,event,origin:BASE});
  assert.match(m.htmlContent,/class="email-logo"/);assert.match(m.htmlContent,/assets\/berceau\/transparent\/naitea-logo.png/);assert.match(m.htmlContent,/class="email-button"/);
  assert.match(m.htmlContent,/#590425/);assert.match(m.htmlContent,/#FEF8ED/);assert.match(m.htmlContent,/role="presentation"/);assert.match(m.htmlContent,/&lt;script&gt;/);
  assert(!m.htmlContent.includes('<script>'));assert(!m.htmlContent.includes('@@'));assert(!/[^\x00-\x7F]/.test(m.htmlContent));assert.match(m.textContent,/10:00/);assert.match(m.textContent,/27,00/);
  if(event==='confirmed'){assert.match(m.textContent,/63,00/);assert.match(m.subject,/confirmation/);}
  else{assert.match(m.subject,/remboursement/);assert.match(m.textContent,/Montant remboursé/);assert(!m.textContent.includes('63,00'));assert.match(m.textContent,booking?/places ont été libérés/:/essai était fictif/);}
 }
 assert.throws(()=>paymentTestEmail(row,{origin:'https://user:password@example.test'}),/INVALID_PAYMENT_EMAIL_ORIGIN/);
});

test('an app refund sends its own once-only branded receipt for the exact paid deposit and exposes only its state',async()=>{
 const f=await fixture();try{
  const {id}=await paid(f);assert.equal(f.mail.length,1);
  const refunded=await command(f,{action:'refund',trialId:id});assert.equal(refunded.trial.refund_status,'succeeded');assert.equal(refunded.trial.refund_mail_state,'accepted');assert.equal(f.mail.length,2);
  assert.match(f.mail[1].subject,/remboursement/);assert.match(f.mail[1].textContent,/27,00/);assert(!f.mail[1].textContent.includes('63,00'));assert.notEqual(f.mail[0].headers.idempotencyKey,f.mail[1].headers.idempotencyKey);
  assert.match(f.mail[1].htmlContent,/email-logo/);assert.match(f.mail[1].htmlContent,/email-button/);
  for(const action of ['refund','refresh','refund_email'])await command(f,{action,trialId:id});
  await f.event([...f.refunds.values()][0],'refund.updated');assert.equal(f.refunds.size,1);assert.equal(f.mail.length,2);
  const r=await f.handler(new Request(BASE+'/api/family-payment-test',{headers:{Authorization:'Bearer a.a.a'}}),f.env),model=await r.json();assert.equal(model.trials[0].refund_mail_state,'accepted');
  for(const key of ['recipient','stripe_account','refund_mail_id','refund_mail_diagnostic'])assert.equal(model.trials[0][key],undefined);
  await f.db.exec('set role authenticated');await assert.rejects(f.db.query("select public.naitea_payment_test_refund_mail('claim',$1,$2,'{}')",[A,id]),/permission denied/);await f.db.exec('reset role');
 }finally{await f.db.close();}
});

test('a pending refund waits for verified success and ambiguous email delivery never retries after webhook or refresh',async()=>{
 const f=await fixture();try{
  const {id}=await paid(f);f.state.refundPending=true;
  let result=await command(f,{action:'refund',trialId:id});assert.equal(result.trial.refund_status,'pending');assert.equal(result.trial.refund_mail_state,'waiting');assert.equal(f.mail.length,1);
  const refund=[...f.refunds.values()][0];await f.event(refund,'refund.updated');assert.equal(f.mail.length,1);
  f.state.mailUncertain=true;refund.status='succeeded';await f.event(refund,'refund.updated');assert.equal(f.mail.length,2);
  result=await command(f,{action:'refresh',trialId:id});assert.equal(result.trial.refund_mail_state,'uncertain');assert.equal(result.trial.refund_status,'succeeded');
  await command(f,{action:'refund_email',trialId:id});await f.event(refund,'refund.updated');assert.equal(f.mail.length,2);
  const row=(await f.db.query('select refund_mail_state,refund_mail_diagnostic from naitea_payment_test_private.trials where id=$1',[id])).rows[0];assert.equal(row.refund_mail_state,'uncertain');assert.equal(row.refund_mail_diagnostic.code,'MAIL_REQUEST_FAILED');
 }finally{await f.db.close();}
});

test('parallel refund requests claim a single notification with one provider deduplication key',async()=>{
 const f=await fixture();try{
  const {id}=await paid(f);
  await Promise.all([command(f,{action:'refund',trialId:id}),command(f,{action:'refund',trialId:id})]);
  assert.equal(f.refunds.size,1);assert.equal(f.mail.length,2);
  assert.equal((await f.db.query('select refund_mail_state from naitea_payment_test_private.trials where id=$1',[id])).rows[0].refund_mail_state,'accepted');
 }finally{await f.db.close();}
});

test('historical refunds remain silent until an explicit owner request re-verifies the existing refund, without creating another refund',async()=>{
 const f=await fixture();try{
  const {id,session}=await paid(f);
  const refund={id:'re_Historical',status:'succeeded',amount:2700,currency:'eur',payment_intent:session.payment_intent,metadata:{naitea_trial_id:id},_account:session._account};f.refunds.set(refund.id,refund);
  await f.db.query("select naitea_payment_test_private.worker('refund',$1,$2,$3)",[A,id,{refund:refund.id,status:'succeeded'}]);
  await command(f,{action:'refresh',trialId:id});await f.event(refund,'refund.updated');assert.equal(f.mail.length,1);
  let response=await f.handler(request({action:'refund_email',trialId:id},'b.b.b'),f.env);assert(response.status>=400);assert.equal(f.mail.length,1);
  response=await f.handler(request({action:'refund_email',trialId:id,recipient:'victim@example.test'}),f.env);assert.equal(response.status,400);
  const before=f.calls.filter(c=>c.path==='/v1/refunds'&&c.method==='POST').length;
  const result=await command(f,{action:'refund_email',trialId:id});assert.equal(result.trial.refund_mail_state,'accepted');assert.equal(f.mail.length,2);
  assert.equal(f.calls.filter(c=>c.path==='/v1/refunds'&&c.method==='POST').length,before);await command(f,{action:'refund_email',trialId:id});assert.equal(f.mail.length,2);
 }finally{await f.db.close();}
});

test('a changed Auth recipient cannot receive the refund email even when an old refund is successful',async()=>{
 const f=await fixture();try{
  const {id,session}=await paid(f);
  await f.db.query("select naitea_payment_test_private.worker('refund',$1,$2,$3)",[A,id,{refund:'re_ChangedRecipient',status:'succeeded'}]);
  f.refunds.set('re_ChangedRecipient',{id:'re_ChangedRecipient',status:'succeeded',amount:2700,currency:'eur',payment_intent:session.payment_intent});
  await f.db.query("update auth.users set email='changed@example.test' where id=$1",[A]);
  await f.handler(request({action:'refund_email',trialId:id}),f.env);assert.equal(f.mail.length,1);
  assert.equal((await f.db.query('select refund_status from naitea_payment_test_private.trials where id=$1',[id])).rows[0].refund_status,'succeeded');
  const row=(await f.db.query("select naitea_payment_test_private.refund_mail('claim',$1,$2,'{}') r",[A,id])).rows[0].r;assert.equal(row,null);
 }finally{await f.db.close();}
});
