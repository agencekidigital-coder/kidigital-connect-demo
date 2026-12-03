import test from 'node:test';
import assert from 'node:assert/strict';
import {env,origin,A,B,fixture} from './helpers/family-booking-fixture.mjs';
import {publicConnectionStatus,createBookingConnectionCheckHandler} from '../server/booking-connection-check.mjs';
import {bookingConfig} from '../server/booking-config.mjs';

const configuration={...env,NAITEA_BETA_SETUP_ONLY:'true'};
const req=(body={challenge:'fixture-protection'},changes={})=>new Request(origin+'/api/family-booking-check',{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify(body),...changes});
const checkFixture=(responses={})=>fixture({responses:{siteverify:{success:true,hostname:new URL(origin).hostname,action:'family_setup_check'},...responses}});
test('connection disclosure exposes only the public site key and readiness booleans',()=>{
 const ready=publicConnectionStatus(configuration,origin);assert.equal(ready.ready,true);assert.equal(ready.siteKey,configuration.NAITEA_TURNSTILE_SITE_KEY);
 for(const name of ['NAITEA_TURNSTILE_SECRET_KEY','NAITEA_BOOKING_BREVO_KEY','NAITEA_BOOKING_SUPABASE_SECRET'])assert(!JSON.stringify(ready).includes(configuration[name]));
 assert.equal(bookingConfig(configuration),null,'diagnostic does not enable bookings');
 for(const change of [{NAITEA_BOOKING_BREVO_KEY:''},{NAITEA_BOOKING_BREVO_KEY:'xsmtpsib-wrong-credential'},{NAITEA_TURNSTILE_SECRET_KEY:''},{NAITEA_BOOKING_SENDER:'bad@elsewhere.test'},{NAITEA_BOOKING_SUPABASE_SECRET:''},{NAITEA_BOOKING_ORIGIN:'https://other.example.test'}])assert.equal(publicConnectionStatus({...configuration,...change},origin).ready,false);
 const collision={...configuration,NAITEA_TURNSTILE_SITE_KEY:configuration.NAITEA_BOOKING_BREVO_KEY};assert.equal(publicConnectionStatus(collision,origin).siteKey,null);
});
test('a configured invited professional can validate both providers while reservations stay closed',async()=>{
 const f=checkFixture(),response=await createBookingConnectionCheckHandler(f)(req(),configuration);assert.equal(response.status,200);assert.deepEqual(await response.json(),{code:'CONNECTIONS_VERIFIED',turnstile:true,brevoRequestValidated:true,emailSent:false});assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 const provider=f.calls.find(c=>c.u.hostname==='api.brevo.com');assert.equal(provider.u.href,'https://api.brevo.com/v3/smtp/email');assert.equal(provider.options.headers['api-key'],configuration.NAITEA_BOOKING_BREVO_KEY);assert.deepEqual(provider.args.headers,{'X-Sib-Sandbox':'drop'});assert.deepEqual(provider.args.to,[{email:'contact@naitea.fr'}]);assert(!Object.hasOwn(provider.args,'cc'));assert(!Object.hasOwn(provider.args,'bcc'));assert.equal(f.writes.length,0);
 const auth=f.calls.filter(c=>c.u.hostname==='fixtureproject.supabase.co');assert.equal(auth.length,2);for(const call of auth){assert.equal(call.options.headers.Authorization,'Bearer a.a.a');assert.equal(call.options.headers.apikey,configuration.SUPABASE_PUBLISHABLE_KEY);}
 assert(!f.calls.some(c=>/booking_settings|claim_family_mail|book_family|save_|stripe/.test(c.name)));
});
test('origin, method, credentials and strict payload reject before any provider access',async()=>{
 const f=checkFixture(),h=createBookingConnectionCheckHandler(f);
 const cases=[new Request(origin+'/api/family-booking-check'),req({}, {headers:{Origin:'https://other.example.test'}}),req({}, {headers:{Origin:origin}}),req({challenge:'ok',to:'victim@example.test'}),req({challenge:'ok',headers:{'X-Sib-Sandbox':'send'}}),req({challenge:'x'.repeat(2049)}),req({challenge:null})];
 const expected=[405,403,401,400,400,400,400];for(let i=0;i<cases.length;i++)assert.equal((await h(cases[i],configuration)).status,expected[i]);assert.equal(f.calls.length,0);
 assert.equal((await h(req(),{...configuration,NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED:'false'})).status,423);
});
test('revoked, foreign and anonymous identities cannot use the diagnostic',async()=>{
 for(const responses of [{user:()=>Response.json({id:A,is_anonymous:true})},{naitea_access_state:{ownerId:A,status:'suspended'}},{naitea_access_state:{ownerId:B,status:'active'}}]){const f=checkFixture(responses),r=await createBookingConnectionCheckHandler(f)(req(),configuration);assert([401,403].includes(r.status));assert(!f.calls.some(c=>c.u.hostname==='api.brevo.com'||c.u.hostname==='challenges.cloudflare.com'));}
});
test('missing runtime configuration is reported without exposing secrets or calling email provider',async()=>{
 const f=checkFixture(),r=await createBookingConnectionCheckHandler(f)(req(),{...configuration,NAITEA_BOOKING_BREVO_KEY:undefined});assert.equal(r.status,503);assert.equal((await r.json()).error,'CONNECTION_CONFIG_INCOMPLETE');assert.equal(f.calls.length,2);
});
test('Turnstile host, action and token validation stop every Brevo request on failure',async()=>{
 for(const checked of [{success:false,'error-codes':['invalid-input-secret']},{success:true,hostname:'elsewhere.test',action:'family_setup_check'},{success:true,hostname:new URL(origin).hostname,action:'workshop_booking'}]){const f=checkFixture({siteverify:checked});assert.equal((await createBookingConnectionCheckHandler(f)(req(),configuration)).status,403);assert(!f.calls.some(c=>c.u.hostname==='api.brevo.com'));}
});
test('Brevo key and permissions errors return static messages with no raw provider data',async()=>{
 for(const [status,error]of [[401,'BREVO_KEY_REJECTED'],[403,'BREVO_PERMISSION_REQUIRED'],[400,'BREVO_CHECK_FAILED'],[429,'BREVO_CHECK_FAILED'],[500,'BREVO_CHECK_FAILED']]){const f=checkFixture({email:()=>Response.json({message:'SENSITIVE_PROVIDER_DETAIL '+configuration.NAITEA_BOOKING_BREVO_KEY},{status})});const r=await createBookingConnectionCheckHandler(f)(req(),configuration);assert.equal(r.status,503);const text=await r.text();assert.equal(JSON.parse(text).error,error);assert(!text.includes('SENSITIVE'));assert(!text.includes(configuration.NAITEA_BOOKING_BREVO_KEY));assert.deepEqual(f.calls.find(c=>c.u.hostname==='api.brevo.com').args.headers,{'X-Sib-Sandbox':'drop'});}
});
test('provider uncertainty cannot produce a delivery claim or start another request',async()=>{
 const f=checkFixture({email:()=>{throw Error('network uncertainty');}}),r=await createBookingConnectionCheckHandler(f)(req(),configuration);assert.equal(r.status,503);assert.equal((await r.json()).error,'CONNECTION_CHECK_UNAVAILABLE');assert.equal(f.calls.filter(c=>c.u.hostname==='api.brevo.com').length,1);assert.equal(f.writes.length,0);
});
