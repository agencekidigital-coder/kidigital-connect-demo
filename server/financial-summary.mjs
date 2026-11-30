import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';
import {declaredBalance,manualTargetFields} from './manual-balance.mjs';
import {manualReceiptsEnabled,MANUAL_METHODS,MANUAL_REASONS,validReceiptDate} from './manual-receipts.mjs';
import Period from '../assets/finance-period.js';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MONTH=/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/;
const STAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const LIMIT=500,DISPLAY=100,MAX_CENTS=1_000_000_000;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_CENTS;
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
function stamp(value){if(typeof value!=='string'||!STAMP.test(value)||!Number.isFinite(Date.parse(value)))throw Error('Invalid date');return new Date(value).toISOString();}
function title(value){if(typeof value!=='string'||!value.trim()||value.length>250||/[\u0000-\u001f\u007f-\u009f]/u.test(value))throw Error('Invalid title');return value.trim();}
function midnight(day){
 const utc=Date.parse(day+'T00:00:00Z');
 const offset=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Paris',timeZoneName:'shortOffset'}).formatToParts(new Date(utc)).find(p=>p.type==='timeZoneName')?.value;
 const match=/^GMT\+([12])$/.exec(offset||'');if(!match)throw Error('Invalid offset');
 return new Date(utc-Number(match[1])*3600000).toISOString();
}
export function monthBounds(month){
 if(typeof month!=='string'||!MONTH.test(month))throw Error('Invalid month');
 const next=new Date(month+'-01T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);
 const first=month+'-01',last=next.toISOString().slice(0,10);
 return {month,startDay:first,endDay:last,start:midnight(first),end:midnight(last)};
}
export function periodBounds(from,to){const p=Period.range(from,to),endDay=Period.shift(p.to,1);return {month:null,startDay:p.from,endDay,start:midnight(p.from),end:midnight(endDay),from:p.from,to:p.to,limit:2000};}
const inPeriod=(value,p)=>Date.parse(value)>=Date.parse(p.start)&&Date.parse(value)<Date.parse(p.end);
function unique(rows,key,limit=LIMIT){
 if(!Array.isArray(rows)||rows.length>limit)throw Error('Incomplete records');
 const seen=new Set();for(const row of rows){if(!object(row)||!UUID.test(row[key]||'')||seen.has(row[key]))throw Error('Invalid records');seen.add(row[key]);}return rows;
}
function payment(value,booking){
 if(!object(value)||value.state!=='paid'||value.currency!=='eur'||!cents(value.amount_cents)||value.amount_cents<50||value.amount_cents!==booking.amount_paid_cents||booking.payment_status!=='paid')throw Error('Unverified payment');
 return {amountCents:value.amount_cents,occurredAt:stamp(value.settled_at)};
}
function reservation(row,kind,owner){
 const workshop=kind==='workshop',offer=workshop?row.naitea_workshops:row;
 if(!object(offer)||offer.professional_id!==owner||!UUID.test(offer.id||'')||(workshop&&(row.workshop_id!==offer.id||!Number.isInteger(row.seats)||row.seats<1||row.seats>100)))throw Error('Invalid owner or offer');
 if(!cents(row.amount_paid_cents)||!cents(row.balance_due_cents))throw Error('Invalid balance');
 const related=workshop?row.naitea_workshop_test_payments:row.naitea_appointment_test_payments;
 const paid=row.payment_status==='paid'?payment(related,row):null;
 let total,estimated=false;
 if(paid){
  total=paid.amountCents+row.balance_due_cents;
  if(!workshop&&total!==row.price_cents)throw Error('Invalid quoted total');
 }else{
  if(row.payment_status!=='not_applicable'||row.amount_paid_cents!==0||related!=null)throw Error('Invalid unpaid reservation');
  if(!cents(offer.price_cents))throw Error('Invalid price');
  const current=offer.price_cents*(workshop?row.seats:1);
  total=workshop&&row.balance_due_cents>0?row.balance_due_cents:current;
  if(!workshop&&row.balance_due_cents!==0&&row.balance_due_cents!==total)throw Error('Invalid unpaid balance');
  estimated=workshop&&total>0&&row.balance_due_cents===0;
 }
 if(!cents(total)||row.balance_due_cents>total)throw Error('Invalid total');
 const family=row.naitea_families;
 if(family!=null&&(!object(family)||family.professional_id!==owner))throw Error('Invalid family owner');
 const familyName=(workshop?row.parent_name:[family?.first_name,family?.last_name].filter(Boolean).join(' '))||'';
 if(typeof familyName!=='string'||familyName.length>200)throw Error('Invalid family name');
 return {id:kind+':'+row.id,bookingId:row.id,kind,title:title(workshop?offer.title:row.service_title),familyName:familyName.trim().replace(/[\r\n\t]+/g,' '),startsAt:stamp(offer.starts_at),...declaredBalance(row.naitea_manual_payment_targets,{owner,kind,bookingId:row.id,totalCents:total,onlinePaidCents:paid?.amountCents||0,estimated})};
}
function receipt(row,kind,owner,period){
 const workshop=kind==='workshop',booking=workshop?row.naitea_bookings:row.naitea_appointments;
 const id=workshop?row.booking_id:row.appointment_id;
 if(!object(booking)||booking.id!==id)throw Error('Invalid booking');
 const item=reservation(booking,kind,owner),verified=payment(row,booking);
 if(!inPeriod(verified.occurredAt,period)||!['confirmed','cancelled'].includes(booking.status))throw Error('Invalid settlement');
 return {...item,...verified};
}
function manualEntry(row,owner,period){
 const target=row.naitea_manual_payment_targets;
 if(row.professional_id!==owner||row.created_by!==owner||row.is_test!==true||!object(target)||target.id!==row.target_id||target.professional_id!==owner||!['receipt','correction'].includes(row.entry_type)||!cents(row.amount_cents)||row.amount_cents<1||!MANUAL_METHODS.includes(row.method)||!validReceiptDate(row.received_on)||row.received_on<period.startDay||row.received_on>=period.endDay)throw Error('Invalid manual receipt');
 const kind=target.appointment_id?'appointment':'workshop',booking=kind==='workshop'?target.naitea_bookings:target.naitea_appointments;
 if(!object(booking)||booking.id!==(kind==='workshop'?target.workshop_booking_id:target.appointment_id)||!['confirmed','cancelled'].includes(booking.status))throw Error('Invalid receipt booking');
 const item=reservation({...booking,naitea_manual_payment_targets:target},kind,owner);
 if(row.entry_type==='correction'){
  if(!UUID.test(row.reverses_id||'')||!MANUAL_REASONS.includes(row.reason)||row.reversed_at!==null)throw Error('Invalid correction');
 }else if(row.reverses_id!==null||row.reason!==null)throw Error('Invalid receipt origin');
 return {...item,id:row.id,targetId:row.target_id,type:row.entry_type,amountCents:row.amount_cents,method:row.method,receivedOn:row.received_on,createdAt:stamp(row.created_at),reversedAt:row.reversed_at===null?null:stamp(row.reversed_at),correctsId:row.reverses_id,reason:row.reason};
}
export function summarizeFinancialRecords({owner,period,workshops,appointments,workshopPayments,appointmentPayments,imports,manualEntries=[],manualEnabled=false}){
 if(!UUID.test(owner||''))throw Error('Invalid owner');
 const bookings=[];
 for(const [rows,kind] of [[workshops,'workshop'],[appointments,'appointment']])for(const row of unique(rows,'id',period.limit||LIMIT)){
  if(row.status!=='confirmed')throw Error('Unconfirmed booking');
  const item=reservation(row,kind,owner);if(!inPeriod(item.startsAt,period))throw Error('Invalid booking period');bookings.push(item);
 }
 const receipts=[];
 for(const [rows,kind,key] of [[workshopPayments,'workshop','booking_id'],[appointmentPayments,'appointment','appointment_id']])for(const row of unique(rows,key,period.limit||LIMIT))receipts.push(receipt(row,kind,owner,period));
 let importedCents=0,undatedImportedCents=0;
 for(const row of unique(imports,'family_id',period.limit||LIMIT)){
  if(row.professional_id!==owner||!cents(row.amount_cents))throw Error('Invalid import');
  if(row.activity_date===null)undatedImportedCents+=row.amount_cents;
  else if(typeof row.activity_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.activity_date)&&row.activity_date>=period.startDay&&row.activity_date<period.endDay)importedCents+=row.amount_cents;
  else throw Error('Invalid import period');
 }
 const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
 const manualHistory=unique(manualEntries,'id',period.limit||LIMIT).map(row=>manualEntry(row,owner,period));
 const originals=new Map(manualHistory.filter(row=>row.type==='receipt').map(row=>[row.id,row])),corrections=new Map();
 for(const row of manualHistory.filter(row=>row.type==='correction')){
  const original=originals.get(row.correctsId);
  if(!original||corrections.has(row.correctsId)||original.targetId!==row.targetId||original.amountCents!==row.amountCents||original.method!==row.method||original.receivedOn!==row.receivedOn||original.reversedAt!==row.createdAt)throw Error('Incomplete correction history');
  corrections.set(row.correctsId,row);
 }
 if([...originals.values()].some(row=>row.reversedAt!==null&&!corrections.has(row.id)))throw Error('Incomplete correction');
 const activeManual=manualHistory.filter(row=>row.type==='receipt'&&row.reversedAt===null);
 manualHistory.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.id.localeCompare(b.id));
 const balances=bookings.filter(row=>row.balanceDueCents>0).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)||a.id.localeCompare(b.id));
 receipts.sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||a.id.localeCompare(b.id));
 return {ownerId:owner,mode:'test',month:period.month,...(period.from?{period:{from:period.from,to:period.to}}:{}),manualReceiptsAvailable:true,manualReceiptsEnabled:manualEnabled,summary:{
  collectedCents:sum(receipts,'amountCents')+sum(activeManual,'amountCents'),
  receivedCents:sum(receipts,'amountCents'),depositsReceivedCents:sum(receipts.filter(row=>row.onlinePaidCents<row.totalCents),'amountCents'),paymentCount:receipts.length,
  bookedCents:sum(bookings,'totalCents'),confirmedCount:bookings.length,paidForBookingsCents:sum(bookings,'paidCents'),balanceDueCents:sum(balances,'balanceDueCents'),
  depositBalanceCents:sum(balances.filter(row=>row.onlinePaidCents>0),'balanceDueCents'),onsiteDueCents:sum(balances.filter(row=>row.onlinePaidCents===0),'balanceDueCents'),balanceCount:balances.length,
  estimatedCount:bookings.filter(row=>row.estimated).length,importedCents,undatedImportedCents,
  manualReceivedCents:sum(activeManual,'amountCents'),manualReceiptCount:activeManual.length,manualEntryCount:manualHistory.length
 },payments:receipts.slice(0,DISPLAY),balances:balances.slice(0,DISPLAY),manualEntries:manualHistory.slice(0,DISPLAY),paymentsHasMore:receipts.length>DISPLAY,balancesHasMore:balances.length>DISPLAY,manualEntriesHasMore:manualHistory.length>DISPLAY};
}

export function createFinancialSummaryHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  if(request.method!=='GET')return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'GET'});
  const c=bookingConfig(env),url=new URL(request.url);
  if(!c||!checkoutEnabled(env)||url.origin!==c.origin)return reply(423,{error:'FINANCIAL_SUMMARY_DISABLED'});
  let period;try{const q=url.searchParams;if(q.has('month')){if([...q.keys()].some(k=>k!=='month')||q.getAll('month').length!==1)throw Error('Invalid');period=monthBounds(q.get('month'));}else{if([...q.keys()].some(k=>!['from','to'].includes(k))||q.getAll('from').length!==1||q.getAll('to').length!==1)throw Error('Invalid');period=periodBounds(q.get('from'),q.get('to'));}}catch{return reply(400,{error:'INVALID_PERIOD'});}
  if((request.headers.get('origin')&&request.headers.get('origin')!==c.origin)||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'ORIGIN_FORBIDDEN'});
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');
  if(!token||token[1].length>8192)return reply(401,{error:'AUTH_REQUIRED'});
  try{
   const response=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',headers:{apikey:c.publishableKey,Authorization:'Bearer '+token[1],Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!response.ok){response.body?.cancel().catch(()=>{});return reply([401,403].includes(response.status)?401:503,{error:[401,403].includes(response.status)?'AUTH_REQUIRED':'FINANCIAL_SUMMARY_UNAVAILABLE'});}
   const user=await readJSON(response,65536);if(!object(user)||!UUID.test(user.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
   const owner=user.id,ownerFilter='eq.'+owner,range=field=>'('+field+'.gte.'+period.start+','+field+'.lt.'+period.end+')';
   const read=async(table,params)=>{
    if(period.limit){
     const rows=[];let total=null;
     do{const target=new URL('/rest/v1/'+table,c.url);for(const [key,value]of Object.entries({...params,limit:'500',offset:String(rows.length)}))target.searchParams.set(key,value);
      const res=await fetchImpl(target.href,{method:'GET',headers:{apikey:c.service,Accept:'application/json',Prefer:'count=exact'},redirect:'manual',signal:AbortSignal.timeout(10000)});
      const count=/^(?:\*|\d+-\d+)\/(\d+)$/.exec(res.headers.get('content-range')||''),page=await readJSON(res,2097152);
      if(!count||!Array.isArray(page)||!res.ok)throw Error('Incomplete records');const n=Number(count[1]);
      if(n>period.limit)throw Error('FINANCIAL_PERIOD_TOO_LARGE');
      if(total!==null&&n!==total||page.length!==Math.min(500,n-rows.length))throw Error('Changed records');
      total=n;rows.push(...page);
     }while(rows.length<total);
     return rows;
    }
    const target=new URL('/rest/v1/'+table,c.url);for(const [key,value] of Object.entries({...params,limit:String(LIMIT+1)}))target.searchParams.set(key,value);
    const res=await fetchImpl(target.href,{method:'GET',headers:{apikey:c.service,Accept:'application/json',Prefer:'count=exact'},redirect:'manual',signal:AbortSignal.timeout(10000)});
    const count=/^(?:\*|\d+-\d+)\/(\d+)$/.exec(res.headers.get('content-range')||'');
    const rows=await readJSON(res,2097152);
    // A capped API response must never become an understated financial total.
    if(!count||!Array.isArray(rows)||rows.length>LIMIT||Number(count[1])!==rows.length)throw Error('Incomplete records');
    return rows;
   };
   const manualEnabled=manualReceiptsEnabled(env),paymentFields='state,amount_cents,currency,settled_at';
   const baseBooking='id,workshop_id,seats,status,payment_status,amount_paid_cents,balance_due_cents,naitea_workshops!inner(id,professional_id,title,starts_at,price_cents),naitea_workshop_test_payments('+paymentFields+'),parent_name';
   const baseAppointment='id,professional_id,service_title,starts_at,price_cents,status,payment_status,amount_paid_cents,balance_due_cents,naitea_appointment_test_payments('+paymentFields+'),naitea_families(professional_id,first_name,last_name)';
   const extra=',naitea_manual_payment_targets('+manualTargetFields+')';
   const bookingFields=baseBooking+extra,appointmentFields=baseAppointment+extra;
   const [workshops,appointments,workshopPayments,appointmentPayments,imports,manualEntries]=await Promise.all([
    read('naitea_bookings',{select:bookingFields,status:'eq.confirmed','naitea_workshops.professional_id':ownerFilter,'naitea_workshops.and':range('starts_at'),order:'id.asc'}),
    read('naitea_appointments',{select:appointmentFields,professional_id:ownerFilter,status:'eq.confirmed',and:range('starts_at'),order:'id.asc'}),
    read('naitea_workshop_test_payments',{select:'booking_id,'+paymentFields+',naitea_bookings!inner('+bookingFields+')',state:'eq.paid',and:range('settled_at'),'naitea_bookings.naitea_workshops.professional_id':ownerFilter,order:'booking_id.asc'}),
    read('naitea_appointment_test_payments',{select:'appointment_id,'+paymentFields+',naitea_appointments!inner('+appointmentFields+')',state:'eq.paid',and:range('settled_at'),'naitea_appointments.professional_id':ownerFilter,order:'appointment_id.asc'}),
    read('naitea_family_import_history',{select:'family_id,professional_id,amount_cents,activity_date',professional_id:ownerFilter,or:'(and(activity_date.gte.'+period.startDay+',activity_date.lt.'+period.endDay+'),activity_date.is.null)',order:'family_id.asc'}),
    read('naitea_manual_receipts',{select:'id,target_id,professional_id,entry_type,amount_cents,method,received_on,created_by,created_at,reversed_at,reverses_id,reason,is_test,naitea_manual_payment_targets!inner('+manualTargetFields+',naitea_bookings('+baseBooking+'),naitea_appointments('+baseAppointment+'))',professional_id:ownerFilter,'naitea_manual_payment_targets.professional_id':ownerFilter,and:'(received_on.gte.'+period.startDay+',received_on.lt.'+period.endDay+')',order:'received_on.desc,created_at.desc,id.asc'})
   ]);
   return reply(200,summarizeFinancialRecords({owner,period,workshops,appointments,workshopPayments,appointmentPayments,imports,manualEntries,manualEnabled}));
  }catch(error){return error.message==='FINANCIAL_PERIOD_TOO_LARGE'?reply(409,{error:'FINANCIAL_PERIOD_TOO_LARGE'}):reply(503,{error:'FINANCIAL_SUMMARY_UNAVAILABLE'});}
 };
}
