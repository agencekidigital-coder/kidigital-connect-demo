import {liveAttachment} from './live-payment-documents.mjs';
import {bookingConfig} from './booking-config.mjs';
import {familyRPC,UUID,validFamilyPolicy} from './family-booking-tools.mjs';
import {esc} from './public-workshop.mjs';
import {bytes} from './public-workshop.mjs';
import {workshopEmail,appointmentEmail} from './workshop-email.mjs';
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export async function dispatchFamilyMail({config,fetchImpl=globalThis.fetch,owner=null,kind=null,entity=null,limit=1}){
 const result={accepted:0,uncertain:0,failed:0};if(config?.mode!=='family')return result;
 const rpc=familyRPC(config,fetchImpl);
 for(let n=0;n<Math.min(5,limit);n++){
  let job;try{job=await rpc('naitea_claim_family_mail',{p_owner:owner,p_kind:kind,p_entity:entity});}catch{break;}
  if(job===null)break;
  if(!job||!UUID.test(job.id||'')||!UUID.test(job.claim||'')||!UUID.test(job.professional_id||'')||owner!==null&&owner!==job.professional_id||!['appointment','workshop'].includes(job.entity_kind)||!['confirmed','cancelled','video_ready'].includes(job.event_kind)||job.event_kind==='video_ready'&&job.entity_kind!=='appointment'||typeof job.email!=='string'||job.email.length>254||!EMAIL.test(job.email)||typeof job.first_name!=='string'||job.first_name.length>120||!job.model||typeof job.model!=='object'||Array.isArray(job.model))break;
  let state='uncertain';
  try{
   const m=job.entity_kind==='appointment'?appointmentEmail(job.model,job.first_name,{cancelled:job.event_kind==='cancelled',videoReady:job.event_kind==='video_ready',reason:job.model.reason||''}):workshopEmail(job.event_kind==='cancelled'?'cancel_booking':'confirmed',job.model.workshop,job.first_name,job.model.seats,job.model.reason||'');
   const policy=job.model.policy;
   if(validFamilyPolicy(policy)){
    const notice=new URL(policy.notice_path,config.origin).href;
    const text='Votre professionnelle : '+policy.controller_name+' · '+policy.contact_email+'\nAnnulation et report : '+policy.cancellation+(policy.cancellation_url?'\n'+policy.cancellation_url:'')+'\nVos données et vos droits : '+notice;
    const footer='<p style="padding:16px;color:#590425;font:14px/22px Arial,sans-serif">'+esc(text).replace(/\n/g,'<br>')+'</p>';
    m.htmlContent=m.htmlContent.replace('</body>',footer+'</body>');m.textContent+='\n\n'+text;
   }
   if(job.model.live_order&&job.event_kind!=='video_ready'){
    const a=await liveAttachment(config,fetchImpl,job.professional_id,job.model.live_order,job.event_kind,job.email);
    if(!a)throw Error('Missing document');
    m.attachment=[a.file];
    if(job.event_kind==='cancelled')m.subject=a.lines.some(line=>line.includes('remboursé'))?'Naïtea — remboursement de votre réservation':'Naïtea — annulation et recrédit de votre bon cadeau';
    const note=[...a.lines,a.label+' en pièce jointe'].join('\n');
    m.htmlContent=m.htmlContent.replace('</body>','<p style="padding:16px;color:#590425;font:16px/24px Arial,sans-serif">'+esc(note).replace(/\n/g,'<br>')+'</p></body>');
    m.textContent+='\n\n'+note;
   }
   const response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'api-key':config.brevo,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{name:'Naïtea',email:config.sender},to:[{email:job.email}],...(typeof job.reply_to==='string'&&job.reply_to.length<=254&&EMAIL.test(job.reply_to)?{replyTo:{email:job.reply_to}}:{}),headers:{idempotencyKey:job.id},...m})});
   if(response.ok){state='accepted';response.body?.cancel().catch(()=>{});}
   else{let detail=null;try{detail=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,16384)));}catch{}if(response.status===400&&detail?.code==='duplicate_parameter')state='accepted';else if([400,401,403,404,422].includes(response.status))state='failed';}
  }catch{}
  result[state]++;
  try{await rpc('naitea_record_family_mail',{p_id:job.id,p_claim:job.claim,p_state:state});}catch{/* The same provider idempotency key is retained for a bounded retry. */}
 }
 return result;
}
export async function scheduledFamilyMail(env,{fetchImpl=globalThis.fetch}={}){
 const c=bookingConfig(env);if(c?.mode!=='family')return {disabled:true};
 const result=await dispatchFamilyMail({config:c,fetchImpl,limit:3});
 try{await familyRPC(c,fetchImpl)('naitea_cleanup_family_mail',{});}catch{}
 return result;
}
