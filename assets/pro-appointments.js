/* Manual appointments: private owner-scoped agenda and server-verified slots. */
(function(root){
'use strict';
const ZONE='Europe/Paris',MODES={practice:'En cabinet',home:'À domicile',video:'En visio',phone:'Par téléphone'};
function dayOf(value=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function plusDay(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function monday(day){return plusDay(day,-(new Date(day+'T12:00:00Z').getUTCDay()+6)%7);}
const hour=v=>new Intl.DateTimeFormat('fr-FR',{timeZone:ZONE,hour:'2-digit',minute:'2-digit'}).format(new Date(v));
const labelDay=d=>new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const money=v=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(v/100);
const optionLabel=s=>[MODES[s.modality],s.location_label,s.location_details].filter(Boolean).join(' · ');
function paymentSyncMessage(result){
 const reasons={
  checkout_open:'Stripe confirme que ce paiement n’a pas été finalisé. Tu peux abandonner cette tentative de test.',
  session_missing:'Aucun paiement retrouvé chez Stripe pour cette tentative. Le créneau reste bloqué jusqu’à vérification.',
  unstarted_checkout_expired:'Cette tentative a expiré et aucun paiement n’a été retrouvé chez Stripe. Tu peux libérer le créneau.',
  payment_changed:'Cette tentative a changé pendant la vérification. Relance la synchronisation sans refaire de paiement.',
  session_lookup_incomplete:'La vérification du paiement est incomplète. Le créneau reste bloqué.',
  session_mismatch:'Le paiement retrouvé ne correspond pas au rendez-vous. Aucun abandon effectué.',
  session_binding_unavailable:'Le paiement a été retrouvé, mais sa mise à jour n’est pas confirmée. Relance la vérification sans refaire de paiement.',
  stripe_pending:'Stripe traite encore le règlement. Son abandon n’est pas disponible pour le moment. Ne paye pas une seconde fois.'
 };
 const message=reasons[result?.reason]||'Paiement non vérifié. Aucun abandon effectué. Ne paye pas une seconde fois.';
 if(result?.reason==='session_missing'&&typeof result.retry_at==='string'&&Number.isFinite(Date.parse(result.retry_at))){
  const retry=new Intl.DateTimeFormat('fr-FR',{timeZone:ZONE,day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(new Date(result.retry_at));
  return message+' Relance la synchronisation le '+retry+' (heure de Paris).';
 }
 return message;
}
function periodFor(day,view='week'){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T12:00:00Z'))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day||!['day','week','month'].includes(view))throw Error('Date invalide');
 const date=new Date(day+'T12:00:00Z');
 if(view==='month'){const first=day.slice(0,7)+'-01';return {start:monday(first),days:42};}
 return {start:view==='day'?day:monday(day),days:view==='day'?1:7};
}
function movePeriod(day,view,amount){
 if(view!=='month')return plusDay(day,amount*(view==='day'?1:7));
 const d=new Date(day.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+amount);return d.toISOString().slice(0,10);
}
function agendaItems(data,kind='all',cancelled=false){
 return [...data.workshops.map(a=>({...a,kind:'workshop'})),...data.appointments.map(a=>({...a,kind:'appointment'}))]
  .filter(a=>(kind==='all'||a.kind===kind)&&(cancelled||a.status!=='cancelled'))
  .sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
}
function mount(d){
 const node=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;},text=(tag,v)=>{const n=node(tag);n.textContent=v;return n;};
 const button=(label,action,primary=false)=>{const b=text('button',label);b.type='button';b.className=primary?'btn':'btn secondary';b.addEventListener('click',action);return b;};
 const field=(label,control)=>{const wrap=node('label','field');wrap.append(text('span',label),control);return wrap;};
 const option=(value,label)=>{const o=text('option',label);o.value=value;return o;};
 const status=()=>{const p=text('p','');p.setAttribute('role','status');return p;};
 const section=node('section','naitea-appointments');let selectedDay=d.initialDay||dayOf(),agendaView=d.initialView||(root.matchMedia?.('(max-width:700px)').matches?'day':'week'),kindFilter='all',showCancelled=false,selectedEvent=null,agendaData=null,agendaSeq=0,slotSeq=0,familySeq=0,slots=[],familyRows=[],selectedSlot=null,requestId=null;
 let disposed=false,lastRead=0;
 const alive=()=>!disposed&&section.isConnected&&d.isCurrent();
 const head=node('div','naitea-appointment-head');
 const primary=node('div','naitea-agenda-primary');
 if(!d.preparationOnly&&!d.familyBeta)primary.append(button('Nouveau rendez-vous',()=>openForm(selectedDay),true));
 if(d.goWorkshop)primary.append(button('Créer un atelier',()=>d.goWorkshop()));
 if(d.actionsHost)d.actionsHost.append(primary);else head.append(primary);
 const toolbar=node('div','naitea-agenda-toolbar'),navigation=node('div','naitea-agenda-navigation');
 const periodTitle=text('h2',''),previous=button('Précédent',()=>step(-1)),next=button('Suivant',()=>step(1));
 previous.setAttribute('aria-label','Période précédente');next.setAttribute('aria-label','Période suivante');
 navigation.append(button('Aujourd’hui',()=>{selectedDay=dayOf();selectedEvent=null;loadAgenda();}),previous,next,periodTitle);
 const viewButtons=node('div','naitea-segmented');viewButtons.setAttribute('role','group');viewButtons.setAttribute('aria-label','Vue de l’agenda');
 for(const [value,label] of [['month','Mois'],['week','Semaine'],['day','Jour']]){const b=button(label,()=>{agendaView=value;selectedEvent=null;loadAgenda();});b.dataset.agendaView=value;viewButtons.append(b);}
 toolbar.append(navigation,viewButtons);head.append(toolbar);
 const filterbar=node('div','naitea-agenda-filters'),filter=node('select');
 filter.setAttribute('aria-label','Événements affichés');for(const [v,l] of [['all','Tous les événements'],['workshop','Ateliers'],['appointment','Rendez-vous']])filter.append(option(v,l));
 filter.addEventListener('change',()=>{kindFilter=filter.value;selectedEvent=null;paintAgenda();});
 const goto=node('input');goto.type='date';goto.value=selectedDay;goto.min='2000-01-01';goto.max='2100-11-30';goto.setAttribute('aria-label','Aller à une date');goto.addEventListener('change',()=>{if(goto.value&&goto.checkValidity()){selectedDay=goto.value;selectedEvent=null;loadAgenda();}});
 const cancelled=node('input');cancelled.type='checkbox';cancelled.addEventListener('change',()=>{showCancelled=cancelled.checked;selectedEvent=null;paintAgenda();});
 const cancelledLabel=node('label','naitea-inline-check');cancelledLabel.append(cancelled,document.createTextNode('Afficher les annulations'));
 filterbar.append(filter,field('Aller au',goto),cancelledLabel,button('Actualiser',()=>loadAgenda(true)));
 const summary=text('p','');summary.className='naitea-agenda-summary';const filtersPanel=node('details','naitea-agenda-filter-panel');filtersPanel.open=!root.matchMedia?.('(max-width:700px)').matches;filtersPanel.append(text('summary','Filtres et date'),filterbar);head.append(filtersPanel,summary);
 const agendaStatus=status(),layout=node('div','naitea-agenda-layout'),calendar=node('div','naitea-agenda-calendar'),weekGrid=node('div','naitea-agenda-grid'),detail=node('aside','naitea-agenda-detail');
 detail.hidden=true;detail.setAttribute('aria-label','Détails de l’événement');detail.tabIndex=-1;calendar.append(weekGrid);layout.append(calendar,detail);section.append(head,agendaStatus,layout);
 const cache=new Map(),paymentChecks=new Map();
 function step(amount){selectedDay=movePeriod(selectedDay,agendaView,amount);selectedEvent=null;loadAgenda();}
 const form=node('form','naitea-service-form naitea-appointment-form');form.id='naiteaManualAppointmentForm';form.hidden=true;form.tabIndex=-1;form.append(text('h2','Ajouter un rendez-vous'),text('p','Sélectionne une famille, un accompagnement et un créneau disponible.'));
 const service=node('select');service.required=true;service.append(option('','Choisir un accompagnement'));for(const s of d.services.filter(s=>s.status==='active'))service.append(option(s.id,s.title+' · '+s.duration_minutes+' min · '+money(s.price_cents)));service.value=d.initialService&&[...service.options].some(o=>o.value===d.initialService)?d.initialService:'';
 const date=node('input');date.type='date';date.required=true;date.min=dayOf();date.max=plusDay(dayOf(),365);date.value=d.initialDay&&d.initialDay>=date.min&&d.initialDay<=date.max?d.initialDay:date.min;
 const top=node('div','naitea-family-fields');top.append(field('Accompagnement',service),field('Date',date));form.append(top);
 const familyQuery=node('input');familyQuery.type='search';familyQuery.placeholder='Nom ou email (2 caractères minimum)';familyQuery.maxLength=100;const familySelect=node('select');familySelect.required=true;familySelect.append(option('','Choisir une famille'));
 const familyStatus=status(),familyBar=node('div','naitea-family-actions');familyBar.append(field('Rechercher une famille existante',familyQuery),button('Rechercher',searchFamily),button('Créer une fiche famille',()=>d.goFamilies()));form.append(familyBar,familyStatus,field('Famille',familySelect));
 const slotStatus=status(),slotBox=node('div','naitea-appointment-slots'),find=button('Voir les créneaux disponibles',loadSlots,true);
 form.append(find,slotStatus,slotBox);
 const submit=text('button','Confirmer le rendez-vous');submit.type='submit';submit.className='btn';submit.disabled=true;
 const formStatus=status();form.append(text('p','Bêta : familles fictives uniquement. Aucun email, paiement ni lien visio n’est envoyé à cette étape.'),submit,button('Fermer',()=>{form.hidden=true;}),formStatus);section.append(form);
 function openForm(day){if(d.preparationOnly||d.familyBeta)return;form.hidden=false;if(day>=date.min&&day<=date.max){date.value=day;selectionChanged();}form.scrollIntoView({block:'start',behavior:'smooth'});form.focus({preventScroll:true});}
 function selectionChanged(){slotSeq++;slots=[];selectedSlot=null;requestId=null;slotBox.replaceChildren();slotStatus.textContent='';submit.disabled=true;}
 function updateSubmit(){submit.disabled=!(selectedSlot&&familySelect.value&&service.value&&date.value);}
 service.addEventListener('change',selectionChanged);date.addEventListener('change',selectionChanged);familySelect.addEventListener('change',()=>{requestId=null;updateSubmit();});
 familyQuery.addEventListener('input',()=>{familySeq++;familyRows=[];familySelect.replaceChildren(option('','Choisir une famille'));familyStatus.textContent='';requestId=null;updateSubmit();});
 familyQuery.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchFamily();}});
 async function searchFamily(){
  const query=familyQuery.value.trim();if(query.length<2){familyStatus.textContent='Saisis au moins deux caractères.';return;}
  const n=++familySeq;familyStatus.textContent='Recherche…';familySelect.replaceChildren(option('','Choisir une famille'));updateSubmit();
  try{const r=await d.client.rpc('naitea_search_appointment_families',{p_query:query});if(!alive()||n!==familySeq)return;if(r.error||!Array.isArray(r.data))throw Error();
   familyRows=r.data;for(const f of familyRows)familySelect.append(option(f.id,([f.first_name,f.last_name].filter(Boolean).join(' ')||'Famille')+' · '+f.email));familyStatus.textContent=familyRows.length?familyRows.length+' résultat(s).':'Aucune famille de test trouvée. Crée d’abord sa fiche dans Mes familles.';if(familyRows.length===1)familySelect.value=familyRows[0].id;requestId=null;updateSubmit();
  }catch{if(alive()&&n===familySeq)familyStatus.textContent='Recherche indisponible. Réessaie.';}
 }
 async function loadSlots(){
  selectionChanged();const serviceId=service.value,day=date.value,n=slotSeq;
  if(!serviceId||!day||day<date.min||day>date.max){slotStatus.textContent='Choisis un accompagnement actif et une date valide.';return;}
  slotStatus.textContent='Recherche des créneaux…';find.disabled=true;
  try{const r=await d.client.rpc('naitea_my_appointment_slots',{p_service:serviceId,p_day:day});if(!alive()||n!==slotSeq)return;if(r.error||!Array.isArray(r.data))throw Error();
   slots=r.data;slotStatus.textContent=slots.length?'Choisis une modalité et un horaire.':'Aucun créneau disponible à cette date (horaires, rendez-vous, atelier ou absence).';
   const groups=new Map();for(const s of slots){const k=JSON.stringify([s.modality,s.location_label,s.location_details]);if(!groups.has(k))groups.set(k,{label:optionLabel(s),rows:[]});groups.get(k).rows.push(s);}
   for(const g of groups.values()){const card=node('section','naitea-appointment-option');card.append(text('h3',g.label));const times=node('div','naitea-appointment-times');for(const s of g.rows){const b=button(hour(s.starts_at),()=>{selectedSlot=s;requestId=null;slotBox.querySelectorAll('[aria-pressed]').forEach(x=>{x.setAttribute('aria-pressed','false');x.classList.remove('is-selected');});b.setAttribute('aria-pressed','true');b.classList.add('is-selected');updateSubmit();});b.className='naitea-appointment-time';b.setAttribute('aria-pressed','false');b.title=hour(s.starts_at)+' – '+hour(s.ends_at);times.append(b);}card.append(times);slotBox.append(card);}
  }catch{if(alive()&&n===slotSeq)slotStatus.textContent='Impossible de vérifier les créneaux. Actualise et réessaie.';}
  finally{if(alive())find.disabled=false;}
 }
 form.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();if(!alive()||!selectedSlot||!familyRows.some(f=>f.id===familySelect.value)||!service.value)return;
  const slot=selectedSlot;requestId=requestId||crypto.randomUUID();const args={p_service:service.value,p_family:familySelect.value,p_rule:slot.rule_id,p_start:slot.starts_at,p_modality:slot.modality,p_request:requestId};
  if(!confirm('Confirmer ce rendez-vous le '+labelDay(date.value)+' à '+hour(slot.starts_at)+' ? Aucun email ne sera envoyé.'))return;
  d.mutate(async()=>{const r=await d.client.rpc('naitea_create_manual_appointment',args);if(r.error?.code==='23P01')return {...r,appointmentConflict:true};return {...r,appointmentDay:date.value};},'Rendez-vous enregistré.',formStatus);
 });
 function openDetail(a,reveal=true){
  selectedEvent=a.kind+':'+a.id;detail.replaceChildren();detail.hidden=false;layout.classList.add('has-detail');
  const close=button('Fermer les détails',()=>{selectedEvent=null;detail.hidden=true;layout.classList.remove('has-detail');weekGrid.querySelector('[data-event-key="'+a.kind+':'+a.id+'"]')?.focus();});
  detail.append(close,text('h3',a.title),text('p',labelDay(dayOf(a.starts_at))+' · '+hour(a.starts_at)+(a.ends_at?' à '+hour(a.ends_at):'')));
  const card=node('div','naitea-agenda-detail-body'),day=dayOf(a.starts_at);
  if(a.kind==='workshop'){
   card.append(text('p','Atelier · '+({draft:'Brouillon',published:'Publié',cancelled:'Annulé'}[a.status]||a.status)),text('p',a.duration_label||''));
   if(d.openWorkshop)card.append(button('Gérer cet atelier',()=>d.openWorkshop(a.id),true));
  }else{
card.append(text('p',a.family_name||'Famille'),text('p',optionLabel(a)),text('p',a.status==='cancelled'?'Annulé':a.status==='pending'?'Paiement en attente · créneau temporairement réservé':'Confirmé · '+money(a.price_cents)));
      if(['yes','no','unsure'].includes(a.coparent_present))card.append(text('p','Coparent présent : '+({yes:'Oui',no:'Non',unsure:'Je ne sais pas'}[a.coparent_present])));
      const manual=Number.isSafeInteger(a.manual_paid_cents)?a.manual_paid_cents:0,total=Number.isSafeInteger(a.quoted_total_cents)?a.quoted_total_cents:a.price_cents;
      const remaining=Number.isSafeInteger(a.remaining_due_cents)?a.remaining_due_cents:a.payment_status==='paid'?a.balance_due_cents:total;
      const livePaid=a.is_test===false&&['pending','paid'].includes(a.payment_status);
      if(a.gift_paid_cents>0)card.append(text('p',(livePaid?'Réglé par bon cadeau · ':'Réglé par bon cadeau (test) : ')+ money(a.gift_paid_cents)+' · Complément payé en ligne : '+money(a.amount_paid_cents-a.gift_paid_cents)+(remaining?' · Reste sur place : '+money(remaining):'')));
      else if(a.payment_status==='paid'&&!(livePaid&&a.status==='cancelled'))card.append(text('p',(livePaid?(a.amount_paid_cents<total?'Acompte payé · ':'Payé en ligne · '):a.amount_paid_cents<total?'Acompte payé (test) : ':'Payé en ligne (test) : ')+money(a.amount_paid_cents)+(a.amount_paid_cents<total?' · Reste sur place : '+money(remaining):'')));
      if(livePaid){const link=text('a','Voir le règlement et les justificatifs');link.href='/parametres-paiements#liveSales';link.className='btn secondary';card.append(link);}
      else if(d.familyCheckout&&['pending','paid'].includes(a.payment_status)){const link=text('a','Suivre, annuler ou rembourser ce paiement de test');link.href='/paiements-test#familyCheckoutSection';link.className='btn secondary';card.append(text('p','Réservation de test — aucun argent réel débité.'),link);}
      if(manual>0)card.append(text('p','Déclaré sur place (test) : '+money(manual)),text('p','Reste à recevoir : '+money(remaining)));
      if(a.status==='confirmed'&&a.booking_source==='online'&&a.payment_status==='not_applicable'&&a.price_cents>0&&manual===0)card.append(text('p','Règlement sur place · '+money(total)+' (non vérifié en ligne)'));
      if(!d.familyBeta&&a.status==='pending'&&a.payment_status==='pending'){
       const syncStatus=status();let syncing=false;
       const previous=paymentChecks.get(a.id);if(previous)syncStatus.textContent=previous.message;
       const sync=button('Synchroniser Stripe',()=>run());
       const abandon=button('Abandonner le paiement de test',()=>{if(confirm('Abandonner cette tentative de paiement de test et libérer le créneau ?'))run(true);});
       abandon.hidden=previous?.canExpire!==true;
       async function run(expire=false){
        if(syncing)return;syncing=true;sync.disabled=abandon.disabled=true;syncStatus.textContent='Vérification auprès de Stripe…';
        try{
         const {data,error}=await d.client.auth.getSession();if(error||!data?.session?.access_token)throw Error();
         const res=await fetch('/api/appointment-payment-sync',{method:'POST',credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({appointment_id:a.id,...(expire?{expire_test:true}:{})})});
         const result=await res.json();if(!res.ok)throw Error();if(!alive())return;
         if(['paid','expired','failed'].includes(result.state)){paymentChecks.delete(a.id);cache.clear();await loadAgenda(true);return;}
         const checked={message:paymentSyncMessage(result),canExpire:result.can_expire===true};paymentChecks.set(a.id,checked);
         if(syncStatus.isConnected){syncStatus.textContent=checked.message;abandon.hidden=!checked.canExpire;}
        }catch{
         if(alive()){paymentChecks.delete(a.id);if(syncStatus.isConnected){abandon.hidden=true;syncStatus.textContent='Vérification indisponible. Aucun abandon effectué. Réessaie sans refaire de paiement.';}}
        }finally{syncing=false;sync.disabled=abandon.disabled=false;}
       }
       card.append(sync,abandon,syncStatus);
      }
      if(a.status==='confirmed'&&a.booking_source==='online')card.append(text('p','Réservation en ligne · '+({accepted:'Email pris en charge',failed:'Envoi non confirmé',pending:'Statut d’envoi inconnu'}[a.confirmation_email_status]||'Email non confirmé')));
      if(!livePaid&&a.status==='confirmed'&&a.gift_paid_cents>0&&a.amount_paid_cents===a.gift_paid_cents&&manual===0&&Date.parse(a.starts_at)>Date.now()){const feedback=status();card.append(button('Annuler et recréditer le bon',()=>{if(confirm('Annuler ce rendez-vous et restituer le montant utilisé au bon cadeau ?'))d.mutate(async()=>({...await d.client.rpc('naitea_cancel_gift_appointment',{p_id:a.id}),appointmentDay:day}),'Rendez-vous annulé et bon recrédité.',feedback);}),feedback);}
      if(a.status==='confirmed'&&a.payment_status!=='paid'&&manual===0&&Date.parse(a.starts_at)>Date.now()){const cancelStatus=status();card.append(button('Annuler',()=>{if(confirm(d.familyBeta?'Annuler ce rendez-vous ? Le créneau sera libéré et un email d’annulation sera préparé pour la famille.':'Annuler ce rendez-vous ? Le créneau sera libéré, aucun email ne sera envoyé.'))d.mutate(async()=>({...await d.client.rpc('naitea_cancel_manual_appointment',{p_id:a.id}),appointmentDay:day}),'Rendez-vous annulé.',cancelStatus);}),cancelStatus);}
      if(manual>0)card.append(text('p','Un règlement sur place est déclaré. Les remboursements ne sont pas disponibles dans cette phase de test.'));
  }
  if(d.familyBeta&&a.kind==='appointment'){
   const addressStatus=status();card.append(addressStatus);
   d.client.rpc('naitea_family_appointment_details',{p_id:a.id}).then(result=>{
    const current=()=>alive()&&card.isConnected&&selectedEvent==='appointment:'+a.id;
    if(!current())return;
    if(result.error){addressStatus.textContent='Les informations du rendez-vous sont indisponibles. Actualise pour réessayer.';return;}
    const address=result.data?.visit_address,meeting=result.data?.meeting_url,whatsapp=result.data?.meeting_provider==='whatsapp';
    if(a.status==='confirmed'&&a.modality==='video'){
     const valid=whatsapp?root.NaiteaWhatsApp?.valid(meeting):typeof meeting==='string'&&/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(meeting);
     if(valid){const join=document.createElement('a');join.href=meeting;join.target='_blank';join.rel='noopener noreferrer';join.className='btn secondary';join.textContent=whatsapp?'Rejoindre WhatsApp':'Rejoindre Google Meet';card.append(join);}
     else card.append(text('p',whatsapp?'Le rendez-vous est confirmé. Ajoute un lien vidéo WhatsApp ou prépare des liens pour les prochaines réservations.':result.data?.meeting_state==='unavailable'?'Google ne permet pas de créer le lien Meet pour ce calendrier. Communique un lien à la famille.':'Le lien Google Meet est en préparation si ton agenda Google est connecté. Pour un autre outil, communique ton lien à la famille.'));
     if(whatsapp&&root.NaiteaWhatsApp){
      const editor=node('form','naitea-whatsapp-editor'),input=node('input'),save=text('button','Enregistrer et transmettre le lien'),feedback=status();
      editor.hidden=!!valid;input.type='url';input.required=true;input.maxLength=180;input.placeholder='https://call.whatsapp.com/video/…';save.type='submit';save.className='btn';
      editor.append(text('h4','Un lien WhatsApp pour ce rendez-vous'),field('Nouveau lien d’appel vidéo WhatsApp',input),text('p','Crée un nouveau lien dans WhatsApp : Appels → Nouveau lien d’appel → Vidéo. Active l’approbation des participantes. Ajoute-le dans les 28 jours précédant le rendez-vous. La famille le recevra par email.'),save,feedback);
      editor.addEventListener('submit',async e=>{e.preventDefault();if(!current()||save.disabled)return;save.disabled=true;feedback.textContent='Enregistrement du lien…';try{await root.NaiteaWhatsApp.saveLink(d.client,a.id,input.value.trim(),current);if(!current())return;feedback.textContent='Lien enregistré. L’email sera envoyé automatiquement.';await loadAgenda(true);}catch(e){if(current())feedback.textContent=e.message;}finally{if(current())save.disabled=false;}});
      if(valid)card.append(button('Modifier le lien WhatsApp',()=>{editor.hidden=!editor.hidden;if(!editor.hidden)input.focus();}));
      const settings=text('a','Préparer mes prochains liens WhatsApp');settings.href='/parametres-agenda#whatsappTitle';card.append(editor,settings);
     }
    }
    if(address&&typeof address.street==='string'&&typeof address.postalCode==='string'&&typeof address.city==='string')addressStatus.textContent='Adresse de visite : '+[address.street,address.postalCode,address.city].join(', ');
   }).catch(()=>{if(alive()&&addressStatus.isConnected)addressStatus.textContent='Informations du rendez-vous indisponibles.';});
  }
  detail.append(card);if(reveal){detail.focus({preventScroll:true});detail.scrollIntoView({block:'nearest',behavior:'smooth'});}
 }
 function paintAgenda(){
  if(!alive()||!agendaData)return;
  const period=periodFor(selectedDay,agendaView),items=agendaItems(agendaData,kindFilter,showCancelled);
  weekGrid.replaceChildren();weekGrid.className='naitea-agenda-grid view-'+agendaView;
  if(!selectedEvent){detail.hidden=true;layout.classList.remove('has-detail');}
  const nr=items.filter(a=>a.kind==='appointment'&&a.status!=='cancelled').length,nw=items.filter(a=>a.kind==='workshop'&&a.status!=='cancelled').length;
  summary.textContent=nr+' rendez-vous · '+nw+' atelier'+(nw>1?'s':'')+' sur cette période · heure de Paris';
  if(agendaView==='month')for(const day of ['Lun.','Mar.','Mer.','Jeu.','Ven.','Sam.','Dim.'])weekGrid.append(text('div',day));
  for(let i=0;i<period.days;i++){
   const day=plusDay(period.start,i),col=node('section','naitea-agenda-day'+(day===dayOf()?' is-today':'')+(agendaView==='month'&&day.slice(0,7)!==selectedDay.slice(0,7)?' is-outside':''));
   const dayButton=button(agendaView==='month'?String(Number(day.slice(-2))):labelDay(day),()=>{selectedDay=day;agendaView='day';selectedEvent=null;loadAgenda();});dayButton.className='naitea-agenda-day-label';dayButton.setAttribute('aria-label','Voir le '+labelDay(day));if(day===dayOf())dayButton.setAttribute('aria-current','date');col.append(dayButton);
   const absent=agendaData.absences.some(a=>a.closed_date<=day&&(a.end_date||a.closed_date)>=day);
   if(absent)col.append(text('span','Indisponible'));
   const dayItems=items.filter(a=>dayOf(a.starts_at)===day);
   if(!dayItems.length&&agendaView!=='month')col.append(text('p',absent?'Aucune nouvelle réservation possible.':'Aucun événement'));
   const shown=agendaView==='month'?dayItems.slice(0,3):dayItems;
   for(const b of agendaData.google_busy||[]){if(dayOf(b.starts_at)<=day&&dayOf(new Date(Date.parse(b.ends_at)-1))>=day){const block=text('p','Google · Occupé · '+hour(b.starts_at)+' – '+hour(b.ends_at));block.className='naitea-agenda-google-busy';col.append(block);}}
   for(const a of shown){
    const entry=button('',()=>openDetail(a));entry.className='naitea-agenda-event '+a.kind+(a.status==='cancelled'?' is-cancelled':'')+(a.status==='pending'?' is-pending':'');entry.dataset.eventKey=a.kind+':'+a.id;
    entry.setAttribute('aria-label',hour(a.starts_at)+' · '+a.title+' · '+(a.kind==='workshop'?'Atelier':'Rendez-vous'));
    entry.append(text('time',hour(a.starts_at)),text('strong',a.title));
    if(agendaView!=='month'){entry.append(text('span',a.kind==='workshop'?'Atelier':a.family_name||'Rendez-vous'));if(a.status==='pending')entry.append(text('span','Paiement en attente'));if(a.status==='draft')entry.append(text('span','Brouillon'));if(a.status==='cancelled')entry.append(text('span','Annulé'));}
    col.append(entry);
   }
   if(agendaView==='month'&&dayItems.length>3)col.append(button('+'+(dayItems.length-3),()=>{selectedDay=day;agendaView='day';selectedEvent=null;loadAgenda();}));
   if(agendaView==='day'&&!d.preparationOnly&&!d.familyBeta){const add=button('Ajouter un rendez-vous',()=>openForm(day),true);add.disabled=day<date.min||day>date.max||absent;col.append(add);}
   weekGrid.append(col);
  }
  if(selectedEvent){const selected=items.find(a=>a.kind+':'+a.id===selectedEvent);if(selected)openDetail(selected,false);else{selectedEvent=null;detail.hidden=true;layout.classList.remove('has-detail');}}
 }
 async function loadAgenda(force=false){
  d.onPeriodChange?.(selectedDay,agendaView);
  const period=periodFor(selectedDay,agendaView),key=period.start+':'+period.days,n=++agendaSeq;
  goto.value=selectedDay;
  periodTitle.textContent=agendaView==='month'?new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(selectedDay+'T12:00:00Z')):agendaView==='day'?labelDay(selectedDay):labelDay(period.start)+' au '+labelDay(plusDay(period.start,6));
  for(const b of viewButtons.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.agendaView===agendaView));
  if(!force&&cache.has(key)&&Date.now()-cache.get(key).at<30000){agendaData=cache.get(key).data;agendaStatus.textContent='';calendar.setAttribute('aria-busy','false');paintAgenda();return;}
  agendaData=null;weekGrid.replaceChildren();detail.hidden=true;layout.classList.remove('has-detail');summary.textContent='';agendaStatus.textContent='Chargement de l’agenda…';calendar.setAttribute('aria-busy','true');
  let calendarWarning='';
  try{
   try{const session=await d.client.auth.getSession();if(session.data?.session?.access_token){const check=await fetch('/api/google-calendar',{method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(16000),headers:{Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'busy'})});if(check.status>=500)calendarWarning='Les disponibilités Google n’ont pas pu être actualisées. Les nouveaux créneaux concernés restent bloqués par sécurité. ';check.body?.cancel().catch(()=>{});}}catch{calendarWarning='La vérification Google est momentanément indisponible. ';}
   const r=await d.client.rpc('naitea_my_agenda',{p_day:period.start,p_days:period.days});if(!alive()||n!==agendaSeq)return;
   const data=r.data;if(r.error||!data||!['workshops','appointments','absences'].every(k=>Array.isArray(data[k])))throw Error();
   agendaData=data;lastRead=Date.now();cache.set(key,{data,at:lastRead});if(cache.size>6)cache.delete(cache.keys().next().value);agendaStatus.textContent=calendarWarning;paintAgenda();
  }catch{if(alive()&&n===agendaSeq)agendaStatus.textContent='Agenda indisponible. Clique sur Actualiser pour réessayer.';}
  finally{if(alive()&&n===agendaSeq)calendar.setAttribute('aria-busy','false');}
 }
 const automaticRefresh=()=>{if(alive()&&document.visibilityState!=='hidden'&&form.hidden&&Date.now()-lastRead>15000&&!(section.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea')))loadAgenda(true);};
 const poll=root.setInterval(automaticRefresh,60000);root.addEventListener('focus',automaticRefresh);
 section.dispose=()=>{disposed=true;agendaSeq++;slotSeq++;familySeq++;cache.clear();paymentChecks.clear();root.clearInterval(poll);root.removeEventListener('focus',automaticRefresh);};
 // mount() is called before the section is connected.
 queueMicrotask(()=>{if(alive())loadAgenda();});
 return section;
}
const api={mount,dayOf,plusDay,monday,optionLabel,periodFor,movePeriod,agendaItems,paymentSyncMessage};if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaAppointments=api;
})(globalThis);
