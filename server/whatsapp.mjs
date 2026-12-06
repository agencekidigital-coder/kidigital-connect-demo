import publicConfig from './public-config.cjs';
import {bytes} from './public-workshop.mjs';
import {UUID} from './family-booking-tools.mjs';
import {WHATSAPP_VIDEO} from './meeting-tools.mjs';
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
export function createWhatsAppHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const c=publicConfig.readPublicConfig(env),url=new URL(request.url),fail=(status,code)=>response(status,{code});
 if(!c||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_COHORT_ACCESS_ENABLED!=='true'||env.NAITEA_BETA_SETUP_ONLY==='true')return fail(423,'WHATSAPP_DISABLED');
 if(url.pathname!=='/api/whatsapp'||url.search)return fail(400,'WHATSAPP_INVALID');
 if(!['GET','POST'].includes(request.method))return fail(405,'METHOD_NOT_ALLOWED');
 if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==url.origin||request.method==='POST'&&request.headers.get('origin')!==url.origin)return fail(403,'ORIGIN_FORBIDDEN');
 const bearer=request.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8200)return fail(401,'AUTH_REQUIRED');
 let action='state',data={};
 if(request.method==='POST'){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'JSON_REQUIRED');
  try{
   const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,10000)));
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['action','urls','id','appointment','url'].includes(k)))throw Error();
   action=input.action;
   if(action==='add_links'&&Object.keys(input).length===2&&Array.isArray(input.urls)&&input.urls.length>=1&&input.urls.length<=20&&input.urls.every(v=>typeof v==='string'&&v===v.trim()&&WHATSAPP_VIDEO.test(v))&&new Set(input.urls).size===input.urls.length)data={urls:input.urls};
   else if(action==='remove_link'&&Object.keys(input).length===2&&UUID.test(input.id||''))data={id:input.id};
   else if(action==='set_link'&&Object.keys(input).length===3&&UUID.test(input.appointment||'')&&typeof input.url==='string'&&input.url===input.url.trim()&&WHATSAPP_VIDEO.test(input.url))data={appointment:input.appointment,url:input.url};
   else throw Error();
  }catch{return fail(400,'WHATSAPP_INVALID');}
 }
 const headers={apikey:c.publishableKey,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json'};
 try{
  const auth=await fetchImpl(c.url+'/auth/v1/user',{headers,redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!auth.ok)return fail(401,'AUTH_REQUIRED');
  const user=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(auth,16384)));
  if(!UUID.test(user?.id||'')||user.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
  const r=await fetchImpl(c.url+'/rest/v1/rpc/naitea_whatsapp',{method:'POST',headers,body:JSON.stringify({p_action:action,p_data:data}),redirect:'manual',signal:AbortSignal.timeout(10000)});
  const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,64000)));
  if(!r.ok){const code=result?.message;return ['WHATSAPP_LINK_UNAVAILABLE','WHATSAPP_EXPIRED','WHATSAPP_APPOINTMENT_UNAVAILABLE','WHATSAPP_MAIL_BUSY','WHATSAPP_CAPACITY'].includes(code)?fail(409,code):fail(r.status===401?401:r.status===403?403:503,r.status===403?'ACCESS_REQUIRED':'WHATSAPP_UNAVAILABLE');}
  if(result?.ownerId!==user.id)return fail(503,'WHATSAPP_UNAVAILABLE');
  return response(200,result);
 }catch{return fail(503,'WHATSAPP_UNAVAILABLE');}
};}
