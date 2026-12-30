import publicConfig from './public-config.cjs';
import {bookingConfig} from './booking-config.mjs';
import {bytes} from './public-workshop.mjs';
import {UUID} from './family-booking-tools.mjs';
import {FAMILY_TERMS_VERSION} from './family-mode.mjs';
import {publicConnectionStatus} from './booking-connection-check.mjs';
import {emailTestCapability} from './booking-email-test.mjs';
export const familyBookingSetupEnabled=env=>env.NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED==='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_PROFILE_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&Object.keys(v).every(key=>keys.includes(key));
export function createFamilyBookingSettingsHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 if(!familyBookingSetupEnabled(env))return reply(423,{error:'FAMILY_SETUP_DISABLED'});
 const url=new URL(request.url),config=publicConfig.readPublicConfig(env),open=bookingConfig(env)?.mode==='family'&&bookingConfig(env).origin===url.origin;
 if(!['GET','POST'].includes(request.method))return reply(405,{error:'METHOD_NOT_ALLOWED'});
 if(url.search||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==url.origin||request.method==='POST'&&request.headers.get('origin')!==url.origin)return reply(403,{error:'ORIGIN_FORBIDDEN'});
 const bearer=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer)||bearer.length>8200)return reply(401,{error:'AUTH_REQUIRED'});
 let input,pageContent;
 if(request.method==='POST'){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(415,{error:'JSON_REQUIRED'});
  try{
   const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,4096)));
   if(exact(body,['booking_page_content'])){
    if(!['both','appointments','workshops'].includes(body.booking_page_content))throw Error();
    pageContent=body.booking_page_content;
   }else{
    const d=body?.details;
    if(!exact(body,['details','expected_revision','accept_contract'])||!exact(d,['enabled','public_name','public_email'])||typeof d.enabled!=='boolean'||typeof body.accept_contract!=='boolean'||body.expected_revision!==null&&!UUID.test(body.expected_revision||'')||typeof d.public_name!=='string'||d.public_name.length>160||/[\u0000-\u001f\u007f]/.test(d.public_name)||typeof d.public_email!=='string'||d.public_email.length>254||d.public_email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(d.public_email))throw Error();
    input=body;
   }
  }catch{return reply(400,{error:'FAMILY_SETTINGS_INVALID'});}
  if(input?.details.enabled&&!open)return reply(423,{error:'FAMILY_NOT_OPEN'});
 }
 const h={apikey:config.publishableKey,Authorization:bearer,Accept:'application/json'},read=async r=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,65536)));
 const call=(path,options={})=>fetchImpl(config.url+path,{...options,headers:{...h,...options.headers},redirect:'manual',signal:AbortSignal.timeout(12000)});
 try{
  const auth=await call('/auth/v1/user');if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:'AUTH_REQUIRED'});}
  const user=await read(auth);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
  const stateResponse=await call('/rest/v1/rpc/naitea_access_state',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!stateResponse.ok)return reply(403,{error:'ACCESS_REQUIRED'});
  const state=await read(stateResponse);if(state.ownerId!==user.id||state.status!=='active')return reply(403,{error:'ACCESS_REQUIRED'});
  const command=pageContent?'naitea_set_booking_page_content':input?'naitea_save_family_booking_settings':'naitea_family_booking_settings';
  const args=pageContent?{p_content:pageContent}:input?{p_details:input.details,p_expected_revision:input.expected_revision,p_accept_contract:input.accept_contract}:{};
  const response=await call('/rest/v1/rpc/'+command,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});
  const data=await read(response);
  if(!response.ok){const known={FAMILY_SETTINGS_INVALID:400,FAMILY_SETTINGS_CHANGED:409,FAMILY_CONTRACT_REQUIRED:400,FAMILY_PROFILE_REQUIRED:409,BETA_ACCESS_REQUIRED:403,AUTH_REQUIRED:401};return reply(known[data?.message]||503,{error:Object.hasOwn(known,data?.message)?data.message:'FAMILY_SETUP_UNAVAILABLE'});}
  if(pageContent)return data===pageContent?reply(200,{booking_page_content:data}):reply(503,{error:'FAMILY_SETUP_UNAVAILABLE'});
  if(!object(data)||input&&!['SAVED','ALREADY_SAVED'].includes(data.code)||input&&!UUID.test(data.revision||'')||!input&&(data.ownerId!==user.id||typeof data.enabled!=='boolean'||data.revision!==null&&!UUID.test(data.revision||'')||!Array.isArray(data.mail_jobs)||data.mail_jobs.length>20))return reply(503,{error:'FAMILY_SETUP_UNAVAILABLE'});
  return reply(200,{...data,global_open:open,contract_version:FAMILY_TERMS_VERSION,...(!input?{connection:publicConnectionStatus(env,url.origin),delivery:emailTestCapability(user,state)}:{})});
 }catch{return reply(503,{error:'FAMILY_SETUP_UNAVAILABLE'});}
};}
