import {bookingLegalArgs} from './family-booking-tools.mjs';
import { searchRelated } from './search-index.mjs';
import metadata from './public-metadata.cjs';
import structuredData from './structured-data.cjs';
import {refreshCalendarForBooking} from './google-calendar.mjs';
import description from '../assets/offer-description.js';
import {reservationBillingEnabled,reservationBillingFields,readReservationBilling,reserveWithBilling} from './reservation-billing.mjs';
import {bookingConfig,bookingRecipientAllowed} from './booking-config.mjs';
import {familyContext,familyPolicyFields,privacyAcknowledged,readVisitAddress,visitAddressFields,HEX} from './family-booking-tools.mjs';
import {dispatchFamilyMail} from './family-mail.mjs';
import {esc,html,bytes,headers} from './public-workshop.mjs';
import {familyDetails} from './bookings.mjs';
import {checkoutEnabled} from './workshop-checkout.mjs';
import {startAppointmentCheckout} from './appointment-checkout.mjs';
import {appointmentEmail} from './workshop-email.mjs';
import {liveRequested} from './live-checkout.mjs';
import {giftRedemptionEnabled} from './gift-checkout.mjs';
import {familyCheckoutContext,familyCheckoutFields,familyCheckoutBillingFields,startFamilyCheckout} from './family-checkout.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MODES={practice:'En cabinet',home:'À domicile',video:'En visio',phone:'Par téléphone'};
const ZONE='Europe/Paris';
const money=v=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(v/100);
const time=v=>new Intl.DateTimeFormat('fr-FR',{timeZone:ZONE,hour:'2-digit',minute:'2-digit'}).format(new Date(v));
function dayOf(value=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function plusDay(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;}
const dateLabel=v=>new Intl.DateTimeFormat('fr-FR',{timeZone:ZONE,dateStyle:'full',timeStyle:'short'}).format(new Date(v));
const optionLabel=s=>[MODES[s.modality],s.location_label,s.location_details].filter(Boolean).join(' · ');
const box=(title,message,body='',status=200)=>html(status,title,'<section class="card naitea-booking-panel"><h1>'+esc(title)+'</h1><p>'+esc(message)+'</p>'+body+'</section>');
const SLUG=/^accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publicPath=link=>SLUG.test(link)?'/'+link:'/accompagnement/'+link;
const back=link=>'<a class="btn secondary" href="'+publicPath(link)+'">Revenir à l’accompagnement</a>';
function fail(link,message,status=400){return box('Réservation non confirmée',message,back(link),status);}
function validService(s){return s&&typeof s.title==='string'&&s.title.length<=120&&Number.isInteger(s.price_cents)&&s.price_cents>=0&&Number.isInteger(s.duration_minutes)&&s.duration_minutes>=15&&s.duration_minutes<=480&&Array.isArray(s.slots)&&s.slots.length<=384;}
function validSlot(s){return s&&UUID.test(s.rule_id)&&Object.hasOwn(MODES,s.modality)&&Number.isFinite(Date.parse(s.starts_at))&&Number.isFinite(Date.parse(s.ends_at));}
const familyFields='<h2>Vos coordonnées</h2><div class="naitea-booking-grid"><div class="field"><label for="first_name">Prénom *</label><input id="first_name" name="first_name" maxlength="60" autocomplete="given-name" required></div><div class="field"><label for="last_name">Nom *</label><input id="last_name" name="last_name" maxlength="59" autocomplete="family-name" required></div><div class="field"><label for="email">Email *</label><input id="email" type="email" name="parent_email" maxlength="254" autocomplete="email" required></div><div class="field"><label for="phone">Téléphone *</label><input id="phone" name="phone" type="tel" maxlength="30" autocomplete="tel" required></div></div>';
export const COPARENT_LABELS=Object.freeze({yes:'Oui',no:'Non',unsure:'Je ne sais pas'});
export function validCoparent(value){return typeof value==='string'&&Object.hasOwn(COPARENT_LABELS,value);}
const giftBookingFields='<fieldset class="naitea-coparent naitea-gift-booking"><legend>Utiliser un bon cadeau</legend><label class="field"><span>Code du bon cadeau</span><input name="gift_code" autocomplete="off" maxlength="37" placeholder="TEST-…"></label><button class="btn secondary" type="button" data-gift-booking-apply>Appliquer mon bon</button><button class="btn secondary" type="button" data-gift-booking-remove hidden>Retirer le bon</button><p data-gift-booking-status role="status"></p><input name="gift_expected" type="hidden" disabled><div data-gift-booking-balance hidden></div></fieldset>';
const coparentFields='<fieldset class="naitea-coparent"><legend>Votre coparent sera-t-il présent au rendez-vous ? *</legend>'+Object.entries(COPARENT_LABELS).map(([v,label])=>'<label class="naitea-coparent-option"><input type="radio" name="coparent" value="'+v+'" required> '+label+'</label>').join('')+'</fieldset>';
function shiftMonth(month,n){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);}
const longDay=day=>new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
function calendarHref(link,params,embed){const p=new URLSearchParams(params);if(embed)p.set('embed','1');return publicPath(link)+'?'+p.toString();}
export function renderAppointmentCalendar(link,day,month,availability,today,embed=false){
 const first=new Date(month+'-01T12:00:00Z'),padding=(first.getUTCDay()+6)%7,count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const available=new Map(availability.map(a=>[a.date,a.modalities.filter(m=>Object.hasOwn(MODES,m))]));
 const min=today.slice(0,7),max=plusDay(today,365).slice(0,7),prev=shiftMonth(month,-1),next=shiftMonth(month,1);
 const arrow=(m,label,enabled,icon)=>enabled?'<a class="btn secondary small" href="'+esc(calendarHref(link,{month:m},embed))+'#naitea-reservation'+'" aria-label="'+label+'">'+icon+'</a>':'<span class="btn secondary small naitea-cal-disabled" aria-disabled="true">'+icon+'</span>';
 const days=Array.from({length:padding},()=>'<span aria-hidden="true"></span>');
 for(let n=1;n<=count;n++){const date=month+'-'+String(n).padStart(2,'0'),modes=available.get(date),label=longDay(date);
 if(modes?.length){const selected=date===day;days.push('<a class="naitea-cal-day'+(selected?' is-selected':'')+'" href="'+esc(calendarHref(link,{date},embed))+'#naitea-reservation'+'" aria-label="'+esc(label+' : '+modes.map(m=>MODES[m]).join(', '))+'"'+(selected?' aria-current="date"':'')+'><span>'+n+'</span><span class="naitea-cal-dots" aria-hidden="true">'+modes.map(m=>'<i class="dot-'+m+'"></i>').join('')+'</span></a>');}
 else days.push('<span class="naitea-cal-day naitea-cal-disabled" aria-label="'+esc(label+' : indisponible')+'" aria-disabled="true">'+n+'</span>');}
 const monthName=new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
 return '<section class="v9-booking-calendar naitea-real-calendar" aria-label="Agenda des rendez-vous"><div class="v8-toolbar naitea-cal-toolbar">'+arrow(prev,'Mois précédent',prev>=min,'←')+'<h3>'+esc(monthName)+'</h3>'+arrow(next,'Mois suivant',next<=max,'→')+'</div><div class="v9-month naitea-cal-month">'+['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d=>'<span class="v9-day-label">'+d+'</span>').join('')+days.join('')+'</div><div class="naitea-cal-legend">'+Object.entries(MODES).filter(([m])=>availability.some(a=>a.modalities.includes(m))).map(([m,label])=>'<span><i class="dot-'+m+'"></i>'+esc(label)+'</span>').join('')+'</div><p class="fine">'+(available.size?'Les dates en couleur disposent de créneaux. Choisissez une journée.':'Aucun créneau disponible ce mois-ci. Vous pouvez consulter le mois suivant.')+'</p></section>';
}
const slotKey=v=>v.rule_id+'|'+v.modality+'|'+v.starts_at;
export function bookingSelection(slots,start,choice){
 const groups=new Map();for(const v of slots.filter(validSlot)){if(!groups.has(v.starts_at))groups.set(v.starts_at,{start:v.starts_at,end:v.ends_at,rows:[]});groups.get(v.starts_at).rows.push(v);}
 const group=groups.get(start)||null,selected=group?.rows.find(v=>slotKey(v)===choice)||null;
 return {groups:[...groups.values()].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)),group,selected};
}
export function appointmentPaymentFields(s){
 const mode=s.payment_mode||'onsite';
 if(!['online','choice','deposit'].includes(mode))return '';
 const total=s.price_cents,amount=mode==='deposit'?s.deposit_cents:total;
 const line=(label,cents)=>'<div class="naitea-payment-detail"><span>'+esc(label)+'</span><strong>'+esc(money(cents))+'</strong></div>';
 const option=(value,label,detail,cents)=>'<label class="naitea-coparent-option naitea-payment-option"><input type="radio" name="payment_method" value="'+value+'" required><span class="naitea-payment-option-copy"><strong>'+esc(label)+'</strong><small>'+esc(detail)+'</small></span><strong class="naitea-payment-option-amount">'+esc(money(cents))+'</strong></label>';
 const breakdown=mode==='choice'?'<div class="naitea-payment-total"><span>Tarif total du rendez-vous</span><strong>'+esc(money(total))+'</strong></div>'+option('online','Payer en ligne','À régler maintenant',total)+option('onsite','Payer sur place','Aucun débit maintenant',0)+'<p class="naitea-payment-balance-note">En choisissant le paiement sur place, vous réglerez '+esc(money(total))+' lors du rendez-vous.</p>':
 '<input type="hidden" name="payment_method" value="online"><div class="naitea-payment-total"><span>'+ (mode==='deposit'?'Acompte à régler maintenant':'Montant à régler maintenant')+'</span><strong>'+esc(money(amount))+'</strong></div>'+(mode==='deposit'?'<div class="naitea-payment-breakdown">'+line('Tarif total du rendez-vous',total)+line('Solde à régler sur place',total-amount)+'</div>':'');
 return '<fieldset class="naitea-coparent naitea-appointment-payment"><legend>Votre règlement</legend>'+breakdown+'<p class="naitea-payment-trust"><strong>Paiement sécurisé via Stripe</strong><span>Mode test · aucun argent réel débité.</span></p></fieldset>';
}
export const appointmentPaymentQuote=s=>(s.payment_mode||'onsite')+':'+(s.deposit_cents??'');
export function selectAppointmentPayment(mode,selection){if(mode==='choice'){if(!['online','onsite'].includes(selection))throw Error('choice');return selection;}if(['online','deposit'].includes(mode))return 'online';if(['free','onsite',undefined,null].includes(mode))return 'onsite';throw Error('mode');}
export function renderAppointmentForm(s,link,day,c,requestKey,today=dayOf(),calendar=null,embed=false,start='',choice='',billingEnabled=false){
 const provider=c.professionalPath?'<a href="'+esc(c.professionalPath)+'">'+esc(s.business_name)+'</a>':esc(s.business_name);
 const {groups,group,selected}=bookingSelection(s.slots,start,choice),path=publicPath(link);
 const real=c.mode==='family',policy=real?familyPolicyFields(c.familyPolicy,c.familyPaymentTest,c.liveCheckout):'',visit=real&&selected?.modality==='home'?visitAddressFields():'';
 const href=(params,frame=embed)=>esc(calendarHref(link,params,frame))+'#naitea-reservation';
 const cal=renderAppointmentCalendar(link,day,calendar?.month||day.slice(0,7),calendar?.availability||(groups.length?[{date:day,modalities:[...new Set(s.slots.filter(validSlot).map(v=>v.modality))]}]:[]),today,embed);
 const times='<section class="naitea-slot-details"><h3>'+esc(longDay(day))+'</h3><p>2. Choisissez votre horaire</p>'+(groups.length?'<div class="naitea-book-time-grid">'+groups.map(g=>'<a class="naitea-book-time'+(group?.start===g.start?' is-selected':'')+'" href="'+href({date:day,time:g.start})+'"'+(group?.start===g.start?' aria-current="true"':'')+'>'+esc(time(g.start))+'</a>').join('')+'</div>':'<p>Aucun créneau disponible ce jour. Choisissez une autre date.</p>')+'</section>';
 const choices=group?'<section class="naitea-book-modes"><h3>3. Choisissez votre modalité</h3><p>'+esc(time(group.start)+' – '+time(group.end))+'</p><div class="naitea-mode-list">'+group.rows.map(v=>'<a class="naitea-mode-choice dot-bg-'+v.modality+(selected&&slotKey(selected)===slotKey(v)?' is-selected':'')+'" href="'+href({date:day,time:group.start,slot:slotKey(v)})+'"'+(selected&&slotKey(selected)===slotKey(v)?' aria-current="true"':'')+'><span class="naitea-mode-radio" aria-hidden="true"></span><span>'+esc(optionLabel(v))+'</span></a>').join('')+'</div></section>':'';
 const summary=selected?'<div class="naitea-booking-recap naitea-selected-recap"><strong>'+esc(longDay(day)+' · '+time(selected.starts_at)+' – '+time(selected.ends_at))+'</strong><p>'+esc(optionLabel(selected))+'</p><a href="'+href({date:day,time:group.start})+'">Modifier mon choix</a></div>':'';
 const layout='<div class="v9-booking-layout naitea-real-booking naitea-calendar-steps"><div><h3>1. Choisissez votre date</h3>'+cal+'</div><div class="naitea-booking-side">'+times+choices+'</div></div>';
 let booking;
 if(embed)booking=layout+(selected?summary+'<a class="btn" href="'+href({date:day,time:group.start,slot:slotKey(selected)},false)+'" target="_blank" rel="noopener noreferrer">Continuer ma réservation</a>':'');
 else if(selected)booking=summary+'<form class="naitea-booking-form" method="post" action="'+path+'"><input type="hidden" name="request_key" value="'+esc(requestKey)+'"><input type="hidden" name="price" value="'+s.price_cents+'"><input type="hidden" name="duration" value="'+s.duration_minutes+'"><input type="hidden" name="payment_quote" value="'+esc(appointmentPaymentQuote(s))+'"><input type="hidden" name="slot" value="'+esc(slotKey(selected))+'"><div class="naitea-appointment-contact">'+familyFields+coparentFields+visit+policy+(c.familyInvoice?familyCheckoutBillingFields({invoice:true}):billingEnabled&&s.price_cents>0?reservationBillingFields():'')+'<label class="naitea-booking-consent"><input type="checkbox" name="ack" value="yes" required> J’ai compris que mes coordonnées seront transmises à la professionnelle et utilisées pour organiser ce rendez-vous.</label><p>Pour une visio, votre lien sera envoyé par email dès sa préparation par la professionnelle.</p><div class="cf-turnstile" data-sitekey="'+esc(c.site)+'" data-action="appointment_booking"></div>'+(c.giftRedemption?(c.liveCheckout?giftBookingFields.replace('TEST-…','NTA-…'):giftBookingFields):'')+(c.liveCheckout?appointmentPaymentFields(s).replace('Mode test · aucun argent réel débité.','Paiement par carte sur la page de Stripe.'):appointmentPaymentFields(s))+(c.familyPaymentTest||c.liveCheckout||c.giftRedemption?familyCheckoutFields({live:c.liveCheckout}):'')+'<button class="btn" type="submit">'+(s.payment_mode==='online'?'Payer '+esc(money(s.price_cents))+' et réserver':s.payment_mode==='deposit'?'Régler mon acompte de '+esc(money(s.deposit_cents)):s.payment_mode==='choice'?'Continuer la réservation':'Confirmer mon rendez-vous')+'</button></div></form><script src="/assets/booking-billing.js" defer></script><script src="/assets/family-checkout-form.js" defer></script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>';
 else booking=layout+(choice?'<p role="status">Ce créneau ou cette modalité n’est plus disponible. Choisissez un autre rendez-vous.</p>':'');
 return '<section class="card naitea-booking-panel naitea-public-appointment">'+(s.cover_path?'<img class="naitea-public-cover" src="'+path+'/photo" alt="Photo de présentation de '+esc(s.title)+'">':'')+'<h1>'+esc(s.title)+'</h1>'+(s.business_name?'<p>Avec '+provider+'</p>':'')+'<div class="naitea-service-price-banner"><div><span>Tarif de la séance</span><strong>'+esc(money(s.price_cents))+'</strong></div><div><span>Durée</span><strong>'+s.duration_minutes+' min</strong></div></div><div class="naitea-public-description naitea-formatted-description">'+description.render(s.description)+'</div>'+(s.audience?'<p><strong>Pour qui ?</strong> '+esc(s.audience)+'</p>':'')+(s.extra?'<p>'+esc(s.extra)+'</p>':'')+(s.travel_fees?'<p>Des frais de déplacement peuvent s’ajouter pour une séance à domicile ; montant à confirmer avec la professionnelle.</p>':'')+'<div id="naitea-reservation"><h2>'+(selected&&!embed?'Finalisez votre rendez-vous':'Choisissez votre rendez-vous')+'</h2><p>Horaires de Paris. '+(real?'Vos coordonnées sont utilisées pour organiser ce rendez-vous. ':'Version de test : coordonnées fictives et email de test uniquement. ')+(['online','choice','deposit'].includes(s.payment_mode)?(c.liveCheckout?'Vous pourrez vérifier votre règlement avant de payer.':'Aucun argent réel débité.'):'Aucun paiement en ligne.')+'</p>'+booking+'</div></section>'+(c.giftRedemption&&!embed?'<script src="/assets/gift-booking.js" defer></script>':'');
}
export function createPublicAppointmentHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env,link,photo=false,setSchema)=>{
  const c=bookingConfig(env),url=new URL(request.url);
  if(!(UUID.test(link)||SLUG.test(link)&&link.length<=180)||!c||url.origin!==c.origin||c.mode!=='family'&&c.testEmail!=='contact@naitea.fr')return photo?new Response(null,{status:404,headers}):box('Accompagnement indisponible','Ce lien de réservation n’est pas actif.','',404);
  if(!['GET','HEAD','POST'].includes(request.method)||photo&&request.method==='POST')return new Response(null,{status:405,headers});
  const call=(u,opts)=>fetchImpl(u,{redirect:'manual',signal:AbortSignal.timeout(10000),...opts});
  const rpc=async(name,args,options)=>{const r=await call(c.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:c.service,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args),...options});if(!r.ok){r.body?.cancel().catch(()=>{});throw Error('RPC');}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,524288)));};
  let committed=false;
  try{
   const resolved=await rpc('naitea_resolve_appointment_link',{p_path:link});
   if(!resolved||!UUID.test(resolved.link))return photo?new Response(null,{status:404,headers}):box('Accompagnement indisponible','Ce lien n’est plus actif.','',404);
   const context=c.mode==='family'?await familyContext(c,fetchImpl,'appointment',link):null;
   if(c.mode==='family'&&!context)return photo?new Response(null,{status:404,headers}):box('Réservations non ouvertes','La professionnelle n’a pas ouvert les réservations pour cet accompagnement.','',423);
   const keyLink=resolved.link,canonical=typeof resolved.slug==='string'&&SLUG.test(resolved.slug)&&resolved.slug.length<=180?resolved.slug:keyLink;
   if(request.method!=='POST'&&link!==canonical)return new Response(null,{status:302,headers:{...headers,Location:publicPath(canonical)+(photo?'/photo':'')+url.search}});
   link=canonical;
   if(photo){
    const s=await rpc('naitea_public_appointment_service',{p_link:keyLink,p_day:null});
    const parts=String(s?.cover_path||'').split('/');
    if(!validService(s)||parts.length!==2||!UUID.test(parts[0])||!parts[1].endsWith('.jpg')||!UUID.test(parts[1].slice(0,-4)))return new Response(null,{status:404,headers});
    const r=await call(c.url+'/storage/v1/object/authenticated/naitea-service-covers/'+parts.join('/'),{headers:{apikey:c.service}});
    if(!r.ok||r.headers.get('content-type')?.split(';')[0]!=='image/jpeg'){r.body?.cancel().catch(()=>{});return new Response(null,{status:404,headers});}
    const data=await bytes(r,2097152);if(data.length<4||data[0]!==255||data[1]!==216||data[2]!==255)return new Response(null,{status:404,headers});return new Response(request.method==='HEAD'?null:data,{headers:{...headers,'Content-Type':'image/jpeg'}});
   }
   if(request.method!=='POST'){
    const today=dayOf(),requested=url.searchParams.get('date'),month=url.searchParams.get('month')||(requested?requested.slice(0,7):today.slice(0,7)),embed=url.searchParams.get('embed')==='1',max=plusDay(today,365);
    if(!/^\d{4}-\d{2}$/.test(month)||!validDay(month+'-01')||month<today.slice(0,7)||month>max.slice(0,7)||requested&&(!validDay(requested)||requested<today||requested>max||requested.slice(0,7)!==month))return fail(link,'Choisissez une date comprise dans les 365 prochains jours.');
    if(c.mode==='family')await refreshCalendarForBooking(env,fetchImpl,keyLink);
    const available=await rpc('naitea_public_appointment_month',{p_link:keyLink,p_month:month+'-01'});
    if(available===null)return box('Accompagnement indisponible','Ce lien n’est plus actif.','',404);
    if(!Array.isArray(available)||available.length>31||available.some(a=>!validDay(a.date)||a.date.slice(0,7)!==month||!Array.isArray(a.modalities)))throw Error('Calendar');
    const day=requested||available[0]?.date||(month===today.slice(0,7)?today:month+'-01');
    const s=await rpc('naitea_public_appointment_service',{p_link:keyLink,p_day:day});
    if(!validService(s))return box('Accompagnement indisponible','Ce lien n’est plus actif.','',404);
    const start=url.searchParams.get('time')||'',choice=url.searchParams.get('slot')||'';
    if(start.length>50||choice.length>150)return fail(link,'Choisissez un créneau valide.');
    const canonicalURL = url.origin + publicPath(link);
    const modalities = [...new Set(s.modalities?.length ? s.modalities : available.flatMap(item => item.modalities))];
    const modality = modalities.length === 1 ? modalities[0] : undefined;
    const locationPublic = modality !== 'video' && modality !== 'phone';
    let city = locationPublic ? s.booking_city : undefined;
    const profileSlug = /^\/professionnelle\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(context?.policy?.profile_path || '')?.[1];
    if (!city && locationPublic && profileSlug && !url.search && url.origin === 'https://naitea.fr') {
     // Only reuse the city published for this service on the public profile.
     const profile = await rpc('naitea_professional_family_page', { p_slug: profileSlug },
      { signal: AbortSignal.timeout(1200) }).catch(() => null);
     if (profile?.profile?.public_details_enabled === true && profile.profile.workshop_catalog_slug === profileSlug &&
       Array.isArray(profile.services)) {
      city = profile.services.find(service => service.id === context.offer_id && service.status === 'active')?.booking_city;
     }
    }
    const seo = metadata.offer(canonicalURL, s, {
     city, modality,
     kind: 'Accompagnement', image: s.cover_path ? publicPath(link) + '/photo' : undefined,
     imageAlt: s.cover_path ? 'Photo de présentation de ' + s.title : undefined, plain: description.plain,
    });
    const paymentContext=c.mode==='family'&&(!['onsite','free'].includes(s.payment_mode||'onsite')||giftRedemptionEnabled(env))?await familyCheckoutContext(env,fetchImpl,'appointment',keyLink):null;
    if(c.mode==='family'&&!['onsite','free'].includes(s.payment_mode||'onsite')&&!paymentContext)return box('Paiement en ligne bientôt disponible','Cet accompagnement demande un paiement en ligne. Contactez la professionnelle pour connaître les modalités possibles.','',423);
    if (request.method === 'GET' && c.mode === 'family' && !embed) {
     setSchema?.(() => structuredData.appointmentNodes(canonicalURL, s, {
      image: s.cover_path ? canonicalURL + '/photo' : undefined,
      providerSlug: context?.policy?.profile_path?.split('/').at(-1), plain: description.plain,
      modalities, area: city,
     }));
    }
    const related = request.method === 'GET' && !embed ? await searchRelated(url, env) : [];
    const professionalPath = related.find(row => row.kind === 'professionnels')?.path;
    return html(200,s.title,renderAppointmentForm(s,link,day,{...c,familyPolicy:context?.policy,professionalPath,familyInvoice:paymentContext?.invoice===true,familyPaymentTest:!!paymentContext&&!paymentContext.live,liveCheckout:paymentContext?.live===true,giftRedemption:c.mode==='family'&&giftRedemptionEnabled(env)&&(!liveRequested(env)||paymentContext?.live===true)},crypto.randomUUID(),today,{month,availability:available},embed,start,choice,c.mode!=='family'&&reservationBillingEnabled(env)),embed,seo);
   }
   if(url.search||request.headers.get('origin')!==url.origin||(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')return fail(link,'Rouvrez le formulaire.',403);
   let f,details;try{f=new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,8192)));if(c.mode==='family'&&[...new Set(f.keys())].some(k=>f.getAll(k).length!==1))throw Error();details=familyDetails(f);}catch{return fail(link,'Vérifiez votre prénom, nom et téléphone.');}
   const coparent=f.get('coparent');if(f.getAll('coparent').length!==1||!validCoparent(coparent))return fail(link,'Précisez si votre coparent sera présent.');
   const recipient=(f.get('parent_email')||'').trim().toLowerCase(),key=f.get('request_key')||'',challenge=f.get('cf-turnstile-response')||'',parts=(f.get('slot')||'').split('|'),[rule,modality,start]=parts,price=Number(f.get('price')),duration=Number(f.get('duration'));
   if(!bookingRecipientAllowed(c,recipient))return fail(link,c.mode==='family'?'Renseignez une adresse email valide.':'Les réservations sont limitées à l’adresse email de test autorisée.',403);
   if(parts.length!==3||!UUID.test(rule)||!Object.hasOwn(MODES,modality)||!start||start.length>50||!Number.isFinite(Date.parse(start))||!UUID.test(key)||!Number.isInteger(price)||price<0||!Number.isInteger(duration)||duration<15||duration>480||f.get('ack')!=='yes'||!challenge||challenge.length>2048)return fail(link,'Vérifiez les champs et sélectionnez un créneau.');
   if(c.mode==='family'){if(!privacyAcknowledged(f))return fail(link,'Lisez la politique de confidentialité et confirmez en avoir pris connaissance.');}
   const verify=await call('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret:c.secret,response:challenge})});
   if(!verify.ok)return fail(link,'Vérification anti-spam indisponible.',503);
   const checked=JSON.parse(new TextDecoder().decode(await bytes(verify,16384)));
   if(checked.success!==true||checked.hostname!==url.hostname||checked.action!=='appointment_booking')return fail(link,'La vérification anti-spam a échoué.',403);
   const service=await rpc('naitea_public_appointment_service',{p_link:keyLink,p_day:null});if(!validService(service))return fail(link,'Ce rendez-vous n’est plus disponible.',409);
   const mode=service.payment_mode||'onsite';if(f.get('payment_quote')!==appointmentPaymentQuote(service)||service.price_cents!==price||service.duration_minutes!==duration)return fail(link,'Le tarif ou le mode de règlement a changé. Rouvrez la fiche avant de réserver.',409);
   const gift=(f.get('gift_code')||'').trim().toUpperCase();
   if(gift&&(!giftRedemptionEnabled(env)||c.mode!=='family'||!(liveRequested(env)?/^NTA-[A-F0-9]{32}$/:/^TEST-[A-F0-9]{32}$/).test(gift)||f.getAll('gift_code').length!==1||f.getAll('gift_expected').length!==1||!/^\d+$/.test(f.get('gift_expected')||'')||f.getAll('gift_balance_method').length!==1||!['online','onsite'].includes(f.get('gift_balance_method'))))return fail(link,'Vérifiez votre bon et le mode de règlement du complément.');
   if(!gift&&['online','choice','deposit'].includes(mode)&&f.getAll('payment_method').length!==1)return fail(link,'Vérifiez votre choix de règlement.');
   let selected;try{selected=gift?'online':selectAppointmentPayment(mode,f.get('payment_method'));}catch{return fail(link,'Choisissez un règlement valide.');}
   const args={p_link:keyLink,p_rule:rule,p_start:start,p_modality:modality,p_request:key,p_email:recipient,p_first:details.first_name,p_last:details.last_name,p_phone:details.phone,p_price:price,p_duration:duration,p_coparent:coparent};
   if(c.mode==='family'){
    if(f.getAll('policy_version').length!==1||!HEX.test(f.get('policy_version')||'')||f.getAll('policy_ack').length!==1||f.get('policy_ack')!=='yes')return fail(link,'Lisez et acceptez les conditions d’annulation avant de réserver.');
    try{args.p_visit_address=readVisitAddress(f,modality);}catch{return fail(link,'Indiquez l’adresse complète du rendez-vous à domicile.');}
    args.p_policy_version=f.get('policy_version');
   }
   const paymentContext=c.mode==='family'&&(gift||['online','choice','deposit'].includes(mode))?await familyCheckoutContext(env,fetchImpl,'appointment',keyLink):null;
   if((gift||['online','choice','deposit'].includes(mode))&&!(c.mode==='family'?!!paymentContext:checkoutEnabled(env)))return fail(link,c.mode==='family'?'Le paiement en ligne n’est pas encore ouvert. Contactez la professionnelle.':'Le paiement de test n’est pas activé.',423);
   let billing;try{billing=readReservationBilling(f,c.mode==='family'?paymentContext?.invoice===true&&selected==='online'&&(paymentContext?.live||!gift||f.get('gift_balance_method')==='online'&&price>Number(f.get('gift_expected'))):reservationBillingEnabled(env)&&price>0);}catch{return fail(link,'Renseignez une adresse de facturation complète en France, ou indiquez votre opposition.');}
   if(selected==='online'){
    if(c.mode==='family'){
     await refreshCalendarForBooking(env,fetchImpl,keyLink,true);
     return startFamilyCheckout({env,fetchImpl,kind:'appointment',context:paymentContext,input:{offer:keyLink,request:key,email:recipient,first:details.first_name,last:details.last_name,phone:details.phone,rule,start,modality,duration,price,mode,deposit:service.deposit_cents??null,coparent,visitAddress:args.p_visit_address,policy:f.get('policy_version'),privacy:f.get('privacy_version'),...(gift?{giftCode:gift,giftExpected:Number(f.get('gift_expected')),giftMethod:f.get('gift_balance_method')}:{}),...(billing?{billing}:{}),...(paymentContext?.live?{liveAck:f.getAll('payment_live_ack').length===1&&f.get('payment_live_ack')==='yes'}:{}),testAck:f.getAll('payment_test_ack').length===1&&f.get('payment_test_ack')==='yes',legal:c.privacyEnabled?bookingLegalArgs(f):null}});
    }
    return await startAppointmentCheckout({c,env,fetchImpl,args,mode,deposit:service.deposit_cents??null,billing});
   }
   if(c.mode==='family')await refreshCalendarForBooking(env,fetchImpl,keyLink,true);
   const a=c.mode==='family'?await rpc(c.privacyEnabled?'naitea_privacy_book_family_appointment':'naitea_book_family_appointment_with_privacy',{...args,p_privacy_version:f.get('privacy_version'),...(c.privacyEnabled?bookingLegalArgs(f):{})}):billing?await reserveWithBilling(rpc,'appointment',args,billing):await rpc('naitea_book_online_appointment_with_coparent',args);
   if(a?.code==='ALREADY_REQUESTED')return box('Demande déjà enregistrée','Aucun nouveau rendez-vous n’a été créé. Vérifiez votre email ou contactez la professionnelle.',back(link));
   if(a?.code==='FULL')return fail(link,'Ce créneau vient d’être occupé. Choisissez un autre horaire.',409);
   if(a?.code==='CHANGED')return fail(link,'Le tarif ou la durée a changé. Vérifiez la nouvelle proposition.',409);
   if(a?.code==='POLICY_CHANGED')return fail(link,'Les conditions ont changé. Rouvrez la page pour les vérifier avant de réserver.',409);
   if(a?.code==='RATE_LIMIT')return fail(link,c.mode==='family'?'Trop de demandes. Réessayez plus tard ou contactez la professionnelle.':'Limite de réservations de test atteinte. Réessayez plus tard.',429);
   if(a?.code!=='CONFIRMED'||!UUID.test(a.id))return fail(link,'Ce rendez-vous n’est plus disponible.',409);
   committed=true;let accepted=false;
   if(c.mode==='family'){accepted=(await dispatchFamilyMail({config:c,fetchImpl,kind:'appointment',entity:a.id})).accepted>0;}else try{
    const m=await call('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':c.brevo,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{name:'Naïtéa',email:c.sender},to:[{email:recipient}],...appointmentEmail(a,details.first_name)})});accepted=m.ok;m.body?.cancel().catch(()=>{});
   }catch{}
   if(c.mode!=='family')try{await rpc('naitea_record_appointment_mail',{p_id:a.id,p_status:accepted?'accepted':'failed'});}catch{}
   const recap='<div class="naitea-booking-recap"><strong>'+esc(a.title)+'</strong><p>'+esc(dateLabel(a.starts_at)+' – '+time(a.ends_at))+'</p><p>'+esc(optionLabel(a))+'</p><p>'+esc(money(a.price_cents))+(a.travel_fees?' · frais de déplacement à confirmer':'')+' · Aucun paiement en ligne.</p>'+(a.visit_address?'<h3>Adresse du rendez-vous</h3><p>'+esc([a.visit_address.street,a.visit_address.postalCode,a.visit_address.city].filter(Boolean).join(', '))+'</p>':'')+(a.instructions?'<h3>Informations utiles pour votre rendez-vous</h3><p class="naitea-practical-info">'+esc(a.instructions)+'</p>':'')+'</div>';
   return box('Votre rendez-vous est confirmé !',accepted?'Votre rendez-vous est enregistré. Un email récapitulatif a été pris en charge par notre service d’envoi.':'Votre rendez-vous est enregistré, mais l’envoi de l’email n’a pas pu être confirmé. Conservez ce récapitulatif et ne réservez pas une seconde fois.',recap+back(link));
  }catch{return photo?new Response(null,{status:503,headers}):committed?box('Rendez-vous enregistré','Votre réservation a été enregistrée. Contactez la professionnelle pour obtenir le récapitulatif.',back(link)):fail(link,'Le service est momentanément indisponible. Si vous avez déjà confirmé, vérifiez auprès de la professionnelle avant de réserver à nouveau.',503);}
 };
}
