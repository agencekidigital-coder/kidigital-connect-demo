import {liveCheckoutConfig,liveRequested} from './live-checkout.mjs';
import {stripeSandboxConfig} from './stripe-sandbox-config.mjs';
import {familyCheckoutEnabled} from './family-checkout.mjs';
import {giftCheckoutEnabled} from './gift-checkout.mjs';
import {bookingConfig} from './booking-config.mjs';
import {checkoutEnabled,readJSON} from './workshop-checkout.mjs';
import {declaredBalance,manualTargetFields} from './manual-balance.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DATE=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const LIMIT=100;
const MONEY_MAX=1_000_000_000;
const reply=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',Vary:'Authorization',...extra
}});
const fail=(status,error)=>reply(status,{error});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const cents=value=>Number.isSafeInteger(value)&&value>=0&&value<=MONEY_MAX;
function date(value){
  if(typeof value!=='string'||!DATE.test(value)||!Number.isFinite(Date.parse(value)))throw Error('Invalid date');
  return new Date(value).toISOString();
}
function title(value){
  if(typeof value!=='string'||!value.trim()||value.length>250||/[\u0000-\u001f\u007f-\u009f]/u.test(value))throw Error('Invalid title');
  return value.trim();
}

// The private payment tables contain one row per booking, settled atomically by
// the verified Stripe handler. A read never creates a charge, settles a payment,
// sends an email or writes a notification back into a customer's account.
function notification(row,kind,owner){
  if(!object(row)||row.state!=='paid'||row.currency!=='eur'||!cents(row.amount_cents)||row.amount_cents<50)throw Error('Invalid payment');
  const isWorkshop=kind==='workshop';
  const id=isWorkshop?row.booking_id:row.appointment_id;
  const booking=isWorkshop?row.naitea_bookings:row.naitea_appointments;
  if(!UUID.test(id||'')||!object(booking)||booking.id!==id)throw Error('Invalid booking');
  const offer=isWorkshop?booking.naitea_workshops:booking;
  if(!object(offer)||offer.professional_id!==owner)throw Error('Invalid owner');
  if(isWorkshop&&(!UUID.test(offer.id||'')||booking.workshop_id!==offer.id))throw Error('Invalid workshop');
  if(booking.payment_status!=='paid'||booking.amount_paid_cents!==row.amount_cents||!cents(booking.balance_due_cents)||!cents(row.amount_cents+booking.balance_due_cents))throw Error('Invalid settled balance');
  const settled=declaredBalance(booking.naitea_manual_payment_targets,{owner,kind,bookingId:id,totalCents:row.amount_cents+booking.balance_due_cents,onlinePaidCents:row.amount_cents});
  return {
    id:kind+':'+id,kind,bookingId:id,
    title:title(isWorkshop?offer.title:offer.service_title),
    amountCents:row.amount_cents,balanceDueCents:settled.balanceDueCents,
    ...(booking.naitea_manual_payment_targets?{isDeposit:row.amount_cents<settled.totalCents}:{}),
    occurredAt:date(row.settled_at),startsAt:date(offer.starts_at)
  };
}

// Use the member's session for both identity checks. No service credentials,
// Stripe calls, customer details or bearer links are needed to render the bell.
async function familyFeed(c,env,fetchImpl,authorization,owner,live){
  const testBookings=familyCheckoutEnabled(env);
  const flags={
    p_live:live,
    p_payments:live?!!liveCheckoutConfig(env):!!stripeSandboxConfig(env)?.webhook,
    p_bookings:testBookings,
    p_gifts:!live&&giftCheckoutEnabled(env),
    p_workshop_trials:testBookings
  };
  const response=await fetchImpl(c.url+'/rest/v1/rpc/naitea_my_family_notifications',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),body:JSON.stringify(flags),
    headers:{apikey:c.publishableKey,Authorization:authorization,Accept:'application/json','Content-Type':'application/json'}
  });
  if(!response.ok){
    if(response.status===401||response.status===403){
      response.body?.cancel().catch(()=>{});
      return fail(response.status,'AUTH_REQUIRED');
    }
    response.body?.cancel().catch(()=>{});
    throw Error('Notifications unavailable');
  }
  const data=await readJSON(response,262144),mode=live?'live':'test';
  if(data?.ownerId!==owner||data.mode!==mode||!Array.isArray(data.notifications)||data.notifications.length>LIMIT+1)throw Error('Invalid feed');
  const kinds=live?['appointment','workshop','gift']:['trial',...(flags.p_bookings?['appointment','workshop']:[]),...(flags.p_gifts?['gift']:[])];
  const seen=new Set(),notifications=[];
  for(const row of data.notifications){
    const kind=row?.kind,bookingId=row?.bookingId;
    if(row?.type==='booking'){
      if(!['appointment','workshop'].includes(kind)||typeof bookingId!=='string'||!UUID.test(bookingId)
        ||typeof row.isTest!=='boolean'||row.isTest&&(!flags.p_bookings||live&&(kind!=='workshop'||!flags.p_workshop_trials)))throw Error('Invalid booking');
      const id=(row.isTest?'':'live:')+'booking:'+kind+':'+bookingId;
      if(seen.has(id))throw Error('Conflicting booking');
      seen.add(id);
      notifications.push({id,kind,bookingId,type:'booking',isTest:row.isTest,title:title(row.title),
        occurredAt:date(row.occurredAt),startsAt:date(row.startsAt)});
      continue;
    }
    if(!kinds.includes(kind)||typeof bookingId!=='string'||!UUID.test(bookingId)
      ||!cents(row.amountCents)||row.amountCents<50||!cents(row.balanceDueCents)
      ||typeof row.isDeposit!=='boolean'||typeof row.refunded!=='boolean'
      ||typeof row.bookingConfirmed!=='boolean'
      ||((kind==='gift'||row.refunded)&&(row.balanceDueCents!==0||row.isDeposit)))throw Error('Invalid settlement');
    const key=kind+':'+bookingId;
    if(seen.has(key))throw Error('Conflicting payment');
    seen.add(key);
    const id=(live?'live:':'')+(row.refunded?'refund:':'')+key;
    notifications.push({id,kind,bookingId,title:title(row.title),amountCents:row.amountCents,
      balanceDueCents:row.balanceDueCents,isDeposit:row.isDeposit,refunded:row.refunded,bookingConfirmed:row.bookingConfirmed,
      occurredAt:date(row.occurredAt),startsAt:kind==='gift'?null:date(row.startsAt)});
  }
  return reply(200,{ownerId:owner,mode,notifications:notifications.slice(0,LIMIT),hasMore:notifications.length>LIMIT});
}

export function createPaymentNotificationsHandler({fetchImpl=globalThis.fetch}={}){
  return async(request,env={})=>{
    if(request.method!=='GET')return reply(405,{error:'METHOD_NOT_ALLOWED'},{Allow:'GET'});
    const c=bookingConfig(env),url=new URL(request.url);
    const live=liveRequested(env);
    const family=c?.mode==='family';
    const enabled=family||checkoutEnabled(env);
    if(!c||!enabled||url.origin!==c.origin)return fail(423,'PAYMENT_NOTIFICATIONS_DISABLED');
    // No caller-supplied owner, payment ID, URL or database filter is accepted.
    if(url.search)return fail(400,'INVALID_REQUEST');
    const origin=request.headers.get('origin');
    if((origin&&origin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return fail(403,'ORIGIN_FORBIDDEN');
    const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(request.headers.get('authorization')||'');
    if(!match||match[1].length>8192)return fail(401,'AUTH_REQUIRED');
    try{
      const authResponse=await fetchImpl(c.url+'/auth/v1/user',{
        method:'GET',redirect:'manual',signal:AbortSignal.timeout(10000),
        headers:{apikey:c.publishableKey,Authorization:'Bearer '+match[1],Accept:'application/json'}
      });
      if(!authResponse.ok){
        authResponse.body?.cancel().catch(()=>{});
        return fail([401,403].includes(authResponse.status)?401:503,[401,403].includes(authResponse.status)?'AUTH_REQUIRED':'PAYMENT_NOTIFICATIONS_UNAVAILABLE');
      }
      const user=await readJSON(authResponse,65536);
      if(!object(user)||!UUID.test(user.id||'')||user.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
      const owner=user.id;
      if(family)return await familyFeed(c,env,fetchImpl,'Bearer '+match[1],owner,live);
      const read=async(table,select,ownerPath,idColumn)=>{
        const target=new URL('/rest/v1/'+table,c.url);
        const params={select,state:'eq.paid',settled_at:'not.is.null',[ownerPath]:'eq.'+owner,order:'settled_at.desc,'+idColumn+'.asc',limit:String(LIMIT+1)};
        for(const [key,value] of Object.entries(params))target.searchParams.set(key,value);
        const rows=await readJSON(await fetchImpl(target.href,{
          method:'GET',redirect:'manual',signal:AbortSignal.timeout(10000),
          headers:{apikey:c.service,Accept:'application/json'}
        }),524288);
        if(!Array.isArray(rows)||rows.length>LIMIT+1)throw Error('Invalid rows');
        return rows;
      };
      // Both inner joins are essential: the owner's filter must restrict the
      // outer payment rows before the database applies ordering and the limit.
      const manual=',naitea_manual_payment_targets('+manualTargetFields+')';
      const [workshops,appointments]=await Promise.all([
        read('naitea_workshop_test_payments','booking_id,state,amount_cents,currency,settled_at,naitea_bookings!inner(id,workshop_id,payment_status,amount_paid_cents,balance_due_cents,naitea_workshops!inner(id,professional_id,title,starts_at)'+manual+')','naitea_bookings.naitea_workshops.professional_id','booking_id'),
        read('naitea_appointment_test_payments','appointment_id,state,amount_cents,currency,settled_at,naitea_appointments!inner(id,professional_id,service_title,starts_at,payment_status,amount_paid_cents,balance_due_cents'+manual+')','naitea_appointments.professional_id','appointment_id')
      ]);
      const unique=new Map();
      for(const [rows,kind] of [[workshops,'workshop'],[appointments,'appointment']])for(const row of rows){
        const item=notification(row,kind,owner),prior=unique.get(item.id);
        if(prior&&JSON.stringify(prior)!==JSON.stringify(item))throw Error('Conflicting payment');
        unique.set(item.id,item);
      }
      const notifications=[...unique.values()].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||(a.id<b.id?-1:a.id>b.id?1:0));
      return reply(200,{ownerId:owner,mode:'test',notifications:notifications.slice(0,LIMIT),hasMore:notifications.length>LIMIT});
    }catch{
      // Never leak provider errors, bearer tokens, secrets or financial rows.
      return fail(503,'PAYMENT_NOTIFICATIONS_UNAVAILABLE');
    }
  };
}
