/* Isolated feature review fixture. This branch is never intended for production. */
(() => {
  'use strict';
  const allowed = /\.vercel\.app$/.test(location.hostname) || ['127.0.0.1', 'localhost'].includes(location.hostname);
  if (!allowed) { location.replace('https://naitea.fr/'); throw Error('Preview host required'); }
  const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  window.__edit={owner,services:[
    {id:'cccccccc-cccc-4ccc-8ccc-000000000001',professional_id:owner,title:'Soutien à l’allaitement — exemple',description:'Un temps d’écoute et de partage adapté à chaque famille.',price_cents:9000,duration_minutes:60,buffer_minutes:15,status:'draft',modalities:['practice','video'],modality:'practice',modality_details:{office:{address:'Adresse de démonstration, Lille'},video:{platform:'Google Meet'}},payment_mode:'onsite',booking_city:'Lille',created_at:'2026-12-01T10:00:00Z'},
    {id:'cccccccc-cccc-4ccc-8ccc-000000000002',professional_id:owner,title:'Massage bébé — exemple',description:'Un accompagnement individuel pour découvrir des gestes doux.',price_cents:5000,duration_minutes:60,buffer_minutes:15,status:'active',modalities:['practice'],modality:'practice',modality_details:{office:{address:'Adresse de démonstration, Lille'}},payment_mode:'onsite',booking_city:'Lille',created_at:'2026-12-01T10:00:00Z'}
  ],writes:[],uploads:[]};
  window.__edit.profile={business_name:'Le Cocon de Camille',public_details_enabled:true,public_email:'pro@example.test',public_phone:'+33600000000',public_website:null,public_google_url:null,google_reviews_visible:false,google_rating:null,google_review_count:null,profile_details:{job:'Doula',city:'Lille',approach:'Un accompagnement de démonstration pour les familles.'},profile_revision:crypto.randomUUID(),public_profile_path:'/professionnelle/camille-doula-lille',workshop_catalog_slug:'camille-doula-lille'};
  const originalFetch=window.fetch.bind(window);
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  window.fetch=async (input,init)=>{
    const u=new URL(input instanceof Request?input.url:String(input),location.href);
    if(['blob:','data:'].includes(u.protocol))return originalFetch(input,init);
    if(u.origin!==location.origin)return json({error:'Aperçu : connexion externe désactivée.'},423);
    if(u.pathname==='/api/deployment')return json({mode:'preview',businessData:'fictional-browser-only',accountProfile:true,servicePersistence:true,workshopPersistence:true,workshopPublication:true,publicProfilePersistence:true,familyProfile:true,realBookings:false,familyBeta:false,preparationOnly:false,payments:false,invoices:false,remoteAI:false,cohortAccess:false,googleCalendarConfigured:false});
    if(u.pathname==='/api/public-config')return json({url:'https://fixtureproject.supabase.co',publishableKey:'sb_publishable_'+'x'.repeat(30)});
    if(u.pathname==='/api/gift-models'&&(!init?.method||init.method==='GET'))return json({available:false});
    if(u.pathname==='/api/professional-profile'){if(init?.method==='PATCH'){const patch=JSON.parse(init.body);window.__edit.profile={...window.__edit.profile,...patch.profile,profile_revision:crypto.randomUUID()};}return json({ownerId:owner,profile:window.__edit.profile});}
    if(u.pathname==='/api/family-preview')return json({profile:window.__edit.profile,services:window.__edit.services.filter(s=>s.status==='active'),workshops:[],has_portrait:false});
    if(u.pathname==='/api/workshops')return json({workshops:[],truncated:false});
    if(u.pathname.startsWith('/api/'))return json({error:'Cette connexion est désactivée dans la prévisualisation.'},423);
    return originalFetch(input,init);
  };
  document.addEventListener('DOMContentLoaded',()=>{
    const note=document.createElement('aside');note.className='review-note';
    note.innerHTML='<a href="/">← Choisir un aperçu</a><strong>Prévisualisation · données fictives</strong><span>Aucun compte réel, email, paiement ou réservation. Les accompagnements de démonstration se réinitialisent au rechargement.</span>';
    const close=document.createElement('button');close.type='button';close.className='review-note-close';close.setAttribute('aria-label','Masquer cette information');close.textContent='×';close.addEventListener('click',()=>note.remove());note.append(close);
    document.body.append(note);
    if(location.pathname==='/cookies-preview.html'){
      note.classList.add('review-cookie-note');
      note.querySelector('span').textContent='Les choix du bandeau sont simulés. Aucun script Google ou Clarity n’est chargé.';
      document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();const s=document.getElementById('waitlist-status');if(s){s.hidden=false;s.textContent='Prévisualisation : aucune adresse n’a été envoyée.';}},true);
      return;
    }
    const requestedSection=new URLSearchParams(location.search).get('review-section');
    if(['cadeaux','imported','gift-studio'].includes(requestedSection))note.querySelector('span').textContent='L’éditeur et le recadrage se testent ici. Les imports restent dans ce navigateur ; leur partage en ligne est préparé pour les comptes professionnels de naitea.fr, après activation.';
    const section=['cadeaux','imported','gift-studio'].includes(requestedSection)?'cadeaux':['profile','charte'].includes(requestedSection)?'personnaliser':'offers';
    const timer=setInterval(()=>{
      const nav=document.querySelector('.sidebar [data-nav="'+section+'"]');
      if(!window.__switchUser||!nav)return;
      clearInterval(timer);nav.click();
      let savedPhoto=false;try{savedPhoto=!!JSON.parse(localStorage.getItem('kidigital-connect-v1'))?.berceau?.giftDesign?.photo;}catch{}
      if(['profile','charte'].includes(requestedSection)){const profileTimer=setInterval(()=>{const tab=document.querySelector('[data-profile-section=marque]');if(!tab)return;clearInterval(profileTimer);if(requestedSection==='charte')tab.click();document.querySelector('#naiteaPreparationProfile')?.scrollIntoView({block:'start',behavior:'instant'});},100);}
      if(requestedSection==='imported'){
        const importTimer=setInterval(()=>{const radio=document.querySelector('#naiteaGiftDesign [name=template][value=imported]');if(!radio)return;clearInterval(importTimer);radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));radio.scrollIntoView({block:'center',behavior:'instant'});},100);
      }
      if(requestedSection==='cadeaux'&&!savedPhoto){
        const photoTimer=setInterval(()=>{const radio=document.querySelector('[name=template][value=photo]');const photo=document.querySelector('[data-gift-photo-src="/assets/photos/family-5.jpg"]');if(!photo||!radio)return;clearInterval(photoTimer);radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));photo.click();},100);
      }
      if(requestedSection==='gift-studio'){
        const studioTimer=setInterval(()=>{const form=document.querySelector('#naiteaGiftDesign');if(!form)return;clearInterval(studioTimer);form.style.scrollMarginTop='150px';form.scrollIntoView({block:'start',behavior:'instant'});},100);
      }
    },100);
  });
})();
