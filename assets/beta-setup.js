/* Configuration beta. Server gates independently reject family/payment calls. */
(function(root){
  'use strict';
  const doc=root.document;if(!doc)return;
  const locked=new Set(['familles','facturation']);
  const message='Cette fonction ouvrira à la prochaine étape. Prépare d’abord ta fiche, tes offres et tes disponibilités.';
  const text=(tag,value)=>{const e=doc.createElement(tag);e.textContent=value;return e;};
  async function start(){
    let response,flags;
    try{response=await root.fetch('/api/deployment',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});flags=response.ok?await response.json():null;}catch{return;}
    if(flags?.preparationOnly!==true&&flags?.familyBeta!==true)return;
    if(flags.familyBeta===true){locked.delete('familles');doc.body.dataset.naiteaFamilyBeta='true';}
    if(flags.preparationOnly===true)doc.body.dataset.naiteaPreparation='true';
    let pending=false;
    const showStatus=()=>{let p=doc.getElementById('naiteaSetupStatus');if(!p){p=text('p','');p.id='naiteaSetupStatus';p.className='naitea-beta-status';p.setAttribute('role','status');doc.body.append(p);}p.textContent=message;p.hidden=false;};
    function decorate(){
      const auth=doc.getElementById('authPanel');
      if(auth){
        const intro=auth.querySelector(':scope > .intro'),signup=doc.getElementById('signupTab')?.getAttribute('aria-selected')==='true';
        const copy=signup?'Utilise l’adresse email invitée pour préparer ton espace professionnel.':'Retrouve ton espace professionnel Naïtea.';
        if(intro&&intro.textContent!==copy)intro.textContent=copy;
        const offer=doc.getElementById('offerSummary'),info='Accès à la bêta sur invitation. Aucun abonnement ni prélèvement pendant cette phase.';
        if(offer){if(offer.textContent!==info)offer.textContent=info;if(offer.hidden)offer.hidden=false;}
        const note=doc.querySelector('.note'),notice=flags.familyBeta?'Bêta sur invitation : prépare ta fiche et ouvre tes réservations lorsque tu es prête. Le paiement en ligne reste fermé.':'Bêta de configuration : prépare tes informations professionnelles. Les réservations des familles et les paiements ouvriront à la prochaine étape.';
        if(note&&note.textContent!==notice)note.textContent=notice;
      }
      for(const element of doc.querySelectorAll('[data-nav]')){
        if(!locked.has(element.dataset.nav)||element.dataset.naiteaSetupLock)continue;
        const billing=element.dataset.nav==='facturation'&&flags.billingProfileSetup===true;
        element.dataset.naiteaSetupLock='true';if(billing){element.dataset.naiteaBillingSetup='true';element.title='Préparer mes coordonnées de facturation';}else{element.setAttribute('aria-disabled','true');element.title=message;}
        const badge=text('span',billing?'Préparer':'Bientôt disponible');badge.className='naitea-beta-lock-badge';
        const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.innerHTML='<rect x="5" y="10" width="14" height="11" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path>';badge.prepend(icon);element.append(badge);
      }
      if(flags.familyProfile===true){
        for(const element of doc.querySelectorAll('[data-mode="parent"],[data-nav="parent"]')){element.dataset.naiteaFamilyPreview='true';element.title='Voir ma fiche et mes offres enregistrées côté familles';}
        for(const link of doc.querySelectorAll('a[href="/familles"]'))link.href='/apercu-familles';
      }
      const current=doc.querySelector('.sidebar [data-nav].active');
      const app=doc.getElementById('app');
      if(app&&current&&locked.has(current.dataset.nav)&&!doc.getElementById('naiteaSetupLockedPage')){
        const panel=text('section','');panel.id='naiteaSetupLockedPage';panel.className='card';panel.append(text('h1',current.dataset.nav==='familles'?'Le suivi des familles ouvre bientôt.':'Les paiements et la facturation ouvrent bientôt.'),text('p',message));const link=text('a','Préparer mes accompagnements');link.className='btn';link.href='/pro?section=offers';panel.append(link);app.replaceChildren(panel);
      }
      const stripe=doc.getElementById('stripeTestPanel');
      if(stripe){if(!stripe.hidden)stripe.hidden=true;if(!doc.getElementById('stripePreparationPanel')){const panel=text('section','');panel.id='stripePreparationPanel';panel.className='account-panel';panel.append(text('h2','Paiements en ligne'),text('p','Bientôt disponible. Prépare ton compte et tes offres ; nous te préviendrons à l’ouverture des encaissements.'));if(flags.billingProfileSetup===true){const p=text('p',''),a=text('a','Préparer mes informations de facturation');a.href='/parametres-facturation';p.append(a);panel.append(p);}stripe.after(panel);}}
      if(flags.familyBeta===true&&doc.querySelector('.tester-main')){for(const element of doc.querySelectorAll('.tester-demo')){const copy='Bêta non médicale : prépare tes offres, puis ouvre tes réservations dans « Mes réservations familles ». Le paiement en ligne et la facturation ne sont pas encore ouverts.';if(element.textContent!==copy)element.textContent=copy;}const guide=doc.querySelector('#parcours');if(guide&&!doc.getElementById('familyReservationsGuide')){const p=text('p',''),a=text('a','Préparer et ouvrir mes réservations familles');a.id='familyReservationsGuide';a.href='/parametres-reservations';a.className='tester-button';p.append(a);guide.append(p);}}
      const accountHost=doc.querySelector('.account-main')||doc.querySelector('body[data-page="account"] main');
      if(accountHost&&flags.familyBookingSetup===true&&!doc.getElementById('familyReservationsLink')){const panel=text('section','');panel.id='familyReservationsLink';panel.className='account-panel';const a=text('a','Préparer mes réservations familles');a.href='/parametres-reservations';a.className='tester-button';panel.append(text('h2','Mes réservations familles'),text('p','Prépare les coordonnées transmises aux parents et choisis quand ouvrir tes offres.'),a);accountHost.append(panel);}
      const nav=doc.querySelector('.sidebar .nav');if(nav&&flags.familyBookingSetup===true&&!doc.getElementById('familyReservationsNav')){const a=text('a','Mes réservations familles');a.id='familyReservationsNav';a.href='/parametres-reservations';a.className='naitea-family-setup-link';nav.append(a);}
      const intro=doc.querySelector('.account-intro');if(intro&&intro.textContent!=='Ces informations sont enregistrées dans ton compte professionnel.')intro.textContent='Ces informations sont enregistrées dans ton compte professionnel.';
      const headerLink=doc.querySelector('.tester-header a[href="/pro"]');if(headerLink&&headerLink.textContent!=='Mon espace professionnel')headerLink.textContent='Mon espace professionnel';
    }
    root.addEventListener('click',event=>{if(event.target?.closest?.('[data-naitea-family-preview]')){event.preventDefault();event.stopImmediatePropagation();root.open('/apercu-familles','_blank','noopener');return;}const target=event.target?.closest?.('[data-naitea-setup-lock]');if(!target)return;event.preventDefault();event.stopImmediatePropagation();if(target.dataset.naiteaBillingSetup==='true'){root.location.assign('/parametres-facturation');return;}showStatus();},true);
    root.addEventListener('keydown',event=>{const target=event.target?.closest?.('[data-naitea-setup-lock]');if(!['Enter',' '].includes(event.key)||!target)return;event.preventDefault();event.stopImmediatePropagation();if(target.dataset.naiteaBillingSetup==='true'){root.location.assign('/parametres-facturation');return;}showStatus();},true);
    const observer=new root.MutationObserver(()=>{if(pending)return;pending=true;root.queueMicrotask(()=>{pending=false;decorate();});});
    observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']});
    decorate();doc.dispatchEvent(new root.CustomEvent('naitea:beta-stage'));
  }
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(globalThis);
