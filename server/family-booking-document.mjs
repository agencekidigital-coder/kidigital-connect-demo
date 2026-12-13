import {Buffer} from 'node:buffer';
import Billing from '../assets/billing-demo.js';
import {invoiceRow,invoiceDocument,DOCUMENT_LABELS} from './test-invoice-model.mjs';
import {decodeArchive,digest} from './invoice-archive.mjs';

export function familyBookingDocument(row,checkout,event){
 const d=invoiceRow(row,checkout.professional_id,true),source=d.snapshot.source;
 if(!['confirmed','cancelled'].includes(event)||d.sourceId!==checkout.id||d.sourceKind!==checkout.kind||source.bookingId!==checkout.id||source.kind!==checkout.kind||d.amountCents!==checkout.amount_cents||source.serviceTotalCents!==checkout.total_cents||source.previousPaidCents!==(checkout.gift_cents||0)||d.snapshot.buyer.email!==checkout.recipient||(event==='cancelled')!==(d.type==='credit'))throw Error('Invalid booking document');
 return d;
}
export async function familyBookingAttachment(db,checkout,event){
 const args={p_id:checkout.id,p_event:event};let row=await db('naitea_family_checkout_document',args);
 if(row===null){if(checkout.billing_snapshot&&checkout.amount_cents>0&&!checkout.review_required)throw Error('Missing booking document');return null;}
 const d=familyBookingDocument(row.invoice,checkout,event);
 if(!row.archive){const pdf=Buffer.from(Billing.pdfBytes({...invoiceDocument(row.invoice,checkout.professional_id),bookingTest:true,reservationBalanceCents:checkout.total_cents-checkout.amount_cents-(checkout.gift_cents||0)}));row=await db('naitea_family_checkout_document',{...args,p_pdf:pdf.toString('base64'),p_sha:await digest(pdf)});familyBookingDocument(row.invoice,checkout,event);}
 const pdf=await decodeArchive(row.archive);
 return{name:d.number+'.pdf',content:pdf.toString('base64'),label:DOCUMENT_LABELS[d.type]};
}
