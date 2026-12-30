/* One presentation for the authenticated preview and the read-only public page. */
(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./offer-description.js'):root.NaiteaOfferDescription);if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaProfessionalPage=api;})(globalThis,function(description){
 'use strict';
 const fields={job:160,city:160,headline:200,approach:3000,hours:2000,areas:1000,qualifications:3000,accessibility:1000,cancellation:2000,cancellationURL:1000,instagram:1000,facebook:1000,tiktok:1000,linkedin:1000,whatsapp:30};
 const lists=['specialties','audiences','languages'];
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function safeURL(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=1200?u.href:'';}catch{return '';}}
 function details(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Vérifie le contenu de ta fiche.');
  const out={};
  for(const [k,v]of Object.entries(input)){
   if(Object.hasOwn(fields,k)){
    if(typeof v!=='string'||v.length>fields[k]||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(v))throw Error('Vérifie les champs de ta fiche.');
    const clean=v.normalize('NFC').trim();
    if(['cancellationURL','instagram','facebook','tiktok','linkedin'].includes(k)&&clean&&!safeURL(clean))throw Error('Les liens doivent commencer par https://.');
    if(k==='whatsapp'&&clean&&!/^\+?[0-9 ()-]{6,30}$/.test(clean))throw Error('Vérifie le numéro WhatsApp avec son indicatif pays.');
    out[k]=clean;
   }else if(lists.includes(k)){
    if(!Array.isArray(v)||v.length>30||v.some(x=>typeof x!=='string'||x.length>100||/[\u0000-\u001f\u007f-\u009f]/.test(x)))throw Error('Limite chaque liste à 30 mots clés de 100 caractères.');
    out[k]=[...new Set(v.map(x=>x.normalize('NFC').trim()).filter(Boolean))];
   }else throw Error('Champ de fiche inconnu.');
  }
  return out;
 }
 const para=value=>esc(value).replace(/\r?\n/g,'<br>');
 const chips=values=>Array.isArray(values)&&values.length?'<ul class="family-tags">'+values.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul>':'';
 const modes={practice:'En cabinet',home:'À domicile',video:'En visio',phone:'Par téléphone'};
 const money=cents=>Number.isSafeInteger(cents)&&cents>=0?new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(cents/100):'';
 function workshopDate(workshop){
  try{
   if(workshop.starts_at)return new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeStyle:'short',timeZone:workshop.timezone_name||'Europe/Paris'}).format(new Date(workshop.starts_at));
  }catch{}
  return 'Date à préciser';
 }
 function link(url,label,cls=''){const href=safeURL(url);return href?'<a class="'+cls+'" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':'';}
 function render(model,{privatePreview=false,livePreview=false}={}){
  const p=model.profile||{},d=p.profile_details||{},name=p.business_name||'Ma fiche professionnelle';
  const services=(model.services||[]).filter(s=>privatePreview?s.status!=='archived':s.status==='active');
  const workshops=(model.workshops||[]).filter(w=>privatePreview?w.status!=='cancelled':w.status==='published');
  const photo=(src,alt,cls)=>src?'<img class="'+cls+'" src="'+esc(src)+'" alt="'+esc(alt)+'" loading="lazy">':'';
  const socials=['instagram','facebook','tiktok','linkedin'].map(k=>link(d[k],{instagram:'Instagram',facebook:'Facebook',tiktok:'TikTok',linkedin:'LinkedIn'}[k])).join('');
  const digits=typeof d.whatsapp==='string'?d.whatsapp.replace(/\D/g,''):'';
  const whatsapp=/^[1-9][0-9]{6,14}$/.test(digits)?link('https://wa.me/'+digits+'?text='+encodeURIComponent('Bonjour '+name+', je souhaite en savoir plus sur vos accompagnements.'),'WhatsApp'):'';
  const contact=(p.public_phone&&/^[+0-9 ().-]{3,40}$/.test(p.public_phone)?'<a href="tel:'+esc(p.public_phone.replace(/[^\d+]/g,''))+'">☎ '+esc(p.public_phone)+'</a>':'')+(p.public_email&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(p.public_email)?'<a href="mailto:'+esc(encodeURIComponent(p.public_email))+'">Écrire un email</a>':'');
  const bookingLink=(item,label)=>!privatePreview&&model.booking_open===true&&/^(?:\/accompagnement\/[a-f0-9-]{36}|\/accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*|\/atelier\/[a-z0-9]+(?:-[a-z0-9]+)*\/reserver)$/.test(item.booking_path||'')?'<p><a class="family-booking-button" href="'+esc(item.booking_path)+'">'+label+'</a></p>':'';
  const detailTitle=item=>!privatePreview&&/^\/(?:atelier\/[a-z0-9-]+|accompagnement[/-][a-z0-9-]+)$/.test(item.detail_path||'')
    ?'<a href="'+esc(item.detail_path)+'">'+esc(item.title)+'</a>':esc(item.title);
  const serviceCards=services.map(s=>'<article class="family-offer">'+photo(s.photo_url,s.title,'family-cover')+'<div class="family-offer-content">'+(privatePreview?'<p class="family-state">'+(s.status==='draft'?'Brouillon privé':'Accompagnement actif')+'</p>':'')+'<h3>'+detailTitle(s)+'</h3><p class="family-offer-meta">'+esc(s.duration_minutes)+' min · '+esc(money(s.price_cents))+'</p>'+chips((s.modalities?.length?s.modalities:[s.modality]).map(m=>modes[m]||'').filter(Boolean))+(s.description?'<div class="naitea-formatted-description">'+(description?description.render(s.description):para(s.description))+'</div>':'')+(s.audience?'<p>Pour : '+esc(s.audience)+'</p>':'')+(s.booking_city||s.location?'<p>'+esc(s.booking_city||s.location)+'</p>':'')+bookingLink(s,'Prendre rendez-vous')+'</div></article>').join('');
  const workshopCards=workshops.map(w=>{
   const date=workshopDate(w);
   const location=w.modality==='video'?'En visio'+(w.video_platform?' · '+w.video_platform:''):[w.venue_name,w.venue_street,[w.venue_postal_code,w.venue_city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
   return '<article class="family-offer">'+photo(w.photo_url,w.title,'family-cover')+'<div class="family-offer-content">'+(privatePreview?'<p class="family-state">'+(w.status==='draft'?'Brouillon privé':'Atelier publié')+'</p>':'')+'<h3>'+detailTitle(w)+'</h3><p class="family-offer-meta">'+esc(date)+'</p><p class="family-offer-meta">'+esc([w.duration_label,money(w.price_cents)+(w.pricing_unit==='duo'?' / duo':'')].filter(Boolean).join(' · '))+'</p>'+(location?'<p>'+esc(location)+'</p>':'')+(w.description?'<div class="naitea-formatted-description">'+(description?description.render(w.description):para(w.description))+'</div>':'')+chips(w.target_audiences)+bookingLink(w,'Réserver ma place')+'</div></article>';
  }).join('');
  let review='';if(p.google_reviews_visible&&safeURL(p.public_google_url)&&Number.isFinite(Number(p.google_rating))&&p.google_rating>=1&&p.google_rating<=5&&Number.isInteger(p.google_review_count)&&p.google_review_count>0){review='<div class="family-reviews"><p><span aria-hidden="true">'+'★'.repeat(Math.round(p.google_rating))+'☆'.repeat(5-Math.round(p.google_rating))+'</span> '+esc(p.google_rating)+'/5 · '+esc(p.google_review_count)+' avis</p>'+link(p.public_google_url,'Consulter les avis Google')+'<p class="family-note">Note déclarée par la professionnelle, non vérifiée par Naïtea.</p></div>';}
  const giftPath=/^\/bon-cadeau\.html#modele=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(model.gift_path||'')?model.gift_path:'';
  const giftSection=giftPath?'<section id="bons-cadeaux" class="family-section family-gifts"><img src="/assets/landing/brand-additions/cadeau-3d.png" width="80" height="80" alt=""><div><h2>Les bons cadeaux</h2><p>Un accompagnement ou un montant à offrir, personnalisé pour la personne de votre choix.</p><div class="family-gift-actions"><a class="family-booking-button" href="'+esc(giftPath)+'">Offrir un bon cadeau</a><a class="family-booking-button secondary" href="'+esc(giftPath.replace('#','?parcours=utiliser#'))+'">Utiliser un bon cadeau</a></div><p class="family-note">Parcours d’essai : aucun paiement ni réservation réelle.</p></div></section>':'';
  const section=(title,value)=>value?'<section class="family-section"><h2>'+title+'</h2><p>'+para(value)+'</p></section>':'';
  return '<header class="family-hero">'+(photo(model.portrait_url,'Portrait de '+name,'family-portrait')||'<div class="family-portrait family-avatar" aria-hidden="true">'+esc(name.slice(0,1))+'</div>')+'<div><h1>'+esc(name)+'</h1>'+(d.job?'<p class="family-profession">'+esc(d.job)+'</p>':'')+(d.city?'<p class="family-location">'+esc(d.city)+'</p>':'')+(d.headline?'<p>'+esc(d.headline)+'</p>':'')+'<div class="family-socials">'+contact+socials+whatsapp+link(p.public_website,'Découvrir mon site')+'</div>'+review+'</div></header>'+
   '<nav class="family-section-nav" aria-label="Contenu de la fiche"><a href="#presentation">Présentation</a><a href="#accompagnements">Accompagnements</a><a href="#ateliers">Ateliers</a><a href="#pratique">Horaires et lieux</a>'+(giftPath?'<a href="#bons-cadeaux">Bons cadeaux</a>':'')+'</nav>'+
   '<section id="presentation" class="family-section"><h2>Mon approche</h2>'+(d.approach?'<p>'+para(d.approach)+'</p>':'<p>La professionnelle prépare sa présentation.</p>')+chips(d.specialties)+chips(d.audiences)+'</section>'+
   '<section id="accompagnements" class="family-section"><h2>Les accompagnements individuels</h2><div class="family-offers">'+(serviceCards||'<p>Les accompagnements seront présentés ici prochainement.</p>')+'</div></section>'+
   '<section id="ateliers" class="family-section"><h2>Les ateliers collectifs</h2><div class="family-offers">'+(workshopCards||'<p>Les prochains ateliers seront annoncés ici.</p>')+'</div></section>'+
   giftSection+'<section id="pratique" class="family-section"><h2>Horaires et lieux</h2>'+(d.hours?'<p>'+para(d.hours)+'</p>':'')+(d.areas?'<p>'+para(d.areas)+'</p>':'')+chips(d.languages)+(d.accessibility?'<p>'+para(d.accessibility)+'</p>':'')+(!d.hours&&!d.areas?'<p>Les informations pratiques sont en cours de préparation.</p>':'')+'</section>'+section('Formations et spécialisations',d.qualifications)+section('Annulation et report',d.cancellation)+link(d.cancellationURL,'Consulter la politique d’annulation')+
   (livePreview?'<aside class="family-opening"><div><h2>Ta fiche côté familles</h2><p>Les réservations suivent tes réglages dans « Mes réservations familles ». Ouvre ton lien public pour tester le parcours.</p></div></aside>':model.booking_open===true&&!privatePreview?'<aside class="family-opening"><div><h2>Réservez auprès de votre professionnelle.</h2><p>Choisissez un accompagnement ou un atelier ci-dessus. Le règlement s’effectue directement auprès de la professionnelle.</p></div></aside>':'<aside class="family-opening"><img src="/assets/berceau/transparent/creneaux-disponibles.png" alt="" width="64" height="64"><div><h2>Les réservations ouvrent bientôt.</h2><p>Cette fiche présente les offres. La prise de rendez-vous, les inscriptions et les paiements seront ouverts à une prochaine étape.</p></div></aside>')+'<footer class="family-section"><a href="/confidentialite">Confidentialité</a> · <a href="/informations-legales">Informations légales</a></footer>';
 }
 function renderAppointmentDirectory(model){
  const profile=model.profile||{};
  const details=profile.profile_details||{};
  const name=profile.business_name||'Professionnelle Naïtea';
  const identity=[details.job,details.city].filter(Boolean).join(' · ');
  const portrait=model.portrait_url?`<img class="appointment-directory-portrait" src="${esc(model.portrait_url)}" alt="" width="64" height="64">`:'';
  const heading=`<header class="appointment-directory-header">
   ${portrait}
   <div><h1>Prendre rendez-vous</h1><p class="appointment-directory-name">${esc(name)}</p>${identity?`<p>${esc(identity)}</p>`:''}</div>
  </header>`;
  if(model.booking_open!==true){
   return heading+'<p class="appointment-directory-empty">Les rendez-vous en ligne ne sont pas ouverts pour le moment.</p>';
  }
  const content=model.booking_page_content;
  const now=Date.now();
  const services=content==='workshops'?[]:(model.services||[]).filter(service=>
   service.status==='active'&&/^\/(?:accompagnement\/[a-f0-9-]{36}|accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(service.booking_path||''));
  const workshops=content==='appointments'?[]:(model.workshops||[]).filter(workshop=>
   workshop.status==='published'&&Date.parse(workshop.starts_at)>now&&/^\/atelier\/[a-z0-9]+(?:-[a-z0-9]+)*\/reserver$/.test(workshop.booking_path||''));
  function offerCard(offer,{nameId,actionId,href,action,duration,date}){
   const summary=description.plain(offer.description||'').replace(/\s+/g,' ').trim();
   const price=offer.price_cents===0?'Gratuit':money(offer.price_cents);
   const unit=price&&offer.price_cents>0&&offer.pricing_unit==='duo'?' / duo':'';
   const info=[duration,price+unit].filter(Boolean).join(' · ');
   return `<li><a class="appointment-directory-offer" href="${esc(href)}" aria-labelledby="${nameId} ${actionId}">
    <div><h3 id="${nameId}">${esc(offer.title)}</h3>
    ${date?`<p class="appointment-directory-meta"><time datetime="${esc(offer.starts_at)}">${esc(date)}</time></p>`:''}
    ${summary?`<p class="appointment-directory-description">${esc(summary)}</p>`:''}
    ${info?`<p class="appointment-directory-meta">${esc(info)}</p>`:''}</div>
    <span class="appointment-directory-action" id="${actionId}">${action} <span aria-hidden="true">→</span></span>
   </a></li>`;
  }
  const section=(title,items)=>items.length?`<section class="appointment-directory-section"><h2>${title}</h2><ul class="appointment-directory-list">${items.join('')}</ul></section>`:'';
  const appointmentsSection=section('Accompagnements',services.map((service,index)=>offerCard(service,{
   nameId:`appointment-name-${index}`,actionId:`appointment-action-${index}`,href:service.booking_path+'#naitea-reservation',action:'Voir les créneaux',
   duration:Number.isSafeInteger(service.duration_minutes)&&service.duration_minutes>0?service.duration_minutes+' min':''
  })));
  const workshopsSection=section('Ateliers à venir',workshops.map((workshop,index)=>offerCard(workshop,{
   nameId:`workshop-name-${index}`,actionId:`workshop-action-${index}`,href:workshop.booking_path,action:'Réserver une place',duration:workshop.duration_label,date:workshopDate(workshop)
  })));
  return heading+((appointmentsSection+workshopsSection)||'<p class="appointment-directory-empty">Aucune réservation disponible pour le moment.</p>');
 }
 return{fields,lists,details,esc,safeURL,render,renderAppointmentDirectory};
});
