import test from 'node:test';
import assert from 'node:assert/strict';
import {redactStripeConnectionMessage,stripeConnectionError} from '../server/stripe-connection-diagnostic.mjs';

test('connection diagnostics redact full and masked credentials, tokens and personal coordinates before private storage',()=>{
 const secret='rk_test_'+'a'.repeat(32),message='Rejected '+secret+' sk_live_secretValue sb_secret_databaseKey whsec_signingKey Bearer privateToken eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwcm8ifQ.signature pro@example.test +33 6 12 34 56 78 0612345678 aaaaaaaa-1111-4111-8111-111111111111 acct_Private https://private.example/token?secret=one';
 const result=redactStripeConnectionMessage(message,[secret]);assert(!/rk_test_|sk_live_|sb_secret_|whsec_|privateToken|eyJhb|example|0612345678|acct_Private|aaaaaaaa/.test(result));assert(result.includes('[masqué]'));assert.equal(redactStripeConnectionMessage(null),null);assert.equal(redactStripeConnectionMessage('a'.repeat(1000)).length,600);
});

test('only documented error codes and known parameter paths enter the public connection diagnostic',()=>{
 const error=stripeConnectionError({error:{code:'connect_profile_not_submitted',param:'defaults[currency]',message:'Private provider detail'}});
 assert.equal(error.code,'connect_profile_not_submitted');assert.equal(error.parameter,'defaults.currency');assert.match(error.reason,/profil Stripe Connect/);assert.equal(error.message,'Private provider detail');
 const unknown=stripeConnectionError({error:{code:'sk_test_secretValue',param:'private.email@example.test',message:'private.email@example.test'}});assert.equal(unknown.code,null);assert.equal(unknown.parameter,null);assert.equal(unknown.message,'[email masqué]');assert.equal(unknown.reason,null);
});
