const test=require('node:test'),assert=require('node:assert/strict');
const {dayOf,plusDay,monday,optionLabel,paymentSyncMessage}=require('../assets/pro-appointments.js');
test('Agenda calendar and modality display',()=>{assert.equal(monday('2026-11-27'),'2026-11-23');assert.equal(plusDay('2026-12-31',1),'2027-01-01');assert.equal(dayOf('2026-11-27T23:30:00Z'),'2026-11-28');assert.equal(optionLabel({modality:'video',location_details:'Google Meet'}),'En visio · Google Meet');});
test('the missing-payment retry time is readable in Paris in winter and summer',()=>{
 for(const [retry_at,time] of [['2026-11-29T15:21:00Z','16:21'],['2027-06-29T15:21:00Z','17:21']]){const message=paymentSyncMessage({reason:'session_missing',retry_at});assert.match(message,/Le créneau reste bloqué/);assert(message.includes(time));assert.match(message,/heure de Paris/);}
});
test('invalid retry times preserve the payment verification message',()=>{
 for(const retry_at of [null,'invalid',{},undefined])assert.match(paymentSyncMessage({reason:'session_missing',retry_at}),/Aucun paiement retrouvé chez Stripe/);
 assert.match(paymentSyncMessage({reason:'unstarted_checkout_expired'}),/Tu peux libérer le créneau/);assert.match(paymentSyncMessage({reason:'payment_changed'}),/Relance la synchronisation/);
});
