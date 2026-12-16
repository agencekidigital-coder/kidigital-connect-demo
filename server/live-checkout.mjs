import {stripeLiveConfig,stripeLive,verifyLivePlatform,liveAccountState,ACCOUNT} from './stripe-live-config.mjs';
import {LIVE_ORDER_KIND,LIVE_SESSION} from './live-payment-event.mjs';
import {UUID,HEX,familyRPC} from './family-booking-tools.mjs';
import {bookingConfig} from './booking-config.mjs';

export const liveRequested=env=>env?.NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED==='true';
// A configured pilot restricts live workshop Checkout to its exact offer.
// The database still verifies the owner, approval and availability.
export function liveForKind(env,kind,offerId){
 if(!liveRequested(env))return false;
 if(kind!=='workshop')return true;
 const pilot=env.NAITEA_FAMILY_LIVE_WORKSHOP_ID;
 if(pilot!==undefined)return UUID.test(pilot||'')&&offerId===pilot;
 return env.NAITEA_FAMILY_WORKSHOPS_TEST_ONLY!=='true';
}
export function liveCheckoutConfig(env){
 if(!liveRequested(env)||env.NAITEA_ENVIRONMENT!=='production')return null;
 const c=stripeLiveConfig(env),booking=bookingConfig(env);
 if(!c?.key||!c.webhook||!c.connectWebhook||booking?.mode!=='family'||booking.origin!==c.origin)return null;
 return {...c,site:booking.site,secret:booking.secret};
}
const ensure=ok=>{if(!ok)throw Error('Live payment unavailable')};
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const encode=s=>new TextEncoder().encode(s);
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',encode(s)));
export async function liveToken(c,kind,offer,request){
 const secret=await crypto.subtle.importKey('raw',encode(c.service),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',secret,encode('live-checkout-v1:'+kind+':'+offer+':'+request)));
}
export const liveRPC=(c,fetchImpl,max=262144)=>{
 const db=familyRPC(c,fetchImpl,max);
 return (action,input={})=>db('naitea_live_checkout',{p_action:action,p_input:input});
};
export async function liveContext(env,fetchImpl,kind,link,max,offerId){
 const c=liveCheckoutConfig(env);if(!c||!liveForKind(env,kind,offerId))return null;
 const ctx=await liveRPC(c,fetchImpl,max)('context',{kind,link});
 if(!ctx)return null;
 ensure(ctx.live===true&&ctx.invoice===true&&UUID.test(ctx.owner)&&UUID.test(ctx.offer)&&
  (!offerId||ctx.offer===offerId)&&ACCOUNT.test(ctx.account)&&ctx.account!==c.platform);
 return ctx;
}
async function ready(c,fetchImpl,id){
 await verifyLivePlatform(c,fetchImpl);
 const query=new URLSearchParams({'include[0]':'defaults','include[1]':'configuration.merchant','include[2]':'requirements'});
 const a=await stripeLive(c,fetchImpl,'/v2/core/accounts/'+id+'?'+query);
 const m=liveAccountState(a,id);
 ensure(!m.requirementsDue&&m.cardStatus==='active'&&m.payoutStatus==='active');
}
function valid(o){
 ensure(UUID.test(o?.id)&&UUID.test(o.professional_id)&&UUID.test(o.offer_id)&&UUID.test(o.request_id)&&
  ['appointment','workshop','gift'].includes(o.kind)&&ACCOUNT.test(o.stripe_account)&&HEX.test(o.return_hash)&&
  (o.session_id===null||LIVE_SESSION.test(o.session_id))&&['pending','processing','paid','expired','failed'].includes(o.state)&&
  Number.isSafeInteger(o.amount_cents)&&Number.isSafeInteger(o.gift_cents)&&Number.isSafeInteger(o.total_cents)&&
  o.amount_cents>=0&&o.gift_cents>=0&&o.amount_cents+o.gift_cents<=o.total_cents&&o.total_cents<=10000000&&
  (o.amount_cents>=50||o.gift_cents>0&&o.kind==='appointment')&&Number.isFinite(Date.parse(o.expires_at)));
 return o;
}
const follow=(kind,offer,token)=>kind==='gift'?'/bon-cadeau.html?suivi='+token+'#modele='+offer:'/reservation/paiement-famille?commande='+token+'&type='+kind;
function params(o,back){
 // No names of children, medical details, appointment titles or voucher codes in Stripe.
 const p=new URLSearchParams({mode:'payment',locale:'fr',success_url:back,cancel_url:back,
  customer_email:o.recipient,expires_at:String(Date.parse(o.expires_at)/1000),client_reference_id:o.id,
  'allowed_payment_method_types[0]':'card','adaptive_pricing[enabled]':'false',
  integration_identifier:'naitea-family-live-obvclgpu',
  'line_items[0][price_data][currency]':'eur','line_items[0][price_data][unit_amount]':String(o.amount_cents),
  'line_items[0][quantity]':'1','line_items[0][price_data][product_data][name]':o.kind==='gift'?'Bon cadeau':o.gift_cents?'Complément de réservation':o.amount_cents<o.total_cents?'Acompte de réservation':'Réservation'});
 for(const key of ['metadata','payment_intent_data[metadata]']){
  p.set(key+'[naitea_kind]',LIVE_ORDER_KIND);p.set(key+'[naitea_order_id]',o.id);
 }
 return p;
}
function sessionMatches(s,o){
 ensure(s?.object==='checkout.session'&&LIVE_SESSION.test(s.id)&&(!o.session_id||s.id===o.session_id)&&s.livemode===true&&
  s.client_reference_id===o.id&&s.metadata?.naitea_kind===LIVE_ORDER_KIND&&s.metadata.naitea_order_id===o.id&&
  s.currency==='eur'&&s.mode==='payment'&&s.amount_total===o.amount_cents);
}
// sessionMatches verifies the order and Stripe session before we inspect its URL.
// The hosted path and fragment belong to Stripe and need not contain the API id.
function hostedLink(s){
 if(s.status!=='open')return {outcome:'not_open'};
 if(s.payment_status!=='unpaid')return {outcome:'not_unpaid'};
 if(typeof s.url!=='string'||!s.url)return {outcome:'missing_url'};
 let u;
 try{u=new URL(s.url)}catch{return {outcome:'invalid_url'}}
 if(u.protocol!=='https:'||u.origin!=='https://checkout.stripe.com'||u.username||u.password)
  return {outcome:'unexpected_origin'};
 if(u.pathname==='/'||/[\\\x00-\x20\x7f]/.test(s.url))return {outcome:'invalid_url'};
 return {url:u.href,outcome:u.pathname.startsWith('/c/pay/'+s.id)?'ready':'ready_opaque'};
}
function target(s){
 const {url,outcome}=hostedLink(s);
 if(outcome==='not_open'||outcome==='not_unpaid')return null;
 ensure(url);
 return url;
}
async function bind(db,o,s){
 sessionMatches(s,o);
 const bound=valid(await db('bind',{id:o.id,account:o.stripe_account,amount:o.amount_cents,session:s.id}));
 ensure(bound.id===o.id&&bound.session_id===s.id&&bound.stripe_account===o.stripe_account);
 return bound;
}

export async function startLiveCheckout(env,fetchImpl,kind,ctx,input){
 const c=liveCheckoutConfig(env);
 ensure(c&&ctx?.live&&liveForKind(env,kind,ctx.offer)&&ctx.account!==c.platform&&ACCOUNT.test(ctx.account)&&input.liveAck===true&&UUID.test(input.request));
 const token=await liveToken(c,kind,ctx.offer,input.request),tracking=follow(kind,ctx.offer,token);
 const db=liveRPC(c,fetchImpl);
 await ready(c,fetchImpl,ctx.account);
 const returnHash=await hash(token);
 const held=await db('prepare',{kind,input:{...input,returnHash}});
 if(held?.code!=='HELD')return {error:held?.code||'INVALID'};
 const o=valid(held.order);
 ensure(o.professional_id===ctx.owner&&o.stripe_account===ctx.account&&o.return_hash===returnHash&&o.kind===kind&&o.offer_id===ctx.offer);
 if(o.state!=='pending'||o.review_required||o.cancelled)return {tracking};
 const account=o.stripe_account;
 let stage=o.session_id?'retrieve':'create';
 try{
  let session;
  if(o.session_id){
   session=await stripeLive(c,fetchImpl,'/v1/checkout/sessions/'+o.session_id,{account});
   sessionMatches(session,o);
  }else{
   // Use one stable request, including the original expiry. Never create a
   // replacement once the minimum Checkout lifetime has elapsed.
   if(Date.parse(o.expires_at)-Date.now()<30*60000+5000)return {tracking};
   session=await stripeLive(c,fetchImpl,'/v1/checkout/sessions',{params:params(o,c.origin+tracking),account,idempotency:'naitea-live-session-'+o.id});
   stage='bind';
   const saved=await bind(db,o,session);
   if(saved.state!=='pending')return {tracking};
  }
  stage='redirect';
  return {tracking,url:target(session)};
 }catch(error){
  // Keep the Stripe request reference for support, never the body or private return URL.
  console.warn('Live Checkout unavailable',{
   stage,status:Number.isInteger(error?.status)?error.status:null,
   reference:/^req_[A-Za-z0-9]{1,100}$/.test(error?.reference||'')?error.reference:null,
   code:error?.safeCode||null
  });
  // Lost responses are reconciled by idempotent retry or the timer, not a second order.
  return {tracking,uncertain:true};
 }
}

export async function lookupLive(env,fetchImpl,kind,token,action='view',max){
 const c=liveCheckoutConfig(env);ensure(c&&HEX.test(token));
 const db=liveRPC(c,fetchImpl,max),where={kind,hash:await hash(token)};
 let o=await db('lookup',where);
 if(!o)return null;
 valid(o);ensure(o.kind===kind&&o.return_hash===where.hash);
 if(canManageCheckout(o)&&['resume','abandon'].includes(action)){
  await verifyLivePlatform(c,fetchImpl);
  const path='/v1/checkout/sessions/'+o.session_id,account=o.stripe_account;
  const s=await stripeLive(c,fetchImpl,path,{account});sessionMatches(s,o);
  if(action==='resume')return {order:o,url:target(s)};
  if(s.status==='open'&&s.payment_status==='unpaid'){
   const expired=await stripeLive(c,fetchImpl,path+'/expire',{account,params:new URLSearchParams(),idempotency:'naitea-live-expire-'+o.id});
   sessionMatches(expired,o);
  }
  o=valid(await db('lookup',where));
 }
 return {order:o};
}

export function canManageCheckout(o){
 return o.state==='pending'&&!!o.session_id&&!o.cancelled&&!o.fulfilled&&!o.review_required&&!o.refund_pending&&!o.refundRequested;
}

// No public route. An operator can queue a one-time check of a pending order.
// Only GETs to Stripe, never visit the payment page or record the returned URL.
export async function checkLiveCheckoutLink(env,build,scheduledTime,fetchImpl=globalThis.fetch){
 const c=liveCheckoutConfig(env);
 if(!c||!Number.isSafeInteger(build?.builtAt)||!Number.isSafeInteger(scheduledTime)||
    scheduledTime<build.builtAt||scheduledTime-build.builtAt>20*60_000)return;
 const db=familyRPC(c,fetchImpl);
 const check=(p_order,p_outcome)=>db('naitea_live_checkout_check',{p_order,p_outcome});
 const o=await check(null,null);
 if(!o||!UUID.test(o.id)||!LIVE_SESSION.test(o.session_id)||!ACCOUNT.test(o.stripe_account)||
    o.stripe_account===c.platform||!Number.isSafeInteger(o.amount_cents)||o.amount_cents<50)return;
 let outcome='platform_unavailable';
 try{
  await verifyLivePlatform(c,fetchImpl);
  outcome='session_unavailable';
  const session=await stripeLive(c,fetchImpl,'/v1/checkout/sessions/'+o.session_id,{account:o.stripe_account});
  outcome='session_mismatch';
  sessionMatches(session,o);
  outcome=hostedLink(session).outcome;
 }catch{ /* Return only the stage, never provider data. */ }
 await check(o.id,outcome);
}

export async function refundLive(env,fetchImpl,owner,id,amount){
 const c=liveCheckoutConfig(env);ensure(c&&UUID.test(owner)&&UUID.test(id)&&Number.isSafeInteger(amount)&&amount>=0);
 await verifyLivePlatform(c,fetchImpl);
 const o=await liveRPC(c,fetchImpl)('refund',{owner,id,amount});
 if(!o)return null;
 valid(o);ensure(o.professional_id===owner&&o.id===id&&o.amount_cents===amount&&o.state==='paid');
 if(!amount)return {cancelled:true};
 ensure(o.refundRequested&&!o.review_required&&!o.refunded_cents&&/^pi_[a-zA-Z0-9]+$/.test(o.payment_intent));
 const refund=await stripeLive(c,fetchImpl,'/v1/refunds',{account:o.stripe_account,idempotency:'naitea-live-refund-'+id,
  params:new URLSearchParams({payment_intent:o.payment_intent,amount:String(amount),'metadata[naitea_kind]':LIVE_ORDER_KIND,'metadata[naitea_order_id]':id})});
 ensure(/^re_[a-zA-Z0-9]+$/.test(refund?.id)&&refund.amount===amount&&refund.currency==='eur'&&refund.payment_intent===o.payment_intent&&['succeeded','pending','requires_action'].includes(refund.status));
 // Only a verified notification can cancel the booking and issue the credit note.
 return {pending:true};
}

export async function recoverLiveCheckout(env,fetchImpl=globalThis.fetch){
 const c=liveCheckoutConfig(env);if(!c)return;
 const db=liveRPC(c,fetchImpl),o=await db('recover');if(!o)return;
 valid(o);await verifyLivePlatform(c,fetchImpl);
 if(o.session_id)return;
 const account=o.stripe_account;
 const q=new URLSearchParams({limit:'50','created[gte]':String(Math.floor(Date.parse(o.created_at)/1000)-120),
  'created[lte]':String(Math.floor(Date.parse(o.expires_at)/1000)+120)});
 for(let page=0;page<5;page++){
  const list=await stripeLive(c,fetchImpl,'/v1/checkout/sessions?'+q,{account});
  ensure(Array.isArray(list.data)&&typeof list.has_more==='boolean');
  const matched=list.data.filter(s=>s.client_reference_id===o.id);
  if(matched.length){ensure(matched.length===1);return bind(db,o,matched[0]);}
  if(!list.has_more){
   if(Date.parse(o.expires_at)+60000<Date.now())await db('uncreated',{account,id:o.id});
   return;
  }
  ensure(LIVE_SESSION.test(list.data.at(-1)?.id));
  q.set('starting_after',list.data.at(-1).id);
 }
}
