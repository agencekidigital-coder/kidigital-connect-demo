import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';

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
const inPeriod=(value,p)=>Date.parse(value)>=Date.parse(p.start)&&Date.parse(value)<Date.parse(p.end);
function unique(rows,key){
 if(!Array.isArray(rows)||rows.length>LIMIT)throw Error('Incomplete records');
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
 return {id:kind+':'+row.id,bookingId:row.id,kind,title:title(workshop?offer.title:row.service_title),startsAt:stamp(offer.starts_at),totalCents:total,paidCents:paid?.amountCents||0,balanceDueCents:total-(paid?.amountCents||0),estimated};
}
function receipt(row,kind,owner,period){
 const workshop=kind==='workshop',booking=workshop?row.naitea_bookings:row.naitea_appointments;
 const id=workshop?row.booking_id:row.appointment_id;
 if(!object(booking)||booking.id!==id)throw Error('Invalid booking');
 const item=reservation(booking,kind,owner),verified=payment(row,booking);
 if(!inPeriod(verified.occurredAt,period)||!['confirmed','cancelled'].includes(booking.status))throw Error('Invalid settlement');
 return {...item,...verified};
}
export function summarizeFinancialRecords({owner,period,workshops,appointments,workshopPayments,appointmentPayments,imports}){
 if(!UUID.test(owner||''))throw Error('Invalid owner');
 const bookings=[];
 for(const [rows,kind] of [[workshops,'workshop'],[appointments,'appointment']])for(const row of unique(rows,'id')){
  if(row.status!=='confirmed')throw Error('Unconfirmed booking');
  const item=reservation(row,kind,owner);if(!inPeriod(item.startsAt,period))throw Error('Invalid booking period');bookings.push(item);
 }
 const receipts=[];
 for(const [rows,kind,key] of [[workshopPayments,'workshop','booking_id'],[appointmentPayments,'appointment','appointment_id']])for(const row of unique(rows,key))receipts.push(receipt(row,kind,owner,period));
 let importedCents=0,undatedImportedCents=0;
 for(const row of unique(imports,'family_id')){
  if(row.professional_id!==owner||!cents(row.amount_cents))throw Error('Invalid import');
  if(row.activity_date===null)undatedImportedCents+=row.amount_cents;
  else if(typeof row.activity_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.activity_date)&&row.activity_date>=period.startDay&&row.activity_date<period.endDay)importedCents+=row.amount_cents;
  else throw Error('Invalid import period');
 }
 const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
 const balances=bookings.filter(row=>row.balanceDueCents>0).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)||a.id.localeCompare(b.id));
 receipts.sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||a.id.localeCompare(b.id));
 return {ownerId:owner,mode:'test',month:period.month,summary:{
  receivedCents:sum(receipts,'amountCents'),depositsReceivedCents:sum(receipts.filter(row=>row.balanceDueCents>0),'amountCents'),paymentCount:receipts.length,
  bookedCents:sum(bookings,'totalCents'),confirmedCount:bookings.length,paidForBookingsCents:sum(bookings,'paidCents'),balanceDueCents:sum(balances,'balanceDueCents'),
  depositBalanceCents:sum(balances.filter(row=>row.paidCents>0),'balanceDueCents'),onsiteDueCents:sum(balances.filter(row=>row.paidCents===0),'balanceDueCents'),balanceCount:balances.length,
  estimatedCount:bookings.filter(row=>row.estimated).length,importedCents,undatedImportedCents
 },payments:receipts.slice(0,DISPLAY),balances:balances.slice(0,DISPLAY),paymentsHasMore:receipts.length>DISPLAY,balancesHasMore:balances.length>DISPLAY};
}

export function createFinancialSummaryHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  if(request.method!=='GET')return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'GET'});
  const c=bookingConfig(env),url=new URL(request.url);
  if(!c||!checkoutEnabled(env)||url.origin!==c.origin)return reply(423,{error:'FINANCIAL_SUMMARY_DISABLED'});
  if([...url.searchParams.keys()].some(k=>k!=='month')||url.searchParams.getAll('month').length!==1)return reply(400,{error:'INVALID_PERIOD'});
  let period;try{period=monthBounds(url.searchParams.get('month'));}catch{return reply(400,{error:'INVALID_PERIOD'});}
  if((request.headers.get('origin')&&request.headers.get('origin')!==c.origin)||request.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'ORIGIN_FORBIDDEN'});
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');
  if(!token||token[1].length>8192)return reply(401,{error:'AUTH_REQUIRED'});
  try{
   const response=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',headers:{apikey:c.publishableKey,Authorization:'Bearer '+token[1],Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!response.ok){response.body?.cancel().catch(()=>{});return reply([401,403].includes(response.status)?401:503,{error:[401,403].includes(response.status)?'AUTH_REQUIRED':'FINANCIAL_SUMMARY_UNAVAILABLE'});}
   const user=await readJSON(response,65536);if(!object(user)||!UUID.test(user.id||'')||user.is_anonymous===true)return reply(401,{error:'AUTH_REQUIRED'});
   const owner=user.id,ownerFilter='eq.'+owner,range=field=>'('+field+'.gte.'+period.start+','+field+'.lt.'+period.end+')';
   const read=async(table,params)=>{
    const target=new URL('/rest/v1/'+table,c.url);for(const [key,value] of Object.entries({...params,limit:String(LIMIT+1)}))target.searchParams.set(key,value);
    const res=await fetchImpl(target.href,{method:'GET',headers:{apikey:c.service,Accept:'application/json',Prefer:'count=exact'},redirect:'manual',signal:AbortSignal.timeout(10000)});
    const count=/^(?:\*|\d+-\d+)\/(\d+)$/.exec(res.headers.get('content-range')||'');
    const rows=await readJSON(res,2097152);
    // A capped API response must never become an understated financial total.
    if(!count||!Array.isArray(rows)||rows.length>LIMIT||Number(count[1])!==rows.length)throw Error('Incomplete records');
    return rows;
   };
   const paymentFields='state,amount_cents,currency,settled_at';
   const bookingFields='id,workshop_id,seats,status,payment_status,amount_paid_cents,balance_due_cents,naitea_workshops!inner(id,professional_id,title,starts_at,price_cents),naitea_workshop_test_payments('+paymentFields+')';
   const appointmentFields='id,professional_id,service_title,starts_at,price_cents,status,payment_status,amount_paid_cents,balance_due_cents,naitea_appointment_test_payments('+paymentFields+')';
   const [workshops,appointments,workshopPayments,appointmentPayments,imports]=await Promise.all([
    read('naitea_bookings',{select:bookingFields,status:'eq.confirmed','naitea_workshops.professional_id':ownerFilter,'naitea_workshops.and':range('starts_at'),order:'id.asc'}),
    read('naitea_appointments',{select:appointmentFields,professional_id:ownerFilter,status:'eq.confirmed',and:range('starts_at'),order:'id.asc'}),
    read('naitea_workshop_test_payments',{select:'booking_id,'+paymentFields+',naitea_bookings!inner('+bookingFields+')',state:'eq.paid',and:range('settled_at'),'naitea_bookings.naitea_workshops.professional_id':ownerFilter,order:'booking_id.asc'}),
    read('naitea_appointment_test_payments',{select:'appointment_id,'+paymentFields+',naitea_appointments!inner('+appointmentFields+')',state:'eq.paid',and:range('settled_at'),'naitea_appointments.professional_id':ownerFilter,order:'appointment_id.asc'}),
    read('naitea_family_import_history',{select:'family_id,professional_id,amount_cents,activity_date',professional_id:ownerFilter,or:'(and(activity_date.gte.'+period.startDay+',activity_date.lt.'+period.endDay+'),activity_date.is.null)',order:'family_id.asc'})
   ]);
   return reply(200,summarizeFinancialRecords({owner,period,workshops,appointments,workshopPayments,appointmentPayments,imports}));
  }catch{return reply(503,{error:'FINANCIAL_SUMMARY_UNAVAILABLE'});}
 };
}
