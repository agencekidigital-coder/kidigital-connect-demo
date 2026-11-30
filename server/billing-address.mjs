import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';
import {testInvoicesEnabled} from './test-invoices.mjs';
import {bytes} from './public-workshop.mjs';
import {UUID,validBuyerAddress} from './test-invoice-model.mjs';
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k));
export function createBillingAddressHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  const c=bookingConfig(env),url=new URL(request.url),write=request.method==='POST';
  if(!c||!checkoutEnabled(env)||url.origin!==c.origin||write&&!testInvoicesEnabled(env))return reply(423,{error:'BILLING_ADDRESS_DISABLED'});
  if(!['GET','POST'].includes(request.method))return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'GET, POST'});
  if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==c.origin||write&&request.headers.get('origin')!==c.origin)return reply(403,{error:'ORIGIN_FORBIDDEN'});
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');if(!token||token[1].length>8192)return reply(401,{error:'AUTH_REQUIRED'});
  let args;
  try{
   if(write){
    if(url.search)return reply(400,{error:'BILLING_ADDRESS_INVALID'});if((request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json')return reply(415,{error:'JSON_REQUIRED'});
    const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,4096)));
    if(!exact(input,['family_id','details','expected_revision'])||!UUID.test(input.family_id||'')||!validBuyerAddress(input.details)||!/^[a-f0-9]{32}$/.test(input.expected_revision||''))throw Error('Invalid');
    args={p_family:input.family_id,p_details:input.details,p_expected_revision:input.expected_revision};
   }else{
    const q=url.searchParams,family=q.get('family_id');
    if(family){if([...q.keys()].length!==1||!UUID.test(family))throw Error('Invalid');args={p_kind:'family',p_source:family};}
    else{if([...q.keys()].length!==2||q.getAll('source_kind').length!==1||q.getAll('source_id').length!==1||!['appointment','workshop','manual'].includes(q.get('source_kind'))||!UUID.test(q.get('source_id')||''))throw Error('Invalid');args={p_kind:q.get('source_kind'),p_source:q.get('source_id')};}
   }
  }catch{return reply(400,{error:'BILLING_ADDRESS_INVALID'});}
  try{
   const headers={apikey:c.publishableKey,Authorization:'Bearer '+token[1],Accept:'application/json'};
   const auth=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:[401,403].includes(auth.status)?'AUTH_REQUIRED':'BILLING_ADDRESS_UNAVAILABLE'});}
   const user=await readJSON(auth,65536);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
   const response=await fetchImpl(c.url+'/rest/v1/rpc/'+(write?'naitea_save_family_billing_address':'naitea_invoice_billing_address'),{method:'POST',headers:{...headers,'Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(12000),body:JSON.stringify(args)});
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,8192)));
   if(!response.ok){const known={BILLING_ADDRESS_INVALID:400,BILLING_ADDRESS_UNAVAILABLE:404,BILLING_ADDRESS_CHANGED:409,AUTH_REQUIRED:401};return Object.hasOwn(known,data?.message||'')?reply(known[data.message],{error:data.message}):reply(503,{error:'BILLING_ADDRESS_UNAVAILABLE'});}
   if(!/^[a-f0-9]{32}$/.test(data?.revision||''))throw Error('Invalid revision');
   if(write){if(!['SAVED','ALREADY_SAVED'].includes(data.code))throw Error('Invalid result');return reply(200,{code:data.code,revision:data.revision,mode:'test'});}
   if(data.familyId!==null&&!UUID.test(data.familyId||'')||args.p_kind==='family'&&data.familyId!==args.p_source||!['empty','family','invoice','reservation'].includes(data.source)||data.details!==null&&!validBuyerAddress(data.details)||data.updatedAt!==null&&!Number.isFinite(Date.parse(data.updatedAt)))throw Error('Invalid address');
   return reply(200,{ownerId:user.id,familyId:data.familyId,details:data.details,source:data.source,updatedAt:data.updatedAt,revision:data.revision,mode:'test'});
  }catch{return reply(503,{error:'BILLING_ADDRESS_UNAVAILABLE'});}
 };
}
