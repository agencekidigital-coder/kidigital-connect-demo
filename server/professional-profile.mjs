import publicConfig from './public-config.cjs';
import page from '../assets/professional-page.js';
import {bytes} from './public-workshop.mjs';
import {UUID} from './family-booking-tools.mjs';
export const PROFILE_FIELDS='business_name,public_details_enabled,public_email,public_phone,public_website,public_google_url,google_reviews_visible,google_rating,google_review_count,profile_details';
const SELECT=PROFILE_FIELDS+',profile_revision,public_profile_path,workshop_catalog_slug';
export function validProfessionalPatch(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==PROFILE_FIELDS.split(',').length||Object.keys(value).some(k=>!PROFILE_FIELDS.split(',').includes(k)))throw Error('INVALID_PROFILE');
 const p={...value};
 for(const [key,max]of Object.entries({business_name:160,public_email:254,public_phone:40,public_website:500,public_google_url:500})){
  if(p[key]!==null&&(typeof p[key]!=='string'||p[key].length>max||/[\u0000-\u001f\u007f-\u009f]/.test(p[key])))throw Error('INVALID_PROFILE');
  p[key]=p[key]?.normalize('NFC').trim()||null;
 }
 if(typeof p.public_details_enabled!=='boolean'||typeof p.google_reviews_visible!=='boolean')throw Error('INVALID_PROFILE');
 if(p.public_email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(p.public_email)||p.public_phone&&!/^[+0-9 ().-]+$/.test(p.public_phone))throw Error('INVALID_PROFILE');
 for(const key of ['public_website','public_google_url'])if(p[key]&&!page.safeURL(p[key]))throw Error('INVALID_PROFILE');
 const score=p.google_rating,count=p.google_review_count;
 if((score===null)!==(count===null)||score!==null&&(typeof score!=='number'||score<1||score>5||Math.abs(score*10-Math.round(score*10))>1e-8||!Number.isInteger(count)||count<1||count>10000000))throw Error('INVALID_PROFILE');
 if(p.google_reviews_visible&&(score===null||!/^https:\/\/(share\.google|maps\.app\.goo\.gl|g\.page|([a-z0-9-]+\.)*google\.(com|fr)|goo\.gl)(\/|$)/.test(p.public_google_url||'')))throw Error('INVALID_PROFILE');
 p.profile_details=page.details(p.profile_details);if(new TextEncoder().encode(JSON.stringify(p.profile_details)).byteLength>24000)throw Error('INVALID_PROFILE');return p;
}
export function createProfessionalProfileHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 const c=publicConfig.readPublicConfig(env),url=new URL(request.url);
 if(!c||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_FAMILY_PROFILE_ENABLED!=='true'||env.NAITEA_WORKSHOPS_ENABLED!=='true')return reply(423,{code:'PROFILE_DISABLED'});
 if(!['GET','PATCH'].includes(request.method))return reply(405,{code:'METHOD_NOT_ALLOWED'});
 if(url.search||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==url.origin||request.method==='PATCH'&&request.headers.get('origin')!==url.origin)return reply(403,{code:'ORIGIN_FORBIDDEN'});
 const bearer=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8200)return reply(401,{code:'AUTH_REQUIRED'});
 let input;
 if(request.method==='PATCH')try{if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw Error();input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,40000)));if(!input||Object.keys(input).sort().join(',')!=='profile,revision'||!UUID.test(input.revision||''))throw Error();input.profile=validProfessionalPatch(input.profile);}catch{return reply(400,{code:'INVALID_PROFILE'});}
 const h={apikey:c.publishableKey,Authorization:bearer,Accept:'application/json'},call=(path,options={})=>fetchImpl(c.url+path,{redirect:'manual',signal:AbortSignal.timeout(10000),...options,headers:{...h,...options.headers}});
 try{
  const auth=await call('/auth/v1/user');if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{code:'AUTH_REQUIRED'});}
  const user=JSON.parse(new TextDecoder().decode(await bytes(auth,65536)));if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{code:'AUTH_REQUIRED'});
  const params=new URLSearchParams({id:'eq.'+user.id,select:'id,'+SELECT,limit:'1'});if(input)params.set('profile_revision','eq.'+input.revision);
  const r=await call('/rest/v1/naitea_profiles?'+params,input?{method:'PATCH',headers:{'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(input.profile)}:{});
  if(!r.ok){r.body?.cancel().catch(()=>{});return reply(r.status===400?400:r.status===403?403:503,{code:r.status===400?'INVALID_PROFILE':'PROFILE_UNAVAILABLE'});}
  const rows=JSON.parse(new TextDecoder().decode(await bytes(r,65536)));if(!Array.isArray(rows)||rows.some(p=>p.id!==user.id))return reply(503,{code:'PROFILE_UNAVAILABLE'});
  if(rows.length!==1)return reply(input?409:403,{code:input?'PROFILE_CONFLICT':'PROFILE_FORBIDDEN'});
  const profile=Object.fromEntries(SELECT.split(',').map(k=>[k,rows[0][k]]));return reply(200,{ownerId:user.id,profile});
 }catch{return reply(503,{code:'PROFILE_UNAVAILABLE'});}
};}
