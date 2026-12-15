import {Buffer} from 'node:buffer';
import Legal from '../assets/billing-legal.js';
import Billing from '../assets/billing-demo.js';
import '../assets/billing-fonts.js';
import {UUID,EMAIL,validBillingProfile,missingBillingFields,validBuyerAddress} from './test-invoice-model.mjs';
import {liveRPC,liveToken,liveCheckoutConfig} from './live-checkout.mjs';
import {giftPaymentEmail} from './workshop-email.mjs';

const check=ok=>{if(!ok)throw Error('Invalid issued document')};
const digest=async bytes=>Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
const number=/^(?!TEST)[A-Z0-9][A-Z0-9-]{0,19}-(?:\d{4}-)?\d{6}$/;
const date=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(n/100);
function model(row,{owner,id,event},recipient){
 const b=row?.billing,credit=event==='cancelled',gift=row?.kind==='gift';
 check(row?.professional_id===owner&&row.id===id&&row.event===event&&row.state==='paid'&&
  ['appointment','workshop','gift'].includes(row.kind)&&number.test(row.number)&&
  (credit?row.cancelled&&number.test(row.original)&&row.refunded_cents===row.amount_cents:row.original===null)&&
  Number.isFinite(Date.parse(row.issued))&&Number.isFinite(Date.parse(row.paid_at))&&
  EMAIL.test(row.recipient)&&(!recipient||recipient===row.recipient)&&
  [row.total_cents,row.amount_cents,row.gift_cents].every(v=>Number.isSafeInteger(v)&&v>=0)&&
  row.total_cents>=row.amount_cents+row.gift_cents&&row.amount_cents+row.gift_cents>0&&
  validBillingProfile(b?.seller)&&!missingBillingFields(b.seller).length&&validBuyerAddress(b.buyerAddress)&&b.buyerName&&
  (!gift||b.giftTaxMode==='multiple'||b.giftTaxMode==='single'&&b.giftTaxKnown===true));
 const totalCents=row.amount_cents+row.gift_cents,remaining=row.total_cents-totalCents;
 const seller={...b.seller,vatRate:b.seller.vatRate/100,giftTaxMode:b.giftTaxMode,giftTaxKnown:b.giftTaxKnown};
 const buyer={...b.buyerAddress,name:b.buyerName,email:row.recipient};
 const tax=Legal.tax(totalCents,seller,gift?'gift':'service',{singlePurpose:b.redeemedSingle===true,amountCents:row.gift_cents});
 check(tax.ready);
 const serviceDate=date.format(new Date(gift?row.paid_at:row.starts_at));
 const nature=gift?(tax.mode==='multiple'?'Émission d’un bon à usages multiples':'Émission d’un bon à usage unique'):'Prestation de services';
 const lines=[];
 if(row.amount_cents)lines.push((credit?'Montant remboursé par carte':'Montant réglé par carte')+' · '+money(row.amount_cents));
 if(row.gift_cents)lines.push((credit?'Bon cadeau recrédité':'Bon cadeau utilisé')+' · '+money(row.gift_cents));
 if(!credit&&remaining)lines.push('Solde à régler sur place · '+money(remaining));
 const title=gift?'Bon cadeau':row.kind==='workshop'?row.title+' ('+row.seats+' place'+(row.seats>1?'s':'')+')':row.title;
 return {number:row.number,issuedAt:row.issued,type:credit?'credit':gift?'gift':'invoice',kind:row.kind,title,
  totalCents,paidCents:row.amount_cents,giftCents:row.gift_cents,reservationBalanceCents:remaining,
  originalId:row.original||'',seller,buyer,lines,legal:{seller,buyer,tax,missing:[],serviceDate,paidAt:row.paid_at,
   reference:id,recipient:row.details?.recipient,giftExpiresAt:row.validUntil,coveredService:row.title,
   nature,paymentTerms:lines.slice(0,lines.length-(remaining&&!credit?1:0)).join('. ')+'.',live:true}};
}

// Only the service can read a document. The database allocates its number during
// settlement and atomically archives the first render, even across concurrent downloads.
export async function liveAttachment(config,fetchImpl,owner,id,event,recipient){
 check(UUID.test(owner)&&UUID.test(id)&&['confirmed','cancelled'].includes(event));
 const db=liveRPC(config,fetchImpl,1700000),args={owner,id,event};
 let row=await db('document',args);
 if(!row)return null;
 const doc=model(row,args,recipient);
 if(!row.pdf){
  const pdf=Buffer.from(Billing.pdfBytes(doc,undefined,true)).toString('base64');
  row=await db('document',{...args,pdf});
  check(model(row,args,recipient).number===doc.number);
 }
 check(typeof row.pdf==='string'&&row.pdf.length<1500000&&/^JVBERi0[A-Za-z0-9+/=]+$/.test(row.pdf));
 const bytes=Buffer.from(row.pdf,'base64');
 check(bytes.length>=100&&await digest(bytes)===row.sha256);
 return {file:{name:row.number+'.pdf',content:row.pdf},label:Legal.documentTitle(doc),lines:doc.lines};
}

export async function scheduledLiveGifts(env,fetchImpl=globalThis.fetch){
 const c=liveCheckoutConfig(env);
 if(!c)return;
 const db=liveRPC(c,fetchImpl),o=await db('mail');
 if(!o)return;
 check(UUID.test(o.mail_id)&&o.kind==='gift'&&EMAIL.test(o.recipient));
 let state='failed';
 try{
  const refund=o.event==='cancelled';
  check(refund?o.cancelled:!o.cancelled&&!o.refundRequested&&!o.review_required&&!o.refund_pending&&/^NTA-[A-F0-9]{32}$/.test(o.code));
  const token=await liveToken(c,'gift',o.offer_id,o.request_id);
  check(await digest(new TextEncoder().encode(token))===o.return_hash);
  const a=await liveAttachment(c,fetchImpl,o.professional_id,o.id,o.event,o.recipient);
  const msg=giftPaymentEmail({...o,tracking_url:'/bon-cadeau.html?suivi='+token+'#modele='+o.offer_id,
   recipient_name:o.details.recipient,sender_name:o.details.sender,message:o.details.message,gift_expires_at:o.validUntil},
   {origin:c.origin,live:true,event:refund?'refunded':'confirmed',documentLabel:a.label});
  const body=JSON.stringify({...msg,sender:{name:'Naïtea',email:c.sender},to:[{email:o.recipient}],
   headers:{idempotencyKey:o.mail_id},attachment:[a.file]});
  state='uncertain';
  const r=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
   headers:{'api-key':c.brevo,'Content-Type':'application/json',Accept:'application/json'},body});
  if(r.ok)state='accepted';
  else if([400,401,403,422].includes(r.status))state='failed';
  r.body?.cancel().catch(()=>{});
 }finally{await db('sent',{mail:o.mail_id,state});}
 return state;
}
