import {liveForKind,liveContext,startLiveCheckout,lookupLive,liveCheckoutConfig,canManageCheckout} from './live-checkout.mjs';
import {stripeSandboxConfig} from './stripe-sandbox-config.mjs';
import {bookingConfig} from './booking-config.mjs';
import {familyRPC,UUID,HEX} from './family-booking-tools.mjs';
import {stripe,paymentOutcome} from './workshop-checkout.mjs';
import {sendPaymentTrialEmail} from './payment-trial-email.mjs';
import {familyBookingAttachment} from './family-booking-document.mjs';
import {reservationBillingFields} from './reservation-billing.mjs';
import {bytes,html,esc} from './public-workshop.mjs';

export const FAMILY_CHECKOUT_KIND='naitea_family_booking_v1';
export const FAMILY_CHECKOUT_RETURN='/reservation/paiement-famille';
const ACCOUNT=/^acct_[A-Za-z0-9]+$/,SESSION=/^cs_test_[A-Za-z0-9_]+$/,PI=/^pi_[A-Za-z0-9]+$/,REFUND=/^re_[A-Za-z0-9]+$/;
const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(n/100);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
export const familyCheckoutEnabled=env=>env?.NAITEA_FAMILY_CHECKOUT_TEST_ENABLED==='true'&&!!stripeSandboxConfig(env)?.webhook&&bookingConfig(env)?.mode==='family';
function configFor(env){const c=stripeSandboxConfig(env);return c&&bookingConfig(env)?.mode==='family'?c:null;}
function validRow(r,owner=null){
 if(!plain(r)||!UUID.test(r.id||'')||!UUID.test(r.professional_id||'')||owner!==null&&r.professional_id!==owner||!UUID.test(r.source_id||'')||!['appointment','workshop'].includes(r.kind)||!ACCOUNT.test(r.stripe_account||'')||r.session_id!==null&&!SESSION.test(r.session_id||'')||!['pending','paid','expired','failed'].includes(r.state)||r.state==='paid'&&!(r.amount_cents===0&&Number.isSafeInteger(r.gift_cents)&&r.gift_cents>0)&&!PI.test(r.payment_intent||'')||!Number.isSafeInteger(r.total_cents)||!Number.isSafeInteger(r.amount_cents)||(r.amount_cents<50&&!(r.amount_cents===0&&r.gift_cents>0))||r.amount_cents>r.total_cents||!Number.isSafeInteger(r.gift_cents??0)||(r.gift_cents??0)<0||r.amount_cents+(r.gift_cents??0)>r.total_cents||r.total_cents>10000000||!Number.isInteger(r.seats)||r.seats<1||r.seats>10||r.amount_cents%r.seats||!Number.isFinite(Date.parse(r.created_at))||!Number.isFinite(Date.parse(r.expires_at))||!HEX.test(r.return_hash||'')||!UUID.test(r.mail_id||'')||typeof r.recipient!=='string'||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(r.recipient)||typeof r.review_required!=='boolean')throw Error('Invalid family checkout');return r;
}
const worker=(db,action,row,input={},event=false)=>db('naitea_family_checkout_worker',{p_action:action,p_owner:event?null:row.professional_id,p_id:row.id,p_input:input});
function safeCheckoutURL(value){const u=new URL(value);if(u.origin!=='https://checkout.stripe.com'||u.username||u.password)throw Error('Invalid checkout URL');return u.href;}
const validSession=(s,r)=>s?.livemode===false&&SESSION.test(s.id||'')&&s.mode==='payment'&&s.currency==='eur'&&s.amount_total===r.amount_cents&&s.client_reference_id===r.id&&s.metadata?.naitea_kind===FAMILY_CHECKOUT_KIND&&s.metadata?.naitea_family_checkout_id===r.id;
export async function accountReady(env,fetchImpl,account){
 const q=new URLSearchParams({'include[0]':'configuration.merchant','include[1]':'defaults'}),a=await stripe(env,fetchImpl,'/v2/core/accounts/'+account+'?'+q);
 if(a?.id!==account||a.livemode!==false||a.dashboard!=='full'||a.defaults?.responsibilities?.fees_collector!=='stripe'||a.defaults?.responsibilities?.losses_collector!=='stripe'||a.configuration?.merchant?.capabilities?.card_payments?.status!=='active')throw Error('Stripe account not ready');
}
export async function familyCheckoutContext(env,fetchImpl,kind,link,offerId){
 if(liveForKind(env,kind,offerId))return liveContext(env,fetchImpl,kind,link,undefined,offerId);
 if(!familyCheckoutEnabled(env))return null;const c=configFor(env),value=await familyRPC(c,fetchImpl)('naitea_family_checkout_context',{p_kind:kind,p_link:link});
 if(value===null)return null;if(!UUID.test(value?.owner||'')||!UUID.test(value.offer||'')||!ACCOUNT.test(value.account||'')||typeof value.recipient!=='string'||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.recipient))throw Error('Invalid checkout context');return value;
}
export function familyCheckoutFields(context){
 if(context?.live)return '<label class="naitea-booking-consent"><input type="checkbox" name="payment_live_ack" value="yes" required> Je confirme ma réservation et le montant à régler selon le mode de paiement choisi.</label>';
 return '<label class="naitea-booking-consent"><input type="checkbox" name="payment_test_ack" value="yes" required> Je teste ce parcours avec une carte Stripe de test et l’adresse de connexion de la professionnelle. Aucun argent réel ne sera débité ; cette réservation de test occupera le créneau ou les places jusqu’à son annulation.</label>';}
export function familyCheckoutBillingFields(context){return context?.invoice===true?reservationBillingFields().replace('<fieldset','<fieldset data-family-billing'):'';}
export async function familyCheckoutToken(secret,kind,offer,request){
 if(!['appointment','workshop'].includes(kind)||!UUID.test(offer)||!UUID.test(request))throw Error('Invalid return token input');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('naitea-family-booking-return-v1:'+kind+':'+offer+':'+request)));
}
export function familyCheckoutParams(r,origin,token){
 validRow(r);if(!HEX.test(token))throw Error('Invalid return token');const back=origin+FAMILY_CHECKOUT_RETURN+'?t='+token;
 return new URLSearchParams({mode:'payment',locale:'fr',success_url:back,cancel_url:back+'&cancel=1',expires_at:String(Math.floor(Date.parse(r.expires_at)/1000)),customer_email:r.recipient,client_reference_id:r.id,'metadata[naitea_kind]':FAMILY_CHECKOUT_KIND,'metadata[naitea_family_checkout_id]':r.id,'line_items[0][quantity]':String(r.seats),'line_items[0][price_data][currency]':'eur','line_items[0][price_data][unit_amount]':String(r.amount_cents/r.seats),'line_items[0][price_data][product_data][name]':r.payment_mode==='deposit'?'Acompte de réservation de test Naïtea':'Réservation de test Naïtea','adaptive_pricing[enabled]':'false',integration_identifier:'naitea-family-booking-pvrnqsmk'});
}
function page(status,title,message,body=''){
 const response=html(status,title,'<section class="card naitea-booking-panel"><h1>'+esc(title)+'</h1><p>'+esc(message)+'</p>'+body+'</section>');
 const headers=new Headers(response.headers);headers.set('Cache-Control','private, no-store');headers.set('Referrer-Policy','strict-origin');headers.set('X-Robots-Tag','noindex, nofollow');headers.set('X-Frame-Options','DENY');headers.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self' https://checkout.stripe.com; frame-ancestors 'none'");return new Response(response.body,{status,headers});
}
function backLink(r){return /^\/(?:accompagnement\/[a-f0-9-]{36}|atelier\/[a-z0-9-]+\/reserver)$/.test(r.path||'')?'<p><a class="btn secondary" href="'+esc(r.path)+'">Revenir à l’offre</a></p>':'';}
const follow=token=>'<p><a class="btn" href="'+FAMILY_CHECKOUT_RETURN+'?t='+token+'">Suivre ce paiement</a></p>';
async function mail(c,db,fetchImpl,row,event='confirmed'){
 if(event==='confirmed'&&(row.state!=='paid'||row.refund_status==='succeeded'||row.gift_cancelled||row.review_required||row.mail_state!=='waiting')||event==='cancelled'&&(row.refund_status!=='succeeded'||row.cancellation_mail_state!=='waiting'))return row;
 let purchaseDocument;try{purchaseDocument=await familyBookingAttachment(db,row,event);}catch{return row;}
 let claim;try{claim=await worker(db,'mail_claim',row,{event});}catch{return row;}if(!claim)return row;validRow(claim,row.professional_id);
 const result=await sendPaymentTrialEmail({...c,booking:true,event,purchaseDocument},{...claim,mail_id:event==='cancelled'?claim.cancellation_mail_id:claim.mail_id},fetchImpl);
 try{return validRow(await worker(db,'mail_result',claim,{event,state:result.state,diagnostic:result.diagnostic}),row.professional_id);}catch{return {...claim,[event==='cancelled'?'cancellation_mail_state':'mail_state']:'uncertain'};}
}
async function settle(c,env,db,fetchImpl,row,s,eventType){
 if(!validSession(s,row)||row.session_id&&row.session_id!==s.id)throw Error('Payment mismatch');const outcome=paymentOutcome(eventType,s);if(!outcome)return row;
 const intent=typeof s.payment_intent==='string'?s.payment_intent:s.payment_intent?.id;if(outcome==='paid'&&!PI.test(intent||''))throw Error('Payment intent missing');
 const saved=validRow(await worker(db,'settle',row,{account:row.stripe_account,session:s.id,amount:s.amount_total,currency:s.currency,outcome,paymentIntent:outcome==='paid'?intent:null},true),row.professional_id);
 return mail(c,db,fetchImpl,saved);
}
async function findExisting(env,fetchImpl,row){
 const q=new URLSearchParams({limit:'100','created[gte]':String(Math.floor(Date.parse(row.created_at)/1000)-120),'created[lte]':String(Math.ceil(Date.parse(row.expires_at)/1000)+120)}),list=await stripe(env,fetchImpl,'/v1/checkout/sessions?'+q,{account:row.stripe_account});
 if(!Array.isArray(list?.data)||list.data.length>100||list.has_more!==false||list.data.some(s=>s.livemode!==false||!SESSION.test(s.id||'')))throw Error('Incomplete payment search');
 const matches=list.data.filter(s=>s.client_reference_id===row.id||s.metadata?.naitea_family_checkout_id===row.id);if(matches.length>1)throw Error('Ambiguous payment');if(matches.length&&!validSession(matches[0],row))throw Error('Payment mismatch');return matches[0]||null;
}
async function saveRefund(c,db,fetchImpl,row,value,event=false){
 if(!REFUND.test(value?.id||'')||value.amount!==row.amount_cents||value.currency!=='eur'||value.payment_intent!==row.payment_intent||!['pending','succeeded','failed','canceled'].includes(value.status)||row.refund_id&&row.refund_id!==value.id)throw Error('Refund mismatch');
 const saved=validRow(await worker(db,event?'refund_event':'refund',row,{account:row.stripe_account,refund:value.id,status:value.status},event),row.professional_id);return mail(c,db,fetchImpl,saved,'cancelled');
}
async function recover(c,env,db,fetchImpl,row,{expire=false,now=Date.now()}={}){
 if(row.state!=='pending'){
  if(row.refund_id&&row.refund_status==='pending')row=await saveRefund(c,db,fetchImpl,row,await stripe(env,fetchImpl,'/v1/refunds/'+row.refund_id,{account:row.stripe_account}));
  return{row:await mail(c,db,fetchImpl,row,row.refund_status==='succeeded'?'cancelled':'confirmed')};
 }
 let session;
 if(row.session_id)session=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+row.session_id,{account:row.stripe_account});
 else{
  session=await findExisting(env,fetchImpl,row);
  if(!session&&expire&&now>Date.parse(row.expires_at)+60000)session=await findExisting(env,fetchImpl,row);
  if(!session){if(expire&&now>Date.parse(row.expires_at)+60000)row=validRow(await worker(db,'clear_missing',row),row.professional_id);return{row};}
  row=validRow(await worker(db,'bind',row,{session:session.id}),row.professional_id);
 }
 if(!validSession(session,row)||session.id!==row.session_id)throw Error('Payment mismatch');
 if(expire&&session.status==='open'&&session.payment_status==='unpaid')session=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+session.id+'/expire',{account:row.stripe_account,params:new URLSearchParams(),idempotency:'naitea-family-booking-expire-'+row.id});
 if(!validSession(session,row)||session.id!==row.session_id)throw Error('Payment mismatch');
 row=await settle(c,env,db,fetchImpl,row,session,'checkout.session.expired');
 return{row,url:session.status==='open'&&session.payment_status==='unpaid'?safeCheckoutURL(session.url):null};
}
export async function startFamilyCheckout({env,fetchImpl=globalThis.fetch,kind,input,context}){
 if(liveForKind(env,kind,context?.offer)){
  if(!context?.live||input.testAck||!input.liveAck)return page(409,'Vérifiez votre réservation','Rouvrez la fiche et confirmez votre choix de règlement.');
  const {testAck,...order}=input;
  try{
   const result=await startLiveCheckout(env,fetchImpl,kind,context,order);
   if(result.error){
    const reason={FULL:'Ce créneau ou ces places viennent d’être réservés.',GIFT_UNAVAILABLE:'Le bon est indisponible ou déjà utilisé.',GIFT_CHANGED:'Le solde du bon a changé. Appliquez-le à nouveau.',GIFT_SMALL_BALANCE:'Pour un complément inférieur à 0,50 €, choisissez le paiement sur place.',CHANGED:'Le tarif a changé. Rouvrez la fiche.',ALREADY_REQUESTED:'Vérifiez votre première réservation avant de réessayer.'};
    return page(409,'Réservation non confirmée',reason[result.error]||'Ces conditions ne sont plus disponibles. Rouvrez la fiche.');
   }
   return new Response(null,{status:303,headers:{Location:result.url||result.tracking,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
  }catch{return page(503,'Vérification en cours','Vérifiez votre réservation avec la professionnelle avant de recommencer.');}
 }
 if(context?.live||input.liveAck||!familyCheckoutEnabled(env)||!context)return page(423,'Paiement non ouvert','Le paiement en ligne de test n’est pas ouvert pour cette offre.');
 if(input.testAck!==true||input.email!==context.recipient)return page(403,'Parcours de test','Utilisez l’adresse de connexion confirmée de la professionnelle et une carte Stripe de test. Aucune réservation n’a été créée.');
 const c=configFor(env),db=familyRPC(c,fetchImpl),token=await familyCheckoutToken(c.webhook,kind,input.offer,input.request);let row;
 try{
  if(!input.giftCode)await accountReady(env,fetchImpl,context.account);
  const held=await db('naitea_prepare_family_checkout',{p_kind:kind,p_input:{...input,returnHash:await hash(token)}});
  if(held?.code!=='HELD'){
   const messages={FULL:'Ce créneau ou ces places viennent d’être réservés.',CHANGED:'Le tarif ou le mode de règlement a changé. Rouvrez l’offre.',POLICY_CHANGED:'Les conditions ont changé. Rouvrez l’offre.',RATE_LIMIT:'La limite de réservations de test a été atteinte.',TEST_EMAIL_REQUIRED:'Utilisez l’adresse de connexion confirmée de la professionnelle.',ALREADY_REQUESTED:'Une demande existe déjà. Vérifiez le suivi avant de recommencer.',GIFT_UNAVAILABLE:'Ce bon ne peut pas être utilisé pour cet accompagnement.',GIFT_EXHAUSTED:'Ce bon est utilisé en totalité ou réservé pour un paiement en cours.',GIFT_CHANGED:'Le solde du bon a changé. Rechargez la réservation avant de confirmer.',GIFT_SMALL_BALANCE:'Pour un complément inférieur à 0,50 €, choisissez le paiement sur place.'};
   return page(409,'Réservation non confirmée',messages[held?.code]||'Cette réservation de test ne peut pas être préparée.');
  }
  row=validRow(held.checkout,context.owner);if(row.stripe_account!==context.account||row.source_id!==context.offer||row.kind!==kind||row.return_hash!==await hash(token))throw Error('Checkout ownership mismatch');
  if(row.state!=='pending'){await mail(c,db,fetchImpl,row);return new Response(null,{status:303,headers:{Location:FAMILY_CHECKOUT_RETURN+'?t='+token,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}
  if(input.giftCode)await accountReady(env,fetchImpl,context.account);
  if(row.session_id){const current=await recover(c,env,db,fetchImpl,row);return current.url?new Response(null,{status:303,headers:{Location:current.url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}}):page(200,'Vérifier cette réservation','Consultez le suivi de votre paiement.',follow(token));}
  const previousAttempts=row.creation_attempts;row=validRow(await worker(db,'claim',row),context.owner);if(row.creation_attempts!==previousAttempts+1||row.creation_attempts<1||row.creation_attempts>20||Date.parse(row.expires_at)<=Date.now())return page(409,'Paiement à vérifier','Cet essai ne peut plus démarrer un paiement. Consultez son suivi.',follow(token));
  let session;try{session=await stripe(env,fetchImpl,'/v1/checkout/sessions',{account:row.stripe_account,params:familyCheckoutParams(row,c.origin,token),idempotency:'naitea-family-booking-'+row.id});}catch(error){if(error.definiteRejection)await worker(db,'abort',row);throw error;}
  if(!validSession(session,row)||session.status!=='open')throw Error('Invalid Stripe session');const target=safeCheckoutURL(session.url);
  row=validRow(await worker(db,'bind',row,{session:session.id}),context.owner);if(row.session_id!==session.id)throw Error('Missing binding');
  return new Response(null,{status:303,headers:{Location:target,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }catch{return page(503,'Paiement à vérifier',row?'La réponse du service de paiement n’est pas confirmée. Ne recommencez pas la réservation ; utilisez son suivi.':'Le paiement de test ne peut pas être préparé pour le moment. Aucune réservation n’a été confirmée.',row?follow(token):'');}
}

function renderTracking(row,token){
 const title=row.refund_status==='succeeded'||row.gift_cancelled?'Réservation de test annulée':row.review_required?'Paiement à vérifier':row.state==='paid'?'Réservation de test confirmée':row.state==='pending'?'Paiement en attente':'Paiement non finalisé';
 const message=row.gift_cancelled?'La réservation de test est annulée. Le montant utilisé a été recrédité sur le bon.':row.refund_status==='succeeded'?'Le paiement de test a été remboursé. Le créneau ou les places ont été libérés.':row.review_required?'Le paiement est reçu mais la réservation nécessite une vérification par la professionnelle. Ne réservez pas une seconde fois.':row.state==='paid'?(row.gift_cents?'Le bon cadeau et le règlement éventuel du complément ont été vérifiés. ':'Le paiement a été vérifié auprès de Stripe. ')+'La réservation de test apparaît dans l’agenda de la professionnelle. Aucun argent réel débité.':row.state==='pending'?'Le créneau ou les places restent réservés pendant la vérification Stripe. Le retour sur cette page ne suffit pas à confirmer le paiement.': 'La réservation n’a pas été confirmée et le créneau ou les places ont été libérés.';
 const form=(operation,label)=>'<form method="post" action="'+FAMILY_CHECKOUT_RETURN+'?t='+token+'"><input type="hidden" name="operation" value="'+operation+'"><button class="btn'+(operation==='abandon'?' secondary':'')+'" type="submit">'+label+'</button></form>';
 const giftLine=row.gift_cents?'<p>Réglé par bon cadeau : '+esc(money(row.gift_cents))+'</p>':'';
 const recap='<div class="naitea-booking-recap"><h2>'+esc(row.title)+'</h2><p>'+esc(new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(row.starts_at)))+'</p><p>'+row.seats+' place(s) · Total : '+esc(money(row.total_cents))+'</p><p>Montant du paiement de test : '+esc(money(row.amount_cents))+' · Solde prévu sur place : '+esc(money(row.gift_cancelled||row.refund_status==='succeeded'||['expired','failed'].includes(row.state)?0:row.total_cents-row.amount_cents-(row.gift_cents||0)))+'</p>'+giftLine+'</div>';
 const actions=row.state==='pending'?form('verify','Vérifier le paiement')+form('resume','Reprendre le paiement')+form('abandon','Abandonner ce paiement de test'):row.refund_status==='pending'?form('verify','Vérifier le remboursement'):'';
 const mailStatus=row.state==='paid'&&!row.gift_cancelled&&!row.review_required&&row.refund_status!=='succeeded'?'<p>'+({accepted:'La confirmation a été acceptée par le service d’envoi. Vérifiez votre boîte e-mail.',waiting:'La confirmation par e-mail est en préparation.',sending:'La confirmation par e-mail est à vérifier.',uncertain:'L’envoi de l’e-mail reste à vérifier. Aucun second envoi automatique.',failed:'La confirmation par e-mail n’a pas pu être envoyée.'}[row.mail_state]||'')+'</p>':'';
 return page(200,title,message,recap+mailStatus+actions+backLink(row));
}
async function liveReturn(request,env,fetchImpl){
 const u=new URL(request.url),q=u.searchParams,c=liveCheckoutConfig(env);
 const token=q.get('commande'),kind=q.get('type');
 if(!c||u.origin!==c.origin||!HEX.test(token||'')||!['appointment','workshop'].includes(kind)||q.size!==2||!['GET','POST'].includes(request.method))
  return page(404,'Suivi indisponible','Vérifiez le lien reçu.');
 try{
  let action='view';
  if(request.method==='POST'){
   if(request.headers.get('origin')!==u.origin||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return page(403,'Opération refusée','Rouvrez le lien de suivi.');
   action=new URLSearchParams(new TextDecoder().decode(await bytes(request,256))).get('operation');
   if(!['resume','abandon'].includes(action))return page(400,'Choix invalide','Revenez au suivi.');
  }
  const result=await lookupLive(env,fetchImpl,kind,token,action);
  if(!result)return page(404,'Suivi introuvable','Vérifiez le lien reçu.');
  if(result.url)return new Response(null,{status:303,headers:{Location:result.url,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
  const o=result.order,review=o.review_required||o.refund_pending||o.refundRequested&&!o.cancelled;
  const missingSession=o.state==='pending'&&!o.session_id;
  const title=review?'Règlement à vérifier':o.cancelled?'Réservation annulée':o.fulfilled?'Réservation confirmée':missingSession?'Lien de paiement indisponible':'Confirmation en attente';
  const date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(o.starts_at));
  const balance=o.total_cents-o.gift_cents-o.amount_cents;
  const info=review?'Contactez la professionnelle avant tout nouveau paiement.':o.cancelled?
   (o.refunded_cents?'Remboursement confirmé de '+money(o.refunded_cents)+'. ':'')+(o.gift_cents?'La somme réservée sur le bon a été libérée.':''):
   o.fulfilled?'Un récapitulatif de votre réservation vous sera envoyé par e-mail.':
   missingSession?'Aucun paiement n’est confirmé. Nous vérifions si Stripe a ouvert une page de paiement. Actualisez ce suivi dans quelques minutes sans réserver à nouveau.':
   'La réservation sera confirmée après vérification par Stripe. Si vous avez payé, actualisez ce suivi sans repayer.';
  const buttons=!review&&!o.cancelled&&!o.fulfilled?'<p><a class="btn" href="'+esc(u.pathname+u.search)+'">Actualiser le suivi</a></p>'+(canManageCheckout(o)?'<form method="post"><button class="btn" name="operation" value="resume">Reprendre le paiement</button> <button class="btn secondary" name="operation" value="abandon">Annuler cette demande</button></form>':''):'';
  const cardLabel=missingSession?'Montant prévu par carte':'Carte bancaire';
  return page(200,title,info,'<h2>'+esc(o.title)+'</h2><p>'+esc(date)+' · '+esc(money(o.total_cents))+'</p>'+(!o.cancelled?'<p>'+(o.gift_cents?'Bon cadeau · '+money(o.gift_cents)+'<br>':'')+(o.amount_cents?cardLabel+' · '+money(o.amount_cents)+'<br>':'')+'Solde sur place · '+money(balance)+'</p>':'')+buttons);
 }catch{return page(503,'Vérification en cours','Actualisez cette page avant toute nouvelle tentative.');}
}
export function createFamilyCheckoutReturnHandler({fetchImpl=globalThis.fetch,now=Date.now}={}){return async(request,env)=>{
 if(new URL(request.url).searchParams.has('commande'))return liveReturn(request,env,fetchImpl);
 const c=configFor(env),url=new URL(request.url);if(!c||!c.webhook||url.origin!==c.origin)return page(423,'Suivi indisponible','Le suivi des paiements de test n’est pas disponible.');
 const token=url.searchParams.get('t');if(!HEX.test(token||'')||url.searchParams.getAll('t').length!==1||[...url.searchParams.keys()].some(k=>!['t','cancel'].includes(k))||url.searchParams.getAll('cancel').length>1||!['GET','POST'].includes(request.method))return page(400,'Lien de suivi invalide','Reprenez le lien de suivi de votre réservation.');
 if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site'||(request.headers.get('content-type')||'').split(';')[0].trim()!=='application/x-www-form-urlencoded'))return page(403,'Opération refusée','Rouvrez le suivi depuis son lien.');
 const db=familyRPC(c,fetchImpl);
 try{
  let row=await db('naitea_family_checkout_lookup',{p_hash:await hash(token)});if(!row)return page(404,'Suivi introuvable','Ce lien de suivi n’est pas reconnu.');validRow(row);
  if(now()>Date.parse(row.created_at)+365*86400000)return page(410,'Lien de suivi expiré','Contactez votre professionnelle pour retrouver cette réservation.');
  if(request.method==='POST'){
   const form=new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,256))),operation=form.get('operation');
   if([...form.keys()].length!==1||!['verify','resume','abandon'].includes(operation))return page(400,'Opération invalide','Utilisez les boutons du suivi de paiement.');
   const current=await recover(c,env,db,fetchImpl,row,{expire:operation==='abandon',now:now()});row=current.row;
   if(operation==='resume'&&current.url)return new Response(null,{status:303,headers:{Location:current.url,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
  }
  return renderTracking(row,token);
 }catch{return page(503,'Vérification indisponible','Ne réservez pas et ne payez pas une seconde fois. Réessayez la vérification de cette même réservation.',follow(token));}
};}

export function createFamilyCheckoutOwnerHandler({fetchImpl=globalThis.fetch,now=Date.now}={}){return async(request,env)=>{
 const c=configFor(env),url=new URL(request.url),reply=(status,code,data={})=>Response.json({code,...data},{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
 if(!c||!c.webhook)return reply(423,'FAMILY_CHECKOUT_DISABLED');
 if(url.origin!==c.origin||url.search||!['GET','POST'].includes(request.method)||request.headers.get('sec-fetch-site')==='cross-site')return reply(400,'INVALID_REQUEST');
 const bearer=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8200)return reply(401,'AUTH_REQUIRED');
 if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||(request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json'))return reply(403,'ORIGIN_FORBIDDEN');
 try{
  const auth=await fetchImpl(c.url+'/auth/v1/user',{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:c.publishableKey,Authorization:bearer,Accept:'application/json'}});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply(401,'AUTH_REQUIRED');}
  const user=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(auth,65536)));if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,'AUTH_REQUIRED');
  const access=await fetchImpl(c.url+'/rest/v1/rpc/naitea_family_checkout_workspace',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:c.publishableKey,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json'},body:'{}'});
  if(!access.ok){access.body?.cancel().catch(()=>{});return reply(403,'ACCESS_REQUIRED');}
  const model=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(access,262144)));if(model?.owner!==user.id||!Array.isArray(model.checkouts)||model.checkouts.length>30||!Array.isArray(model.links))throw Error('Owner mismatch');
  if(request.method==='GET')return reply(200,'WORKSPACE',model);
  const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,2048)));
  if(input?.action==='billing'){
   if(!plain(input)||Object.keys(input).length!==4||typeof input.enabled!=='boolean'||input.version!==null&&!UUID.test(input.version||'')||input.profileVersion!==null&&!UUID.test(input.profileVersion||''))return reply(400,'INVALID_REQUEST');
   const response=await fetchImpl(c.url+'/rest/v1/rpc/naitea_family_checkout_billing',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:c.publishableKey,Authorization:bearer,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({p_enabled:input.enabled,p_version:input.version,p_profile_version:input.profileVersion})});
   if(!response.ok){response.body?.cancel().catch(()=>{});return reply(409,'BILLING_CHANGED',{error:'Complète ton identité de facturation, puis actualise le suivi avant d’activer les factures.'});}
   return reply(200,'BILLING_SAVED',{owner:user.id,billing:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,16384)))});
  }
  const pdfRequest=input?.action==='document';
  if(!plain(input)||Object.keys(input).length!==(pdfRequest?3:2)||!UUID.test(input.id||'')||!(pdfRequest?['confirmed','cancelled'].includes(input.event):['verify','expire','refund'].includes(input.action))||Object.keys(input).some(k=>!['action','id',...(pdfRequest?['event']:[])].includes(k)))return reply(400,'INVALID_REQUEST');
  const db=familyRPC(c,fetchImpl);let row=await db('naitea_family_checkout_worker',{p_action:'get',p_owner:user.id,p_id:input.id,p_input:{}});if(!row)return reply(404,'NOT_FOUND');validRow(row,user.id);
  if(pdfRequest){
   const attachment=await familyBookingAttachment(familyRPC(c,fetchImpl,1800000),row,input.event);
   if(!attachment)return reply(404,'DOCUMENT_NOT_FOUND');
   return new Response(Uint8Array.from(atob(attachment.content),c=>c.charCodeAt(0)),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+attachment.name+'"','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
  }
  if(input.action==='refund'){
   if(row.state!=='paid'||!PI.test(row.payment_intent||''))return reply(409,'PAYMENT_NOT_PAID');
   if(row.refund_id)row=await saveRefund(c,db,fetchImpl,row,await stripe(env,fetchImpl,'/v1/refunds/'+row.refund_id,{account:row.stripe_account}));
   else{
    const s=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+row.session_id,{account:row.stripe_account});
    if(!validSession(s,row)||s.id!==row.session_id||s.payment_status!=='paid'||s.payment_intent!==row.payment_intent)throw Error('Payment mismatch');
    const refund=await stripe(env,fetchImpl,'/v1/refunds',{account:row.stripe_account,params:new URLSearchParams({payment_intent:row.payment_intent,amount:String(row.amount_cents),'metadata[naitea_kind]':FAMILY_CHECKOUT_KIND,'metadata[naitea_family_checkout_id]':row.id}),idempotency:'naitea-family-booking-refund-'+row.id});
    row=await saveRefund(c,db,fetchImpl,row,refund);
   }
  }else row=(await recover(c,env,db,fetchImpl,row,{expire:input.action==='expire',now:now()})).row;
  return reply(200,'UPDATED',{id:row.id,state:row.state,refund_status:row.refund_status,review_required:row.review_required});
 }catch{return reply(503,'FAMILY_PAYMENT_UNCERTAIN');}
};}

// The shared webhook verifies raw-body HMAC, test mode and connected account
// before dispatching here. Provider objects are fetched again before mutation.
export async function familyCheckoutWebhook(event,env,fetchImpl=globalThis.fetch){
 const c=configFor(env),object=event.data?.object,id=object?.metadata?.naitea_family_checkout_id;
 const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(!c||!c.webhook||event.livemode!==false||!ACCOUNT.test(event.account||'')||object?.metadata?.naitea_kind!==FAMILY_CHECKOUT_KIND||!UUID.test(id||''))return reply(400,{error:'INVALID_EVENT'});
 try{
  const db=familyRPC(c,fetchImpl);let row=await db('naitea_family_checkout_worker',{p_action:'event_get',p_owner:null,p_id:id,p_input:{account:event.account}});if(!row)return reply(200,{received:true,ignored:true});validRow(row);
  if(['refund.created','refund.updated','refund.failed'].includes(event.type)){
   if(!REFUND.test(object.id||''))throw Error('Invalid refund');
   const actual=await stripe(env,fetchImpl,'/v1/refunds/'+object.id,{account:event.account});if(actual.id!==object.id)throw Error('Refund mismatch');
   await saveRefund(c,db,fetchImpl,row,actual,true);return reply(200,{received:true});
  }
  if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type))return reply(200,{received:true,ignored:true});
  if(!SESSION.test(object.id||''))throw Error('Invalid session');const actual=await stripe(env,fetchImpl,'/v1/checkout/sessions/'+object.id,{account:event.account});
  if(actual.id!==object.id||!validSession(actual,row)||row.session_id&&row.session_id!==actual.id)throw Error('Payment mismatch');
  row=await settle(c,env,db,fetchImpl,row,actual,event.type);return reply(200,{received:true,pending:row.state==='pending'});
 }catch{return reply(503,{error:'FAMILY_PAYMENT_UNAVAILABLE'});}
}
