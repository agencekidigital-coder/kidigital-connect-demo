import publicConfig from './public-config.cjs';
import {bytes} from './public-workshop.mjs';
import {UUID} from './family-booking-tools.mjs';

const configured=value=>typeof value==='string'&&value.length>=10&&value.length<=2048;
export function publicConnectionStatus(env,origin){
 const site=env.NAITEA_TURNSTILE_SITE_KEY;
 const publicSite=typeof site==='string'&&/^(?:0x4[A-Za-z0-9_-]{10,97}|[123]x[A-Za-z0-9_-]{10,97})$/.test(site)&&site!==env.NAITEA_TURNSTILE_SECRET_KEY&&site!==env.NAITEA_BOOKING_BREVO_KEY?site:null;
 const base=!!publicConfig.readPublicConfig(env)&&/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(env.NAITEA_BOOKING_SUPABASE_SECRET||'');
 const captcha=!!publicSite&&configured(env.NAITEA_TURNSTILE_SECRET_KEY);
 const email=configured(env.NAITEA_BOOKING_BREVO_KEY)&&!/^xsmtpsib-/i.test(env.NAITEA_BOOKING_BREVO_KEY||'')&&/^[^\s@<>]+@naitea\.fr$/i.test(env.NAITEA_BOOKING_SENDER||'');
 const sameOrigin=typeof origin==='string'&&/^https:\/\/[a-z0-9.-]+$/.test(origin)&&origin===env.NAITEA_BOOKING_ORIGIN;
 return {base,captcha,email,origin:sameOrigin,ready:base&&captcha&&email&&sameOrigin,siteKey:publicSite};
}

// Diagnostic only. Brevo sandbox is unconditional and cannot be disabled by input.
// There is no booking, queue write, recipient choice or actual email delivery here.
export function createBookingConnectionCheckHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 const config=publicConfig.readPublicConfig(env),url=new URL(request.url);
 if(!config||env.NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED!=='true'||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_PROFILE_ENABLED!=='true'||env.NAITEA_COHORT_ACCESS_ENABLED!=='true')return reply(423,{error:'CONNECTION_CHECK_DISABLED'});
 if(request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'});
 if(url.search||request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'ORIGIN_FORBIDDEN'});
 const bearer=request.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer)||bearer.length>8200)return reply(401,{error:'AUTH_REQUIRED'});
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(415,{error:'JSON_REQUIRED'});
 let challenge;try{const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,4096)));if(!input||Array.isArray(input)||Object.keys(input).length!==1||typeof input.challenge!=='string'||input.challenge.length<1||input.challenge.length>2048)throw Error();challenge=input.challenge;}catch{return reply(400,{error:'CHECK_INPUT_INVALID'});}
 const h={apikey:config.publishableKey,Authorization:bearer,Accept:'application/json'},read=async response=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,65536)));
 try{
  const auth=await fetchImpl(config.url+'/auth/v1/user',{headers:h,redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:'AUTH_REQUIRED'});}
  const user=await read(auth);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
  const access=await fetchImpl(config.url+'/rest/v1/rpc/naitea_access_state',{method:'POST',headers:{...h,'Content-Type':'application/json'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!access.ok){access.body?.cancel().catch(()=>{});return reply(403,{error:'ACCESS_REQUIRED'});}
  const state=await read(access);if(state.ownerId!==user.id||state.status!=='active')return reply(403,{error:'ACCESS_REQUIRED'});
  if(!publicConnectionStatus(env,url.origin).ready)return reply(503,{error:'CONNECTION_CONFIG_INCOMPLETE'});
  const verification=await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret:env.NAITEA_TURNSTILE_SECRET_KEY,response:challenge}),redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!verification.ok){verification.body?.cancel().catch(()=>{});return reply(503,{error:'TURNSTILE_UNAVAILABLE'});}
  const checked=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(verification,16384)));
  if(checked.success!==true||checked.hostname!==url.hostname||checked.action!=='family_setup_check')return reply(403,{error:'TURNSTILE_REJECTED'});
  const probe=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env.NAITEA_BOOKING_BREVO_KEY,'Content-Type':'application/json',Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000),body:JSON.stringify({sender:{name:'Naïtea',email:env.NAITEA_BOOKING_SENDER},to:[{email:'contact@naitea.fr'}],headers:{'X-Sib-Sandbox':'drop'},subject:'Vérification de la connexion Naïtea',textContent:'Vérification technique sans envoi et sans réservation.'})});
  const status=probe.status;probe.body?.cancel().catch(()=>{});
  if(status!==201)return reply(503,{error:status===401?'BREVO_KEY_REJECTED':status===403?'BREVO_PERMISSION_REQUIRED':'BREVO_CHECK_FAILED'});
  return reply(200,{code:'CONNECTIONS_VERIFIED',turnstile:true,brevoRequestValidated:true,emailSent:false});
 }catch{return reply(503,{error:'CONNECTION_CHECK_UNAVAILABLE'});}
};}
