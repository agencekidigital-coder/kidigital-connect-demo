import {stripeLiveConfig,stripeLive,verifyLivePlatform,liveAccountState,ACCOUNT} from './stripe-live-config.mjs';
import {familyRPC,UUID} from './family-booking-tools.mjs';
import {verifyStripeSignature} from './workshop-checkout.mjs';
import {bytes} from './public-workshop.mjs';
import {reconcilePayment} from './live-payment-event.mjs';
import {recordDeliveryCheck} from './stripe-delivery-check.mjs';

export const LIVE_CONNECT_EVENTS=Object.freeze(['v2.core.account.updated','v2.core.account.closed','v2.core.account[configuration.merchant].updated','v2.core.account[configuration.merchant].capability_status_updated','v2.core.account[requirements].updated','v2.core.account[defaults].updated']);
export const LIVE_PAYMENT_EVENTS=Object.freeze(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','refund.created','refund.updated','refund.failed','charge.refunded','charge.dispute.created','charge.dispute.updated','charge.dispute.closed']);
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const eventID=value=>/^evt_[A-Za-z0-9_]{1,200}$/.test(value||'');

export function createStripeLiveWebhook({fetchImpl=globalThis.fetch,now=Date.now,kind='connect'}={}){return async(request,env)=>{
 const c=stripeLiveConfig(env),url=new URL(request.url),secret=kind==='connect'?c?.connectWebhook:c?.webhook;
 if(!c?.key||!secret||!['snapshot','connect'].includes(kind))return reply(423,{error:'LIVE_WEBHOOK_NOT_CONFIGURED'});
 if(url.origin!==c.origin||url.search||request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'});
 let event;
 try{
  const raw=await bytes(request,262144);
  if(!await verifyStripeSignature(raw,request.headers.get('stripe-signature'),secret,Math.floor(now()/1000)))return reply(400,{error:'INVALID_SIGNATURE'});
  event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!eventID(event?.id)||typeof event.type!=='string'||typeof event.livemode!=='boolean')return reply(400,{error:'INVALID_EVENT'});
 }catch{return reply(400,{error:'INVALID_EVENT'});}
 const db=familyRPC(c,fetchImpl);
 try{
  await verifyLivePlatform(c,fetchImpl);
  const expected=kind==='snapshot'?LIVE_PAYMENT_EVENTS:LIVE_CONNECT_EVENTS;
  if(!expected.includes(event.type))return reply(200,{received:true,ignored:true});
  if(kind==='snapshot' && event.livemode && (!ACCOUNT.test(event.account||'')||event.account===c.platform))return reply(400,{error:'INVALID_ACCOUNT'});
  const acknowledge=async result=>{
   await db('naitea_live_connection_worker',{p_action:'delivery',p_owner:null,p_input:{platform:c.platform,kind}});
   return reply(200,result);
  };
  // A signed Dashboard test delivery proves the transport, never a real payment.
  if(!event.livemode)return await acknowledge({received:true,ignored:true});
  if(kind==='snapshot'){
   const mapped=await db('naitea_live_connection_event',{p_account:event.account,p_input:null});
   if(!mapped)return reply(200,{received:true,ignored:true});
   if(!UUID.test(mapped.professional_id||'')||mapped.account_id!==event.account||mapped.platform_account!==c.platform)throw Error('Wrong account');
   const response=await acknowledge(await reconcilePayment(event,mapped,c,db,fetchImpl));
   await recordDeliveryCheck(db,event);
   return response;
  }
  // Re-fetch the full thin event, then current account state. Replayed or late
  // notifications cannot restore stale capabilities or follow a supplied URL.
  const actual=await stripeLive(c,fetchImpl,'/v2/core/events/'+event.id);
  if(actual.id!==event.id||actual.type!==event.type||actual.object!=='v2.core.event'||actual.livemode!==true||actual.related_object?.type!=='v2.core.account'||!ACCOUNT.test(actual.related_object.id||''))throw Error('Invalid account event');
  const id=actual.related_object.id,mapped=await db('naitea_live_connection_event',{p_account:id,p_input:null});
  if(!mapped)return reply(200,{received:true,ignored:true});
  if(!UUID.test(mapped.professional_id||'')||mapped.account_id!==id||mapped.platform_account!==c.platform)throw Error('Wrong account');
  let state;
  if(actual.type==='v2.core.account.closed')state={cardStatus:'restricted',payoutStatus:'restricted',requirementsDue:true};
  else{
   const q=new URLSearchParams({'include[0]':'defaults','include[1]':'configuration.merchant','include[2]':'requirements'}),account=await stripeLive(c,fetchImpl,'/v2/core/accounts/'+id+'?'+q);
   if(account?.id!==id||account.livemode!==true)throw Error('Wrong account');
   state=account.closed===true?{cardStatus:'restricted',payoutStatus:'restricted',requirementsDue:true}:liveAccountState(account,id);
  }
  await db('naitea_live_connection_event',{p_account:id,p_input:state});
  return await acknowledge({received:true});
 }catch{return reply(503,{error:'LIVE_WEBHOOK_UNCERTAIN'});}
};}
