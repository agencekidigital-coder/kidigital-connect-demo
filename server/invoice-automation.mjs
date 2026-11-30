import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';
import {testInvoicesEnabled} from './test-invoices.mjs';
import {bytes} from './public-workshop.mjs';
import {UUID} from './test-invoice-model.mjs';
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&Object.keys(o).every(k=>keys.includes(k));
export function createInvoiceAutomationHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  const c=bookingConfig(env),url=new URL(request.url),write=request.method==='POST',writable=env.NAITEA_INVOICE_AUTOMATION_ENABLED==='true'&&testInvoicesEnabled(env);
  if(!c||!checkoutEnabled(env)||url.origin!==c.origin||env.NAITEA_INVOICE_ARCHIVE_ENABLED!=='true'||write&&!writable)return reply(423,{error:'AUTOMATION_DISABLED'});
  if(!['GET','POST'].includes(request.method))return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'GET, POST'});
  if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==c.origin||write&&request.headers.get('origin')!==c.origin)return reply(403,{error:'ORIGIN_FORBIDDEN'});
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');if(!token||token[1].length>8192)return reply(401,{error:'AUTH_REQUIRED'});
  let input;
  try{if(url.search)throw Error('Invalid');if(write){if((request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json')return reply(415,{error:'JSON_REQUIRED'});input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,2048)));if(input.action==='settings'){if(!exact(input,['action','enabled','expected_version','profile_version'])||typeof input.enabled!=='boolean'||input.expected_version!==null&&!UUID.test(input.expected_version||'')||input.profile_version!==null&&!UUID.test(input.profile_version||''))throw Error('Invalid');}else if(input.action!=='retry'||!exact(input,['action','job_id','expected_version'])||!UUID.test(input.job_id||'')||!UUID.test(input.expected_version||''))throw Error('Invalid');}}catch{return reply(400,{error:'AUTOMATION_INVALID'});}
  try{
   const headers={apikey:c.publishableKey,Authorization:'Bearer '+token[1],Accept:'application/json'};
   const auth=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(10000)});if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:[401,403].includes(auth.status)?'AUTH_REQUIRED':'AUTOMATION_UNAVAILABLE'});}
   const user=await readJSON(auth,65536);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
   const name=!write?'naitea_invoice_automation_status':input.action==='retry'?'naitea_retry_invoice_automation':'naitea_save_invoice_automation',args=!write?{}:input.action==='retry'?{p_job:input.job_id,p_expected_version:input.expected_version}:{p_enabled:input.enabled,p_expected_version:input.expected_version,p_profile_version:input.profile_version};
   const r=await fetchImpl(c.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'manual',signal:AbortSignal.timeout(15000)}),data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,32768)));
   if(!r.ok){const known={AUTH_REQUIRED:401,AUTOMATION_INVALID:400,AUTOMATION_UNAVAILABLE:404,AUTOMATION_CHANGED:409,AUTOMATION_RETRY_FORBIDDEN:409,BILLING_PROFILE_CHANGED:409};return reply(known[data?.message]||503,{error:known[data?.message]?data.message:'AUTOMATION_UNAVAILABLE'});}
   if(write){if(!['SAVED','ALREADY_SAVED','QUEUED'].includes(data?.code))throw Error('Invalid');return reply(200,{code:data.code,mode:'test'});}
   if(typeof data?.enabled!=='boolean'||data.version!==null&&!UUID.test(data.version||'')||typeof data.profileConfirmed!=='boolean'||data.activatedAt!==null&&!Number.isFinite(Date.parse(data.activatedAt))||!Array.isArray(data.jobs)||data.jobs.length>20)throw Error('Invalid');
   const jobs=data.jobs.map(j=>{if(!UUID.test(j.id||'')||!['queued','claimed','blocked','sending','accepted','failed','unknown','cancelled'].includes(j.state)||j.number!==null&&!/^TEST-\d{4}-\d{6}$/.test(j.number||'')||j.documentId!==null&&!UUID.test(j.documentId||'')||!Number.isFinite(Date.parse(j.createdAt))||j.acceptedAt!==null&&!Number.isFinite(Date.parse(j.acceptedAt))||j.reason!==null&&!['address_missing','profile_changed','source_unavailable','preparation_failed','provider_rejected','response_uncertain','disabled','corrected'].includes(j.reason))throw Error('Invalid');return Object.fromEntries(['id','state','reason','number','documentId','createdAt','acceptedAt'].map(k=>[k,j[k]]));});
   return reply(200,{ownerId:user.id,enabled:data.enabled,version:data.version,activatedAt:data.activatedAt,profileConfirmed:data.profileConfirmed,jobs,writesEnabled:writable,mode:'test'});
  }catch{return reply(503,{error:'AUTOMATION_UNAVAILABLE'});}
 };
}
