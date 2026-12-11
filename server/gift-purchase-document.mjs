import Legal from '../assets/billing-legal.js';
import Billing from '../assets/billing-demo.js';
import '../assets/billing-fonts.js';
import {UUID,EMAIL,validBillingProfile,missingBillingFields,validBuyerAddress} from './test-invoice-model.mjs';

const text=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f]/u.test(v);
export function giftPurchaseDocument(row,owner,purchase,event){
 const s=row?.snapshot;
 if(!UUID.test(row?.id||'')||row.professional_id!==owner||row.purchase_id!==purchase||row.event!==event||!['confirmed','refunded'].includes(event)||!/^TEST-\d{4}-\d{6}$/.test(row.number||'')||!Number.isFinite(Date.parse(row.created_at))||!s||!validBillingProfile(s.seller)||missingBillingFields(s.seller).length||!UUID.test(s.sellerVersion||'')||!['single','multiple'].includes(s.mode)||typeof s.known!=='boolean'||s.mode==='single'&&!s.known||!validBuyerAddress(s.buyerAddress)||!text(s.buyerName,100)||!EMAIL.test(s.buyerEmail||'')||!text(s.recipient,100)||!text(s.title,250)||!Number.isSafeInteger(s.amountCents)||s.amountCents<500||s.amountCents>100000||!Number.isFinite(Date.parse(s.paidAt))||!Number.isFinite(Date.parse(s.giftExpiresAt))||!/^TEST-[A-F0-9]{32}$/.test(s.code||'')||event==='refunded'&&!/^TEST-\d{4}-\d{6}$/.test(row.original_number||'')||event==='confirmed'&&row.original_number!==null)throw Error('Invalid gift document');
 const seller={...s.seller,vatRate:s.seller.vatRate/100,giftTaxMode:s.mode,giftTaxKnown:s.known},buyer={...s.buyerAddress,name:s.buyerName,email:s.buyerEmail},tax=Legal.tax(s.amountCents,seller,'gift');
 if(!tax.ready)throw Error('Gift tax treatment incomplete');
 const date=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s.paidAt));
 return{id:row.id,number:row.number,issuedAt:row.created_at,type:event==='refunded'?'credit':'gift',kind:'gift',title:'Bon cadeau — '+s.title,totalCents:s.amountCents,paidCents:s.amountCents,giftCents:0,seller,buyer,originalId:row.original_number||'',giftTest:true,
  legal:{seller,buyer,tax,missing:[],serviceDate:date,paidAt:s.paidAt,dueDate:date,reference:purchase,recipient:s.recipient,giftExpiresAt:s.giftExpiresAt,coveredService:s.title,nature:tax.mode==='multiple'?'Émission d’un bon à usages multiples':'Émission d’un bon à usage unique',paymentTerms:'Paiement Stripe de test vérifié.',paid:true,remainingCents:0,live:false}};
}
const digest=async bytes=>Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
export async function giftPurchaseAttachment(db,purchase,event){
 const args={p_id:purchase.id,p_event:event};let row=await db('naitea_gift_checkout_document',args);
 if(row===null){if(purchase.billing_snapshot)throw Error('Missing purchase document');return null;}
 const doc=giftPurchaseDocument(row,purchase.professional_id,purchase.id,event);
 if(!row.pdf){const pdf=Billing.pdfBytes(doc),sha=await digest(pdf);row=await db('naitea_gift_checkout_document',{...args,p_pdf:Buffer.from(pdf).toString('base64'),p_sha:sha});giftPurchaseDocument(row,purchase.professional_id,purchase.id,event);}
 if(typeof row.pdf!=='string'||row.pdf.length>1500000||!/^JVBERi0[A-Za-z0-9+/=\r\n]+$/.test(row.pdf)||!(/^[a-f0-9]{64}$/).test(row.sha256||''))throw Error('Invalid archived PDF');
 const bytes=Buffer.from(row.pdf,'base64');if(bytes.length<100||await digest(bytes)!==row.sha256)throw Error('PDF checksum mismatch');
 return{name:row.number+'.pdf',content:row.pdf,label:Legal.documentTitle(doc)};
}
