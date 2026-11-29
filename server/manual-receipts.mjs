import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';
import {bytes} from './public-workshop.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const MANUAL_METHODS=['cash','bank_transfer','cheque','card_terminal'];
export const MANUAL_REASONS=['amount_error','date_error','method_error','duplicate','not_received'];
export const manualReceiptsEnabled=env=>env.NAITEA_MANUAL_RECEIPTS_ENABLED==='true'&&checkoutEnabled(env);
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
export function validReceiptDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
export function receiptArguments(input,correct=false){
 if(!input||typeof input!=='object'||Array.isArray(input)||!UUID.test(input.request_id||''))throw Error('Invalid input');
 const keys=correct?['entry_id','reason','request_id']:['kind','booking_id','amount_cents','received_on','method','expected_due_cents','request_id'];
 if(Object.keys(input).length!==keys.length||Object.keys(input).some(k=>!keys.includes(k)))throw Error('Invalid fields');
 if(correct){if(!UUID.test(input.entry_id||'')||!MANUAL_REASONS.includes(input.reason))throw Error('Invalid correction');return {p_entry:input.entry_id,p_reason:input.reason,p_request:input.request_id};}
 if(!['workshop','appointment'].includes(input.kind)||!UUID.test(input.booking_id||'')||!Number.isInteger(input.amount_cents)||input.amount_cents<1||input.amount_cents>1_000_000_000||!Number.isInteger(input.expected_due_cents)||input.expected_due_cents<0||input.expected_due_cents>1_000_000_000||!validReceiptDate(input.received_on)||!MANUAL_METHODS.includes(input.method))throw Error('Invalid receipt');
 return {p_kind:input.kind,p_booking:input.booking_id,p_amount:input.amount_cents,p_received_on:input.received_on,p_method:input.method,p_expected_due:input.expected_due_cents,p_request:input.request_id};
}
export function createManualReceiptsHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  if(request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'POST'});
  const c=bookingConfig(env),url=new URL(request.url),correct=url.pathname==='/api/manual-receipts/correct';
  if(!c||!manualReceiptsEnabled(env)||url.origin!==c.origin)return reply(423,{error:'MANUAL_RECEIPTS_DISABLED'});
  if(!['/api/manual-receipts','/api/manual-receipts/correct'].includes(url.pathname)||url.search)return reply(400,{error:'INVALID_REQUEST'});
  if(request.headers.get('origin')!==c.origin||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'ORIGIN_FORBIDDEN'});
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');
  if(!token||token[1].length>8192)return reply(401,{error:'AUTH_REQUIRED'});
  if((request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json')return reply(415,{error:'JSON_REQUIRED'});
  let args;try{args=receiptArguments(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,4096))),correct);}catch{return reply(400,{error:'INVALID_REQUEST'});}
  try{
   const headers={apikey:c.publishableKey,Authorization:'Bearer '+token[1],Accept:'application/json'};
   const auth=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply([401,403].includes(auth.status)?401:503,{error:[401,403].includes(auth.status)?'AUTH_REQUIRED':'MANUAL_RECEIPT_UNAVAILABLE'});}
   const user=await readJSON(auth,65536);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
   // Forward the user JWT. The database derives auth.uid() and checks ownership;
   // no service-role write or caller-supplied professional identity is used.
   const response=await fetchImpl(c.url+'/rest/v1/rpc/'+(correct?'naitea_correct_manual_receipt':'naitea_record_manual_receipt'),{method:'POST',headers:{...headers,'Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(15000),body:JSON.stringify(args)});
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,16384)));
   if(!response.ok){
    const known={AUTH_REQUIRED:401,MANUAL_INVALID:400,MANUAL_UNAVAILABLE:404,MANUAL_UNVERIFIED:409,MANUAL_BALANCE_CHANGED:409,MANUAL_AMOUNT_EXCEEDED:409,MANUAL_REQUEST_CHANGED:409,MANUAL_ALREADY_CORRECTED:409,MANUAL_RATE_LIMIT:429};
    if(data&&Object.hasOwn(known,data.message))return reply(known[data.message],{error:data.message});
    return reply(503,{error:'MANUAL_RECEIPT_UNAVAILABLE'});
   }
   const codes=correct?['CORRECTED','ALREADY_CORRECTED']:['RECORDED','ALREADY_RECORDED'];
   if(!data||!codes.includes(data.code)||!UUID.test(data.entry_id||''))throw Error('Invalid result');
   return reply(200,{code:data.code,entryId:data.entry_id,mode:'test'});
  }catch{return reply(503,{error:'MANUAL_RECEIPT_UNAVAILABLE'});}
 };
}
