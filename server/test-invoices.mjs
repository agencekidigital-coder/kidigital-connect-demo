import {decodeArchive} from './invoice-archive.mjs';
import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';
import {bytes} from './public-workshop.mjs';
import {UUID,emptyBillingProfile,validBillingProfile,missingBillingFields,validBuyerAddress,invoiceRow,invoicePdf,invoiceFields} from './test-invoice-model.mjs';
import publicConfig from './public-config.cjs';
import {preparationOnly} from './beta-preparation.mjs';
import {familyModeVersionValid} from './family-mode.mjs';
export const testInvoicesEnabled=env=>env.NAITEA_TEST_INVOICES_ENABLED==='true'&&checkoutEnabled(env);
export const billingSetupEnabled=env=>(preparationOnly(env)||familyModeVersionValid(env))&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_PROFILE_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
const headers={'Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8',...extra}});
const exact=(p,keys)=>p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===keys.length&&Object.keys(p).every(k=>keys.includes(k));
export function createTestInvoicesHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  const url=new URL(request.url),profile=url.pathname==='/api/billing-profile',setup=profile&&billingSetupEnabled(env),c=setup?{...publicConfig.readPublicConfig(env),origin:url.origin}:bookingConfig(env),detail=/^\/api\/test-invoices\/([a-f0-9-]{36})(\/pdf)?$/i.exec(url.pathname),pdf=detail?.[2]==='/pdf';
  if(!c||!setup&&(!checkoutEnabled(env)||url.origin!==c.origin||request.method==='POST'&&!testInvoicesEnabled(env)))return reply(423,{error:'TEST_INVOICES_DISABLED'});
  if(url.search||!profile&&url.pathname!=='/api/test-invoices'&&!detail)return reply(400,{error:'INVOICE_INVALID'});
  if(!['GET','POST'].includes(request.method)||detail&&request.method!=='GET')return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:detail?'GET':'GET, POST'});
  if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==c.origin||request.method==='POST'&&request.headers.get('origin')!==c.origin)return reply(403,{error:'ORIGIN_FORBIDDEN'});
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');if(!token||token[1].length>8192)return reply(401,{error:'AUTH_REQUIRED'});
  let input;
  if(request.method==='POST'){
   if((request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json')return reply(415,{error:'JSON_REQUIRED'});
   try{
    input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,12288)));
    if(profile){if(!exact(input,['details','expected_version'])||!validBillingProfile(input.details)||input.expected_version!==null&&!UUID.test(input.expected_version||''))throw Error('Invalid');}
    else if(!exact(input,['source_kind','source_id','buyer_address','expected_version','request_id'])||!['appointment','workshop','manual'].includes(input.source_kind)||!UUID.test(input.source_id||'')||!UUID.test(input.expected_version||'')||!UUID.test(input.request_id||'')||!validBuyerAddress(input.buyer_address))throw Error('Invalid');
   }catch{return reply(400,{error:profile?'BILLING_INVALID':'INVOICE_INVALID'});}
  }
  try{
   const authHeaders={apikey:c.publishableKey,Authorization:'Bearer '+token[1],Accept:'application/json'};
   const auth=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',headers:authHeaders,redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:[401,403].includes(auth.status)?'AUTH_REQUIRED':'INVOICE_UNAVAILABLE'});}
   const user=await readJSON(auth,65536);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
   if(setup){
    const active=await fetchImpl(c.url+'/rest/v1/rpc/naitea_access_state',{method:'POST',headers:{...authHeaders,'Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000),body:'{}'});
    const state=await readJSON(active,65536);if(state?.ownerId!==user.id||state.status!=='active')return reply(403,{error:'ACCESS_REQUIRED'});
   }
   const read=async(table,params)=>{
    const u=new URL('/rest/v1/'+table,c.url);for(const [key,value]of Object.entries({...params,professional_id:'eq.'+user.id}))u.searchParams.set(key,value);
    const r=await fetchImpl(u.href,{method:'GET',headers:authHeaders,redirect:'manual',signal:AbortSignal.timeout(12000)}),data=await readJSON(r,3145728);if(!r.ok||!Array.isArray(data))throw Error('Read failed');return data;
   };
   if(request.method==='GET'){
    if(profile){const rows=await read('naitea_billing_profiles',{select:'professional_id,details,version',limit:'2'});if(rows.length>1||rows.some(r=>r.professional_id!==user.id||!UUID.test(r.version||'')||!validBillingProfile(r.details)))throw Error('Invalid profile');const p=rows[0];const details=p?.details||emptyBillingProfile();return reply(200,{ownerId:user.id,details,version:p?.version||null,missing:missingBillingFields(details),mode:setup?'setup':'test'});}
    const rows=await read('naitea_test_invoices',{select:invoiceFields,...(detail?{id:'eq.'+detail[1],limit:'2'}:{order:'created_at.desc,id.desc',limit:'101'})});
    if(detail){if(!UUID.test(detail[1])||rows.length!==1||rows[0].id!==detail[1])return reply(404,{error:'INVOICE_NOT_FOUND'});const item=invoiceRow(rows[0],user.id,true);if(!pdf)return reply(200,{ownerId:user.id,document:item,mode:'test'});let content;if(env.NAITEA_INVOICE_ARCHIVE_ENABLED==='true'){const r=await fetchImpl(c.url+'/rest/v1/rpc/naitea_invoice_archived_pdf',{method:'POST',headers:{...authHeaders,'Content-Type':'application/json'},body:JSON.stringify({p_document:detail[1]}),redirect:'manual',signal:AbortSignal.timeout(15000)});const file=await readJSON(r,4300000);if(file!==null)content=await decodeArchive(file);}return new Response(content||invoicePdf(rows[0],user.id),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+item.number+'.pdf"'}});}
    if(rows.length>101)throw Error('Invalid list');const documents=rows.slice(0,100).map(r=>invoiceRow(r,user.id));if(new Set(documents.map(d=>d.id)).size!==documents.length)throw Error('Duplicate');return reply(200,{ownerId:user.id,documents,hasMore:rows.length>100,mode:'test'});
   }
   const rpc=profile?'naitea_save_billing_profile':'naitea_create_test_invoice';
   const args=profile?{p_details:input.details,p_expected_version:input.expected_version}:{p_kind:input.source_kind,p_source:input.source_id,p_buyer:input.buyer_address,p_expected_version:input.expected_version,p_request:input.request_id};
   const response=await fetchImpl(c.url+'/rest/v1/rpc/'+rpc,{method:'POST',headers:{...authHeaders,'Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(15000),body:JSON.stringify(args)});
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,16384)));
   if(!response.ok){const known={AUTH_REQUIRED:401,BILLING_INVALID:400,INVOICE_INVALID:400,BILLING_INCOMPLETE:409,BILLING_PROFILE_CHANGED:409,INVOICE_SOURCE_UNAVAILABLE:404,INVOICE_SOURCE_UNVERIFIED:409,INVOICE_REQUEST_CHANGED:409,INVOICE_RATE_LIMIT:429};return Object.hasOwn(known,data?.message||'')?reply(known[data.message],{error:data.message}):reply(503,{error:'INVOICE_UNAVAILABLE'});}
   if(profile){if(!['SAVED','ALREADY_SAVED'].includes(data?.code)||!UUID.test(data.version||''))throw Error('Invalid result');return reply(200,{code:data.code,version:data.version,mode:setup?'setup':'test'});}
   if(!['CREATED','ALREADY_CREATED'].includes(data?.code)||!UUID.test(data.id||''))throw Error('Invalid result');return reply(200,{code:data.code,id:data.id,mode:'test'});
  }catch{return reply(503,{error:'INVOICE_UNAVAILABLE'});}
 };
}
