import test from 'node:test';
import assert from 'node:assert/strict';
import {env,origin,A,B,fixture} from './helpers/family-booking-fixture.mjs';
import {createBookingEmailTestHandler,emailTestCapability,EMAIL_TEST_WINDOW_MS} from '../server/booking-email-test.mjs';
import {createFamilyBookingSettingsHandler} from '../server/family-booking-settings.mjs';
import {connectionTestEmail} from '../server/workshop-email.mjs';
import {bookingConfig} from '../server/booking-config.mjs';

const configuration={...env,NAITEA_BETA_SETUP_ONLY:'true'},instant=Date.parse('2026-12-03T15:02:00Z'),window=Math.floor(instant/EMAIL_TEST_WINDOW_MS);
const founder={id:A,email:'founder@example.test',email_confirmed_at:'2026-12-01T10:00:00Z'},access={ownerId:A,status:'active',isFounder:true,mfaRequired:true};
const req=(body={challenge:'fixture-email-test',window},changes={})=>new Request(origin+'/api/family-booking-email-test',{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify(body),...changes});
const make=(responses={})=>fixture({responses:{user:founder,naitea_access_state:access,siteverify:{success:true,hostname:new URL(origin).hostname,action:'family_email_test'},...responses}});
const handler=(f,now=()=>instant)=>createBookingEmailTestHandler({...f,now});
test('only an active founder with a verified Auth email receives the delivery capability',()=>{
 assert.deepEqual(emailTestCapability(founder,access,instant),{recipient:founder.email,window,expiresAt:'2026-12-03T15:10:00.000Z'});
 for(const [u,a]of [[{...founder,email_confirmed_at:null},access],[{...founder,email_confirmed_at:'bad'},access],[{...founder,email_confirmed_at:undefined,confirmed_at:founder.email_confirmed_at},access],[{...founder,is_anonymous:true},access],[{...founder,id:'bad'},access],[{...founder,email:'bad\r\nBcc: other@example.test'},access],[{...founder,email:'<a>@example.test'},access],[{...founder,email:'a@b@example.test'},access],[founder,{...access,isFounder:false}],[founder,{...access,isFounder:'true'}],[founder,{...access,status:'suspended'}],[founder,{...access,ownerId:B}]])assert.equal(emailTestCapability(u,a,instant),null);
 assert.equal(emailTestCapability(founder,access,-1),null);assert.equal(emailTestCapability(founder,access,NaN),null);
});
test('settings disclose the confirmed founder address, never the editable public email or a member address',async()=>{
 const request=()=>new Request(origin+'/api/family-booking-settings',{headers:{Authorization:'Bearer a.a.a',Origin:origin}});
 const f=make(),r=await createFamilyBookingSettingsHandler(f)(request(),configuration),data=await r.json();assert.equal(r.status,200);assert.equal(data.delivery.recipient,founder.email);assert.equal(data.global_open,false);assert.equal(r.headers.get('Cache-Control'),'private, no-store');
 const g=make({naitea_access_state:{...access,isFounder:false}});assert.equal((await (await createFamilyBookingSettingsHandler(g)(request(),configuration)).json()).delivery,null);
});
test('explicit self-test reaches only the verified founder inbox and never writes a booking, queue or settings',async()=>{
 const f=make(),r=await handler(f)(req(),configuration);assert.equal(r.status,200);assert.deepEqual(await r.json(),{code:'EMAIL_TEST_ACCEPTED',recipient:founder.email,deliveryConfirmed:false});assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.headers.get('Vary'),'Authorization');
 const mail=f.calls.find(c=>c.u.hostname==='api.brevo.com');assert.deepEqual(mail.args.to,[{email:founder.email}]);assert.match(mail.args.headers.idempotencyKey,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);assert(!('X-Sib-Sandbox'in mail.args.headers));assert.equal(mail.args.subject,'Naïtea : ton email de test');assert(!('cc'in mail.args));assert(!('bcc'in mail.args));assert.equal(f.writes.length,0);assert.equal(f.calls.length,4);assert.equal(bookingConfig(configuration),null);
 for(const c of f.calls.filter(c=>c.u.hostname.endsWith('supabase.co'))){assert.equal(c.options.headers.Authorization,'Bearer a.a.a');assert.equal(c.options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);}
});
test('message uses the brand shell without fake booking, payment, family data or unresolved placeholders',()=>{
 const email=connectionTestEmail();assert.match(email.htmlContent,/naitea-logo.png/);assert.match(email.htmlContent,/#590425/);assert.match(email.textContent,/Aucune réservation ni aucun paiement/);assert(!/@@|réservation est confirmée|inscription est confirmée|facture|tracking/i.test(email.htmlContent));
});
test('method, origin, bearer and arbitrary recipient/content/headers overrides are rejected before provider calls',async()=>{
 const f=make(),h=handler(f);
 const cases=[[new Request(origin+'/api/family-booking-email-test'),405],[req(undefined,{headers:{Origin:'https://other.example.test'}}),403],[req(undefined,{headers:{Origin:origin}}),401],[req(undefined,{headers:{Origin:origin,Authorization:'Bearer a.a.a','Content-Type':'text/plain'}}),415],[req({challenge:'ok',window,to:'other@example.test'}),400],[req({challenge:'ok',window,headers:{idempotencyKey:'forged'}}),400],[req({challenge:'ok',window,subject:'forged'}),400],[req({challenge:'ok',window,send:true}),400],[req({challenge:'ok',window,mode:'sandbox'}),400],[req({challenge:'x'.repeat(2049),window}),400],[req({challenge:'ok',window:window+0.5}),400],[req({challenge:'ok',window:-1}),400],[req({challenge:'ok',window:String(window)}),400],[req({challenge:'ok',window}, {headers:{Origin:origin,Authorization:'Bearer a.a.a','Content-Type':'application/json','Sec-Fetch-Site':'cross-site'}}),403]];
 for(const [request,status]of cases)assert.equal((await h(request,configuration)).status,status);assert.equal(f.calls.length,0);
 assert.equal((await h(req(),{...configuration,NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED:'false'})).status,423);
 const query=new Request(req().url+'?to=victim@example.test',req());assert.equal((await h(query,configuration)).status,403);
});
test('unverified, revoked, foreign and ordinary members cannot reach the email or captcha provider',async()=>{
 for(const responses of [{user:{...founder,email_confirmed_at:null}},{user:{...founder,is_anonymous:true}},{user:{...founder,user_metadata:{isFounder:true}},naitea_access_state:{...access,isFounder:false}},{naitea_access_state:{...access,status:'suspended'}},{naitea_access_state:{...access,ownerId:B}},{naitea_access_state:()=>new Response(null,{status:403})},{user:()=>new Response(null,{status:401})}]){const f=make(responses),r=await handler(f)(req(),configuration);assert([401,403].includes(r.status));assert(!f.calls.some(c=>['api.brevo.com','challenges.cloudflare.com'].includes(c.u.hostname)));}
});
test('missing configuration cannot send or leak provider keys',async()=>{
 const f=make(),r=await handler(f)(req(),{...configuration,NAITEA_BOOKING_BREVO_KEY:undefined});assert.equal(r.status,503);assert.equal((await r.json()).error,'CONNECTION_CONFIG_INCOMPLETE');assert.equal(f.calls.length,2);
});
test('challenge validation requires the distinct email test action and current hostname',async()=>{
 for(const data of [{success:false},{success:true,hostname:'other.example.test',action:'family_email_test'},{success:true,hostname:new URL(origin).hostname,action:'family_setup_check'}]){const f=make({siteverify:data}),r=await handler(f)(req(),configuration);assert.equal(r.status,403);assert(!f.calls.some(c=>c.u.hostname==='api.brevo.com'));}
});
test('stale or future windows are refused before captcha and expiry during verification stops sending',async()=>{
 for(const invalid of [window-1,window+1]){const f=make(),r=await handler(f)(req({challenge:'ok',window:invalid}),configuration);assert.equal(r.status,409);assert.equal((await r.json()).error,'EMAIL_TEST_EXPIRED');assert.equal(f.calls.length,2);}
 const f=make();let checks=0;const r=await handler(f,()=>checks++?instant+EMAIL_TEST_WINDOW_MS:instant)(req(),configuration);assert.equal(r.status,409);assert.equal(f.calls.length,3);
});
test('parallel handler instances use the same provider deduplication key throughout the ten minute window',async()=>{
 const f=make(),g=make();await Promise.all([handler(f)(req(),configuration),handler(g,()=>instant+120000)(req(),configuration)]);
 const key=f.calls.find(c=>c.u.hostname==='api.brevo.com').args.headers.idempotencyKey;assert.equal(key,g.calls.find(c=>c.u.hostname==='api.brevo.com').args.headers.idempotencyKey);
 const next=make();await handler(next,()=>instant+EMAIL_TEST_WINDOW_MS)(req({challenge:'ok',window:window+1}),configuration);assert.notEqual(key,next.calls.find(c=>c.u.hostname==='api.brevo.com').args.headers.idempotencyKey);
});
test('duplicate acknowledgement never claims a new send or inbox delivery',async()=>{
 const f=make({email:()=>Response.json({code:'duplicate_parameter'},{status:400})}),r=await handler(f)(req(),configuration);assert.equal(r.status,200);assert.deepEqual(await r.json(),{code:'EMAIL_TEST_ALREADY_REQUESTED',recipient:founder.email,deliveryConfirmed:false});assert.equal(f.calls.filter(c=>c.name==='email').length,1);
});
test('provider failures have static messages and network uncertainty never retries automatically',async()=>{
 for(const [status,error]of [[401,'BREVO_KEY_REJECTED'],[403,'BREVO_PERMISSION_REQUIRED'],[400,'EMAIL_TEST_REJECTED'],[429,'EMAIL_TEST_LIMITED'],[500,'EMAIL_TEST_UNCERTAIN']]){const f=make({email:()=>Response.json({message:'SENSITIVE '+env.NAITEA_BOOKING_BREVO_KEY},{status})}),r=await handler(f)(req(),configuration);assert.equal(r.status,503);assert.deepEqual(await r.json(),{error});assert.equal(f.calls.filter(c=>c.name==='email').length,1);assert.equal(f.writes.length,0);}
 const f=make({email:()=>{throw Error('SENSITIVE');}}),r=await handler(f)(req(),configuration);assert.deepEqual(await r.json(),{error:'EMAIL_TEST_UNCERTAIN'});assert.equal(f.calls.filter(c=>c.name==='email').length,1);
});
