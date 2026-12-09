import test from 'node:test';
import assert from 'node:assert/strict';
import {sendPaymentTrialEmail} from '../server/payment-trial-email.mjs';
import {fixture,SERVICE,BASE} from './helpers/payment-test-fixture.mjs';
import {randomUUID} from 'node:crypto';

const config={brevo:'synthetic-mail-provider',sender:'contact@naitea.fr',origin:'https://beta.example.test',key:'rk_test_'+'s'.repeat(32),service:'sb_secret_'+'s'.repeat(32),webhook:'whsec_'+'s'.repeat(32)};
const trial={title:'Soutien à l’allaitement <script>',starts_at:'2026-12-10T14:36:00Z',amount_cents:2700,total_cents:9000,recipient:'pro@example.test',mail_id:'dddddddd-1111-4111-8111-111111111111'};

test('payment confirmation uses the verified JSON mail transport, one claimed address and stable provider deduplication',async()=>{
 let count=0;
 const result=await sendPaymentTrialEmail(config,trial,async(url,o)=>{
  count++;assert.equal(url,'https://api.brevo.com/v3/smtp/email');assert.equal(o.method,'POST');assert.equal(o.redirect,'manual');assert.equal(o.headers.get('accept'),'application/json');assert.equal(o.headers.get('api-key'),config.brevo);
  const body=JSON.parse(o.body);assert.deepEqual(body.to,[{email:trial.recipient}]);assert.deepEqual(body.headers,{idempotencyKey:trial.mail_id});assert(!/[^\x00-\x7F]/.test(body.htmlContent));assert(!body.htmlContent.includes('<script>'));assert(body.htmlContent.includes('&lt;script&gt;'));assert.match(body.textContent,/27,00/);assert.match(body.textContent,/63,00/);assert.match(body.textContent,/15:36/);return Response.json({messageId:'synthetic'},{status:201});
 });
 assert.equal(count,1);assert.deepEqual(result,{state:'accepted',diagnostic:{stage:'RESPONSE',code:'MAIL_ACCEPTED',httpStatus:201,message:null}});
});

test('preparation and request failures are distinct, redacted, and never retry or claim delivery',async()=>{
 let count=0;const transport=async()=>{count++;throw Error('Network failed '+config.brevo+' '+config.key+' '+trial.recipient);};
 const invalid=await sendPaymentTrialEmail(config,{...trial,starts_at:'invalid'},transport);assert.equal(invalid.state,'failed');assert.equal(invalid.diagnostic.stage,'PREPARATION');assert.equal(count,0);
 const uncertain=await sendPaymentTrialEmail(config,trial,transport);assert.equal(uncertain.state,'uncertain');assert.equal(uncertain.diagnostic.stage,'REQUEST');assert.equal(count,1);for(const secret of [config.brevo,config.key,trial.recipient])assert(!JSON.stringify(uncertain).includes(secret));
 const timed=await sendPaymentTrialEmail(config,trial,async()=>{throw new DOMException('Deadline reached','TimeoutError');});assert.equal(timed.diagnostic.code,'MAIL_TIMEOUT');
 const blank=await sendPaymentTrialEmail(config,trial,async()=>{throw Error('   ');});assert.equal(blank.state,'uncertain');assert.equal(blank.diagnostic.message,null);
});

test('provider rejection, credit limits and ambiguous responses retain HTTP evidence without another attempt',async()=>{
 for(const [status,code,state] of [[401,'MAIL_KEY_REJECTED','failed'],[402,'MAIL_CREDITS_REQUIRED','failed'],[403,'MAIL_PERMISSION_REQUIRED','failed'],[429,'MAIL_RATE_LIMITED','failed'],[503,'MAIL_RESPONSE_UNCERTAIN','uncertain'],[302,'MAIL_RESPONSE_UNCERTAIN','uncertain']]){
  let count=0;const r=await sendPaymentTrialEmail(config,trial,async()=>{count++;return Response.json({message:'Provider detail '+trial.recipient+' '+config.brevo},{status});});assert.equal(count,1);assert.equal(r.state,state);assert.equal(r.diagnostic.code,code);assert.equal(r.diagnostic.httpStatus,status);assert(!JSON.stringify(r).includes(trial.recipient));assert(!JSON.stringify(r).includes(config.brevo));
 }
 const duplicate=await sendPaymentTrialEmail(config,trial,async()=>Response.json({code:'duplicate_parameter'},{status:400}));assert.equal(duplicate.state,'accepted');assert.equal(duplicate.diagnostic.code,'MAIL_ALREADY_REQUESTED');
 const unreadable=await sendPaymentTrialEmail(config,trial,async()=>new Response('x'.repeat(20000),{status:503}));assert.equal(unreadable.state,'uncertain');assert.equal(unreadable.diagnostic.httpStatus,503);
});

test('verified payment events persist a private mail result once and an uncertain send cannot be replayed by refresh or webhook',async()=>{
 const f=await fixture();
 const command=async body=>{
  const r=await f.handler(new Request(BASE+'/api/family-payment-test',{method:'POST',headers:{Authorization:'Bearer a.a.a',Origin:BASE,'Content-Type':'application/json'},body:JSON.stringify(body)}),f.env);assert.equal(r.status,200,await r.clone().text());return r.json();
 };
 try{
  await command({action:'connect'});for(const account of f.accounts.values())account.active=true;
  for(const uncertain of [false,true]){
   f.state.mailUncertain=uncertain;
   const out=await command({action:'create',serviceId:SERVICE,scenario:'deposit',startsAt:new Date(Date.now()+86400000).toISOString(),requestId:randomUUID(),sendEmail:true});
   const session=[...f.sessions.values()].find(s=>s.client_reference_id===out.trial.id);session.status='complete';session.payment_status='paid';session.payment_intent='pi_Test'+(uncertain?'Uncertain':'Accepted');
   await f.event(session);const row=(await f.db.query('select state,mail_state,mail_diagnostic from naitea_payment_test_private.trials where id=$1',[out.trial.id])).rows[0];assert.equal(row.state,'paid');assert.equal(row.mail_state,uncertain?'uncertain':'accepted');assert.equal(row.mail_diagnostic.stage,uncertain?'REQUEST':'RESPONSE');assert.equal(row.mail_diagnostic.httpStatus,uncertain?null:201);
   const count=f.mail.length;await f.event(session);const refreshed=await command({action:'refresh',trialId:out.trial.id});assert.equal(f.mail.length,count);assert.equal(refreshed.trial.mail_diagnostic,undefined);assert.equal(refreshed.trial.mail_state,row.mail_state);
  }
  assert.equal(f.mail.length,2);
  assert.equal((await f.db.query('select count(*)::int n from public.naitea_appointments')).rows[0].n,0);
 }finally{await f.db.close();}
});
