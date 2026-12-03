import publicConfig from './public-config.cjs';
import {bytes} from './public-workshop.mjs';
import {UUID} from './family-booking-tools.mjs';
import {publicConnectionStatus} from './booking-connection-check.mjs';
import {connectionTestEmail} from './workshop-email.mjs';

export const EMAIL_TEST_WINDOW_MS=10*60*1000;
// Only the confirmed Auth address of the active founder can receive this test.
// Neither user metadata nor the editable public contact address grants access.
export function emailTestCapability(user,state,now=Date.now()){
 if(!UUID.test(user?.id||'')||user.is_anonymous===true||state?.ownerId!==user.id||state.status!=='active'||state.isFounder!==true||typeof user.email!=='string'||user.email.length>254||/[\u0000-\u001f\u007f]/.test(user.email)||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(user.email)||typeof user.email_confirmed_at!=='string'||!Number.isFinite(Date.parse(user.email_confirmed_at))||!Number.isSafeInteger(now)||now<0)return null;
 const window=Math.floor(now/EMAIL_TEST_WINDOW_MS);
 return {recipient:user.email,window,expiresAt:new Date((window+1)*EMAIL_TEST_WINDOW_MS).toISOString()};
}
async function idempotencyKey(project,owner,window){
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['naitea-founder-email-test-v1',project,owner,window]))));
 const b=digest.slice(0,16);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 const hex=Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

// Deliberately separate from the unconditional sandbox diagnostic. No caller can
// choose a recipient, message, headers, idempotency key or delivery mode here.
export function createBookingEmailTestHandler({fetchImpl=globalThis.fetch,now=Date.now}={}){return async(request,env={})=>{
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 const config=publicConfig.readPublicConfig(env),url=new URL(request.url);
 if(!config||env.NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED!=='true'||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_PROFILE_ENABLED!=='true'||env.NAITEA_COHORT_ACCESS_ENABLED!=='true')return reply(423,{error:'EMAIL_TEST_DISABLED'});
 if(request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'});
 if(url.search||request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'ORIGIN_FORBIDDEN'});
 const bearer=request.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer)||bearer.length>8200)return reply(401,{error:'AUTH_REQUIRED'});
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(415,{error:'JSON_REQUIRED'});
 let input;try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,4096)));if(!input||Array.isArray(input)||Object.keys(input).length!==2||typeof input.challenge!=='string'||input.challenge.length<1||input.challenge.length>2048||!Number.isSafeInteger(input.window)||input.window<0)throw Error();}catch{return reply(400,{error:'EMAIL_TEST_INPUT_INVALID'});}
 const h={apikey:config.publishableKey,Authorization:bearer,Accept:'application/json'},read=async(response,limit=65536)=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,limit)));
 let attempted=false;
 try{
  const auth=await fetchImpl(config.url+'/auth/v1/user',{headers:h,redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:'AUTH_REQUIRED'});}
  const user=await read(auth);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
  const access=await fetchImpl(config.url+'/rest/v1/rpc/naitea_access_state',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!access.ok){access.body?.cancel().catch(()=>{});return reply(403,{error:'ACCESS_REQUIRED'});}
  const state=await read(access),capability=emailTestCapability(user,state,now());
  if(!capability)return reply(403,{error:'EMAIL_TEST_FORBIDDEN'});
  if(!publicConnectionStatus(env,url.origin).ready)return reply(503,{error:'CONNECTION_CONFIG_INCOMPLETE'});
  if(input.window!==capability.window)return reply(409,{error:'EMAIL_TEST_EXPIRED'});
  const verification=await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret:env.NAITEA_TURNSTILE_SECRET_KEY,response:input.challenge}),redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!verification.ok){verification.body?.cancel().catch(()=>{});return reply(503,{error:'TURNSTILE_UNAVAILABLE'});}
  const checked=await read(verification,16384);
  if(checked.success!==true||checked.hostname!==url.hostname||checked.action!=='family_email_test')return reply(403,{error:'TURNSTILE_REJECTED'});
  const key=await idempotencyKey(config.url,user.id,input.window);
  // Refuse stale retries before the provider's 30-minute deduplication TTL can
  // expire. A ten-minute window is shared by all Worker instances for this user.
  if(input.window!==Math.floor(now()/EMAIL_TEST_WINDOW_MS))return reply(409,{error:'EMAIL_TEST_EXPIRED'});
  attempted=true;
  const response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env.NAITEA_BOOKING_BREVO_KEY,'Content-Type':'application/json',Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000),body:JSON.stringify({sender:{name:'Naïtea',email:env.NAITEA_BOOKING_SENDER},to:[{email:capability.recipient}],headers:{idempotencyKey:key},...connectionTestEmail()})});
  if(response.status===201){response.body?.cancel().catch(()=>{});return reply(200,{code:'EMAIL_TEST_ACCEPTED',recipient:capability.recipient,deliveryConfirmed:false});}
  if(response.status===400){const detail=await read(response,16384);if(detail?.code==='duplicate_parameter')return reply(200,{code:'EMAIL_TEST_ALREADY_REQUESTED',recipient:capability.recipient,deliveryConfirmed:false});}
  else response.body?.cancel().catch(()=>{});
  return reply(503,{error:response.status===401?'BREVO_KEY_REJECTED':response.status===403?'BREVO_PERMISSION_REQUIRED':response.status===429?'EMAIL_TEST_LIMITED':response.status>=500?'EMAIL_TEST_UNCERTAIN':'EMAIL_TEST_REJECTED'});
 }catch{return reply(503,{error:attempted?'EMAIL_TEST_UNCERTAIN':'EMAIL_TEST_UNAVAILABLE'});}
};}
