import Legal from '../assets/billing-legal.js';
import Billing from '../assets/billing-demo.js';
import '../assets/billing-fonts.js';

export const BILLING_FIELDS={name:150,tradeName:150,entity:20,legalForm:50,capital:40,street:200,postalCode:5,city:150,country:150,email:180,phone:30,siren:9,siret:14,register:150,taxRegime:20,vatId:13,vatRate:0,exemption:300,vatOnDebits:0,discount:200,extra:600};
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export const DOCUMENT_LABELS={invoice:'Facture de test',deposit:'Facture d’acompte de test',complement:'Facture du complément de test',credit:'Avoir de test'};
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=1_000_000_000;
const string=(v,max)=>typeof v==='string'&&v===v.trim()&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f]/u.test(v);
export function emptyBillingProfile(){return Object.fromEntries(Object.keys(BILLING_FIELDS).map(k=>[k,k==='country'?'France':k==='entity'||k==='taxRegime'?'unset':k==='vatRate'?2000:k==='vatOnDebits'?false:k==='discount'?'Aucun escompte pour paiement anticipé.':'']));}
export function validBillingProfile(p){
 if(!object(p)||Object.keys(p).length!==Object.keys(BILLING_FIELDS).length||Object.keys(p).some(k=>!Object.hasOwn(BILLING_FIELDS,k))||new TextEncoder().encode(JSON.stringify(p)).length>8000)return false;
 for(const [k,max] of Object.entries(BILLING_FIELDS)){
  if(k==='vatRate'){if(![0,210,550,1000,2000].includes(p[k]))return false;}
  else if(k==='vatOnDebits'){if(typeof p[k]!=='boolean')return false;}
  else if(!string(p[k],max))return false;
 }
 return p.country==='France'&&['unset','ei','company','association'].includes(p.entity)&&['unset','franchise','taxed','exempt'].includes(p.taxRegime)&&(!p.email||EMAIL.test(p.email))&&(!p.siren||Legal.validIdentifier(p.siren,9))&&(!p.siret||Legal.validIdentifier(p.siret,14)&&p.siret.startsWith(p.siren))&&(!p.postalCode||/^\d{5}$/.test(p.postalCode));
}
export function missingBillingFields(p){
 if(!validBillingProfile(p))throw Error('Invalid billing profile');
 const missing=[];for(const [k,label] of Object.entries({name:'Identité légale',street:'Adresse professionnelle',postalCode:'Code postal',city:'Ville',email:'Email professionnel',siren:'SIREN'}))if(!p[k])missing.push(label);
 if(p.entity==='unset')missing.push('Statut juridique');
 if(p.entity==='company'&&(!p.legalForm||!p.capital||!p.register))missing.push('Forme juridique, capital et immatriculation');
 if(p.taxRegime==='unset')missing.push('Régime de TVA');
 if(p.taxRegime==='taxed'&&(!/^FR[A-HJ-NP-Z0-9]{2}\d{9}$/.test(p.vatId)||!p.vatId.endsWith(p.siren)))missing.push('Numéro de TVA cohérent avec le SIREN');
 if(p.taxRegime==='exempt'&&!p.exemption)missing.push('Référence légale de l’exonération');
 return missing;
}
export function validBuyerAddress(b){
 return object(b)&&Object.keys(b).length===5&&['street','postalCode','city','country'].every(k=>string(b[k],200))&&typeof b.addressOpposed==='boolean'&&b.country==='France'&&(b.addressOpposed?!b.street&&!b.postalCode&&!b.city:!!b.street&&/^\d{5}$/.test(b.postalCode)&&!!b.city);
}
export function invoiceRow(row,owner,detail=false){
 if(!object(row)||!UUID.test(row.id||'')||row.professional_id!==owner||row.created_by!==owner||row.is_test!==true||!Object.hasOwn(DOCUMENT_LABELS,row.document_type)||!['appointment','workshop','manual'].includes(row.source_kind)||!UUID.test(row.source_id||'')||!Number.isInteger(row.year)||!Number.isInteger(row.sequence)||row.number!=='TEST-'+row.year+'-'+String(row.sequence).padStart(6,'0')||!cents(row.amount_cents)||row.amount_cents<1||!cents(row.net_cents)||!cents(row.vat_cents)||row.amount_cents!==row.net_cents+row.vat_cents||typeof row.created_at!=='string'||!Number.isFinite(Date.parse(row.created_at)))throw Error('Invalid invoice');
 if((row.document_type==='credit')!==UUID.test(row.original_id||''))throw Error('Invalid original');
 const {snapshot:s}=row;
 if(!object(s)||Object.keys(s).some(k=>!['seller','buyer','source','sellerVersion',...(row.document_type==='credit'?['originalNumber','correctionReason']:[])].includes(k))||!object(s.buyer)||Object.keys(s.buyer).some(k=>!['name','email','street','postalCode','city','country','addressOpposed'].includes(k))||!object(s.source)||Object.keys(s.source).some(k=>!['kind','bookingId','title','startsAt','serviceTotalCents','amountCents','previousPaidCents','receivedOn','method'].includes(k)))throw Error('Unexpected invoice data');
 if(!object(s)||!validBillingProfile(s.seller)||missingBillingFields(s.seller).length||!object(s.buyer)||!validBuyerAddress(Object.fromEntries(['street','postalCode','city','country','addressOpposed'].map(k=>[k,s.buyer[k]])))||!string(s.buyer.name,200)||!s.buyer.name||!EMAIL.test(s.buyer.email||'')||!object(s.source)||!string(s.source.title,250)||!s.source.title||!['workshop','appointment'].includes(s.source.kind)||!UUID.test(s.source.bookingId||'')||!Number.isFinite(Date.parse(s.source.startsAt))||!/^\d{4}-\d{2}-\d{2}$/.test(s.source.receivedOn||'')||s.source.amountCents!==row.amount_cents||!cents(s.source.serviceTotalCents)||!cents(s.source.previousPaidCents)||s.source.serviceTotalCents<s.source.previousPaidCents+s.source.amountCents||!['stripe_test','cash','bank_transfer','cheque','card_terminal'].includes(s.source.method)||!UUID.test(s.sellerVersion||''))throw Error('Invalid invoice snapshot');
 if(row.document_type==='credit'&&(!/^TEST-\d{4}-\d{6}$/.test(s.originalNumber||'')||!['amount_error','date_error','method_error','duplicate','not_received','stripe_refund'].includes(s.correctionReason)))throw Error('Invalid credit');
 const tax=Legal.tax(row.amount_cents,{...s.seller,vatRate:s.seller.vatRate/100},'service');
 if(tax.netCents!==row.net_cents||tax.vatCents!==row.vat_cents)throw Error('Invalid tax snapshot');
 return {id:row.id,number:row.number,type:row.document_type,label:DOCUMENT_LABELS[row.document_type],sourceKind:row.source_kind,sourceId:row.source_id,amountCents:row.amount_cents,netCents:row.net_cents,vatCents:row.vat_cents,createdAt:row.created_at,originalId:row.original_id,title:s.source.title,familyName:s.buyer.name,...(detail?{snapshot:s}:{}),mode:'test'};
}
export function invoiceDocument(row,owner){
 const d=invoiceRow(row,owner,true),s=d.snapshot,seller={...s.seller,vatRate:s.seller.vatRate/100};
 const source=s.source,tax=Legal.tax(d.amountCents,seller,'service');
 return {id:d.id,number:d.number,issuedAt:d.createdAt,type:d.type==='credit'?'credit':'invoice',kind:source.kind,title:source.title,totalCents:d.amountCents,paidCents:d.amountCents,giftCents:0,buyer:s.buyer,seller,originalId:s.originalNumber||'',connectedTest:true,invoiceLabel:d.type,serviceTotalCents:source.serviceTotalCents,previousPaidCents:source.previousPaidCents,legal:{seller,buyer:s.buyer,tax,missing:[],serviceDate:new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(source.startsAt)),paidAt:source.receivedOn,dueDate:source.receivedOn,reference:source.bookingId,nature:'Prestations de services aux particuliers',paymentTerms:source.method==='stripe_test'?'Paiement Stripe de test vérifié.':'Règlement de test déclaré par la professionnelle, sans vérification bancaire.',paid:true,remainingCents:0,live:false}};
}
export function invoicePdf(row,owner){return Billing.pdfBytes(invoiceDocument(row,owner));}
export const invoiceFields='id,professional_id,year,sequence,number,source_kind,source_id,document_type,original_id,amount_cents,net_cents,vat_cents,snapshot,created_by,created_at,is_test';
