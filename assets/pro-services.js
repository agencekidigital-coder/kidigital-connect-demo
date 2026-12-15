/* Private beta: individual services and weekly availability. No public booking yet. */
(function(root){
'use strict';
const DAYS=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
const MODES={practice:'En cabinet',home:'À domicile',video:'En visio',phone:'Par téléphone'};
const COVER_BUCKET='naitea-service-covers';
const modesOf=s=>Array.isArray(s?.modalities)&&s.modalities.length?s.modalities:[s?.modality||'practice'];
const PAYMENT_PILOT_ID='165ad658-3a45-4d7b-b8c4-64365312c248';
const PAYMENT_MODES={free:'Gratuit',onsite:'Paiement sur place',online:'Paiement intégral en ligne',choice:'Au choix de la famille',deposit:'Acompte en ligne, solde sur place'};
const STATES={draft:'Brouillon',active:'Active',archived:'Archivée'};
const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(n/100);
const minutes=s=>{if(!/^\d{2}:\d{2}$/.test(s))return NaN;const [h,m]=s.split(':').map(Number);return h<24&&m<60?h*60+m:NaN;};
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function priceCents(s){s=String(s).trim().replace(',','.');if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(s))throw Error('Indique un tarif valide en euros.');const n=Math.round(Number(s)*100);if(n>10000000)throw Error('Tarif trop élevé.');return n;}
function parisDay(){const p=Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(v=>[v.type,v.value]));return p.year+'-'+p.month+'-'+p.day;}
function locationDefault(s,mode){const d=s?.modality_details||{};return mode==='practice'?d.office?.address||'':mode==='home'?d.home?.zone||'':mode==='video'?d.video?.other||d.video?.platform||'':mode==='phone'?'':'';}
function optionsOf(r){return Array.isArray(r?.options)&&r.options.length?r.options:[{modality:r.modality,location_label:r.location_label,location_details:r.location_details}];}
function optionKey(o){return JSON.stringify([o.modality,o.location_label||'',o.location_details||'']);}
function groupLocations(rows){const groups=new Map();for(const r of rows)for(const o of optionsOf(r)){const key=optionKey(o);if(!groups.has(key))groups.set(key,{modality:o.modality,label:o.location_label||'',details:o.location_details||'',rows:[]});groups.get(key).rows.push(r);}return [...groups.values()];}
const VIDEO_TOOLS=['Google Meet','WhatsApp','Zoom'];
const SERVICE_AUDIENCES=['Futurs parents','Femmes enceintes','Jeunes parents','Mamans','Papas et coparents','Bébés','Tout-petits','Enfants','Familles','Professionnels'];
function audienceOptions(value){const saved=String(value||'').split(' · ').map(v=>v.trim()).filter(Boolean);return [...new Set([...SERVICE_AUDIENCES,...saved])];}
function visibleServices(services,status='active'){return services.filter(s=>s.status===status);}
function absenceLabel(r){const format=s=>s.split('-').reverse().join('/');return r.closed_date===(r.end_date||r.closed_date)?format(r.closed_date):'Du '+format(r.closed_date)+' au '+format(r.end_date);}
function create(d){
 let client=null,owner=null,enabled=false,familyBeta=false,preparationOnly=false,checkoutConfigured=false,liveFamilyCheckout=false,familyCheckoutConfigured=false,familyCheckoutAllowed=false,checked=false,active=false,view='',generation=0,loading=false,loaded=false,busy=false,notice='',failed=false,services=[],rules=[],closed=[],edit=null,chosen='',ruleEdit=null,allPlanning=false,parentPreview=false,offerFilter='active',detailId=null,agendaDay=null,agendaTab='calendar',calendarView=null,agendaMount=null;
 const node=(tag,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;return e;};
 const text=(tag,v,cls)=>{const e=node(tag,cls);e.textContent=v;return e;};
 const button=(label,fn,primary=false)=>{const b=text('button',label);b.type='button';b.className=primary?'btn':'btn secondary';b.addEventListener('click',fn);return b;};
 const current=()=>d.isPage()&&active&&d.page()===view;
 const safe=(v,uid)=>current()&&generation===v&&owner===uid;
 let subscription=null;const coverUrls=new Map();let localPreview='',cropEditor=null;
 function resetImages(){cropEditor?.dispose();cropEditor=null;for(const u of coverUrls.values())URL.revokeObjectURL(u);coverUrls.clear();if(localPreview)URL.revokeObjectURL(localPreview);localPreview='';}
 function attachImage(s,img,accept=()=>true){if(!s||!owner)return;const v=generation,uid=owner;const cached=coverUrls.get(s.id);if(cached){if(accept()){img.src=cached;img.hidden=false;}return;}client.storage.from(COVER_BUCKET).download(root.NaiteaProWorkshops.coverPath(uid,s.id)).then(({data,error})=>{if(error||!data||data.type!=='image/jpeg'||data.size>2097152||!safe(v,uid)||!img.isConnected||!accept())return;const u=coverUrls.get(s.id)||URL.createObjectURL(data);coverUrls.set(s.id,u);img.src=u;img.hidden=false;}).catch(()=>{});}
 function clear(){agendaMount?.dispose?.();agendaMount=null;generation++;resetImages();owner=null;familyCheckoutAllowed=false;loaded=loading=busy=failed=false;services=[];rules=[];closed=[];edit=null;chosen='';ruleEdit=null;allPlanning=false;parentPreview=false;offerFilter='active';detailId=null;agendaDay=null;agendaTab='calendar';calendarView=null;notice='';}
 function leave(){agendaMount?.dispose?.();agendaMount=null;if(active){active=false;clear();}document.body.classList.remove('naitea-service-workspace');}
 function connect(){const next=d.getClient();if(!next)return false;if(next!==client){subscription?.unsubscribe();client=next;subscription=null;}if(!subscription){const r=client.auth.onAuthStateChange((event,session)=>{if(!active||!current()||event==='INITIAL_SESSION')return;if(owner&&session?.user?.id===owner&&['TOKEN_REFRESHED','SIGNED_IN','USER_UPDATED'].includes(event))return;clear();paint();setTimeout(load,0);});subscription=r.data.subscription;}return true;}
 async function load(){
  if(!current()||!enabled||loading||busy)return;
  loading=true;loaded=false;failed=false;resetImages();notice='Chargement…';paint();const v=++generation;
  try{
   if(!connect()){if(v===generation){notice='Connexion en cours…';setTimeout(()=>{if(v===generation&&current())load();},500);}return;}
   const auth=await client.auth.getUser();if(!current()||v!==generation)return;
   if(auth.error||!auth.data?.user||auth.data.user.is_anonymous){owner=null;notice='Connecte-toi pour accéder à tes accompagnements.';failed=true;return;}
   owner=auth.data.user.id;const uid=owner;
   const [a,b,c,payments]=await Promise.all([
    client.from('naitea_services').select('*',{count:'exact'}).eq('professional_id',uid).order('created_at').limit(500),
    client.from('naitea_service_availability').select('*',{count:'exact'}).eq('professional_id',uid).order('weekday').order('start_minute').limit(1000),
    client.from('naitea_service_closed_days').select('*',{count:'exact'}).eq('professional_id',uid).order('closed_date').limit(1000),
    familyCheckoutConfigured?Promise.resolve(client.rpc(liveFamilyCheckout?'naitea_live_payment_workspace':'naitea_family_checkout_workspace')).catch(()=>({error:true})):Promise.resolve(null)
   ]);
   if(!safe(v,uid))return;
   if([a,b,c].some(r=>r.error||!Array.isArray(r.data)||r.data.some(x=>x.professional_id!==uid)||r.count>r.data.length))throw Error('Chargement incomplet. Réessaie avant de modifier tes données.');
   services=a.data;rules=b.data;closed=c.data;familyCheckoutAllowed=!!payments&&!payments.error&&payments.data?.owner===uid&&(liveFamilyCheckout?payments.data.mayPublish===true:payments.data.enabled===true);loaded=true;notice='';
   if(!services.some(s=>s.id===chosen&&s.status!=='archived'))chosen=services.find(s=>s.status!=='archived')?.id||'';
  }catch(e){if(v===generation&&current()){failed=true;notice=e.message||'Chargement impossible.';}}
  finally{if(v===generation&&current()){loading=false;paint();}}
 }
 async function mutate(action,success,status){
  if(!loaded||busy||!owner||!current())return;
  const v=generation,uid=owner;busy=true;status.textContent='Enregistrement…';const panel=document.getElementById('naiteaPrivateServices'),forms=[...panel.querySelectorAll('form')];forms.forEach(f=>f.dataset.panelSaving='true');const controls=[...panel.querySelectorAll('button,input,select,textarea')];const prev=controls.map(e=>e.disabled&&e.dataset.aiBusy!=='true');controls.forEach(e=>e.disabled=true);
  try{
   const auth=await client.auth.getUser();if(!safe(v,uid))return;if(auth.error||auth.data?.user?.id!==uid)throw Error('Session expirée.');
   const result=await action(uid);if(!safe(v,uid))return;
   if(result.error){const code=result.error.code;throw Error(result.appointmentConflict?'Ce créneau vient d’être occupé. Clique sur Voir les créneaux disponibles pour actualiser.':code==='23P01'?'Cette plage chevauche une disponibilité existante.':code==='23505'?'Cette plage ou date existe déjà.':code==='23514'?'Vérifie les horaires et la durée de la séance.':'Enregistrement non confirmé. Actualise avant de réessayer.');}
   if(!result.data||Array.isArray(result.data)&&result.data.length!==1)throw Error('Modification non confirmée. Actualise la page.');
   root.NaiteaProfileEditor?.changed();edit=null;ruleEdit=null;detailId=null;if(result.nextFilter)offerFilter=result.nextFilter;if(result.appointmentDay)agendaDay=result.appointmentDay;busy=false;await load();if(current()&&owner===uid&&loaded){notice=success+(result.coverWarning?' '+result.coverWarning:'');paint();}
  }catch(e){if(safe(v,uid))status.textContent=e.message||'Action non confirmée.';}
  finally{if(safe(v,uid)){busy=false;forms.forEach(f=>f.dataset.panelSaving='false');controls.forEach((e,i)=>e.disabled=prev[i]||e.dataset.aiBusy==='true');}}
 }
 function field(label,name,type,value,opts={}){
  const wrap=node('label','field');wrap.append(text('span',label));const input=node(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;else input.rows=4;input.name=name;input.value=value??'';for(const [k,v] of Object.entries(opts)){if(k==='required')input.required=v;else input.setAttribute(k,String(v));}wrap.append(input);return wrap;
 }
 function selectField(label,name,options,value){
  const wrap=node('label','field');wrap.append(text('span',label));const select=node('select');select.name=name;for(const [v,l] of options){const o=text('option',l);o.value=String(v);select.append(o);}select.value=String(value??options[0]?.[0]??'');select.required=true;wrap.append(select);return wrap;
 }
 function canLeave(){
  const panel=document.getElementById('naiteaPrivateServices');
  return !panel?.querySelector('form[data-unsaved="true"]:not([hidden])')||confirm('Des modifications ne sont pas enregistrées. Quitter ce formulaire ?');
 }
 window.addEventListener('input',event=>{if(current()){const form=event.target.closest?.('#naiteaManualAppointmentForm,#naiteaPlanningForm,#naiteaBookingNotice,#naiteaPrivateServiceForm,.naitea-absence-form');if(form)form.dataset.unsaved='true';}},true);
 window.addEventListener('change',event=>{if(current()){const form=event.target.closest?.('#naiteaManualAppointmentForm,#naiteaPlanningForm,#naiteaBookingNotice,#naiteaPrivateServiceForm,.naitea-absence-form');if(form)form.dataset.unsaved='true';}},true);
 window.addEventListener('click',event=>{if(!current())return;const target=event.target.closest?.('[data-nav],[data-planning-tab]');if(target&&!canLeave()){event.preventDefault();event.stopImmediatePropagation();}},true);
 function statusLine(){const p=text('p','');p.setAttribute('role','status');return p;}
 function heading(panel,title,img,desc){const h=node('div','naitea-family-heading');const image=node('img');image.src='/assets/berceau/transparent/'+img+'.png';image.alt='';image.width=80;image.height=80;h.append(image,text('h1',title));panel.append(h,text('p',desc));}
 function serviceForm(panel,s){
  const details=s?.modality_details||{},modes=modesOf(s),offer={id:s?.id||'',title:s?.title||'',price:(s?.price_cents||0)/100,duration:String(s?.duration_minutes||60),location:s?.location||'',audience:s?.audience||'',description:s?.description||'',extra:s?.extra||'',modalities:modes.map(k=>MODES[k]),modalityDetails:details};
  const shell=node('div');shell.innerHTML=d.formHtml(offer);const form=shell.querySelector('form');if(!form)throw Error('Formulaire Codex indisponible.');
  form.id='naiteaPrivateServiceForm';form.classList.remove('v6-form-modal');form.classList.add('naitea-service-form');
  form.querySelectorAll('[data-v6],[data-action]').forEach(e=>e.remove());
  form.elements.offerId?.remove();form.elements.location?.closest('.field')?.remove();
  const duration=form.elements.duration;duration.type='number';duration.min='15';duration.max='480';duration.step='5';duration.required=true;duration.closest('.field').querySelector('label').textContent='Durée (minutes)';
  form.elements.price.step='0.01';form.elements.price.max='100000';form.elements.price.required=true;form.elements.price.closest('.field').querySelector('label').textContent='Tarif (€) · 0 si gratuit';
  form.elements.title.maxLength=120;form.elements.audience.maxLength=300;form.elements.extra.maxLength=2000;form.elements.description.maxLength=3000;
  const audienceField=form.elements.audience.closest('.field'),audienceInput=node('input');audienceInput.name='audience';
  const savedAudiences=String(s?.audience||'').split(' · ').map(v=>v.trim()).filter(Boolean);
  const audienceGroup=node('fieldset','naitea-service-audience naitea-service-choice-panel');audienceGroup.append(text('legend','Public concerné'),text('p','Coche un ou plusieurs publics.'));
  audienceInput.type='hidden';audienceInput.hidden=true;audienceField.replaceChildren(audienceInput,audienceGroup);
  for(const item of audienceOptions(s?.audience)){const label=node('label','checkline naitea-service-choice'),check=node('input');check.type='checkbox';check.name='audience_category';check.value=item;check.checked=savedAudiences.includes(item);label.append(check,text('span',item));audienceGroup.append(label);}
  const syncAudience=()=>{audienceInput.value=[...audienceGroup.querySelectorAll('input:checked')].map(e=>e.value).join(' · ');};
  audienceGroup.addEventListener('change',syncAudience);syncAudience();
  form.elements.offerPhone.value=details.phone?.number||'';
  const footer=form.querySelector('.modalfooter');const more=node('div','naitea-family-fields');
  more.append(field('Pause entre deux séances (minutes)','buffer','number',s?.buffer_minutes??15,{required:true,min:0,max:120,step:5}),selectField('Statut','status',Object.entries(STATES).filter(([k])=>k!=='archived'||s?.status==='archived'),s?.status??'draft'));footer.before(more);
  const pilotAllowed=familyCheckoutAllowed||checkoutConfigured&&s?.id===PAYMENT_PILOT_ID;
  const paymentPanel=node('fieldset','naitea-service-audience naitea-service-choice-panel naitea-service-payment-panel');paymentPanel.append(text('legend','Modalités de règlement'),text('p',liveFamilyCheckout?'Pour proposer le paiement en ligne, active ton accompagnement puis sélectionne-le dans Mes paiements.':familyCheckoutAllowed?'Paiement Stripe de test disponible pour tes accompagnements. Utilise uniquement ton adresse de connexion et une carte de test.':preparationOnly||familyBeta?'Les encaissements ouvriront à la prochaine étape. Prépare ton tarif et conserve ton accompagnement en brouillon si tu souhaites un paiement en ligne.':pilotAllowed?'Paiement en ligne disponible en mode test pour cet accompagnement. Aucun argent réel ne sera débité.':'Le paiement en ligne est réservé aux accompagnements autorisés en mode test. Enregistre les autres réglages en brouillon.'));
  const savedMode=s?.price_cents===0?'free':s?.payment_mode||'onsite';
  for(const [value,label] of Object.entries(PAYMENT_MODES)){const l=node('label','checkline naitea-service-choice'),r=node('input');r.type='radio';r.name='payment_mode';r.value=value;r.checked=value===savedMode;r.required=true;l.append(r,text('span',label));paymentPanel.append(l);}
  const depositField=field('Acompte par rendez-vous (€)','deposit_amount','number',s?.deposit_cents!=null?s.deposit_cents/100:'',{min:'0.50',step:'0.01'});paymentPanel.append(depositField);const depositInput=depositField.querySelector('input');
  const syncPayment=()=>{const price=Number(form.elements.price.value),selected=paymentPanel.querySelector('input:checked');if(price===0){paymentPanel.querySelector('[value=free]').checked=true;}else if(selected?.value==='free'){paymentPanel.querySelector('[value=onsite]').checked=true;}const mode=paymentPanel.querySelector('input:checked')?.value;depositField.hidden=mode!=='deposit';depositInput.disabled=mode!=='deposit';depositInput.required=mode==='deposit';if(Number.isFinite(price))depositInput.max=String(Math.max(0,Math.round(price*100-1)/100));};
  paymentPanel.addEventListener('change',syncPayment);form.elements.price.addEventListener('input',syncPayment);footer.before(paymentPanel);syncPayment();
  const seo=field('Ville de référence pour le lien de réservation','booking_city','text',s?.booking_city||'',{maxlength:100,placeholder:'Ex. Lille'});footer.before(seo,text('p','Le lien reprend le nom de ton accompagnement et cette ville. Une fois créé, il reste stable pour préserver tes partages. Pour une prestation à distance, renseigne ta ville de référence.'));
  const instructions=field('Informations utiles à communiquer aux familles','booking_instructions','textarea',s?.booking_instructions||'',{maxlength:2000,placeholder:'Ex. Prévoir une tenue confortable pour bébé, apporter une serviette…'});footer.before(instructions,text('p','Ces consignes seront ajoutées à l’email de confirmation du rendez-vous. Ne renseigne aucune donnée personnelle.'));
  const video=form.querySelector('[data-modality-panel="En visio"]');const videoSelect=form.elements.videoPlatform,oldTool=details.video?.platform;
  videoSelect.replaceChildren();for(const v of VIDEO_TOOLS){const o=text('option',v);o.value=v;videoSelect.append(o);}if(oldTool&&!VIDEO_TOOLS.includes(oldTool)){const o=text('option',oldTool+' (ancien choix)');o.value=oldTool;videoSelect.append(o);}videoSelect.value=oldTool||'Google Meet';
  video.append(text('p','Google Meet : avec ton Google Agenda connecté, le lien est créé automatiquement pour chaque rendez-vous puis envoyé à la famille. Ton compte Google doit permettre la création de visioconférences. WhatsApp : prépare des liens vidéo dans les paramètres de ton agenda ; Naïtea en réservera un pour chaque rendez-vous. Tu peux aussi ajouter le lien directement dans le rendez-vous. Pour Zoom, communique encore ton lien personnel.'));
  const sync=()=>{
   const selected=[...form.querySelectorAll('[name="modality"]:checked')].map(e=>e.value);
   for(const p of form.querySelectorAll('[data-modality-panel]')){p.hidden=!selected.includes(p.dataset.modalityPanel);for(const e of p.querySelectorAll('input,textarea,select'))e.disabled=p.hidden;}
   const fees=form.querySelector('.v11-fees-fields');fees.hidden=!selected.includes('À domicile')||!form.elements.travelFees.checked;for(const e of fees.querySelectorAll('input'))e.disabled=fees.hidden;
   const other=form.querySelector('.v11-other-video');other.hidden=!selected.includes('En visio')||form.elements.videoPlatform.value!=='Autre';other.querySelector('input').disabled=other.hidden;other.querySelector('input').required=!other.hidden;
  };
  form.addEventListener('change',sync);sync();
  root.NaiteaOfferDescription?.attach(form.elements.description);
  const draftVersion=generation,draftOwner=owner;
  root.NaiteaWorkshopDrafting?.attach({form,client,owner:draftOwner,task:'service',isCurrent:()=>safe(draftVersion,draftOwner)});
  const photoField=form.elements.offerCover.closest('.field');photoField.replaceChildren(text('label','Photo de couverture'));
  const preview=node('img','v6-cover naitea-service-cover');preview.alt='Aperçu de la couverture';preview.hidden=true;
  const file=node('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';
  const removeWrap=node('label','checkline'),remove=node('input');remove.type='checkbox';removeWrap.append(remove,document.createTextNode(' Retirer la photo actuelle'));removeWrap.hidden=!s;
  file.setAttribute('aria-label','Choisir une photo de couverture');
  const photoStatus=statusLine(),cropHost=node('div');photoField.append(preview,file,text('p','JPG, PNG ou WebP (12 Mo maximum). Ajuste le cadrage avant d’enregistrer.'),cropHost,removeWrap,photoStatus);
  let selectedFile=null,photoBlob=null,preparing=false,selection=0;
  function clearPreview(){if(localPreview)URL.revokeObjectURL(localPreview);localPreview='';preview.hidden=true;preview.removeAttribute('src');}
  cropEditor=root.NaiteaImageCropper.create({host:cropHost,isCurrent:()=>safe(draftVersion,draftOwner),onChange:(blob,{pending})=>{preparing=pending;photoBlob=blob;undoPhoto.hidden=false;photoStatus.textContent=pending?'Préparation du cadrage…':blob?'Photo prête à être enregistrée.':'Ajuste ou remplace la photo avant d’enregistrer.';},onError:e=>{photoStatus.textContent=e.message;}});
  const currentCrop=cropEditor;
  const recrop=button('Recadrer la photo actuelle',async()=>{
   const n=++selection,v=generation,uid=owner;recrop.disabled=true;preparing=true;photoStatus.textContent='Chargement de la photo…';
   try{const r=await client.storage.from(COVER_BUCKET).download(root.NaiteaProWorkshops.coverPath(uid,s.id));if(!safe(v,uid)||n!==selection||!form.isConnected)return;if(r.error||!r.data||r.data.type!=='image/jpeg'||r.data.size>2097152)throw Error('Photo indisponible. Choisis un nouveau fichier.');selectedFile=r.data;remove.checked=false;clearPreview();await currentCrop.setSource(r.data);}
   catch(e){if(safe(v,uid)&&n===selection&&form.isConnected){preparing=false;photoStatus.textContent=e.message;}}
   finally{if(safe(v,uid)&&form.isConnected)recrop.disabled=false;}
  });recrop.hidden=true;preview.addEventListener('load',()=>{recrop.hidden=!s;});cropHost.before(recrop);
  const undoPhoto=button('Annuler le changement de photo',()=>{selection++;currentCrop.clear();selectedFile=null;photoBlob=null;preparing=false;file.value='';remove.checked=false;clearPreview();attachImage(s,preview,()=>!selectedFile&&!remove.checked);photoStatus.textContent='Changement de photo annulé.';undoPhoto.hidden=true;});undoPhoto.hidden=true;cropHost.after(undoPhoto);
  file.addEventListener('change',async()=>{
   const n=++selection,v=generation,uid=owner;photoBlob=null;selectedFile=file.files[0]||null;remove.checked=false;undoPhoto.hidden=!selectedFile;clearPreview();
   currentCrop.clear();if(!selectedFile){preparing=false;attachImage(s,preview,()=>!selectedFile&&!remove.checked);return;}
   preparing=true;photoStatus.textContent='Préparation de la photo…';
   try{await currentCrop.setSource(selectedFile);}
   catch(e){if(safe(v,uid)&&n===selection&&form.isConnected){selectedFile=null;file.value='';photoStatus.textContent=e.message;attachImage(s,preview,()=>!selectedFile&&!remove.checked);}}
   finally{if(n===selection)preparing=false;}
  });
  remove.addEventListener('change',()=>{if(remove.checked){selection++;currentCrop.clear();preparing=false;selectedFile=null;photoBlob=null;file.value='';clearPreview();photoStatus.textContent='La photo sera retirée à l’enregistrement.';}else{photoStatus.textContent='';attachImage(s,preview,()=>!selectedFile&&!remove.checked);}});
  attachImage(s,preview,()=>!selectedFile&&!remove.checked);
  const saveButton=footer.querySelector('[type=submit]');saveButton.textContent='Enregistrer';
  if(!s||s.status==='draft'){const publish=button('Publier',()=>{},true);publish.type='submit';publish.name='service_action';publish.value='publish';saveButton.after(publish);saveButton.classList.add('secondary');footer.classList.add('naitea-publish-footer');}
  const status=statusLine(),back=button('Retour',()=>{if(!canLeave())return;edit=null;if(localPreview)URL.revokeObjectURL(localPreview);localPreview='';paint();});back.classList.add('naitea-service-back');footer.prepend(back);footer.before(status);panel.append(text('h2',s?'Modifier cet accompagnement':'Nouvel accompagnement'),form);
  form.addEventListener('submit',e=>{
   e.preventDefault();e.stopImmediatePropagation();if(busy)return;
   if(preparing||selectedFile&&!photoBlob){status.textContent='Attends que la photo soit prête ou retire le fichier.';return;}
   const f=new FormData(form),targetStatus=e.submitter?.value==='publish'?'active':String(f.get('status')||'draft');let payload;
   try{
    const title=String(f.get('title')).trim(),duration=Number(f.get('duration')),buffer=Number(f.get('buffer'));
    if(!title||duration<15||duration>480||duration%5||buffer<0||buffer>120||buffer%5)throw Error('Vérifie le titre et la durée.');
    const chosenModes=f.getAll('modality').map(v=>Object.keys(MODES).find(k=>MODES[k]===v));if(!chosenModes.length||chosenModes.some(k=>!k))throw Error('Sélectionne au moins une modalité.');
    const val=k=>String(f.get(k)||'').trim(),detail={};if(val('audience').length>300)throw Error('Sélectionne moins de catégories de public.');
    if(chosenModes.includes('practice')){if(!val('officeAddress'))throw Error('Précise l’adresse du cabinet.');detail.office={address:val('officeAddress')};}
    if(chosenModes.includes('home')){if(!val('homeZone'))throw Error('Précise la zone d’intervention.');const enabled=!!f.get('travelFees'),perKm=enabled?priceCents(val('feePerKm')||'0')/100:0,fixed=enabled?priceCents(val('feeFixed')||'0')/100:0,includedKm=enabled?Number(val('feeIncludedKm')||0):0;if(enabled&&(!perKm&&!fixed||!Number.isInteger(includedKm)||includedKm<0||includedKm>10000))throw Error('Vérifie les frais de déplacement.');detail.home={zone:val('homeZone'),fees:{enabled,perKm,fixed,includedKm}};}
    if(chosenModes.includes('video')){const platform=val('videoPlatform'),other=val('videoOther');if((!VIDEO_TOOLS.includes(platform)&&platform!==details.video?.platform)||platform==='Autre'&&!other)throw Error('Précise l’outil de visio.');detail.video={platform,other:platform==='Autre'?other:'',linkMode:platform==='Google Meet'?'automatic':'manual'};}
    if(chosenModes.includes('phone'))detail.phone={number:val('offerPhone')};
    if(s&&rules.some(r=>r.service_id===s.id&&optionsOf(r).some(o=>!chosenModes.includes(o.modality))))throw Error('Modifie ou retire les plages de cette modalité dans Rendez-vous avant de la désactiver.');
    const location=(detail.office?.address||detail.home?.zone||'').replace(/[\r\n\t]+/g,' ').slice(0,250)||null;
    const price=priceCents(f.get('price')),paymentMode=price===0?'free':val('payment_mode'),deposit=paymentMode==='deposit'?priceCents(f.get('deposit_amount')):null;
    if(!Object.hasOwn(PAYMENT_MODES,paymentMode)||price>0&&paymentMode==='free'||['online','choice','deposit'].includes(paymentMode)&&price<50)throw Error('Vérifie la modalité de paiement et le tarif (0,50 € minimum en ligne).');
    if(paymentMode==='deposit'&&(deposit<50||deposit>=price))throw Error('L’acompte doit être d’au moins 0,50 € et inférieur au tarif.');
    if(['online','choice','deposit'].includes(paymentMode)&&targetStatus==='active'&&!pilotAllowed)throw Error(liveFamilyCheckout?'Enregistre en brouillon et vérifie ton compte dans Mes paiements.':'Enregistre cet accompagnement en brouillon : le paiement de test sera activé après validation.');
    payload={payment_mode:paymentMode,deposit_cents:deposit,title,description:val('description'),duration_minutes:duration,buffer_minutes:buffer,price_cents:priceCents(f.get('price')),modality:chosenModes[0],modalities:chosenModes,modality_details:detail,location,audience:val('audience'),extra:val('extra'),booking_city:val('booking_city'),booking_instructions:val('booking_instructions'),status:targetStatus};
   }catch(err){status.textContent=err.message;return;}
   const photo=photoBlob,removePhoto=remove.checked,v=generation;
   mutate(async uid=>{
    const result=await(s?client.from('naitea_services').update(payload).eq('id',s.id).eq('professional_id',uid).select('id').single():client.from('naitea_services').insert({...payload,professional_id:uid}).select('id').single());
    if(result.error||!result.data?.id||!safe(v,uid))return result;
    if(photo||removePhoto){try{const bucket=client.storage.from(COVER_BUCKET),key=root.NaiteaProWorkshops.coverPath(uid,result.data.id);const r=photo?await bucket.upload(key,photo,{contentType:'image/jpeg',upsert:true,cacheControl:'0'}):await bucket.remove([key]);if(r.error)throw Error();}catch{return {...result,nextFilter:payload.status,coverWarning:'La prestation est enregistrée, mais pas la modification de la photo. Ouvre la fiche pour réessayer.'};}}
    return {...result,nextFilter:payload.status};
   },payload.status==='active'&&s?.status!=='active'?'Accompagnement publié.':'Accompagnement enregistré.',status);
  });
 }
 function setServiceStatus(s,state,status){
  if(state==='active'&&['online','choice','deposit'].includes(s.payment_mode)&&!(familyCheckoutAllowed||checkoutConfigured&&s.id===PAYMENT_PILOT_ID)){status.textContent=liveFamilyCheckout?'Vérifie ton compte dans Mes paiements.':'Le paiement en ligne de cet accompagnement n’est pas encore activé en test.';return;}
  const message=state==='archived'?'Archiver cet accompagnement ? Ses informations et disponibilités sont conservées.':state==='draft'?'Dépublier cet accompagnement ? Les rendez-vous déjà pris seront conservés.':'Publier cet accompagnement sur ta fiche côté familles ?';
  if(!confirm(message))return;
  mutate(async uid=>{const r=await client.from('naitea_services').update({status:state}).eq('id',s.id).eq('professional_id',uid).select('id').single();return {...r,nextFilter:state};},state==='archived'?'Accompagnement archivé.':state==='draft'?'Accompagnement dépublié.':'Accompagnement publié.',status);
 }
 function serviceDetail(panel,s){
  const actions=node('div','naitea-family-actions');actions.append(button('← Mes accompagnements',()=>{detailId=null;paint();}),button('Modifier',()=>{edit=s.id;paint();},true));if(s.status!=='archived')actions.append(button('Disponibilités',()=>{openAvailability(s.id);}));panel.append(actions);
  const photo=node('img','naitea-service-detail-cover');photo.alt='Couverture de '+s.title;photo.hidden=true;panel.append(photo);attachImage(s,photo);
  const head=node('div','naitea-service-summary');head.append(text('h2',s.title),text('strong',money(s.price_cents)+' · '+s.duration_minutes+' min'),text('p',STATES[s.status]),text('p',PAYMENT_MODES[s.price_cents===0?'free':s.payment_mode||'onsite']+(s.payment_mode==='deposit'?' · '+money(s.deposit_cents)+' d’acompte · '+money(s.price_cents-s.deposit_cents)+' sur place':'')));panel.append(head);
  const content=node('section','naitea-family-detail naitea-service-description'),description=node('div','naitea-formatted-description');if(root.NaiteaOfferDescription)description.innerHTML=root.NaiteaOfferDescription.render(s.description||'Pas de description.');else description.textContent=s.description||'Pas de description.';content.append(text('h3','Description'),description);if(s.audience)content.append(text('h3','Public concerné'),text('p',s.audience));if(s.extra)content.append(text('h3','Informations complémentaires'),text('p',s.extra));if(s.booking_city)content.append(text('h3','Ville de référence'),text('p',s.booking_city));if(s.booking_instructions)content.append(text('h3','Informations utiles envoyées aux familles'),text('p',s.booking_instructions));panel.append(content);
  const modes=node('div','naitea-service-grid'),detail=s.modality_details||{};
  for(const k of modesOf(s)){const card=node('section','naitea-family-detail');card.append(text('h3',MODES[k]));if(k==='practice'&&detail.office?.address)card.append(text('p',detail.office.address));if(k==='home'){if(detail.home?.zone)card.append(text('p',detail.home.zone));const f=detail.home?.fees;if(f?.enabled)card.append(text('p','Frais de déplacement : '+[f.perKm?money(Math.round(f.perKm*100))+'/km':'',f.fixed?money(Math.round(f.fixed*100))+' forfait':'',f.includedKm?f.includedKm+' km inclus':''].filter(Boolean).join(' · ')));}if(k==='video'&&detail.video?.platform)card.append(text('p',detail.video.other||detail.video.platform));if(k==='phone'&&detail.phone?.number)card.append(text('p',detail.phone.number));modes.append(card);}
  panel.append(modes,text('p','Pause entre séances : '+s.buffer_minutes+' min · '+rules.filter(r=>r.service_id===s.id).length+' plage(s) hebdomadaire(s)'));
  if(s.status==='active'&&!preparationOnly){
   const share=node('section','naitea-family-detail naitea-service-share');share.append(text('h3','Réservation en ligne'));
   const info=statusLine();share.append(text('p',s.booking_link?'Ce lien est accessible aux personnes à qui tu le transmets. L’ouverture se règle dans « Mes réservations familles ».':'Active ton lien pour permettre aux familles de choisir un créneau. Vérifie que les informations et les lieux de cet accompagnement peuvent être publiés.'));
   const changeLink=async link=>{const r=await client.from('naitea_services').update({booking_link:link}).eq('id',s.id).eq('professional_id',owner).select('id').single();return {...r,nextFilter:'active'};};
   if(!s.booking_slug)share.append(text('p','Renseigne la ville dans Modifier pour obtenir un lien optimisé avec le nom de ton accompagnement et ta ville.'),button('Renseigner ma ville',()=>{edit=s.id;paint();}));
   if(s.booking_link){
    const url=location.origin+(s.booking_slug?'/'+s.booking_slug:'/accompagnement/'+s.booking_link),link=node('input');link.value=url;link.readOnly=true;link.setAttribute('aria-label','Lien de réservation');share.append(link);
    const tools=node('div','naitea-family-actions');const preview=text('a','Ouvrir la réservation');preview.href=url;preview.target='_blank';preview.rel='noopener noreferrer';preview.className='btn';
    tools.append(preview,button('Copier le lien',async()=>{try{await navigator.clipboard.writeText(url);info.textContent='Lien copié.';}catch{link.select();info.textContent='Sélectionne et copie le lien.';}}),button('Désactiver le lien',()=>{if(confirm('Désactiver ce lien ? Les rendez-vous déjà confirmés sont conservés.'))mutate(()=>changeLink(null),'Lien de réservation désactivé.',info);}));share.append(tools);
    const embedURL=url+'?embed=1',iframe='<iframe src="'+embedURL+'" title="Accompagnement Naïtéa" width="100%" height="1100" style="border:0" loading="lazy"></iframe>';
    const iframeLabel=text('label','Code iframe pour ton site internet');iframeLabel.htmlFor='naiteaServiceIframe';
    const embedField=node('textarea');embedField.id='naiteaServiceIframe';embedField.readOnly=true;embedField.rows=4;embedField.value=iframe;share.append(iframeLabel,embedField,button('Copier le code iframe',async()=>{try{await navigator.clipboard.writeText(iframe);info.textContent='Code iframe copié !';}catch{embedField.select();info.textContent='Sélectionne et copie le code.';}}),text('p','La famille choisit la date, l’horaire et la modalité dans ton site. Elle retrouve son choix dans le nouvel onglet sécurisé pour finaliser.'));
   }else if(s.booking_slug)share.append(button('Activer mon lien de réservation',()=>{if(confirm('Rendre la description, la couverture, les tarifs, les modalités et les lieux de cette prestation accessibles via un lien de test ?'))mutate(()=>changeLink(crypto.randomUUID()),'Lien activé. Ouvre la fiche pour le copier.',info);},true));
   share.append(info);panel.append(share);
  }
  const status=statusLine();if(s.status==='draft')panel.append(button('Publier',()=>setServiceStatus(s,'active',status),true));panel.append(button(s.status==='archived'?'Réactiver l’accompagnement':'Archiver l’accompagnement',()=>setServiceStatus(s,s.status==='archived'?'active':'archived',status)),status);
 }
 function offers(panel){
  if(edit!==null){serviceForm(panel,edit==='new'?null:services.find(x=>x.id===edit));return;}
  if(detailId){const s=services.find(x=>x.id===detailId);if(s){serviceDetail(panel,s);return;}detailId=null;}
  const actions=node('div','naitea-family-actions');actions.append(button('+ Ajouter un accompagnement',()=>{edit='new';paint();},true),button('Mes disponibilités',()=>openAvailability()),button('Actualiser',load));panel.append(actions);
  const tabs=node('div','naitea-service-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Filtrer les accompagnements');
  for(const [key,label] of [['active','Actifs'],['draft','Brouillons'],['archived','Archives']]){const b=button(label+' ('+visibleServices(services,key).length+')',()=>{offerFilter=key;paint();});b.className='naitea-service-tab'+(offerFilter===key?' is-selected':'');b.setAttribute('aria-pressed',String(offerFilter===key));tabs.append(b);}panel.append(tabs);
  const visible=visibleServices(services,offerFilter);
  if(!visible.length){panel.append(text('p',offerFilter==='active'?'Aucun accompagnement actif. Crée une prestation ou active un brouillon.':offerFilter==='draft'?'Aucun brouillon.':'Aucun accompagnement archivé.'));return;}
  const grid=node('div','naitea-service-grid naitea-offer-grid');
  for(const s of visible){
   const c=node('article','naitea-offer-card');const img=node('img','naitea-offer-cover');img.alt='';img.hidden=true;c.append(img);attachImage(s,img);
   const body=node('div','naitea-offer-body'),h=node('h2'),open=()=>{detailId=s.id;paint();};
   const meta=node('div','naitea-workshop-meta');meta.append(text('span',s.status==='active'?'Publié':s.status==='draft'?'Brouillon':'Archivé','naitea-workshop-state '+(s.status==='active'?'published':s.status==='draft'?'draft':'cancelled')),text('span','Accompagnement individuel'));body.append(meta);
   const titleButton=button(s.title,()=>{edit=s.id;paint();});titleButton.className='naitea-offer-title';h.append(titleButton);body.append(h);
   const line=node('div','naitea-offer-price');line.append(text('strong',money(s.price_cents)),text('span',s.duration_minutes+' min'));body.append(line);
   const list=node('ul','naitea-offer-modalities');list.setAttribute('aria-label','Modalités');for(const k of modesOf(s))list.append(text('li',MODES[k]));body.append(list);
   if(s.description){const summary=root.NaiteaOfferDescription?.plain(s.description)||s.description;body.append(text('p',summary.length>180?summary.slice(0,177)+'…':summary,'naitea-offer-description'));}
   const footer=node('div','naitea-offer-footer naitea-workshop-primary'),status=statusLine();footer.append(button('Modifier',()=>{edit=s.id;paint();}));
   if(s.status!=='archived')footer.append(button(s.status==='active'?'Dépublier':'Publier',()=>setServiceStatus(s,s.status==='active'?'draft':'active',status),s.status!=='active'));
   const more=node('details','naitea-workshop-more');more.append(text('summary','Autres actions'));const secondary=node('div','eventactions');secondary.append(button('Détails et partage',open),button(s.status==='archived'?'Restaurer le brouillon':'Archiver',()=>setServiceStatus(s,s.status==='archived'?'draft':'archived',status)));more.append(secondary);footer.append(more);body.append(footer,status);c.append(body);grid.append(c);
  }panel.append(grid);
 }
 function availability(panel){
  const tabs=node('nav','naitea-workspace-tabs');tabs.setAttribute('aria-label','Organisation de l’agenda');
  for(const [key,label] of [['calendar','Agenda'],['availability','Disponibilités'],['absences','Absences']]){
   const b=button(label,()=>{if(key===agendaTab)return;agendaTab=key;ruleEdit=null;paint();});b.className='naitea-workspace-tab';b.setAttribute('aria-current',key===agendaTab?'page':'false');b.dataset.planningTab=key;tabs.append(b);
  }const bar=node('div','naitea-planning-topbar'),actions=node('div','naitea-planning-actions');const google=document.createElement('a');google.href='/parametres-agenda';google.className='btn secondary';google.textContent='Connecter à Google Agenda';actions.append(google);const whatsapp=document.createElement('a');whatsapp.href='/parametres-agenda#whatsappTitle';whatsapp.className='btn secondary';whatsapp.textContent='Configurer WhatsApp';actions.append(whatsapp);bar.append(tabs,actions);panel.append(bar);
  if(agendaTab==='calendar'){
   const v=generation,uid=owner;
   agendaMount=root.NaiteaAppointments.mount({client,services,preparationOnly,familyBeta,familyCheckout:familyCheckoutAllowed,isCurrent:()=>safe(v,uid),mutate,goFamilies:()=>d.go('familles'),goWorkshop:()=>d.createWorkshop?.(),openWorkshop:id=>d.openWorkshop?.(id),actionsHost:actions,initialView:calendarView,onPeriodChange:(day,view)=>{agendaDay=day;calendarView=view;},initialDay:agendaDay});panel.append(agendaMount);
  }else if(agendaTab==='availability')weekAvailability(panel);
  else absences(panel);
 }
 function weekAvailability(panel){
  const available=services.filter(s=>s.status!=='archived');const actions=node('div','naitea-family-actions');actions.append(button('Gérer mes accompagnements',()=>d.go('offers')),button('Actualiser',load));panel.append(actions);
  panel.append(text('h2','Mes horaires habituels'),text('p','Définis les jours et horaires proposés aux familles. Ils se répètent chaque semaine, à l’heure de Paris.'));
  if(!available.length)panel.append(text('p','Crée d’abord un accompagnement pour définir ses disponibilités.'));
  else{
   const service=selectField('Accompagnement','service',available.map(s=>[s.id,s.title]),chosen||available[0].id);const sel=service.querySelector('select');sel.addEventListener('change',()=>{chosen=sel.value;ruleEdit=null;allPlanning=false;paint();});panel.append(service);
   const selected=available.find(s=>s.id===sel.value)||available[0];chosen=selected.id;
   panel.append(text('p','Durée : '+selected.duration_minutes+' min · pause entre séances : '+selected.buffer_minutes+' min'));
   const noticeForm=node('form','naitea-service-form');noticeForm.id='naiteaBookingNotice';
   noticeForm.append(text('h3','Délai avant un rendez-vous'),text('p','Ce délai s’applique aux nouvelles réservations des familles pour cet accompagnement. Les rendez-vous déjà pris sont conservés.'));
   const noticeMode=selectField('Autoriser une réservation','notice_mode',[['duration','Après un délai'],['next_day','À partir du lendemain (heure de Paris)']],selected.minimum_notice_mode||'duration');
   const savedMinutes=selected.minimum_notice_minutes||0,noticeUnit=selectField('Unité','notice_unit',[['60','heure(s)'],['1440','jour(s)']],savedMinutes&&savedMinutes%1440===0?1440:60),noticeValue=field('Ne pas prendre rendez-vous dans les…','notice_value','number',savedMinutes/(savedMinutes&&savedMinutes%1440===0?1440:60),{min:0,max:720,step:'any',required:true});
   const noticeFields=node('div','naitea-form-grid');noticeFields.append(noticeValue,noticeUnit);noticeForm.append(noticeMode,noticeFields);
   function toggleNotice(){const hidden=noticeMode.querySelector('select').value==='next_day';noticeFields.hidden=hidden;noticeFields.querySelectorAll('input,select').forEach(e=>e.disabled=hidden);}toggleNotice();noticeMode.addEventListener('change',toggleNotice);
   const saveNotice=text('button','Enregistrer le délai');saveNotice.type='submit';saveNotice.className='btn secondary';const noticeStatus=statusLine();noticeForm.append(saveNotice,noticeStatus);panel.append(noticeForm);
   noticeForm.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();const mode=noticeForm.elements.notice_mode.value,mins=mode==='next_day'?0:Number(noticeForm.elements.notice_value.value)*Number(noticeForm.elements.notice_unit.value);if(!Number.isInteger(mins)||mins<0||mins>43200){noticeStatus.textContent='Choisis un délai entre 0 et 30 jours, à la minute près.';return;}mutate(uid=>client.from('naitea_services').update({minimum_notice_mode:mode,minimum_notice_minutes:mins}).eq('id',selected.id).eq('professional_id',uid).select('id').single(),'Délai de réservation enregistré.',noticeStatus);});
   const toolbar=node('div','naitea-family-actions');
   toolbar.append(button(allPlanning?'Voir cet accompagnement':'Voir tous mes accompagnements',()=>{allPlanning=!allPlanning;paint();}),button(parentPreview?'Masquer l’aperçu familles':'Aperçu côté familles',()=>{if(preparationOnly){root.open('/apercu-familles','_blank','noopener');return;}parentPreview=!parentPreview;paint();}));
   toolbar.append(button('Ajouter des disponibilités',()=>{ruleEdit={weekday:1};paint();document.getElementById('naiteaPlanningForm')?.scrollIntoView({block:'nearest',behavior:'smooth'});},true));panel.append(toolbar);
   const legend=node('div','naitea-planning-legend');
   for(const k of Object.keys(MODES)){const tag=text('span',MODES[k]);tag.className='naitea-planning-tag mode-'+k;legend.append(tag);}panel.append(legend);
   const visible=rules.filter(r=>allPlanning?available.some(s=>s.id===r.service_id):r.service_id===selected.id);
   const week=node('div','naitea-planning-week');
   for(const [i,day] of DAYS.entries()){
    const col=node('section','naitea-planning-day');const title=node('div','naitea-planning-dayhead');title.append(text('h3',day),text('span',String(visible.filter(r=>r.weekday===i+1).length)+' plage(s)'));col.append(title);
    const dayRules=visible.filter(r=>r.weekday===i+1).sort((a,b)=>a.start_minute-b.start_minute||a.end_minute-b.end_minute);
    if(!dayRules.length)col.append(text('p','Repos / non disponible'));
    for(const r of dayRules){const opts=optionsOf(r),card=node('article','naitea-planning-slot '+(opts.length>1?'mode-flexible':'mode-'+opts[0].modality)),serviceRow=services.find(s=>s.id===r.service_id);
     card.append(text('strong',clock(r.start_minute)+' – '+clock(r.end_minute)));
     if(opts.length>1)card.append(text('span',opts.length+' modalités au choix'));
     for(const o of opts){const part=node('div','naitea-planning-option mode-'+o.modality);part.append(text('b',MODES[o.modality]||'Modalité à préciser'));if(o.location_label)part.append(text('p',o.location_label));if(o.location_details)part.append(text('p',o.location_details));card.append(part);}
     if(allPlanning)card.append(text('p',serviceRow?.title||'Accompagnement'));
     if(serviceRow&&r.end_minute-r.start_minute<serviceRow.duration_minutes)card.append(text('p','Plage trop courte pour la durée actuelle.'));
     const conflict=rules.some(o=>o.id!==r.id&&o.service_id!==r.service_id&&available.some(s=>s.id===o.service_id)&&o.weekday===r.weekday&&o.start_minute<r.end_minute&&o.end_minute>r.start_minute&&!optionsOf(o).some(a=>opts.some(b=>optionKey(a)===optionKey(b))));
     if(conflict){const warn=text('p','Autre prestation au même horaire, avec des lieux ou modalités différents.');warn.className='naitea-planning-warning';card.append(warn);}
     const tools=node('div','naitea-planning-tools'),status=statusLine();tools.append(button('Modifier',()=>{chosen=r.service_id;ruleEdit={...r};paint();document.getElementById('naiteaPlanningForm')?.scrollIntoView({block:'nearest',behavior:'smooth'});}),button('Retirer',()=>{if(confirm('Retirer cette disponibilité hebdomadaire ?'))mutate(uid=>client.from('naitea_service_availability').delete().eq('id',r.id).eq('professional_id',uid).select('id').single(),'Disponibilité retirée.',status);}));card.append(tools,status);col.append(card);
    }
    col.append(button('+ Ajouter',()=>{ruleEdit={weekday:i+1};paint();document.getElementById('naiteaPlanningForm')?.scrollIntoView({block:'nearest',behavior:'smooth'});}));
    week.append(col);
   }
   panel.append(week);
   if(parentPreview){
    const preview=node('section','naitea-planning-preview');preview.append(text('h2','Aperçu côté familles'),text('p',selected.title+' · '+selected.duration_minutes+' min · '+money(selected.price_cents)),text('p','Choisir mon lieu ou ma modalité'));
    const groups=groupLocations(rules.filter(r=>r.service_id===selected.id&&r.end_minute-r.start_minute>=selected.duration_minutes));
    if(!groups.length)preview.append(text('p','Aucune disponibilité configurée.'));
    for(const g of groups){const card=node('div','naitea-planning-slot mode-'+g.modality);card.append(text('strong',g.label||MODES[g.modality]),text('p',g.label?MODES[g.modality]:''));if(g.details)card.append(text('p',g.details));for(const r of g.rows)card.append(text('p',DAYS[r.weekday-1]+' · '+clock(r.start_minute)+' – '+clock(r.end_minute)));preview.append(card);}
    preview.append(text('p','La famille choisit une modalité. La réservation tient compte des créneaux occupés et des absences.'));panel.append(preview);
   }
   const form=node('form','naitea-service-form');form.id='naiteaPlanningForm';form.hidden=!ruleEdit;const existing=ruleEdit?.id?ruleEdit:null;
   form.append(text('h2',existing?'Modifier une disponibilité':'Ajouter une disponibilité'));
   form.append(text('h3','Quelles modalités proposes-tu à ces horaires ?'),text('p','Coche une ou plusieurs options. Elles partagent la même plage horaire, elles ne représentent pas plusieurs places.'));
   const modeGrid=node('div','naitea-planning-modes');const previous=existing?optionsOf(existing):[];const allowed=modesOf(selected);
   for(const k of allowed){
    const prior=previous.find(o=>o.modality===k),box=node('section','naitea-planning-mode-choice mode-'+k),label=node('label','naitea-planning-mode-check'),check=node('input');
    check.type='checkbox';check.name='modalities';check.value=k;check.checked=existing?!!prior:allowed.length===1;
    label.append(check,text('strong',MODES[k]));box.append(label);
    const fields=node('div','naitea-planning-mode-fields');
    if(k==='practice'||k==='home')fields.append(field('Nom du lieu (facultatif)','label_'+k,'text',prior?.location_label||'',{maxlength:120,placeholder:k==='practice'?'Ex. Pôle santé Les Tilleuls':'Ex. Métropole lilloise'}));
    let detail;
    if(k==='video'){const saved=prior?.location_details||locationDefault(selected,k),choices=VIDEO_TOOLS.map(v=>[v,v]);if(prior?.location_details&&!VIDEO_TOOLS.includes(prior.location_details))choices.push([prior.location_details,prior.location_details+' (ancien choix)']);detail=selectField('Outil de visioconférence','details_'+k,choices,choices.some(([v])=>v===saved)?saved:'Google Meet');}
    else{detail=field(k==='practice'?'Adresse du cabinet / pôle santé *':k==='home'?'Zone d’intervention *':'Précision (facultative)','details_'+k,'text',prior?.location_details??locationDefault(selected,k),{maxlength:300,placeholder:k==='practice'?'Rue, code postal, ville':k==='home'?'Ex. 15 km autour de Lille':'Appel téléphonique'});detail.querySelector('input').required=k==='practice'||k==='home';}
    fields.append(detail);box.append(fields);
    const sync=()=>{fields.hidden=!check.checked;for(const e of fields.querySelectorAll('input,select'))e.disabled=!check.checked;box.classList.toggle('is-selected',check.checked);};check.addEventListener('change',sync);sync();modeGrid.append(box);
   }
   form.append(modeGrid,text('p','Les lieux sont préremplis depuis ton accompagnement. Tu peux les personnaliser pour cette plage.'));
   const days=node('div','naitea-planning-days');for(const [i,label] of DAYS.entries()){const l=node('label','naitea-planning-daychoice'),c=node('input');c.type='checkbox';c.name='weekday';c.value=String(i+1);c.checked=(ruleEdit?.weekday||1)===i+1;if(existing)c.addEventListener('change',()=>{if(c.checked)days.querySelectorAll('input').forEach(other=>{if(other!==c)other.checked=false;});});l.append(c,text('span',label));days.append(l);}form.append(text('h3',existing?'Jour':'Jour(s) de la semaine'),days);if(!existing){const quick=node('div','naitea-family-actions');for(const [label,values] of [['Lundi au vendredi',[1,2,3,4,5]],['Tous les jours',[1,2,3,4,5,6,7]],['Aucun',[]]])quick.append(button(label,()=>{for(const c of days.querySelectorAll('input'))c.checked=values.includes(Number(c.value));form.dataset.unsaved='true';}));form.append(quick);}
   const grid=node('div','naitea-family-fields');grid.append(field('De','start','time',existing?clock(existing.start_minute):'09:00',{required:true,step:300}),field('À','end','time',existing?clock(existing.end_minute):'17:00',{required:true,step:300}));form.append(grid);
   const add=text('button',existing?'Enregistrer la modification':'Ajouter à mon planning');add.type='submit';add.className='btn';const status=statusLine(),buttons=node('div','naitea-family-actions');buttons.append(add);if(ruleEdit)buttons.append(button('Annuler',()=>{ruleEdit=null;paint();}));form.append(buttons,status);panel.append(form);
   form.addEventListener('submit',e=>{
    e.preventDefault();e.stopImmediatePropagation();const f=new FormData(form),start=minutes(f.get('start')),end=minutes(f.get('end')),weekdays=f.getAll('weekday').map(Number),chosenModes=f.getAll('modalities').map(String);
    if(!weekdays.length||existing&&weekdays.length!==1){status.textContent='Choisis au moins un jour.';return;}
    if(!Number.isInteger(start)||!Number.isInteger(end)||start%5||end%5||end-start<selected.duration_minutes){status.textContent='La plage doit être au moins aussi longue que la séance, avec des horaires par pas de 5 minutes.';return;}
    if(!chosenModes.length||chosenModes.some(k=>!modesOf(selected).includes(k))){status.textContent='Choisis au moins une modalité.';return;}
    const options=chosenModes.map(modality=>({modality,location_label:String(f.get('label_'+modality)||'').trim()||null,location_details:String(f.get('details_'+modality)||'').trim()||null}));
    if(options.some(o=>['practice','home'].includes(o.modality)&&!o.location_details)){status.textContent='Précise le lieu ou la zone pour chaque modalité sélectionnée.';return;}
    if(weekdays.some(day=>rules.some(r=>r.id!==existing?.id&&r.service_id===selected.id&&r.weekday===day&&r.start_minute<end&&r.end_minute>start))){status.textContent='Une plage existe déjà à cet horaire. Modifie-la pour ajouter les autres modalités.';return;}
    const payload={start_minute:start,end_minute:end,options};
    mutate(async uid=>{if(existing)return client.from('naitea_service_availability').update({...payload,weekday:weekdays[0]}).eq('id',existing.id).eq('professional_id',uid).select('id').single();const result=await client.from('naitea_service_availability').insert(weekdays.map(weekday=>({...payload,weekday,professional_id:uid,service_id:selected.id}))).select('id');return result.error||result.data?.length!==weekdays.length?{...result,data:null}:{...result,data:{id:result.data[0].id}};},existing?'Disponibilité modifiée.':'Disponibilité ajoutée au planning.',status);
   });
   panel.append(text('p','Les modalités d’une plage sont des alternatives : un seul rendez-vous peut occuper le créneau.'));
  }
 }
 function absences(panel){
  panel.append(text('h2','Mes indisponibilités'),text('p','Bloque une journée ou une période complète pour toutes tes prestations. Tes horaires hebdomadaires restent enregistrés.'));
  const form=node('form','naitea-service-form naitea-absence-form'),status=statusLine();
  const type=selectField('Type d’indisponibilité','absence_type',[['day','Une journée'],['range','Une période (vacances, congés…)']],'day');form.append(type);
  const dates=node('div','naitea-family-fields'),startField=field('Date','start_date','date',parisDay(),{required:true,min:parisDay(),max:'2100-12-31'}),endField=field('Au (inclus)','end_date','date',parisDay(),{required:true,min:parisDay(),max:'2100-12-31'});
  dates.append(startField,endField);form.append(dates);const add=text('button','Bloquer cette journée');add.type='submit';add.className='btn';form.append(add,status);panel.append(form);
  const sync=()=>{const range=form.elements.absence_type.value==='range',from=form.elements.start_date,to=form.elements.end_date;startField.querySelector('span').textContent=range?'Du':'Date';endField.hidden=!range;to.disabled=!range;to.min=from.value;if(to.value<from.value)to.value=from.value;add.textContent=range?'Bloquer cette période':'Bloquer cette journée';};form.addEventListener('change',sync);sync();
  form.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();const f=new FormData(form),date=String(f.get('start_date')||''),end=f.get('absence_type')==='range'?String(f.get('end_date')||''):date;
   if(!date||!end||date<parisDay()||end<date||end>'2100-12-31'){status.textContent='Vérifie les dates de début et de fin.';return;}
   if(closed.some(r=>r.closed_date<=end&&(r.end_date||r.closed_date)>=date)){status.textContent='Cette période recoupe une indisponibilité existante. Ajuste les dates ou débloque d’abord la période concernée.';return;}
   mutate(uid=>client.from('naitea_service_closed_days').insert({professional_id:uid,closed_date:date,end_date:end}).select('id').single(),date===end?'Journée bloquée.':'Période bloquée.',status);
  });
  const days=closed.filter(r=>(r.end_date||r.closed_date)>=parisDay());if(!days.length)panel.append(text('p','Aucune indisponibilité à venir.'));
  const absences=node('div','naitea-absence-list');for(const r of days){const line=node('div','naitea-absence-row'),info=node('div','naitea-absence-info'),status=statusLine();info.append(text('strong',absenceLabel(r)),text('p',r.closed_date===(r.end_date||r.closed_date)?'Journée indisponible':'Période indisponible'));line.append(info,button('Débloquer',()=>{if(confirm('Retirer cette indisponibilité ?'))mutate(uid=>client.from('naitea_service_closed_days').delete().eq('id',r.id).eq('professional_id',uid).select('id').single(),'Indisponibilité retirée.',status);}),status);absences.append(line);}panel.append(absences);
  panel.append(text('p','Une absence bloque les nouvelles réservations, sans annuler les rendez-vous déjà confirmés.'));
 }
 function paint(){
  if(!current())return;cropEditor?.dispose();cropEditor=null;agendaMount?.dispose?.();agendaMount=null;const app=document.getElementById('app');if(!app)return;const panel=node('section','card naitea-crm naitea-service-panel');panel.id='naiteaPrivateServices';app.replaceChildren(panel);
  if(view==='offers')heading(panel,'Mes accompagnements','seance-individuelle','Crée tes prestations individuelles et prépare leur réservation.');else heading(panel,'Mon agenda','agenda','Ateliers et rendez-vous au même endroit.');
  if(!checked){panel.append(text('p','Vérification de la connexion…'));return;}if(!enabled){panel.append(text('p','Cette fonctionnalité est disponible uniquement dans la bêta privée.'));return;}
  if(notice){const p=text('p',notice);p.setAttribute('role','status');panel.append(p);}if(!loaded){if(!loading){panel.append(button('Actualiser',load));if(!owner){const a=text('a','Me connecter');a.href='/connexion.html';a.className='btn secondary';panel.append(a);}}return;}
  if(view==='offers')offers(panel);else availability(panel);
 }
 function decorate(){
  if(!d.isPage()){leave();return;}document.body.classList.add('naitea-service-workspace');
  const next=d.page();if(!active||view!==next){generation++;loading=busy=false;active=true;view=next;edit=null;ruleEdit=null;detailId=null;if(next==='offers')offerFilter='active';paint();if(enabled&&!loaded)load();}else if(!document.getElementById('naiteaPrivateServices'))paint();
 }
 async function start(){try{const r=await fetch('/api/deployment',{cache:'no-store',credentials:'omit'});if(r.ok){const flags=await r.json();enabled=flags.servicePersistence===true||flags.realBookings===true;preparationOnly=flags.preparationOnly===true;familyBeta=flags.familyBeta===true;liveFamilyCheckout=!preparationOnly&&flags.liveFamilyCheckout===true;familyCheckoutConfigured=liveFamilyCheckout||!preparationOnly&&flags.familyCheckoutTest===true;checkoutConfigured=!liveFamilyCheckout&&!preparationOnly&&flags.workshopCheckoutConfigured===true;}else{enabled=false;checkoutConfigured=false;}}catch{}finally{checked=true;if(d.isPage()){decorate();paint();if(enabled&&!loaded&&!loading)load();}}}
 window.addEventListener('pagehide',leave);window.addEventListener('pageshow',e=>{if(e.persisted){decorate();if(enabled&&!loaded&&!loading)load();}});
 function openAgenda(day){agendaTab='calendar';agendaDay=day;d.go('rendezvous');if(current()&&loaded)paint();}
 function openAvailability(id){if(id)chosen=id;agendaTab='availability';d.go('rendezvous');if(current()&&loaded)paint();}
 async function importReviewed(offers,ids){
  if(!enabled||!Array.isArray(offers)||!offers.length||offers.length>40||offers.length!==ids.length)throw Error('Connecte-toi pour importer des accompagnements dans ton compte.');
  const sdk=d.getClient();if(!sdk)throw Error('Reconnecte-toi avant de valider cet import.');const auth=await sdk.auth.getUser(),uid=auth.data?.user?.id;if(auth.error||!uid||auth.data.user.is_anonymous)throw Error('Reconnecte-toi avant de valider cet import.');
  const modes={'À domicile':'home','En visio':'video','En cabinet':'practice','Par téléphone':'phone'};
  const rows=offers.map((offer,i)=>{const title=offer.title.trim(),duration=offer.durationMinutes??root.NaiteaSiteImportTools.durationMinutes(offer.duration),price=Math.round(offer.price*100),modalities=offer.modalities.map(k=>modes[k]);if(!title||title.length>120||!Number.isInteger(duration)||duration<15||duration>480||duration%5||!modalities.length||modalities.some(m=>!m)||!Number.isSafeInteger(price)||price<0||price>10000000)throw Error('Vérifie les titres (120 caractères maximum), les durées (15 à 480 minutes, par pas de 5) et les modalités.');return{id:ids[i],professional_id:uid,title,description:offer.description||'',duration_minutes:duration,price_cents:price,buffer_minutes:0,modality:modalities[0],modalities,modality_details:{},location:null,audience:'',extra:offer.source?'Source : '+offer.source:'',booking_city:'',booking_instructions:'',status:'draft',payment_mode:price?'onsite':'free',deposit_cents:null};});
  const existing=await sdk.from('naitea_services').select('id,professional_id,title,duration_minutes,price_cents',{count:'exact'}).eq('professional_id',uid).in('title',rows.map(r=>r.title)).limit(500);if(existing.error||!Array.isArray(existing.data)||existing.count>existing.data.length||existing.data.some(r=>r.professional_id!==uid))throw Error('La vérification du catalogue n’a pas abouti. Réessaie avant de créer des fiches.');
  if(existing.data.some(r=>!ids.includes(r.id)))throw Error('Un accompagnement de ce nom existe déjà. Retire-le de l’import pour éviter un doublon.');
  const missing=rows.filter(r=>!existing.data.some(e=>e.id===r.id));if(missing.length){const write=await sdk.from('naitea_services').insert(missing).select('id,professional_id');if(write.error)throw Error('L’enregistrement n’est pas confirmé. Réessaie : les mêmes identifiants seront vérifiés avant tout ajout.');}
  const verify=await sdk.from('naitea_services').select('id,professional_id,title,duration_minutes,price_cents').eq('professional_id',uid).in('id',ids).limit(40);const user=await sdk.auth.getUser();if(user.error||user.data?.user?.id!==uid)throw Error('Le compte a changé pendant l’import. Reconnecte-toi pour vérifier les fiches.');
  if(verify.error||!Array.isArray(verify.data)||verify.data.length!==rows.length||verify.data.some(r=>r.professional_id!==uid||!rows.some(x=>x.id===r.id&&x.title===r.title&&x.duration_minutes===r.duration_minutes&&x.price_cents===r.price_cents)))throw Error('Toutes les fiches n’ont pas pu être vérifiées. Réessaie pour contrôler cet import sans doublonner les fiches.');
  return{created:missing.length,total:rows.length};
 }
 return {start,decorate,openAgenda,openAvailability,importReviewed};
}
const api={create,minutes,clock,priceCents,locationDefault,groupLocations,optionsOf,visibleServices,absenceLabel};if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaProServices=api;
})(globalThis);
