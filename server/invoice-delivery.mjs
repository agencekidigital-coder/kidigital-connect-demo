import {Buffer} from 'node:buffer';
import {bytes} from './public-workshop.mjs';
import {invoiceRow,invoicePdf,UUID} from './test-invoice-model.mjs';
import {PDF_RENDER_VERSION,decodeArchive,digest} from './invoice-archive.mjs';
import {invoiceEmail} from './workshop-email.mjs';
const PROJECT='https://eedbpqawsrkopoonqpbx.supabase.co',EMAIL='contact@naitea.fr';
export function invoiceDeliveryConfig(env={}){
 if(env.NAITEA_BETA_SETUP_ONLY==='true')return null;
 if(env.NAITEA_INVOICE_AUTOMATION_ENABLED!=='true'||env.SUPABASE_URL!==PROJECT||env.NAITEA_BOOKING_TEST_EMAIL!==EMAIL||env.NAITEA_BOOKING_SENDER!==EMAIL||!/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(env.NAITEA_BOOKING_SUPABASE_SECRET||'')||typeof env.NAITEA_BOOKING_BREVO_KEY!=='string'||env.NAITEA_BOOKING_BREVO_KEY.length<10)return null;
 return {url:PROJECT,service:env.NAITEA_BOOKING_SUPABASE_SECRET,brevo:env.NAITEA_BOOKING_BREVO_KEY,email:EMAIL};
}
export async function runInvoiceDelivery(env,{fetchImpl=globalThis.fetch}={}){
 const c=invoiceDeliveryConfig(env),result={disabled:!c,accepted:0,failed:0,unknown:0,blocked:0,skipped:0,unrecorded:0};if(!c)return result;
 const rpc=async(name,args,max=65536)=>{const r=await fetchImpl(c.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:c.service,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args),redirect:'manual',signal:AbortSignal.timeout(15000)});if(!r.ok){r.body?.cancel().catch(()=>{});throw Error('INVOICE_DELIVERY_RPC');}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,max)));};
 // One invoice per tick bounds CPU, provider use and peak memory on the free beta.
 const job=await rpc('naitea_claim_invoice_delivery',{p_test_email:c.email});if(job===null)return result;if(job?.blocked===true){result.blocked++;return result;}
 if(!UUID.test(job?.id||'')||!UUID.test(job?.claimId||'')||!UUID.test(job?.ownerId||''))throw Error('INVALID_INVOICE_JOB');
 const key={p_job:job.id,p_claim:job.claimId};let d,attachment;
 try{
  d=invoiceRow(job.invoice,job.ownerId,true);if(d.snapshot.buyer.email!==c.email)throw Error('INVALID_INVOICE_RECIPIENT');
  const pdf=Buffer.from(invoicePdf(job.invoice,job.ownerId));
  const archived=await rpc('naitea_archive_invoice_delivery',{...key,p_pdf:pdf.toString('base64'),p_sha256:await digest(pdf),p_render_version:PDF_RENDER_VERSION},4300000);
  attachment=await decodeArchive(archived);
 }catch{result.blocked++;try{if(await rpc('naitea_block_invoice_delivery',key)!==true)result.unrecorded++;}catch{result.unrecorded++;}return result;}
 if(await rpc('naitea_begin_invoice_delivery',{...key,p_test_email:c.email})!==true){result.skipped++;return result;}
 let state='unknown',providerId=null;
 try{
  const r=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':c.brevo,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{name:'Naïtea',email:c.email},to:[{email:c.email,name:d.snapshot.buyer.name}],replyTo:{email:d.snapshot.seller.email,name:d.snapshot.seller.tradeName||d.snapshot.seller.name},...invoiceEmail(d),attachment:[{name:d.number+'.pdf',content:attachment.toString('base64')}] }),redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(r.ok){const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,8192)));if(typeof data.messageId==='string'&&data.messageId.length>0&&data.messageId.length<=200&&!/[\u0000-\u001f\u007f]/.test(data.messageId)){state='accepted';providerId=data.messageId;}}
  else{if([400,401,402,403,404,405,406,413,415,422,429].includes(r.status))state='failed';r.body?.cancel().catch(()=>{});}
 }catch{}
 result[state]++;
 try{if(await rpc('naitea_finish_invoice_delivery',{...key,p_state:state,p_provider_id:providerId})!==true)result.unrecorded++;}catch{result.unrecorded++;}
 return result;
}
