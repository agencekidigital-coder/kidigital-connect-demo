import {bytes} from './public-workshop.mjs';
import {paymentTestEmail,giftPaymentEmail} from './workshop-email.mjs';
import {redactStripeConnectionMessage} from './stripe-connection-diagnostic.mjs';

// One provider attempt, following the same JSON transport as the verified
// founder email test. A timeout or an unreadable response never starts a retry.
export async function sendPaymentTrialEmail(config,trial,fetchImpl){
 const secrets=[config.brevo,config.key,config.service,config.webhook];
 const diagnostic=(stage,code,httpStatus=null,message=null)=>({stage,code,httpStatus,message:redactStripeConnectionMessage(message,secrets)?.slice(0,300)||null});
 if(typeof config.brevo!=='string'||config.brevo.length<10||!/^[^\s@]+@naitea\.fr$/i.test(config.sender||''))return{state:'failed',diagnostic:diagnostic('CONFIG','MAIL_CONFIG_INVALID')};
 let body,headers;
 try{
  body=JSON.stringify({sender:{name:'Naïtea',email:config.sender},to:[{email:trial.recipient}],headers:{idempotencyKey:trial.mail_id},...(config.gift?giftPaymentEmail(trial,{event:config.event,origin:config.origin,documentLabel:config.purchaseDocument?.label}):paymentTestEmail(trial,{booking:config.booking,event:config.event,origin:config.origin,documentLabel:config.purchaseDocument?.label})),...((config.gift||config.booking)&&config.purchaseDocument?{attachment:[{name:config.purchaseDocument.name,content:config.purchaseDocument.content}]}:{})});
  headers=new Headers({'api-key':config.brevo,'Content-Type':'application/json',Accept:'application/json'});
 }catch(error){return{state:'failed',diagnostic:diagnostic('PREPARATION','MAIL_PREPARATION_FAILED',null,error?.message)};}
 let response;
 try{response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',headers,body,redirect:'manual',signal:AbortSignal.timeout(10000)});}
 catch(error){return{state:'uncertain',diagnostic:diagnostic('REQUEST',error?.name==='TimeoutError'||error?.name==='AbortError'?'MAIL_TIMEOUT':'MAIL_REQUEST_FAILED',null,error?.message)};}
 const status=response.status;
 try{
  if(status===201)return{state:'accepted',diagnostic:diagnostic('RESPONSE','MAIL_ACCEPTED',status)};
  let detail;
  try{detail=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,16384)));}catch{}
  if(status===400&&detail?.code==='duplicate_parameter')return{state:'accepted',diagnostic:diagnostic('RESPONSE','MAIL_ALREADY_REQUESTED',status)};
  const rejected=[400,401,402,403,404,422,429].includes(status);
  const code={401:'MAIL_KEY_REJECTED',402:'MAIL_CREDITS_REQUIRED',403:'MAIL_PERMISSION_REQUIRED',429:'MAIL_RATE_LIMITED'}[status]||(rejected?'MAIL_REJECTED':'MAIL_RESPONSE_UNCERTAIN');
  return{state:rejected?'failed':'uncertain',diagnostic:diagnostic('RESPONSE',code,status,typeof detail?.message==='string'?detail.message:null)};
 }finally{response.body?.cancel().catch(()=>{});}
}
