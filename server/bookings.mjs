import {bookingLegalArgs} from './family-booking-tools.mjs';
import {workshopEmail} from './workshop-email.mjs';
import {checkoutEnabled,startWorkshopCheckout} from './workshop-checkout.mjs';
import {reservationBillingEnabled,reservationBillingFields,readReservationBilling,reserveWithBilling} from './reservation-billing.mjs';
import {bookingConfig,bookingRecipientAllowed} from './booking-config.mjs';
import {familyContext,familyPolicyFields,privacyAcknowledged,HEX as POLICY_HEX} from './family-booking-tools.mjs';
import {dispatchFamilyMail} from './family-mail.mjs';
import {familyCheckoutContext,familyCheckoutFields,familyCheckoutBillingFields,startFamilyCheckout} from './family-checkout.mjs';
import {esc,html,bytes,format,SLUG} from './public-workshop.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const HEX=/^[a-f0-9]{64}$/;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const box=(title,message,body='',status=200)=>html(status,title,'<section class="card naitea-booking-panel"><h1>'+esc(title)+'</h1><p>'+esc(message)+'</p>'+body+'</section>');
const error=(message,status=400)=>box('Réservation non confirmée',message,'<p><a class="btn secondary" href="/decouvrir">Revenir à Naïtéa</a></p>',status);
const configError=()=>error('Les réservations en ligne ne sont pas encore ouvertes.',423);
function provider(config,fetchImpl,privileged=false){
 return async(name,args)=>{
  const key=privileged?config.service:config.publishableKey;
  const r=await fetchImpl(config.url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:key,...(!privileged&&key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{}),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args)});
  if(!r.ok){r.body?.cancel().catch(()=>{});throw Error('RPC unavailable');}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,65536)));
 };
}
async function readForm(request){
 if(request.headers.get('origin')!==new URL(request.url).origin)throw Error('origin');
 if((request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')throw Error('format');
 return new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,8192)));
}
const hash=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),n=>n.toString(16).padStart(2,'0')).join('');
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const goBack=slug=>'<a class="btn secondary" href="/atelier/'+slug+'">Revenir à l’atelier</a>';
export function familyDetails(f,controlled=false){
 const clean=(key,max)=>{const s=(f.get(key)||'').normalize('NFC').trim();if(s.length>max||/[\u0000-\u001f\u007f]/.test(s))throw Error('invalid field');return s||null;};
 const first=clean('first_name',60),last=clean('last_name',59);
 let phone=(f.get('phone')||'').replace(/[\s.()-]/g,'');
 if(/^0[1-9]\d{8}$/.test(phone))phone='+33'+phone.slice(1);
 else if(phone.startsWith('00'))phone='+'+phone.slice(2);
 if(!first||!last||!/^\+[1-9]\d{7,14}$/.test(phone)||/^(\d)\1+$/.test(phone.slice(1)))throw Error('invalid parent');
 const coparent=f.get('coparent')==='yes',child=f.get('child')==='yes';
 if(controlled){for(const k of ['first_name','last_name','coparent_first_name','coparent_last_name','child_first_name'])if(f.get(k)&&!/^\p{L}[\p{L} .’'-]*$/u.test(f.get(k)))throw Error('Names only');if(child&&f.get('child_age')&&!/^[0-9]{1,2} (mois|ans)$/.test(f.get('child_age')))throw Error('Age only');}
 return {first_name:first,last_name:last,phone,coparent,coparent_first_name:coparent?clean('coparent_first_name',100):null,coparent_last_name:coparent?clean('coparent_last_name',100):null,child,child_first_name:child?clean('child_first_name',100):null,child_age:child?clean('child_age',40):null,newsletter:f.get('newsletter')==='yes'};
}
function familyFields(){
 return '<h2>Vos coordonnées</h2><div class="naitea-booking-grid"><div class="field"><label for="first_name">Prénom du parent *</label><input id="first_name" name="first_name" autocomplete="given-name" maxlength="60" required></div><div class="field"><label for="last_name">Nom du parent *</label><input id="last_name" name="last_name" autocomplete="family-name" maxlength="59" required></div><div class="field"><label for="parent_email">Adresse email *</label><input id="parent_email" name="parent_email" type="email" autocomplete="email" maxlength="254" required></div><div class="field"><label for="phone">Téléphone *</label><input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" placeholder="06 12 34 56 78" required></div></div><h2>Qui participera à l’atelier ?</h2><label class="naitea-booking-consent"><input type="checkbox" name="coparent" value="yes" data-family-toggle="coparent_fields" aria-controls="coparent_fields"> Un co-parent participera-t-il ?</label><fieldset class="naitea-booking-conditional" id="coparent_fields"><legend>Informations du co-parent (facultatives)</legend><div class="naitea-booking-grid"><div class="field"><label for="coparent_first_name">Prénom du co-parent</label><input id="coparent_first_name" name="coparent_first_name" maxlength="100"></div><div class="field"><label for="coparent_last_name">Nom du co-parent</label><input id="coparent_last_name" name="coparent_last_name" maxlength="100"></div></div></fieldset><label class="naitea-booking-consent"><input type="checkbox" name="child" value="yes" data-family-toggle="child_fields" aria-controls="child_fields"> Un enfant sera-t-il présent ?</label><fieldset class="naitea-booking-conditional" id="child_fields"><legend>Informations de l’enfant (facultatives)</legend><div class="naitea-booking-grid"><div class="field"><label for="child_first_name">Prénom de l’enfant</label><input id="child_first_name" name="child_first_name" maxlength="100"></div><div class="field"><label for="child_age">Âge de l’enfant</label><input id="child_age" name="child_age" maxlength="40" placeholder="Ex. 6 mois"></div></div></fieldset>';
}
const euro=cents=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(cents/100);
export function selectWorkshopPayment(w,choice){
 const mode=w.payment_mode||'onsite';
 if(mode==='choice'){if(!['online','onsite'].includes(choice))throw Error('Choisissez un mode de règlement.');return choice;}
 if(mode==='online'||mode==='deposit')return 'online';
 if(mode==='free'||mode==='onsite')return 'onsite';
 throw Error('Mode de règlement indisponible.');
}
function paymentFields(w,live){
 const mode=w.payment_mode,price=w.price_cents;
 if(!['online','choice','deposit'].includes(mode))return '';
 const deposit=mode==='deposit',choice=mode==='choice';
 if(!Number.isSafeInteger(price)||price<50||deposit&&(!Number.isSafeInteger(w.deposit_cents)||w.deposit_cents<50||w.deposit_cents>=price))throw Error('Invalid price');
 const unit=deposit?w.deposit_cents:price;
 const label=deposit?'Acompte à régler maintenant':choice?'Tarif total de l’atelier':'Montant à régler maintenant';
 const breakdown=deposit?`<div class="naitea-payment-breakdown">
  <div class="naitea-payment-detail"><span>Tarif total de l’atelier</span><strong data-workshop-payment-total>${esc(euro(price))}</strong></div>
  <div class="naitea-payment-detail"><span>Solde à régler le jour de l’atelier</span><strong data-workshop-payment-balance>${esc(euro(price-unit))}</strong></div>
 </div>`:'';
 const methods=choice?`<label class="naitea-coparent-option naitea-payment-option"><input type="radio" name="payment_method" value="online" required> Payer en ligne maintenant</label>
 <label class="naitea-coparent-option naitea-payment-option"><input type="radio" name="payment_method" value="onsite" required> Payer sur place</label>`:
 '<input type="hidden" name="payment_method" value="online">';
 return `<fieldset class="naitea-workshop-payment" data-unit="${unit}" data-total="${price}">
  <legend>Votre règlement</legend>
  <div data-workshop-payment-summary aria-live="polite" aria-atomic="true">
   <div class="naitea-payment-total">
    <span data-workshop-payment-label>${label}</span>
    <strong data-workshop-payment-amount>${esc(euro(unit))}</strong>
   </div>
   ${breakdown}
  </div>
  ${methods}
  <p class="naitea-payment-trust">${live?'Paiement en ligne sécurisé via Stripe.':'Paiement de test uniquement, aucun argent réel débité.'}</p>
 </fieldset>`;
}
export function createBookingHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env,slug=null)=>{
  const c=bookingConfig(env),url=new URL(request.url);
  if(!c||url.origin!==c.origin)return configError();
  if(!['GET','HEAD','POST'].includes(request.method))return error('Méthode non autorisée.',405);
  const publicRPC=provider(c,fetchImpl),privateRPC=provider(c,fetchImpl,true);
  let stage='atelier',committed=false;
  try{
   if(slug===null){
    if(c.mode==='family')return box('Confirmation de réservation','Les réservations sont confirmées depuis la fiche de la professionnelle. Consultez le récapitulatif reçu par email.','',404);
    if(request.method!=='POST')return box('Confirmez votre inscription','Cliquez sur le bouton pour confirmer votre place. Le lien expire après 15 minutes.','<form method="post" action="/reservation/confirmer" id="naitea-confirm-form"><input type="hidden" name="token" id="naitea-confirm-token"><button class="btn" id="naitea-confirm-submit" disabled>Confirmer mon inscription</button><p id="naitea-confirm-status" role="status"></p><noscript>Activez JavaScript pour confirmer votre inscription.</noscript></form><script src="/assets/booking-confirm.js" defer></script>');
    stage='formulaire';
    const f=await readForm(request),t=f.get('token')||'';
    if(!HEX.test(t))return error('Lien invalide ou incomplet.');
    stage='confirmation';
    const result=await privateRPC('naitea_confirm_verified_booking',{p_hash:await hash(t)});
    if(result?.code==='CONFIRMED')return box('Votre inscription est confirmée !','Votre place est réservée. Aucun paiement en ligne n’a été effectué. Conservez le récapitulatif reçu par email.');
    return error('Ce lien est expiré, invalide ou l’atelier n’est plus disponible. Revenez à la page de l’atelier.',409);
   }
   if(typeof slug!=='string'||slug.length>180||!SLUG.test(slug))return error('Atelier indisponible.',404);
   const context=c.mode==='family'?await familyContext(c,fetchImpl,'workshop',slug):null;
   if(c.mode==='family'&&!context)return error('La professionnelle n’a pas ouvert les réservations pour cet atelier.',423);
   const w=await publicRPC('naitea_public_workshop_slug',{p_slug:slug});
   if(!w||c.mode==='family'&&context.offer_id!==w.id||w.slug!==slug||!UUID.test(w.id)||!Number.isFinite(Date.parse(w.starts_at))||Date.parse(w.starts_at)<=Date.now())return error('Cet atelier ne peut plus être réservé.',404);
   const available=await publicRPC('naitea_available_workshop_seats',{p_id:w.id});
   if(!Number.isInteger(available)||available<0)return error('Disponibilités momentanément indisponibles.',503);
   const waiting=available===0,billingRequired=c.mode!=='family'&&reservationBillingEnabled(env)&&w.price_cents>0;
   if(c.mode==='family'&&waiting)return box('Atelier complet','Il ne reste plus de place. Contactez la professionnelle pour connaître les prochaines dates.','<p><a href="'+esc(context.policy.profile_path)+'">Revenir à la fiche professionnelle</a></p>',409);
   const online=['online','deposit'].includes(w.payment_mode),choice=w.payment_mode==='choice';
   const paymentContext=c.mode==='family'&&(online||choice)?await familyCheckoutContext(env,fetchImpl,'workshop',slug,w.id):null;
   if((online||choice)&&!waiting&&!(c.mode==='family'?!!paymentContext:checkoutEnabled(env)))return error(c.mode==='family'?'Cet atelier demande un paiement en ligne, qui n’est pas encore ouvert. Contactez la professionnelle.':'Le paiement en ligne de test n’est pas encore activé. Aucun paiement ni inscription n’a été effectué.',423);
   const {date,location,price}=format(w);
   const recap=esc(w.title)+' · '+esc(date)+' · '+esc(location)+' · '+esc(price)+(w.pricing_unit==='duo'?' / duo parent-enfant':' / personne');
   if(request.method!=='POST'){
    const seatsField='<label for="seats">'+(w.pricing_unit==='duo'?'Nombre de places (duos)':'Nombre de places (personnes)')+'</label><select id="seats" name="seats">'+Array.from({length:Math.min(waiting?w.capacity:available,10)},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'</option>').join('')+'</select>';
    const payment=waiting?'':paymentFields(w,paymentContext?.live===true);
    const details=payment?seatsField+payment+familyFields():familyFields()+seatsField;
    const fields='<div class="naitea-booking-recap"><strong>'+recap+'</strong><p>'+(waiting?'Atelier complet · Liste d’attente':available+' place(s) disponible(s)')+'</p></div><form class="naitea-booking-form" method="post" action="/atelier/'+slug+'/reserver"><input type="hidden" name="request_key" value="'+crypto.randomUUID()+'"><input type="hidden" name="mode" value="'+(waiting?'waitlist':'booking')+'">'+details+(!waiting?(c.mode==='family'?familyCheckoutBillingFields(paymentContext):billingRequired?reservationBillingFields():''):'')+'<h2>Vos préférences</h2>'+(waiting?'<p>Vos coordonnées seront transmises à la professionnelle pour gérer votre demande de place. Aucun abonnement aux actualités.</p>':'<label class="naitea-booking-consent"><input type="checkbox" name="newsletter" value="yes"> J’accepte de recevoir par email les actualités et prochains ateliers de cette professionnelle (facultatif).</label><p>Les informations de participation et vos coordonnées seront transmises à la professionnelle lors de votre inscription et utilisées pour organiser votre atelier. Les emails pratiques sont indépendants de votre choix de recevoir les actualités. '+(paymentContext?.live?'':'Aucun envoi commercial n’est activé dans cette version de test.')+'</p>')+'<label class="naitea-booking-consent"><input type="checkbox" name="ack" value="yes" required> J’ai compris que mes coordonnées sont utilisées pour cette réservation.</label><div class="cf-turnstile" data-sitekey="'+esc(c.site)+'" data-action="workshop_booking"></div><button class="btn" type="submit">'+(waiting?'Rejoindre la liste d’attente':online?'Continuer vers le paiement sécurisé':choice?'Continuer la réservation':'Confirmer mon inscription')+'</button><p class="fine">'+(waiting?'Aucune place n’est réservée. La professionnelle pourra vous recontacter si une place se libère. Aucun paiement.':online?'Vos places seront temporairement réservées pendant le paiement. Vous recevrez la confirmation après vérification du règlement.'+(paymentContext?.live?'':' Aucun argent réel n’est débité en mode test.'):choice?'Choisissez votre mode de règlement. Si vous payez en ligne, la confirmation suit la vérification Stripe. Si vous payez sur place, la réservation est confirmée sans débit.':'Votre inscription est confirmée immédiatement si une place est disponible. Vérifiez votre adresse email pour recevoir votre récapitulatif. Aucun paiement en ligne.')+'</p></form><script src="/assets/booking-family.js" defer></script><script src="/assets/family-checkout-form.js" defer></script><script src="/assets/booking-billing.js" defer></script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>';
    return box(c.mode==='family'?'Réserver votre atelier':waiting?'Rejoindre la liste d’attente — test':'Réserver un atelier — test',c.mode==='family'?'Choisissez vos places et renseignez vos coordonnées. Aucun compte parent n’est nécessaire.':'Version de test : seules les inscriptions avec l’adresse email autorisée sont acceptées. N’utilisez pas de données réelles de familles.',c.mode==='family'?(paymentContext?.live?fields.replace(' Aucun argent réel n’est débité en mode test.',''):fields).replace(/<h2>Vos préférences<\/h2>[\s\S]*?<label class="naitea-booking-consent"><input type="checkbox" name="ack"/,familyPolicyFields(context.policy,!!paymentContext&&!paymentContext.live,paymentContext?.live)+(paymentContext?'<input type="hidden" name="payment_quote" value="'+esc(w.payment_mode+':'+(w.deposit_cents??''))+'">'+familyCheckoutFields(paymentContext):'')+'<input type="hidden" name="price" value="'+w.price_cents+'"><label class="naitea-booking-consent"><input type="checkbox" name="ack"'):fields);
   }
   stage='formulaire';
   const f=await readForm(request),email=(f.get('parent_email')||'').trim().toLowerCase(),seats=Number(f.get('seats')),key=f.get('request_key')||'',challenge=f.get('cf-turnstile-response')||'';
   let details;try{if(c.mode==='family'&&([...new Set(f.keys())].some(k=>f.getAll(k).length!==1)||f.get('mode')!=='booking'))throw Error();details=familyDetails(f,c.privacyEnabled);}catch{return error('Renseignez un prénom, un nom et un téléphone valides, et vérifiez les autres informations.');}
   if(email.length>254||!EMAIL.test(email)||!Number.isInteger(seats)||seats<1||seats>10||!UUID.test(key)||f.get('ack')!=='yes'||!challenge||challenge.length>2048)return error('Vérifiez les informations et recommencez depuis la fiche de l’atelier.');
   if(!bookingRecipientAllowed(c,email))return error(c.mode==='family'?'Renseignez une adresse email valide.':'Les inscriptions sont limitées à une adresse de test autorisée.',403);
   if(c.mode==='family'){details.newsletter=false;if(!privacyAcknowledged(f))return error('Lisez la politique de confidentialité et confirmez en avoir pris connaissance.');if(f.getAll('policy_ack').length!==1||f.get('policy_ack')!=='yes'||f.getAll('policy_version').length!==1||!POLICY_HEX.test(f.get('policy_version')||''))return error('Lisez et acceptez les conditions d’annulation avant de réserver.');}
   let billing;try{billing=readReservationBilling(f,c.mode==='family'?paymentContext?.invoice===true&&f.get('payment_method')==='online'&&f.get('mode')!=='waitlist':billingRequired&&f.get('mode')!=='waitlist');}catch{return error('Renseignez une adresse de facturation complète en France, ou indiquez votre opposition.');}
   stage='anti-spam';
   const verify=await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret:c.secret,response:challenge})});
   if(!verify.ok)return error('La vérification anti-spam est indisponible. Réessayez.',503);
   const checked=JSON.parse(new TextDecoder().decode(await bytes(verify,16384)));
   if(checked.success!==true||checked.hostname!==url.hostname||checked.action!=='workshop_booking')return error('La vérification anti-spam a échoué. Revenez au formulaire.',403);
   stage='enregistrement';
   if(f.get('mode')==='waitlist'){
    details.newsletter=false;
    const result=await privateRPC('naitea_join_waitlist',{p_workshop_id:w.id,p_parent_email:email,p_seats:seats,p_request_key:key,p_details:details});
    if(result?.code==='PLACES_AVAILABLE')return box('Une place est disponible !','Revenez au formulaire pour confirmer votre réservation. Aucune place n’a encore été réservée.',goBack(slug),409);
    if(result?.code==='ALREADY_REQUESTED')return box('Demande déjà enregistrée','Une demande existe déjà pour cet atelier. Aucune nouvelle demande n’a été ajoutée.',goBack(slug));
    if(result?.code==='RATE_LIMIT')return error('Trop de demandes. Réessayez plus tard.',429);
    if(result?.code!=='WAITLISTED')return error('Impossible de rejoindre la liste d’attente.',409);
    let accepted=false;
    try{
     const mail=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{'api-key':c.brevo,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{name:'Naïtéa',email:c.sender},to:[{email}],...workshopEmail('waiting',w,details.first_name,seats)})});
     accepted=mail.ok;mail.body?.cancel().catch(()=>{});
    }catch{}
    return box('Vous êtes sur liste d’attente !','Votre demande est enregistrée. Aucune place n’est réservée. '+(accepted?'Un email récapitulatif a été envoyé.':'L’envoi de l’email n’a pas pu être confirmé.'),goBack(slug));
   }
   let selected;try{selected=selectWorkshopPayment(w,f.get('payment_method'));}catch{return error('Choisissez un mode de règlement valide.');}
   if(c.mode==='family'&&(online||choice)&&f.get('payment_quote')!==w.payment_mode+':'+(w.deposit_cents??''))return error('Le tarif ou le mode de règlement a changé. Rouvrez l’atelier avant de réserver.',409);
   if(selected==='online'){
    stage='paiement';
    if(c.mode==='family')return startFamilyCheckout({env,fetchImpl,kind:'workshop',context:paymentContext,input:{offer:w.id,request:key,email,seats,details,price:Number(f.get('price')),mode:w.payment_mode,deposit:w.deposit_cents??null,policy:f.get('policy_version'),privacy:f.get('privacy_version'),...(billing?{billing}:{}),...(paymentContext?.live?{liveAck:f.getAll('payment_live_ack').length===1&&f.get('payment_live_ack')==='yes'}:{}),testAck:f.getAll('payment_test_ack').length===1&&f.get('payment_test_ack')==='yes',legal:c.privacyEnabled?bookingLegalArgs(f):null}});
    return await startWorkshopCheckout({c,env,fetchImpl,w,email,seats,key,details,billing});
   }
   const t=token();
   const args={p_workshop_id:w.id,p_parent_email:email,p_seats:seats,p_request_key:key,p_hash:await hash(t),p_details:details};
   if(c.mode==='family'){args.p_policy_version=f.get('policy_version');args.p_price=Number(f.get('price'));if(!Number.isSafeInteger(args.p_price)||args.p_price<0)return error('Rouvrez la fiche pour vérifier le tarif.');}
   const result=c.mode==='family'?await privateRPC(c.privacyEnabled?'naitea_privacy_book_family_workshop':'naitea_book_family_workshop_with_privacy',{...args,p_privacy_version:f.get('privacy_version'),...(c.privacyEnabled?bookingLegalArgs(f):{})}):billing?await reserveWithBilling(privateRPC,'workshop',args,billing):await privateRPC('naitea_instant_full_booking',args);
   if(result?.code==='FULL')return box('Atelier complet',c.mode==='family'?'Il ne reste pas assez de places. Contactez la professionnelle pour connaître les prochaines dates.':'Il ne reste pas assez de places. Revenez à la fiche de l’atelier pour vérifier les disponibilités et rejoindre la liste d’attente si l’atelier est complet.',goBack(slug),409);
   if(result?.code==='RATE_LIMIT')return error('Trop de demandes. Réessayez plus tard.',429);
   if(result?.code==='POLICY_CHANGED'||result?.code==='CHANGED')return error('Le tarif ou les conditions ont changé. Rouvrez la fiche avant de réserver.',409);
   if(result?.code==='ALREADY_REQUESTED')return box('Demande déjà enregistrée','Une demande existe déjà pour cet atelier. Vérifiez votre boîte email ou contactez la professionnelle. Aucune nouvelle place n’a été réservée.',goBack(slug));
   if(result?.code!=='CONFIRMED'||result.send!==true)return error('Impossible de réserver cet atelier pour le moment.',409);
   // Booking is committed before the email. Provider failure cannot undo confirmation.
   committed=true;stage='email';
   let accepted=false;
   if(c.mode==='family'){accepted=(await dispatchFamilyMail({config:c,fetchImpl,kind:'workshop',entity:result.id})).accepted>0;}else try{
    const mail=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{'api-key':c.brevo,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{name:'Naïtéa',email:c.sender},to:[{email}],...workshopEmail('confirmed',w,details.first_name,seats)})});
    accepted=mail.ok;mail.body?.cancel().catch(()=>{});
   }catch{}
   return box('Votre inscription est confirmée !',accepted?'Votre place est réservée. Un email récapitulatif a été pris en charge par le service d’envoi.':'Votre place est réservée, mais l’envoi de l’email récapitulatif n’a pas pu être confirmé. Ne réservez pas une seconde fois ; conservez le récapitulatif ci-dessous.', '<div class="naitea-booking-recap"><strong>'+recap+'</strong><p>'+seats+' place(s) · Aucun paiement en ligne.</p></div>'+goBack(slug));
  }catch{
   // Never expose provider errors, secrets, request content or family data.
   if(committed)return box('Inscription enregistrée','Votre réservation a été enregistrée. Contactez la professionnelle pour obtenir le récapitulatif.',slug?goBack(slug):'');
   if(stage==='formulaire')return error('Le formulaire n’a pas pu être vérifié. Rouvrez la page de réservation et réessayez. (FORM)',400);
   return error('Le service est momentanément indisponible. Aucune inscription n’est confirmée par cette page. (Étape : '+stage+')',503);
  }
 };
}
