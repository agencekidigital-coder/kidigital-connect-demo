import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,A,B,SERVICE,LINK,WORKSHOP,ORIGIN} from './helpers/family-checkout-fixture.mjs';
import {familyCheckoutEnabled,familyCheckoutParams} from '../server/family-checkout.mjs';
import {createWorkshopsHandler} from '../server/workshops.mjs';
import {createFamilyBookingSettingsHandler} from '../server/family-booking-settings.mjs';

const ownerRequest=(action,id,token='a.a.a')=>new Request(ORIGIN+'/api/family-booking-payments',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({action,id})});
async function checkout(f,kind,changes={}){const r=await f.submit(kind,changes);assert.equal(r.status,303,await r.clone().text());const s=[...f.sessions.values()].find(s=>s.url===r.headers.get('location'));assert(s);return s;}
async function paid(f,s){s.status='complete';s.payment_status='paid';s.payment_intent='pi_'+s.id.slice(8);const r=await f.event(s);assert.equal(r.status,200,await r.clone().text());}
async function tracking(f,s,operation=null){return f.tracking(new Request(s._back,{method:operation?'POST':'GET',headers:operation?{Origin:ORIGIN,'Content-Type':'application/x-www-form-urlencoded'}:{},...(operation?{body:new URLSearchParams({operation})}:{})}),f.env);}

test('the booking page preference persists per professional without changing existing booking settings or links',async()=>{
 const f=await fixture({postgrestTransactions:true});
 try{
  const handler=createFamilyBookingSettingsHandler({fetchImpl:f.fetchImpl});
  const settings=async(token,content)=>{
   const write=content!==undefined;
   const r=await handler(new Request(ORIGIN+'/api/family-booking-settings',{
    method:write?'POST':'GET',headers:{Authorization:'Bearer '+token,Origin:ORIGIN,'Content-Type':'application/json'},
    ...(write?{body:JSON.stringify({booking_page_content:content})}:{})
   }),f.env);
   assert.equal(r.status,200,JSON.stringify(f.calls.filter(call=>call.sqlError)));
   return r.json();
  };
  await f.q('update public.naitea_services set booking_link=null where id=$1',[SERVICE]);
  const links=()=>f.value("select public.naitea_family_booking_links('cabinet-a') r");
  const before=await settings('a.a.a'),publicBefore=await links();
  assert.equal(before.booking_page_content,'both');
  assert.equal(publicBefore.booking_page_content,'both');
  assert.equal(publicBefore.workshops[0].id,WORKSHOP);
  assert.deepEqual(publicBefore.services,[]);
  assert.deepEqual(await settings('a.a.a','workshops'),{booking_page_content:'workshops'});
  assert.deepEqual(await settings('a.a.a'),{...before,booking_page_content:'workshops'});
  assert.deepEqual(await links(),{...publicBefore,booking_page_content:'workshops'});
  assert.equal(await f.value('select booking_link r from public.naitea_services where id=$1',[SERVICE]),null);
  assert.equal((await settings('b.b.b')).booking_page_content,'both');
  assert.equal(await f.value("select has_function_privilege('anon','public.naitea_set_booking_page_content(text)','execute') r"),false);
  assert.equal(await f.value("select has_table_privilege('authenticated','naitea_family_private.booking_page_settings','update') r"),false);
 }finally{await f.db.close();}
});

test('the normal appointment form holds its actual slot, verifies Stripe, sends one email and refunds before releasing it',async()=>{
 const f=await fixture();try{
  assert(familyCheckoutEnabled(f.env));for(const flag of [{NAITEA_FAMILY_CHECKOUT_TEST_ENABLED:'false'},{NAITEA_BETA_SETUP_ONLY:'true'},{NAITEA_STRIPE_TEST_SECRET_KEY:'sk_live_'+'x'.repeat(32)},{VERCEL_ENV:'preview',SUPABASE_URL:'https://eedbpqawsrkopoonqpbx.supabase.co'}])assert(!familyCheckoutEnabled({...f.env,...flag}));
  const form=await f.appointment(new Request(ORIGIN+'/accompagnement/'+LINK+'?date='+f.day+'&time='+encodeURIComponent(new Date(f.slot.starts_at).toISOString())+'&slot='+encodeURIComponent(f.slot.rule_id+'|practice|'+new Date(f.slot.starts_at).toISOString())),f.env,LINK);assert([200,302].includes(form.status));
  const session=await checkout(f,'appointment');let row=(await f.q('select * from public.naitea_appointments'))[0];assert.equal(row.status,'pending');assert.equal(row.payment_status,'pending');assert.equal(row.is_test,true);assert.equal(f.emails.length,0);
  assert.equal((await f.q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,SERVICE,f.day])).some(s=>new Date(s.starts_at).valueOf()===new Date(f.slot.starts_at).valueOf()),false);
  const native=(await f.q('select * from naitea_family_checkout_private.checkouts'))[0];assert.equal(native.amount_cents,2700);assert.equal(native.total_cents,9000);
  const params=familyCheckoutParams({...native,created_at:new Date(native.created_at).toISOString(),expires_at:new Date(native.expires_at).toISOString()},ORIGIN,'a'.repeat(64));assert.equal(params.get('metadata[naitea_kind]'),'naitea_family_booking_v1');assert.equal(params.get('line_items[0][price_data][unit_amount]'),'2700');assert(!params.toString().includes('Soutien'));assert(!params.has('payment_method_types[0]'));assert(!params.has('application_fee_amount'));
  await tracking(f,session);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'pending','GET cannot mark a return paid');
  await paid(f,session);await f.event(session);row=(await f.q('select * from public.naitea_appointments'))[0];assert.equal(row.status,'confirmed');assert.equal(row.amount_paid_cents,2700);assert.equal(row.balance_due_cents,6300);assert.equal(row.privacy_notice_version,'family-privacy-2026-12-06');assert(row.privacy_acknowledged_at);assert.equal(f.emails.length,1);
  const receipt=await tracking(f,session);assert.match(await receipt.text(),/Réservation de test confirmée/);assert.equal(receipt.headers.get('referrer-policy'),'strict-origin');assert.match(receipt.headers.get('content-security-policy'),/checkout\.stripe\.com/);
  await tracking(f,session,'verify');assert.equal(f.emails.length,1);
  f.state.refundPending=true;let response=await f.ownerHandler(ownerRequest('refund',native.id),f.env);assert.equal(response.status,200);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'confirmed');
  const refund=[...f.refunds.values()][0];refund.status='succeeded';response=await f.event(refund,'refund.updated');assert.equal(response.status,200);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'cancelled');assert.equal(f.emails.length,2);assert.match(f.emails[1].subject,/annulation/);
  await f.event(refund,'refund.updated');await f.ownerHandler(ownerRequest('refund',native.id),f.env);assert.equal(f.refunds.size,1);assert.equal(f.emails.length,2);assert.equal((await f.q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,SERVICE,f.day])).some(s=>new Date(s.starts_at).valueOf()===new Date(f.slot.starts_at).valueOf()),true);
  await assert.rejects(f.q("update public.naitea_appointments set status='confirmed' where id=$1",[native.id]),/FAMILY_TEST_BOOKING_LOCKED/);
 }finally{await f.db.close();}
});

test('workshop deposits multiply the agreed amount by seats, retain capacity until verified expiry and support full payment and onsite choice',async()=>{
 const f=await fixture();try{
  const s=await checkout(f,'workshop',{seats:'2'});assert.equal(s.amount_total,3000);assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),0);
  const row=(await f.q('select * from naitea_family_checkout_private.checkouts'))[0];assert.equal(row.total_cents,10000);assert.equal(row.amount_cents,3000);assert.equal(row.seats,2);
  await tracking(f,s);assert.equal((await f.q('select status from public.naitea_bookings'))[0].status,'pending');
  let r=await tracking(f,s,'abandon');assert.equal(r.status,200);assert.equal((await f.q('select status from public.naitea_bookings'))[0].status,'cancelled');assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),2);assert.equal(f.emails.length,0);
  await f.q("update public.naitea_workshops set payment_mode='online',deposit_cents=null where id=$1",[WORKSHOP]);
  const full=await checkout(f,'workshop',{seats:'2',payment_quote:'online:'});assert.equal(full.amount_total,10000);await paid(f,full);assert.equal((await f.q("select amount_paid_cents,balance_due_cents from public.naitea_bookings where status='confirmed'"))[0].balance_due_cents,0);
  r=await f.ownerHandler(ownerRequest('refund',full.client_reference_id),f.env);assert.equal(r.status,200);assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),2);
  await f.q("update public.naitea_workshops set payment_mode='choice' where id=$1",[WORKSHOP]);
  r=await f.submit('workshop',{payment_method:'onsite',payment_quote:'choice:',parent_email:'ordinary-parent@example.test',payment_test_ack:'no'});assert.equal(r.status,200);assert.match(await r.text(),/inscription est confirmée/);assert.equal(f.sessions.size,2,'cash choice cannot create a Stripe session');
  const real=(await f.q("select is_test,payment_status from public.naitea_bookings where parent_email='ordinary-parent@example.test'"))[0];assert.equal(real.is_test,false);assert.equal(real.payment_status,'not_applicable');
 }finally{await f.db.close();}
});

test('lost Stripe responses and failed bindings recover the same checkout; wrong payment data and concurrent payment cannot release its hold',async()=>{
 const f=await fixture();try{
  f.state.uncertainCreate=true;let r=await f.submit('appointment');assert.equal(r.status,503);const s=[...f.sessions.values()][0];assert(s);assert.equal((await f.q('select session_id from naitea_family_checkout_private.checkouts'))[0].session_id,null);
  r=await tracking(f,s,'resume');assert.equal(r.status,303);assert.equal(r.headers.get('location'),s.url);assert.equal(f.sessions.size,1);assert.equal(f.calls.filter(c=>c.path==='/v1/checkout/sessions'&&c.method==='POST').length,1);
  s.amount_total++;s.status='complete';s.payment_status='paid';s.payment_intent='pi_Fake';r=await f.event(s);assert.equal(r.status,503);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'pending');s.amount_total--;s.status='open';s.payment_status='unpaid';s.payment_intent=null;
  f.state.payDuringExpire=true;r=await tracking(f,s,'abandon');assert.equal(r.status,200);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'confirmed');assert.equal(f.emails.length,1);
  r=await f.ownerHandler(ownerRequest('verify',s.client_reference_id,'b.b.b'),f.env);assert.equal(r.status,404);
  r=await f.ownerHandler(new Request(ORIGIN+'/api/family-booking-payments',{headers:{Authorization:'Bearer b.b.b'}}),f.env);assert.equal(r.status,200);assert.deepEqual((await r.json()).checkouts,[]);
  r=await f.event(s,'checkout.session.completed','acct_FamilyB');assert.equal(r.status,200);assert.equal((await r.json()).ignored,true);
  await assert.rejects(f.q('update public.naitea_appointments set is_test=false where id=$1',[s.client_reference_id]),/FAMILY_TEST_BOOKING_LOCKED/);
 }finally{await f.db.close();}
});

test('test email, policy, quoted price, origin and active membership gates reject before any checkout creation',async()=>{
 const f=await fixture();try{
  for(const [changes,expected]of [[{parent_email:'family@example.test'},403],[{payment_test_ack:'no'},403],[{privacy_ack:'no'},400],[{price:'1'},409],[{payment_quote:'deposit:1'},409],[{policy_version:'0'.repeat(64)},409]]){const r=await f.submit('appointment',changes);assert.equal(r.status,expected,await r.clone().text());assert.equal(f.sessions.size,0);assert.equal((await f.q('select count(*)::int n from public.naitea_appointments'))[0].n,0);}
  await f.q("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);let r=await f.submit('appointment');assert([404,423].includes(r.status));assert.equal(f.sessions.size,0);
  await f.db.exec('set role authenticated');await assert.rejects(f.q("select public.naitea_prepare_family_checkout('appointment','{}')"),/permission denied/);await assert.rejects(f.q('select * from naitea_family_checkout_private.checkouts'),/permission denied/);await f.db.exec('reset role;set role anon');await assert.rejects(f.q('select public.naitea_family_checkout_workspace()'),/permission denied/);
 }finally{await f.db.close();}
});

test('a definite refusal frees the slot, whereas delayed payment and a missing binding preserve it until a verified terminal event',async()=>{
 const f=await fixture();try{
  f.state.rejectCreate=true;let response=await f.submit('appointment');assert.equal(response.status,503);assert.equal(f.sessions.size,0);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'cancelled');
  f.state.failBindOnce=true;response=await f.submit('appointment');assert.equal(response.status,503);const s=[...f.sessions.values()][0];assert(s);assert.equal((await f.q("select session_id from naitea_family_checkout_private.checkouts where state='pending'"))[0].session_id,null);
  f.state.lookupIncomplete=true;response=await tracking(f,s,'abandon');assert.equal(response.status,503);assert.equal((await f.q("select count(*)::int n from public.naitea_appointments where status='pending'"))[0].n,1);
  f.state.lookupIncomplete=false;response=await tracking(f,s,'verify');assert.equal(response.status,200);assert.equal(f.sessions.size,1);
  s.status='complete';s.payment_status='unpaid';response=await f.event(s);assert.equal(response.status,200);assert.equal((await response.json()).pending,true);assert.equal(f.emails.length,0);
  await paid(f,s);assert.equal(f.emails.length,1);assert.equal((await f.q("select count(*)::int n from public.naitea_appointments where status='confirmed'"))[0].n,1);
  const badSignature=await f.webhook(new Request(ORIGIN+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t=0,v1='+'a'.repeat(64)},body:'{}'}),f.env);assert.equal(badSignature.status,400);
 }finally{await f.db.close();}
});

test('expired or asynchronously failed checkouts never confirm, and a late contradictory payment is held for review instead of rebooking',async()=>{
 const f=await fixture();try{
  const first=await checkout(f,'appointment');first.status='complete';first.payment_status='unpaid';let response=await f.event(first,'checkout.session.async_payment_failed');assert.equal(response.status,200);assert.equal((await f.q('select status from public.naitea_appointments'))[0].status,'cancelled');
  const second=await checkout(f,'appointment');await paid(f,second);assert.equal(f.emails.length,1);
  first.status='complete';first.payment_status='paid';first.payment_intent='pi_Late';response=await f.event(first,'checkout.session.async_payment_succeeded');assert.equal(response.status,200);
  const old=(await f.q('select state,review_required from naitea_family_checkout_private.checkouts where id=$1',[first.client_reference_id]))[0];assert.equal(old.state,'paid');assert.equal(old.review_required,true);assert.equal((await f.q("select count(*)::int n from public.naitea_appointments where status='confirmed'"))[0].n,1);assert.equal(f.emails.length,1);
  const view=await tracking(f,first);assert.match(await view.text(),/réservation nécessite une vérification/);
 }finally{await f.db.close();}
});

test('authorized professionals can publish paid offers through RLS while private checkout identifiers and records remain inaccessible',async()=>{
 const f=await fixture();try{
  const id=randomUUID();await f.q("insert into public.naitea_services(id,professional_id,title,duration_minutes,price_cents,status,modality,payment_mode) values($1,$2,'Offre de test',60,5000,'draft','practice','online')",[id,A]);
  await f.db.transaction(async tx=>{await tx.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:A,session_id:A.slice(0,8)+'-2222-4222-8222-'+A.slice(-12),role:'authenticated',aal:'aal1',is_anonymous:false})]);await tx.exec('set local role authenticated');const rows=(await tx.query("update public.naitea_services set status='active' where id=$1 and professional_id=$2 returning id",[id,A])).rows;assert.equal(rows.length,1);await tx.exec('savepoint denied_read');await assert.rejects(tx.query('select * from naitea_family_checkout_private.checkouts'),/permission denied/);await tx.exec('rollback to savepoint denied_read');});
  assert.equal((await f.q('select status from public.naitea_services where id=$1',[id]))[0].status,'active');
 }finally{await f.db.close();}
});

test('the workshop publication API permits paid modes only for the remotely verified authorized test owner',async()=>{
 const f=await fixture();try{
  await f.q("update public.naitea_workshops set status='draft' where id=$1",[WORKSHOP]);
  const filters=[];
  const fetchImpl=async(input,options={})=>{
   const url=new URL(input);
   if(url.pathname!=='/rest/v1/naitea_workshops')return f.fetchImpl(input,options);
   assert.equal(new Headers(options.headers).get('authorization'),'Bearer a.a.a');assert.equal(url.searchParams.get('professional_id'),'eq.'+A);assert.equal(url.searchParams.get('id'),'eq.'+WORKSHOP);
   const filter=url.searchParams.get('payment_mode');filters.push(filter);
   if(!filter.includes('deposit'))return Response.json([]);
   const rows=await f.db.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:A,session_id:A.slice(0,8)+'-2222-4222-8222-'+A.slice(-12),role:'authenticated',aal:'aal1',is_anonymous:false})]);await tx.exec('set local role authenticated');
    return(await tx.query("update public.naitea_workshops set status='published' where id=$1 and professional_id=$2 and status='draft' returning *",[WORKSHOP,A])).rows;
   });return Response.json(rows);
  };
  const handler=createWorkshopsHandler({fetchImpl});
  const request=()=>new Request(ORIGIN+'/api/workshops',{method:'PATCH',headers:{Authorization:'Bearer a.a.a',Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({id:WORKSHOP,status:'published'})});
  let response=await handler(request(),f.env);assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).workshops[0].status,'published');
  await f.q("update public.naitea_workshops set status='draft' where id=$1",[WORKSHOP]);await f.db.exec('update naitea_family_checkout_private.settings set enabled=false');
  response=await handler(request(),f.env);assert.equal(response.status,404);assert.deepEqual(filters,['in.(onsite,free,online,choice,deposit)','in.(onsite,free)']);assert.equal(await f.value('select status r from public.naitea_workshops where id=$1',[WORKSHOP]),'draft');
 }finally{await f.db.close();}
});
