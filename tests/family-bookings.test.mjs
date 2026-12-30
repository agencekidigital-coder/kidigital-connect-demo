import test from 'node:test';import assert from 'node:assert/strict';
import {env,origin,A,B,ID,RULE,policy,service,fields,fixture,day,start,end} from './helpers/family-booking-fixture.mjs';
import {bookingConfig,bookingRecipientAllowed} from '../server/booking-config.mjs';
import {createBookingHandler} from '../server/bookings.mjs';
import {createPublicAppointmentHandler} from '../server/public-appointments.mjs';
import {createFamilyBookingSettingsHandler} from '../server/family-booking-settings.mjs';
import {createFamilyNoticeHandler,familyTermsPage} from '../server/family-notice.mjs';
import {dispatchFamilyMail,scheduledFamilyMail} from '../server/family-mail.mjs';
import {checkoutEnabled,createWorkshopPaymentHandler} from '../server/workshop-checkout.mjs';
import {createAppointmentPaymentHandler} from '../server/appointment-checkout.mjs';
import {createStripeTestHandler} from '../server/stripe-test-connect.mjs';
import {createManualBookingHandler} from '../server/manual-bookings.mjs';
import {createWaitlistHandler} from '../server/waitlist.mjs';
import {appointmentPaymentQuote} from '../server/public-appointments.mjs';
const formRequest=(path,values)=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:values instanceof URLSearchParams?values:new URLSearchParams(values)});
test('family mode requires its version, cohort, profile and full server configuration; preparation always wins',()=>{
 assert.equal(bookingConfig(env).mode,'family');assert(bookingRecipientAllowed(bookingConfig(env),'family@example.test'));
 for(const change of [{NAITEA_BETA_SETUP_ONLY:'true'},{NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED:'false'},{NAITEA_COHORT_ACCESS_ENABLED:'false'},{NAITEA_FAMILY_TERMS_VERSION:'old'},{NAITEA_FAMILY_PROFILE_ENABLED:'false'},{NAITEA_BOOKING_SUPABASE_SECRET:env.SUPABASE_PUBLISHABLE_KEY},{NAITEA_BOOKING_BREVO_KEY:''}])assert.equal(bookingConfig({...env,...change}),null);
 assert.equal(bookingConfig({...env,NAITEA_FAMILY_BOOKINGS_ENABLED:'false',NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr'}).mode,'pilot');
});
test('a family workshop form has visible policy and no marketing subscription or test claim',async()=>{
 const f=fixture(),h=createBookingHandler(f),res=await h(new Request(origin+'/atelier/atelier-parentalite/reserver'),env,'atelier-parentalite'),html=await res.text();assert.equal(res.status,200);assert(html.includes('name="policy_ack"'));assert(html.includes('name="price" value="2500"'));assert(!html.includes('name="newsletter"'));assert(!html.includes('Version de test'));assert(html.includes(policy.notice_path));assert.equal(f.writes.length,0);
});
test('a normal parent email reserves only via the family RPC and never starts checkout',async()=>{
 const f=fixture(),h=createBookingHandler(f),res=await h(formRequest('/atelier/atelier-parentalite/reserver',{...fields,mode:'booking',seats:'1',price:'2500'}),env,'atelier-parentalite');assert.equal(res.status,200);assert.match(await res.text(),/inscription est confirmée/);assert.equal(f.writes[0].name,'naitea_book_family_workshop_with_privacy');assert.equal(f.writes[0].args.p_parent_email,'parent@example.test');assert.equal(f.writes[0].args.p_details.newsletter,false);assert.equal(f.writes[0].args.p_price,2500);assert(!f.calls.some(c=>/stripe|join_waitlist|instant_full_booking/.test(c.name)));
});
test('forged waitlist mode, duplicate fields and missing policy cannot write a real reservation',async()=>{
 for(const change of [{mode:'waitlist'},{policy_ack:'no'},{policy_version:'invalid'}]){const f=fixture();const res=await createBookingHandler(f)(formRequest('/atelier/atelier-parentalite/reserver',{...fields,mode:'booking',seats:'1',price:'2500',...change}),env,'atelier-parentalite');assert.equal(res.status,400);assert.equal(f.writes.length,0);}
 const f=fixture(),values=new URLSearchParams({...fields,mode:'booking',seats:'1',price:'2500'});values.append('parent_email','other@example.test');assert.equal((await createBookingHandler(f)(formRequest('/atelier/atelier-parentalite/reserver',values),env,'atelier-parentalite')).status,400);assert.equal(f.writes.length,0);
});
test('unopened profiles, stale conditions and full workshops stop without a second booking',async()=>{
 const closed=fixture({responses:{naitea_family_booking_context:null}});assert.equal((await createBookingHandler(closed)(new Request(origin+'/atelier/atelier-parentalite/reserver'),env,'atelier-parentalite')).status,423);assert.equal(closed.writes.length,0);
 for(const code of ['POLICY_CHANGED','CHANGED','FULL']){const f=fixture({responses:{naitea_book_family_workshop_with_privacy:{code}}});assert.equal((await createBookingHandler(f)(formRequest('/atelier/atelier-parentalite/reserver',{...fields,mode:'booking',seats:'1',price:'2500'}),env,'atelier-parentalite')).status,409);assert(!f.calls.some(c=>c.u.hostname==='api.brevo.com'));}
});
test('Turnstile host and action must match the current family form',async()=>{
 for(const checked of [{success:false},{success:true,hostname:'evil.example',action:'workshop_booking'},{success:true,hostname:new URL(origin).hostname,action:'other'}]){const f=fixture({responses:{siteverify:checked}});assert.equal((await createBookingHandler(f)(formRequest('/atelier/atelier-parentalite/reserver',{...fields,mode:'booking',seats:'1',price:'2500'}),env,'atelier-parentalite')).status,403);assert.equal(f.writes.length,0);}
});
const appointmentFields={...fields,coparent:'unsure',slot:RULE+'|home|'+start,price:'4500',duration:'60',payment_quote:appointmentPaymentQuote(service),visit_street:'1 rue Exemple',visit_postal_code:'59000',visit_city:'Lille'};
test('a home appointment requires its own visit address and records only through the family RPC',async()=>{
 const f=fixture({responses:{siteverify:{success:true,hostname:new URL(origin).hostname,action:'appointment_booking'}}});const h=createPublicAppointmentHandler(f),r=await h(formRequest('/accompagnement-parentalite-lille',appointmentFields),env,'accompagnement-parentalite-lille');assert.equal(r.status,200);assert.match(await r.text(),/rendez-vous est confirmé/);assert.equal(f.writes[0].name,'naitea_book_family_appointment_with_privacy');assert.equal(f.writes[0].args.p_visit_address.street,'1 rue Exemple');assert.equal(f.writes[0].args.p_coparent,'unsure');assert(!f.calls.some(c=>/stripe|reserve_.*billing/.test(c.name)));
 const g=fixture({responses:{siteverify:{success:true,hostname:new URL(origin).hostname,action:'appointment_booking'}}});assert.equal((await createPublicAppointmentHandler(g)(formRequest('/accompagnement-parentalite-lille',{...appointmentFields,visit_city:''}),env,'accompagnement-parentalite-lille')).status,400);assert.equal(g.writes.length,0);
});
test('old test-only financial, waitlist and manual handlers cannot run in family mode, even with old financial flags',async()=>{
 const config={...env,NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'x'.repeat(32),NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr'};assert.equal(checkoutEnabled(config),false);
 const options={fetchImpl:async()=>assert.fail('provider must not be contacted')};
 for(const [h,path]of [[createWorkshopPaymentHandler(options),'/api/workshop-payment-sync'],[createAppointmentPaymentHandler(options),'/api/appointment-payment-sync'],[createStripeTestHandler(options),'/api/stripe-test-connect'],[createManualBookingHandler(options),'/api/manual-bookings'],[createWaitlistHandler(options),'/api/waitlist']])assert.equal((await h(new Request(origin+path),config,path)).status,423);
});
const settingsRequest=body=>new Request(origin+'/api/family-booking-settings',{method:body?'POST':'GET',headers:{Authorization:'Bearer a.a.a',Origin:origin,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
test('own settings verify the live Auth user and cohort and retain the same JWT for database RLS',async()=>{
 const f=fixture(),h=createFamilyBookingSettingsHandler(f),r=await h(settingsRequest(),env);assert.equal(r.status,200);assert.equal((await r.json()).global_open,true);for(const call of f.calls){assert.equal(call.options.headers.Authorization,'Bearer a.a.a');assert.equal(call.options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);}
 const other=fixture({responses:{naitea_access_state:{ownerId:B,status:'active'}}});assert.equal((await createFamilyBookingSettingsHandler(other)(settingsRequest(),env)).status,403);
});
test('settings can be prepared while global opening is closed, but cannot activate or choose a foreign owner',async()=>{
 const config={...env,NAITEA_BETA_SETUP_ONLY:'true'},f=fixture(),h=createFamilyBookingSettingsHandler(f),body={details:{enabled:false,public_name:'Camille',public_email:'pro@example.test'},expected_revision:null,accept_contract:false};assert.equal((await h(settingsRequest(body),config)).status,200);assert.equal((await h(settingsRequest({...body,details:{...body.details,enabled:true}}),config)).status,423);assert.equal((await h(settingsRequest({...body,ownerId:B}),env)).status,400);
 const cross=settingsRequest(body);assert.equal((await h(new Request(cross,{headers:{...Object.fromEntries(cross.headers),Origin:'https://other.example.test'}}),env)).status,403);
});
test('saving the page display choice uses only the authenticated display preference command',async()=>{
 const f=fixture({responses:{naitea_set_booking_page_content:({args})=>Response.json(args.p_content)}});
 const h=createFamilyBookingSettingsHandler(f),config={...env,NAITEA_BETA_SETUP_ONLY:'true'};
 for(const value of ['appointments','workshops','both']){
  const body={booking_page_content:value};
  const response=await h(settingsRequest(body),config);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),body);
  assert.deepEqual(f.calls.at(-1).args,{p_content:value});
  assert.equal(f.calls.at(-1).options.headers.Authorization,'Bearer a.a.a');
 }
 for(const body of [{booking_page_content:null},{booking_page_content:'all'},{booking_page_content:'both',ownerId:B}])assert.equal((await h(settingsRequest(body),config)).status,400);
 const other=fixture({responses:{naitea_access_state:{ownerId:B,status:'active'}}});
 assert.equal((await createFamilyBookingSettingsHandler(other)(settingsRequest({booking_page_content:'workshops'}),config)).status,403);
 assert.equal(other.calls.some(c=>c.name==='naitea_set_booking_page_content'),false);
 assert.equal(f.calls.some(c=>c.name==='naitea_save_family_booking_settings'),false);
});
test('family privacy information remains explicit and escaped; terms exclude health consultations',async()=>{
 const f=fixture(),r=await createFamilyNoticeHandler(f)(new Request(origin+policy.notice_path),env);assert.equal(r.status,200);const html=await r.text();assert(html.includes('pro@example.test'));assert(html.includes('aucune information de santé'));assert(html.includes('CNIL'));assert.match(familyTermsPage(),/consultations de santé/);assert.match(familyTermsPage(),/sous-traitant/);
 const unsafe=fixture({responses:{naitea_family_booking_notice:{controller_name:'<script>bad</script>',contact_email:'pro@example.test',profile_path:policy.profile_path}}});assert((await (await createFamilyNoticeHandler(unsafe)(new Request(origin+policy.notice_path),env)).text()).includes('&lt;script&gt;'));
});
test('mail retries retain the canonical job UUID and provider duplicate acknowledgement counts as accepted',async()=>{
 const job={id:ID,claim:RULE,professional_id:A,entity_kind:'appointment',event_kind:'confirmed',email:'parent@example.test',first_name:'Parent',reply_to:'pro@example.test',model:{...service,starts_at:start,ends_at:end,modality:'home',policy}};
 const f=fixture({responses:{naitea_claim_family_mail:job,email:()=>Response.json({code:'duplicate_parameter'},{status:400})}});const result=await dispatchFamilyMail({config:bookingConfig(env),fetchImpl:f.fetchImpl,owner:A});assert.equal(result.accepted,1);const mail=f.calls.find(c=>c.u.hostname==='api.brevo.com');assert.equal(mail.args.headers.idempotencyKey,ID);assert.equal(mail.args.to[0].email,job.email);assert.equal(mail.args.replyTo.email,'pro@example.test');assert.match(mail.args.textContent,/données et vos droits/);assert.equal(f.calls.at(-1).args.p_state,'accepted');
 const foreign=fixture({responses:{naitea_claim_family_mail:{...job,professional_id:B}}});assert.deepEqual(await dispatchFamilyMail({config:bookingConfig(env),fetchImpl:foreign.fetchImpl,owner:A}),{accepted:0,uncertain:0,failed:0});assert(!foreign.calls.some(c=>c.u.hostname==='api.brevo.com'));
});
test('ambiguous delivery never removes a committed booking and scheduled retries stop in preparation mode',async()=>{
 const job={id:ID,claim:RULE,professional_id:A,entity_kind:'appointment',event_kind:'confirmed',email:'parent@example.test',first_name:'Parent',model:{...service,starts_at:start,ends_at:end,modality:'home'}};
 const f=fixture({responses:{naitea_claim_family_mail:job,email:()=>{throw Error('ambiguous network');}}});assert.equal((await dispatchFamilyMail({config:bookingConfig(env),fetchImpl:f.fetchImpl})).uncertain,1);assert.equal(f.calls.at(-1).args.p_state,'uncertain');
 assert.deepEqual(await scheduledFamilyMail({...env,NAITEA_BETA_SETUP_ONLY:'true'},{fetchImpl:async()=>assert.fail('no scheduled provider call')}),{disabled:true});
});

test('family privacy acknowledgment is mandatory and distinct from cancellation terms',async()=>{
 const {createBookingHandler}=await import('../server/bookings.mjs'),{createPublicAppointmentHandler}=await import('../server/public-appointments.mjs');
 for(const field of ['privacy_ack','privacy_version']){const f=fixture(),body=new URLSearchParams({...fields,seats:'1',price:'2500'});body.delete(field);const r=await createBookingHandler({fetchImpl:f.fetchImpl})(new Request(origin+'/atelier/atelier-parentalite/reserver',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body}),env,'atelier-parentalite');assert.equal(r.status,400);assert.equal(f.writes.length,0);assert(!f.calls.some(c=>c.u.hostname==='api.brevo.com'));}
});

test('individual booking rejects missing privacy acknowledgment before the challenge or any write',async()=>{
 const f=fixture(),body={...appointmentFields};delete body.privacy_ack;const r=await createPublicAppointmentHandler(f)(formRequest('/accompagnement-parentalite-lille',body),env,'accompagnement-parentalite-lille');assert.equal(r.status,400);assert.equal(f.writes.length,0);assert(!f.calls.some(c=>c.u.hostname==='challenges.cloudflare.com'));
});

test('a ready Meet link is sent as a separate appointment email with the existing privacy footer and idempotency key',async()=>{
 const job={id:ID,claim:RULE,professional_id:A,entity_kind:'appointment',event_kind:'video_ready',email:'parent@example.test',first_name:'Parent',reply_to:'pro@example.test',model:{...service,starts_at:start,ends_at:end,modality:'video',meeting_url:'https://meet.google.com/abc-defg-hij',policy}};
 const f=fixture({responses:{naitea_claim_family_mail:job}});assert.equal((await dispatchFamilyMail({config:bookingConfig(env),fetchImpl:f.fetchImpl,owner:A})).accepted,1);const mail=f.calls.find(c=>c.u.hostname==='api.brevo.com');assert.equal(mail.args.subject,'Votre lien Google Meet est prêt');assert.match(mail.args.htmlContent,/href="https:\/\/meet.google.com\/abc-defg-hij"/);assert.match(mail.args.textContent,/https:\/\/meet.google.com\/abc-defg-hij/);assert.match(mail.args.textContent,/données et vos droits/);assert.equal(mail.args.headers.idempotencyKey,ID);assert.equal(mail.args.to[0].email,job.email);
 const bad=fixture({responses:{naitea_claim_family_mail:{...job,model:{...job.model,meeting_url:'https://meet.google.com.evil.example/abc-defg-hij'}}}});assert.equal((await dispatchFamilyMail({config:bookingConfig(env),fetchImpl:bad.fetchImpl})).uncertain,1);assert(!bad.calls.some(c=>c.u.hostname==='api.brevo.com'));
});
