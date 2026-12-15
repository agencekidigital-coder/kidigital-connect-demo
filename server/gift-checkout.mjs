import {liveRequested,liveCheckoutConfig,liveContext,liveRPC,lookupLive,startLiveCheckout,canManageCheckout} from './live-checkout.mjs';
import {stripeSandboxConfig} from './stripe-sandbox-config.mjs';
import {bookingConfig} from './booking-config.mjs';
import {familyRPC,UUID,HEX} from './family-booking-tools.mjs';
import {giftModelsConfigured} from './gift-models.mjs';
import {stripe,paymentOutcome} from './workshop-checkout.mjs';
import {accountReady} from './family-checkout.mjs';
import {sendPaymentTrialEmail} from './payment-trial-email.mjs';
import {bytes} from './public-workshop.mjs';
import publication from '../assets/gift-publication.js';
import {giftPurchaseAttachment} from './gift-purchase-document.mjs';
import {validBuyerAddress} from './test-invoice-model.mjs';

export const GIFT_CHECKOUT_KIND='naitea_gift_purchase_v1';
export const GIFT_PRIVACY_VERSION='gift-test-2026-12-11';
export const giftRedemptionEnabled=env=>liveRequested(env)?!!liveCheckoutConfig(env)&&giftModelsConfigured(env):env?.NAITEA_GIFT_REDEMPTION_TEST_ENABLED==='true'&&giftCheckoutEnabled(env);
const ACCOUNT=/^acct_[A-Za-z0-9]+$/,SESSION=/^cs_test_[A-Za-z0-9_]+$/,PI=/^pi_[A-Za-z0-9]+$/,REFUND=/^re_[A-Za-z0-9]+$/;
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async v=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
const read=async(request,max)=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,max)));
function configFor(env){const c=stripeSandboxConfig(env),b=bookingConfig(env);return c?.webhook&&b?.mode==='family'?{...b,...c}:null;}
export const giftCheckoutEnabled=env=>env?.NAITEA_GIFT_CHECKOUT_TEST_ENABLED==='true'&&giftModelsConfigured(env)&&!!configFor(env);
function validRow(r,owner=null){
 if(!plain(r)||!UUID.test(r.id||'')||!UUID.test(r.professional_id||'')||owner!==null&&r.professional_id!==owner||!UUID.test(r.model_slug||'')||!UUID.test(r.model_revision||'')||!UUID.test(r.request_id||'')||!ACCOUNT.test(r.stripe_account||'')||r.session_id!==null&&!SESSION.test(r.session_id||'')||!['pending','paid','expired','failed'].includes(r.state)||r.state==='paid'&&(!PI.test(r.payment_intent||'')||!/^TEST-[A-F0-9]{32}$/.test(r.code||'')||!Number.isFinite(Date.parse(r.gift_expires_at)))||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<500||r.amount_cents>100000||!Number.isInteger(r.months)||r.months<1||r.months>24||!Number.isFinite(Date.parse(r.created_at))||!Number.isFinite(Date.parse(r.expires_at))||!HEX.test(r.return_hash||'')||!UUID.test(r.mail_id||'')||!UUID.test(r.refund_mail_id||'')||typeof r.recipient!=='string'||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(r.recipient)||['sender_name','recipient_name','message','title'].some(k=>typeof r[k]!=='string'))throw Error('Invalid gift purchase');return r;
}
const worker=(db,action,row,input={},event=false)=>db('naitea_gift_checkout_worker',{p_action:action,p_owner:event?null:row.professional_id,p_id:row.id,p_input:input});
function checkoutURL(value){const u=new URL(value);if(u.origin!=='https://checkout.stripe.com'||u.username||u.password)throw Error('Invalid checkout URL');return u.href;}
export async function giftCheckoutToken(secret,slug,request){
 if(!UUID.test(slug)||!UUID.test(request))throw Error('Invalid return token input');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('naitea-gift-return-v1:'+slug+':'+request)));
}
const returnPath=(token,slug)=>'/bon-cadeau.html?suivi='+token+'#modele='+slug;
export function giftCheckoutParams(r,origin,token){
 validRow(r);if(!HEX.test(token))throw Error('Invalid return token');const back=origin+returnPath(token,r.model_slug);
 return new URLSearchParams({mode:'payment',locale:'fr',success_url:back,cancel_url:back,expires_at:String(Math.floor(Date.parse(r.expires_at)/1000)),customer_email:r.recipient,client_reference_id:r.id,'metadata[naitea_kind]':GIFT_CHECKOUT_KIND,'metadata[naitea_gift_purchase_id]':r.id,'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'eur','line_items[0][price_data][unit_amount]':String(r.amount_cents),'line_items[0][price_data][product_data][name]':'Bon cadeau de test Naïtea','adaptive_pricing[enabled]':'false',integration_identifier:'naitea-gift-test-qkvnrpmt'});
}
const validSession=(s,r)=>s?.livemode===false&&SESSION.test(s.id||'')&&s.mode==='payment'&&s.currency==='eur'&&s.amount_total===r.amount_cents&&s.client_reference_id===r.id&&s.metadata?.naitea_kind===GIFT_CHECKOUT_KIND&&s.metadata?.naitea_gift_purchase_id===r.id;
async function mail(c,db,fetchImpl,row,event='confirmed'){
 if(event==='confirmed'&&(row.state!=='paid'||row.refund_status!==null||row.mail_state!=='waiting')||event==='refunded'&&(row.refund_status!=='succeeded'||row.refund_mail_state!=='waiting'))return row;
 // Archive before claiming the email. A storage failure can be checked again
 // without a provider request; a delivery attempt retains its once-only claim.
 let purchaseDocument;try{purchaseDocument=await giftPurchaseAttachment(db,row,event);}catch{return row;}
 let claim;try{claim=await worker(db,'mail_claim',row,{event});}catch{return row;}if(!claim)return row;validRow(claim,row.professional_id);
 const token=await giftCheckoutToken(c.webhook,row.model_slug,row.request_id);
 const result=await sendPaymentTrialEmail({...c,gift:true,event,purchaseDocument},{...claim,tracking_url:returnPath(token,row.model_slug),mail_id:event==='refunded'?claim.refund_mail_id:claim.mail_id},fetchImpl);
 try{return validRow(await worker(db,'mail_result',claim,{event,state:result.state,diagnostic:result.diagnostic}),row.professional_id);}catch{return{...claim,[event==='refunded'?'refund_mail_state':'mail_state']:'uncertain'};}
}
async function settle(c,db,fetchImpl,row,s,eventType){
 if(!validSession(s,row)||row.session_id&&row.session_id!==s.id)throw Error('Payment mismatch');const outcome=paymentOutcome(eventType,s);if(!outcome)return row;
 const intent=typeof s.payment_intent==='string'?s.payment_intent:s.payment_intent?.id;if(outcome==='paid'&&!PI.test(intent||''))throw Error('Payment intent missing');
 return mail(c,db,fetchImpl,validRow(await worker(db,'settle',row,{account:row.stripe_account,session:s.id,amount:s.amount_total,currency:s.currency,outcome,paymentIntent:outcome==='paid'?intent:null},true),row.professional_id));
}
async function findExisting(env,fetchImpl,row){
 const q=new URLSearchParams({limit:'100','created[gte]':String(Math.floor(Date.parse(row.created_at)/1000)-120),'created[lte]':String(Math.ceil(Date.parse(row.expires_at)/1000)+120)}),list=await stripe(env,fetchImpl,'/v1/checkout/sessions?'+q,{account:row.stripe_account});
 if(!Array.isArray(list?.data)||list.data.length>100||list.has_more!==false||list.data.some(s=>s.livemode!==false||!SESSION.test(s.id||'')))throw Error('Incomplete payment search');
 const matches=list.data.filter(s=>s.client_reference_id===row.id||s.metadata?.naitea_gift_purchase_id===row.id);if(matches.length>1||matches.length&&!validSession(matches[0],row))throw Error('Ambiguous payment');return matches[0]||null;
}
async function saveRefund(c,db,fetchImpl,row,value,event=false){
 if(!REFUND.test(value?.id||'')||value.amount!==row.amount_cents||value.currency!=='eur'||value.payment_intent!==row.payment_intent||!['pending','succeeded','failed','canceled'].includes(value.status)||row.refund_id&&row.refund_id!==value.id)throw Error('Refund mismatch');
 return mail(c,db,fetchImpl,validRow(await worker(db,event?'refund_event':'refund',row,{account:row.stripe_account,refund:value.id,status:value.status},event),row.professional_id),'refunded');
}
async function recover(c,env,db,fetchImpl,row,{expire=false,now=Date.now()}={}){
 if(row.state!=='pending'){
  if(row.refund_id&&row.refund_status==='pending')row=await saveRefund(c,db,fetchImpl,row,await stripe(env,fetchImpl,'/v1/refunds/'+row.refund_id,{account:row.stripe_account}));
  return{row:await mail(c,db,fetchImpl,row,row.refund_status==='succeeded'?'refunded':'confirmed')};
 }
 let session;if(row.session_id)session=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+row.session_id,{account:row.stripe_account});
 else{
  session=await findExisting(env,fetchImpl,row);
  if(!session&&expire&&now>Date.parse(row.expires_at)+60000)session=await findExisting(env,fetchImpl,row);
  if(!session){if(expire&&now>Date.parse(row.expires_at)+60000)row=validRow(await worker(db,'clear_missing',row),row.professional_id);return{row};}
  row=validRow(await worker(db,'bind',row,{session:session.id}),row.professional_id);
 }
 if(!validSession(session,row)||session.id!==row.session_id)throw Error('Payment mismatch');
 if(expire&&session.status==='open'&&session.payment_status==='unpaid')session=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+session.id+'/expire',{account:row.stripe_account,params:new URLSearchParams(),idempotency:'naitea-gift-expire-'+row.id});
 if(!validSession(session,row)||session.id!==row.session_id)throw Error('Payment mismatch');
 row=await settle(c,db,fetchImpl,row,session,'checkout.session.expired');
 return{row,url:session.status==='open'&&session.payment_status==='unpaid'?checkoutURL(session.url):null};
}
function publicReceipt(row,document,redemptionAvailable=false){
 validRow(row);if(!publication.valid(document))throw Error('Invalid gift snapshot');
 return{document,redemptionAvailable,state:row.state,refund:row.refund_status,emailState:row.refund_status==='succeeded'?row.refund_mail_state:row.mail_state,
  gift:row.state==='paid'?{status:row.refund_status?'cancelled':'active',issuedAt:row.paid_at,transactions:[],recipient:row.recipient_name,buyerName:row.sender_name,message:row.message,valueCents:row.amount_cents,balanceCents:row.refund_status?0:Number.isSafeInteger(row.balance_cents)?row.balance_cents:row.amount_cents,offerId:row.offer_id||'',offerTitle:row.title,code:row.code,expiresAt:row.gift_expires_at,scope:{offers:document.config.offers,workshops:document.config.workshops},professional:document.business}:null};
}
const errors={INVALID_REQUEST:'Vérifiez les informations du bon.',DISABLED:'Le paiement des bons cadeaux est encore en préparation.',NOT_FOUND:'Ce suivi de bon cadeau est indisponible.',CHANGED:'Le modèle ou le tarif a changé. Rechargez le lien du bon avant de recommencer.',TEST_EMAIL_REQUIRED:'Pour cet essai, utilisez votre adresse de connexion confirmée sur Naïtea.',PENDING:'Un paiement de test est déjà en cours. Retrouvez-le dans Mes paiements test avant de recommencer.',RATE_LIMIT:'La limite de bons de test a été atteinte pour aujourd’hui.',UNAVAILABLE:'La vérification est momentanément indisponible. Ne payez pas une seconde fois ; utilisez le suivi de ce même bon.'};
const respond=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
const fail=(status,code)=>respond(status,{code,error:errors[code]||errors.UNAVAILABLE});

const liveSize=publication.MAX_BYTES+65536;
async function liveReceipt(env,fetchImpl,token,action){
 const result=await lookupLive(env,fetchImpl,'gift',token,action,liveSize);
 if(!result)return fail(404,'NOT_FOUND');
 const {order:o,url}=result,document=o.document;
 if(!publication.valid(document))throw Error('Invalid snapshot');
 const refund=o.cancelled&&o.refunded_cents===o.amount_cents?'succeeded':
  o.review_required||o.refund_pending||o.refundRequested||o.refunded_cents?'pending':null;
 const ready=o.fulfilled&&!o.cancelled&&o.state==='paid'&&!refund;
 if(ready&&!/^NTA-[A-F0-9]{32}$/.test(o.code))throw Error('Missing voucher');
 return respond(200,{live:true,document,redemptionAvailable:true,refund,emailState:o.mail,
  canManageCheckout:canManageCheckout(o),missingSession:o.state==='pending'&&!o.session_id,
  state:o.state==='processing'?'pending':o.state,...(url?{url}:{}),
  gift:ready?{status:'active',issuedAt:o.paid_at,transactions:[],recipient:o.details.recipient,buyerName:o.details.sender,
   message:o.details.message,valueCents:o.amount_cents,balanceCents:o.balance||0,offerId:o.service||'',offerTitle:o.title,
   code:o.code,expiresAt:o.validUntil,scope:{offers:true,workshops:false},professional:document.business}:null});
}
export function createGiftCheckoutHandler({fetchImpl=globalThis.fetch,now=Date.now}={}){return async(request,env={})=>{
 const live=liveRequested(env),c=live?liveCheckoutConfig(env):configFor(env),url=new URL(request.url);if(!c)return fail(423,'DISABLED');
 if(url.origin!==c.origin||url.search||!['GET','POST'].includes(request.method)||request.headers.get('sec-fetch-site')==='cross-site')return fail(400,'INVALID_REQUEST');
 const db=familyRPC(c,fetchImpl,publication.MAX_BYTES+65536),slug=request.headers.get('x-naitea-gift-model'),token=request.headers.get('x-naitea-gift-receipt');
 if(request.headers.has('authorization'))return fail(400,'INVALID_REQUEST');
 try{
  if(request.method==='GET'){
   if(token!==null){
    if(slug!==null||!HEX.test(token))return fail(400,'INVALID_REQUEST');if(live)return await liveReceipt(env,fetchImpl,token,'view');const row=await db('naitea_gift_checkout_lookup',{p_hash:await hash(token)});if(!row)return fail(404,'NOT_FOUND');return respond(200,publicReceipt(row,row.document,giftRedemptionEnabled(env)));
   }
   if(slug===null||!UUID.test(slug))return fail(400,'INVALID_REQUEST');
   if(live){
    const ctx=giftModelsConfigured(env)&&await liveContext(env,fetchImpl,'gift',slug,liveSize);
    if(!ctx)return respond(200,{live:true,available:false});
    if(!UUID.test(ctx.revision)||!publication.valid(ctx.document))throw Error('Invalid model');
    return respond(200,{live:true,available:true,revision:ctx.revision,document:ctx.document,siteKey:c.site,privacy:'gift-live-v1',invoice:true,redemptionAvailable:true});
   }
   if(!giftCheckoutEnabled(env))return respond(200,{available:false});
   const context=await db('naitea_gift_checkout_context',{p_slug:slug});if(!context)return respond(200,{available:false});
   if(!UUID.test(context.revision||'')||!publication.valid(context.document))throw Error('Invalid model');
   return respond(200,{available:true,revision:context.revision,document:context.document,siteKey:c.site,privacy:GIFT_PRIVACY_VERSION,invoice:context.invoice===true,redemptionAvailable:giftRedemptionEnabled(env)});
  }
  if(request.headers.get('origin')!==url.origin||(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/json')return fail(403,'INVALID_REQUEST');
  const input=await read(request,8192);if(!plain(input))return fail(400,'INVALID_REQUEST');
  if(input.action==='redemption'){
   if(!giftRedemptionEnabled(env))return respond(423,{error:'La réservation avec un bon cadeau est en préparation.'});
   if(token!==null||slug!==null||!exact(input,['action','code','link'])||typeof input.code!=='string'||!(live?/^NTA-[A-F0-9]{32}$/:/^TEST-[A-F0-9]{32}$/).test(input.code)||input.link!==null&&(typeof input.link!=='string'||input.link.length>180))return fail(400,'INVALID_REQUEST');
   const context=live?await liveRPC(c,fetchImpl)('gift',{code:input.code,link:input.link}):await db('naitea_gift_redemption_context',{p_code:input.code,p_link:input.link});
   if(!context)return respond(409,{error:'Ce bon est indisponible : vérifiez son code, sa validité et la professionnelle concernée.'});
   if(!Number.isSafeInteger(context.balanceCents)||context.balanceCents<0||!Array.isArray(context.services)||context.services.length>100||context.services.some(s=>!UUID.test(s.id||'')||typeof s.title!=='string'||!Number.isSafeInteger(s.priceCents)||!Number.isSafeInteger(s.giftCents)||!Number.isSafeInteger(s.dueCents)||s.giftCents+s.dueCents!==s.priceCents||!/^\/(?:accompagnement\/[a-f0-9-]{36}|accompagnement-[a-z0-9-]+)$/.test(s.path||'')))throw Error('Invalid redemption context');
   return respond(200,context);
  }
  if(token!==null){
   if(slug!==null||!HEX.test(token)||!exact(input,['action'])||!['verify','resume','abandon'].includes(input.action))return fail(400,'INVALID_REQUEST');
   if(live)return await liveReceipt(env,fetchImpl,token,input.action);
   let row=await db('naitea_gift_checkout_lookup',{p_hash:await hash(token)});if(!row)return fail(404,'NOT_FOUND');validRow(row);const doc=row.document;
   const result=await recover(c,env,db,fetchImpl,row,{expire:input.action==='abandon',now:now()});return respond(200,{...publicReceipt(result.row,doc,giftRedemptionEnabled(env)),...(input.action==='resume'&&result.url?{url:result.url}:{})});
  }
  if(slug!==null||!(live?giftModelsConfigured(env):giftCheckoutEnabled(env))||!exact(input,['action','slug','revision','request','email','sender','recipient','message','offer','amount','test','privacy','challenge',...(Object.hasOwn(input,'billing')?['billing']:[])])||Object.hasOwn(input,'billing')&&!validBuyerAddress(input.billing)||input.action!=='start'||!UUID.test(input.slug||'')||!UUID.test(input.revision||'')||!UUID.test(input.request||'')||input.offer!==null&&!UUID.test(input.offer||'')||!Number.isSafeInteger(input.amount)||input.amount<500||input.amount>100000||typeof input.email!=='string'||input.email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(input.email)||['sender','recipient'].some(k=>typeof input[k]!=='string'||!input[k].trim()||input[k].length>100||/[\u0000-\u001f\u007f]/.test(input[k]))||typeof input.message!=='string'||input.message.length>400||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.message)||input.test!==!live||input.privacy!==(live?'gift-live-v1':GIFT_PRIVACY_VERSION)||typeof input.challenge!=='string'||input.challenge.length<1||input.challenge.length>4096)return fail(400,'INVALID_REQUEST');
  const check=await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:c.secret,response:input.challenge}),redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!check.ok)throw Error('Challenge unavailable');const verified=await read(check,16384);
  if(verified.success!==true||verified.hostname!==url.hostname||verified.action!=='gift_checkout')return fail(403,'INVALID_REQUEST');
  if(live){
   if(!validBuyerAddress(input.billing))return fail(400,'INVALID_REQUEST');
   const ctx=await liveContext(env,fetchImpl,'gift',input.slug,liveSize);
   if(!ctx||ctx.revision!==input.revision)return fail(409,'CHANGED');
   const {action,challenge,test,...data}=input;
   const result=await startLiveCheckout(env,fetchImpl,'gift',ctx,{...data,email:input.email.trim().toLowerCase(),liveAck:true});
   if(result.error==='RATE_LIMIT')return respond(429,{error:'Un paiement est déjà en cours. Vérifiez le suivi de vos commandes.'});
   return result.error?fail(409,'CHANGED'):respond(200,result);
  }
  const context=await db('naitea_gift_checkout_context',{p_slug:input.slug});if(!context||context.revision!==input.revision)return fail(409,'CHANGED');
  if(context.invoice===true&&!validBuyerAddress(input.billing)||context.invoice!==true&&Object.hasOwn(input,'billing'))return fail(409,'CHANGED');
  if(context.recipient!==input.email.trim().toLowerCase())return fail(403,'TEST_EMAIL_REQUIRED');
  if(!UUID.test(context.owner||'')||!ACCOUNT.test(context.account||''))throw Error('Invalid test context');
  await accountReady(env,fetchImpl,context.account);
  const back=await giftCheckoutToken(c.webhook,input.slug,input.request),{action,challenge,...draft}=input;
  const held=await db('naitea_prepare_gift_checkout',{p_input:{...draft,email:input.email.trim().toLowerCase(),returnHash:await hash(back)}});
  if(held?.code!=='HELD')return fail(409,Object.hasOwn(errors,held?.code)?held.code:'CHANGED');
  let row=validRow(held.purchase,context.owner);if(row.stripe_account!==context.account||row.return_hash!==await hash(back))throw Error('Purchase mismatch');
  const tracking=returnPath(back,row.model_slug);
  try{
   if(row.state!=='pending')return respond(200,{tracking});
   if(row.session_id||row.creation_attempts>0){const recovered=await recover(c,env,db,fetchImpl,row);return respond(200,{tracking,...(recovered.url?{url:recovered.url}:{})});}
   row=validRow(await worker(db,'claim',row),context.owner);
   if(row.creation_attempts!==1||now()>Date.parse(row.expires_at)-30*60000)return respond(200,{tracking});
   let s;try{s=await stripe(env,fetchImpl,'/v1/checkout/sessions',{account:row.stripe_account,params:giftCheckoutParams(row,c.origin,back),idempotency:'naitea-gift-purchase-'+row.id});}catch(error){if(error.definiteRejection)await worker(db,'abort',row);throw error;}
   if(!validSession(s,row)||s.status!=='open'||s.payment_status!=='unpaid')throw Error('Checkout mismatch');
   await worker(db,'bind',row,{session:s.id});return respond(200,{tracking,url:checkoutURL(s.url)});
  }catch{return respond(200,{tracking,uncertain:true});}
 }catch{return fail(503,'UNAVAILABLE');}
};}

export function createGiftCheckoutOwnerHandler({fetchImpl=globalThis.fetch,now=Date.now}={}){return async(request,env={})=>{
 const c=configFor(env),url=new URL(request.url);if(!c)return fail(423,'DISABLED');
 if(url.origin!==c.origin||url.search||!['GET','POST'].includes(request.method)||request.headers.get('sec-fetch-site')==='cross-site')return fail(400,'INVALID_REQUEST');
 const bearer=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8200)return fail(401,'INVALID_REQUEST');
 if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||(request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json'))return fail(403,'INVALID_REQUEST');
 try{
  const auth=await fetchImpl(c.url+'/auth/v1/user',{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:c.publishableKey,Authorization:bearer,Accept:'application/json'}});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return fail(401,'INVALID_REQUEST');}const user=await read(auth,65536);if(!UUID.test(user?.id||'')||user.is_anonymous===true)return fail(401,'INVALID_REQUEST');
  const access=await fetchImpl(c.url+'/rest/v1/rpc/naitea_gift_checkout_workspace',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:c.publishableKey,Authorization:bearer,Accept:'application/json','Content-Type':'application/json'},body:'{}'});
  if(!access.ok){access.body?.cancel().catch(()=>{});return fail(403,'DISABLED');}const workspace=await read(access,262144);
  if(workspace?.owner!==user.id||!Array.isArray(workspace.purchases)||workspace.purchases.length>30)throw Error('Owner mismatch');
  if(request.method==='GET'){
   const purchases=[];for(const row of workspace.purchases){if(!UUID.test(row.id||'')||!UUID.test(row.model_slug||'')||!UUID.test(row.request_id||''))throw Error('Invalid workspace');const {request_id,model_slug,...item}=row;purchases.push({...item,path:returnPath(await giftCheckoutToken(c.webhook,model_slug,request_id),model_slug)});}
   return respond(200,{...workspace,purchases,enabled:giftCheckoutEnabled(env)&&workspace.enabled===true});
  }
  const input=await read(request,2048);
  if(input?.action==='billing'){
   if(!giftCheckoutEnabled(env))return fail(423,'DISABLED');
   if(!exact(input,['action','enabled','mode','known'])||typeof input.enabled!=='boolean'||!['single','multiple'].includes(input.mode)||typeof input.known!=='boolean')return fail(400,'INVALID_REQUEST');
   const response=await fetchImpl(c.url+'/rest/v1/rpc/naitea_gift_checkout_billing',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:c.publishableKey,Authorization:bearer,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({p_enabled:input.enabled,p_mode:input.mode,p_known:input.known})});
   if(!response.ok){response.body?.cancel().catch(()=>{});return respond(409,{error:'Complète tes informations de facturation et le traitement fiscal des bons avant d’activer l’envoi.'});}
   return respond(200,{owner:user.id,billing:await read(response,16384)});
  }
  if(!exact(input,['id','action'])||!UUID.test(input.id||'')||!['verify','expire','refund'].includes(input.action))return fail(400,'INVALID_REQUEST');
  const db=familyRPC(c,fetchImpl);let row=await db('naitea_gift_checkout_worker',{p_action:'get',p_owner:user.id,p_id:input.id,p_input:{}});if(!row)return fail(404,'NOT_FOUND');validRow(row,user.id);
  if(input.action==='refund'){
   if(row.reserved_cents>0)return respond(409,{error:'Ce bon est utilisé ou réservé pour un rendez-vous. Annulez d’abord la réservation correspondante avant de rembourser le bon.'});
   if(row.state!=='paid'||!PI.test(row.payment_intent||''))return fail(409,'INVALID_REQUEST');
   if(row.refund_id)row=await saveRefund(c,db,fetchImpl,row,await stripe(env,fetchImpl,'/v1/refunds/'+row.refund_id,{account:row.stripe_account}));
   else{
    const s=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+row.session_id,{account:row.stripe_account});if(!validSession(s,row)||s.id!==row.session_id||s.payment_status!=='paid'||s.payment_intent!==row.payment_intent)throw Error('Payment mismatch');
    row=validRow(await worker(db,'refund_claim',row),user.id);
    row=await saveRefund(c,db,fetchImpl,row,await stripe(env,fetchImpl,'/v1/refunds',{account:row.stripe_account,params:new URLSearchParams({payment_intent:row.payment_intent,amount:String(row.amount_cents),'metadata[naitea_kind]':GIFT_CHECKOUT_KIND,'metadata[naitea_gift_purchase_id]':row.id}),idempotency:'naitea-gift-refund-'+row.id}));
   }
  }else row=(await recover(c,env,db,fetchImpl,row,{expire:input.action==='expire',now:now()})).row;
  return respond(200,{owner:user.id,id:row.id,state:row.state,refund:row.refund_status});
 }catch{return fail(503,'UNAVAILABLE');}
};}

// Only called after the shared webhook has verified the raw-body signature.
export async function giftCheckoutWebhook(event,env,fetchImpl=globalThis.fetch){
 const c=configFor(env),object=event.data?.object,id=object?.metadata?.naitea_gift_purchase_id;
 if(!c||event.livemode!==false||!ACCOUNT.test(event.account||'')||object?.metadata?.naitea_kind!==GIFT_CHECKOUT_KIND||!UUID.test(id||''))return fail(400,'INVALID_REQUEST');
 try{
  const db=familyRPC(c,fetchImpl);let row=await db('naitea_gift_checkout_worker',{p_action:'event_get',p_owner:null,p_id:id,p_input:{account:event.account}});if(!row)return respond(200,{received:true,ignored:true});validRow(row);
  if(['refund.created','refund.updated','refund.failed'].includes(event.type)){
   if(!REFUND.test(object.id||''))throw Error('Invalid refund');const actual=await stripe(env,fetchImpl,'/v1/refunds/'+object.id,{account:event.account});if(actual.id!==object.id)throw Error('Refund mismatch');await saveRefund(c,db,fetchImpl,row,actual,true);return respond(200,{received:true});
  }
  if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type))return respond(200,{received:true,ignored:true});
  if(!SESSION.test(object.id||''))throw Error('Invalid session');const actual=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+object.id,{account:event.account});
  if(actual.id!==object.id||!validSession(actual,row)||row.session_id&&row.session_id!==actual.id)throw Error('Payment mismatch');
  row=await settle(c,db,fetchImpl,row,actual,event.type);return respond(200,{received:true,pending:row.state==='pending'});
 }catch{return fail(503,'UNAVAILABLE');}
}
