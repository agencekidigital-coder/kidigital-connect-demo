(async()=>{
 'use strict';if(document.body.dataset.page!=='live-payments')return;
 const $=id=>document.getElementById(id),UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 let client,owner='',epoch=0,busy=false,model=null;
 const say=(text,error=false)=>{$('livePaymentStatus').textContent=text;$('livePaymentStatus').dataset.error=String(error);};
 function clear(){epoch++;owner='';model=null;busy=false;$('liveSalesList').replaceChildren();$('liveSalesNotice').textContent='';$('livePaymentWorkspace').hidden=true;$('livePaymentOffers').replaceChildren();$('liveInvoicePrefix').value='';$('liveInvoiceNext').value='';$('liveInvoiceAnnual').checked=false;$('liveInvoiceConfirm').checked=false;$('liveInvoiceExample').textContent='';$('livePaymentConnection').textContent='';$('livePaymentBilling').textContent='';$('liveSummaryList').replaceChildren();$('liveSummaryTitle').textContent='';$('liveSummaryNext').textContent='';$('livePaymentOpening').textContent='';}
 function buttons(){for(const id of ['livePaymentConnect','livePaymentRefresh','livePaymentDashboard'])$(id).disabled=busy||!model?.platformConfigured;$('livePaymentReload').disabled=busy;for(const b of document.querySelectorAll('#liveSales button'))b.disabled=busy;$('livePaymentSave').disabled=busy||!model;for(const e of document.querySelectorAll('#livePaymentOffers input'))e.disabled=busy;for(const id of ['liveInvoicePrefix','liveInvoiceNext','liveInvoiceAnnual'])$(id).disabled=busy||model?.numberingLocked===true;$('liveInvoiceConfirm').disabled=busy;}
 async function api(command=null,snapshot=epoch){const session=await client.auth.getSession();if(snapshot!==epoch||session.error||session.data?.session?.user?.id!==owner||!session.data?.session?.access_token)throw Error('Reconnecte-toi pour continuer.');const r=await fetch('/api/live-payment-connect',{method:command?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),headers:{Authorization:'Bearer '+session.data.session.access_token,...(command?{'Content-Type':'application/json'}:{})},...(command?{body:JSON.stringify(command)}:{})});const data=await r.json();if(snapshot!==epoch)return null;if(!r.ok){const error=Error(data.message||({AUTH_REQUIRED:'Reconnecte-toi pour continuer.',ACCESS_REQUIRED:'Ton invitation doit être active.',CONNECTION_REVIEW_REQUIRED:'La connexion précédente doit être vérifiée auprès de Stripe.'}[data.code])||'Cette connexion doit être vérifiée. Actualise avant de recommencer.');const steps={PLATFORM:'Vérification du compte Naïtea',ACCOUNT_CREATE:'Création du compte Stripe',ACCOUNT_BIND:'Enregistrement de la connexion',ACCOUNT_STATUS:'Vérification du compte professionnel',ONBOARDING:'Ouverture de l’inscription',DASHBOARD:'Ouverture de Stripe'};if(steps[data.stage])error.message+=' Étape : '+steps[data.stage]+'.';if(Number.isInteger(data.stripeStatus)&&data.stripeStatus>=400&&data.stripeStatus<600)error.message+=' Réponse Stripe : '+data.stripeStatus+'.';if(/^req_[A-Za-z0-9]{1,100}$/.test(data.reference||''))error.message+=' Référence : '+data.reference+'.';error.code=data.code;throw error;}if(data.owner&&data.owner!==owner)throw Error('La réponse ne correspond pas à ton compte.');return data;}
 function summary(m){
  const count=m.offers.filter(o=>o.selected===true).length;
  const active=m.offers.filter(o=>o.available===true).length;
  const stripe=m.platformConfigured&&m.connected&&m.cardStatus==='active'&&m.payoutStatus==='active'&&m.requirementsDue===false;
  const billing=m.billingReady&&m.numberingConfirmed;
  const next={
   platform:'Naïtea prépare la connexion à Stripe. Tu peux déjà renseigner ta facturation.',
   account:!m.connected?'Connecte ton compte professionnel à Stripe pour recevoir les paiements des familles.':m.requirementsDue?'Complète les informations demandées par Stripe, puis vérifie ton compte.':'Stripe doit encore valider les paiements par carte et les virements.',
   billing:m.billingReady?'Vérifie ta série et le prochain numéro de facture, puis enregistre ta préparation.':'Complète tes informations de facturation et vérifie ta numérotation.',
   family:'Complète les paramètres de réservation pour accueillir les familles.',
   offers:'Sélectionne les offres à proposer et enregistre ta préparation.',
   notifications:'Ta préparation est enregistrée. Naïtea doit encore configurer les notifications Stripe.',
   verification:'Ta préparation est enregistrée. Naïtea attend une première notification signée de Stripe. Aucun achat à faire.',
   closed:'Ta préparation est enregistrée. Les offres sélectionnées seront disponibles au paiement après validation par Naïtea.',
   open:active===1?'Les familles peuvent régler une offre en ligne.':'Les familles peuvent régler '+active+' offres en ligne.'
  };
  $('liveSummaryTitle').textContent=m.opening==='open'?'Paiements en ligne ouverts':'Paiements en ligne fermés';
  $('liveSummaryNext').textContent=next[m.opening]||'Actualise cet espace pour vérifier la prochaine étape.';
  $('liveSummaryFamily').hidden=m.opening!=='family';
  const item=(ready,label)=>{const li=el('li',label);li.dataset.ready=String(ready);return li;};
  $('liveSummaryList').replaceChildren(
   item(stripe,stripe?'Compte Stripe actif':'Compte Stripe à vérifier'),
   item(billing,billing?'Facturation prête':'Facturation à compléter'),
   item(count>0,!count?'Offres à sélectionner':count===1?'1 offre enregistrée':count+' offres enregistrées')
  );
 }
 const euros=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(n/100);
 const saleDate=s=>new Date(s.createdAt).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Paris'});
 async function saleAction(s,command){
  if(busy)return;
  const snapshot=epoch,notice=$('liveSalesNotice');
  if(command.action==='refund'){
   const message=s.amount?'Rembourser la totalité du paiement de '+euros(s.amount)+' sur la carte de la famille ?':'Annuler la réservation et recréditer le bon ?';
   const impact=s.kind==='gift'?' Le bon sera annulé.':s.amount?' La réservation sera annulée.'+(s.gift?' Le bon sera recrédité.':''):'';
   if(!window.confirm(s.title+' · '+saleDate(s)+' · '+s.id.slice(-8)+'\n'+message+impact))return;
  }
  busy=true;buttons();notice.textContent='Opération en cours…';
  try{
   const result=await api({...command,id:s.id},snapshot);
   if(snapshot!==epoch||!result)return;
   if(command.action==='document'){
    if(!/^[A-Z0-9-]+\.pdf$/.test(result.file?.name)||!result.file.content?.startsWith('JVBERi0'))throw Error('Document indisponible.');
    const a=el('a'),blob=new Blob([Uint8Array.from(atob(result.file.content),c=>c.charCodeAt(0))],{type:'application/pdf'});
    a.download=result.file.name;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    notice.textContent='Téléchargement de '+a.download;
   }else{
    const updated=await api(null,snapshot);if(!updated||snapshot!==epoch)return;
    sales(updated);
    notice.textContent=result.cancelled?'Réservation annulée et bon recrédité.':'Demande envoyée. La confirmation de Stripe déclenche l’avoir et l’e-mail.';
   }
  }catch(e){if(snapshot===epoch)notice.textContent=e.message||'Vérifie le statut dans Stripe.';}
  finally{if(snapshot===epoch){busy=false;buttons();}}
 }
 function sales(m){
  const list=$('liveSalesList');
  list.replaceChildren();$('liveSales').hidden=!m.sales?.length;
  for(const s of m.sales||[]){
   if(!UUID.test(s.id))continue;
   const row=el('article'),actions=el('div'),action=(label,command)=>{
    const b=el('button',label);b.type='button';b.className='tester-button';b.addEventListener('click',()=>saleAction(s,command));actions.append(b);
   };
   const status=s.review?'À vérifier dans Stripe':s.refundPending?'Remboursement à vérifier':s.cancelled?s.refunded?'Remboursé':s.fulfilled?'Annulé':'Paiement non finalisé':s.fulfilled?'Confirmé':'En attente de paiement';
   const kind={appointment:'Accompagnement',workshop:'Atelier',gift:'Bon cadeau'}[s.kind];
   row.append(el('small',kind+' · '+saleDate(s)+' · '+s.id.slice(-8)),el('h3',s.title),el('strong',status));
   const balance=s.total-s.amount-s.gift;
   row.append(el('p','Carte · '+euros(s.amount)+(s.gift?'  /  Bon · '+euros(s.gift):'')+(balance&&!s.cancelled?'  /  Sur place · '+euros(balance):'')));
   for(const d of s.documents)action((d.event==='cancelled'?'Avoir ':'PDF ')+d.number,{action:'document',event:d.event});
   if(m.refundsAvailable&&s.canRefund&&!s.refundPending)action(s.amount?'Rembourser '+euros(s.amount):'Annuler et recréditer le bon',{action:'refund',amount:s.amount});
   row.append(actions);list.append(row);
  }
 }
 $('liveSalesUpdate').addEventListener('click',async()=>{
  if(busy)return;
  busy=true;buttons();const snapshot=epoch;
  try{const m=await api(null,snapshot);if(snapshot===epoch&&m){sales(m);$('liveSalesNotice').textContent='Commandes à jour.';}}
  catch{if(snapshot===epoch)$('liveSalesNotice').textContent='Actualisation indisponible.';}
  finally{if(snapshot===epoch){busy=false;buttons();}}
 });
 function render(m){
  if(m.owner!==owner||!Array.isArray(m.offers)||typeof m.connected!=='boolean'||typeof m.enabled!=='boolean')throw Error('Informations de paiement incomplètes.');model=m;$('livePaymentWorkspace').hidden=false;$('livePaymentLogin').hidden=true;
  $('livePaymentConnection').textContent=!m.platformConfigured?'La connexion Stripe réelle sera disponible ici dès sa configuration.':!m.connected?'Ton compte professionnel Stripe réel reste à connecter.':m.cardStatus==='active'&&!m.requirementsDue?(m.payoutStatus==='active'?'Ton compte Stripe peut accepter les paiements et recevoir les virements.':'Les paiements par carte sont disponibles. La réception des virements reste à finaliser dans Stripe.'):m.requirementsDue?'Stripe demande des informations. Termine ton inscription dans son espace sécurisé.':'Vérification Stripe en cours.';
  $('livePaymentPlatform').hidden=!!m.platformConfigured;$('livePaymentConnect').textContent=m.connected?'Compléter mes informations Stripe':'Créer mon espace Stripe professionnel';$('livePaymentConnect').hidden=m.connected&&m.cardStatus==='active'&&m.payoutStatus==='active'&&!m.requirementsDue;$('livePaymentRefresh').hidden=!m.connected&&!m.platformConfigured;$('livePaymentRefresh').textContent=m.connected?'Vérifier mon compte Stripe':'Vérifier la connexion Stripe';$('livePaymentDashboard').hidden=!m.connected;
  $('livePaymentBilling').textContent=m.billingReady?'Ton identité légale et ton régime de TVA sont renseignés.':'Complète ton identité légale et ton régime de TVA avant l’ouverture des encaissements.';
  $('liveInvoicePrefix').value=m.invoicePrefix||'';$('liveInvoiceNext').value=m.nextSequence||'';$('liveInvoiceAnnual').checked=m.resetAnnually===true;$('liveInvoiceConfirm').checked=m.numberingConfirmed===true;numberingExample();
  $('livePaymentOffers').replaceChildren();for(const offer of m.offers){if(!UUID.test(offer.id||'')||!['appointment','workshop','gift'].includes(offer.kind)||typeof offer.title!=='string')throw Error('Offre incomplète.');const row=el('label');row.className='live-payment-offer';const check=el('input');check.type='checkbox';check.name='liveOffer';check.value=offer.kind+':'+offer.id;check.checked=offer.selected===true;const label=el('span',offer.title),kind=el('small',({appointment:'Accompagnement',workshop:'Atelier',gift:'Bon cadeau'})[offer.kind]+(Number.isSafeInteger(offer.priceCents)?' · '+new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(offer.priceCents/100):''));if(offer.available)kind.textContent+=' · Paiement réel ouvert';
   else if(offer.testOnly)kind.textContent+=' · Test uniquement';
   else if(offer.approved&&!offer.selected)kind.textContent+=' · Paiement réel désactivé';
   else if(offer.selected)kind.textContent+=' · En attente d’ouverture';
   label.append(kind);row.append(check,label);$('livePaymentOffers').append(row);}if(!m.offers.length)$('livePaymentOffers').append(el('p','Tes offres apparaîtront ici une fois enregistrées dans ton espace.'));
  summary(m);sales(m);
  $('livePaymentOpening').textContent=m.enabled&&m.offers.some(o=>o.approved)?'Coche ou décoche une offre autorisée puis enregistre pour ouvrir ou suspendre ses paiements. Les autres offres restent en préparation.':'Enregistrer cette sélection n’active aucun encaissement.';buttons();
 }
 async function load(){const snapshot=++epoch;try{const session=await client.auth.getSession();if(snapshot!==epoch)return;if(session.error||!session.data?.session?.access_token){clear();$('livePaymentLogin').hidden=false;say('Connecte-toi avec ton compte professionnel.');return;}const checked=await client.auth.getUser();if(snapshot!==epoch)return;if(checked.error||!UUID.test(checked.data?.user?.id||'')||checked.data.user.id!==session.data.session.user?.id)throw Error('Connexion à vérifier.');owner=checked.data.user.id;const m=await api(null,snapshot);if(!m||snapshot!==epoch)return;render(m);say('Ton espace de paiements est à jour.');return true;}catch(error){if(snapshot===epoch){$('livePaymentWorkspace').hidden=true;say(error.message,true);}}}
 async function action(value){if(busy)return;busy=true;buttons();const snapshot=epoch,user=owner;say(typeof value==='object'?'Enregistrement de tes réglages…':value==='connect'?'Ouverture sécurisée de Stripe…':'Vérification de ton compte Stripe…');try{const result=await api(typeof value==='string'?{action:value}:value,snapshot);if(!result||snapshot!==epoch)return;if(result.url){const u=new URL(result.url);if(!['https://connect.stripe.com','https://accounts.stripe.com','https://dashboard.stripe.com'].includes(u.origin)||u.username||u.password)throw Error('Lien Stripe invalide.');location.assign(u.href);return;}if(!await load()||owner!==user)return;if(value==='platform')say(result.status==='PLATFORM_ACTIVATION_REQUIRED'?'La connexion à Stripe est vérifiée. L’activation du compte plateforme Naïtea doit être terminée avant de connecter une professionnelle.':'Connexion Stripe vérifiée. Stripe contrôlera l’activation lors de la connexion de ton compte professionnel.',result.status==='PLATFORM_ACTIVATION_REQUIRED');if(typeof value==='object')say('Tes réglages de paiement sont enregistrés.');}catch(error){if(snapshot===epoch)say(error.message,true);}finally{if(owner===user){busy=false;buttons();}}}
 function numberingExample(){const prefix=$('liveInvoicePrefix').value.trim(),next=Number($('liveInvoiceNext').value);$('liveInvoiceExample').textContent=/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(prefix)&&!/^TEST/.test(prefix)&&Number.isInteger(next)&&next>0&&next<=999999?'Exemple : '+prefix+($('liveInvoiceAnnual').checked?'-'+new Intl.DateTimeFormat('fr-FR',{year:'numeric',timeZone:'Europe/Paris'}).format(new Date()):'')+'-'+String(next).padStart(6,'0'):'';}
 for(const id of ['liveInvoicePrefix','liveInvoiceNext','liveInvoiceAnnual'])$(id).addEventListener('input',()=>{$('liveInvoiceConfirm').checked=false;numberingExample();});
 $('livePaymentSave').addEventListener('click',()=>{if(busy||!model)return;for(const id of ['liveInvoicePrefix','liveInvoiceNext'])if(!$(id).reportValidity())return;const prefix=$('liveInvoicePrefix').value.trim(),next=Number($('liveInvoiceNext').value);if(/^TEST/.test(prefix)||!$('liveInvoiceConfirm').checked){say('Vérifie ta série réelle et le prochain numéro, puis coche la confirmation.',true);$('liveInvoiceConfirm').focus();return;}const offers=[...document.querySelectorAll('#livePaymentOffers input:checked')].map(e=>{const [kind,id]=e.value.split(':');return{kind,id};});action({action:'configure',version:model.version,settings:{invoicePrefix:prefix,nextSequence:next,resetAnnually:$('liveInvoiceAnnual').checked,numberingConfirmed:true,offers}});});
 $('livePaymentConnect').addEventListener('click',()=>action('connect'));$('livePaymentRefresh').addEventListener('click',()=>action(model?.connected?'refresh':'platform'));$('livePaymentDashboard').addEventListener('click',()=>action('dashboard'));$('livePaymentReload').addEventListener('click',()=>{if(client&&!busy)load();});window.addEventListener('pagehide',clear);
 try{const response=await fetch('/api/public-config',{cache:'no-store',credentials:'omit'});const c=await response.json();if(!response.ok||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.url||''))throw Error();const sdk=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');client=sdk.createClient(c.url,c.publishableKey);client.auth.onAuthStateChange((_event,s)=>{if(owner&&s?.user?.id===owner)return;clear();setTimeout(load,0);});await load();}catch{say('Le service est momentanément indisponible. Actualise cette page.',true);}
})();
