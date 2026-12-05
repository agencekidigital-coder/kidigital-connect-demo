/* Private beta purchase documents. No local persistence. Email delivery uses the private outbox. */
(function(root){
'use strict';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const money=v=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(v/100);
const ERRORS={BILLING_INVALID:'Vérifie les champs, le SIREN et le SIRET renseignés.',INVOICE_INVALID:'Renseigne l’adresse de facturation ou l’opposition de l’acheteur.',BILLING_INCOMPLETE:'Complète tes informations légales avant de préparer un document.',BILLING_PROFILE_CHANGED:'Tes informations ont changé dans un autre onglet. Actualise avant de réessayer.',INVOICE_SOURCE_UNAVAILABLE:'Ce règlement n’est plus disponible.',INVOICE_SOURCE_UNVERIFIED:'Le paiement doit être vérifié avant de préparer son document.',INVOICE_REQUEST_CHANGED:'Cette tentative ne correspond plus aux informations d’origine.',INVOICE_RATE_LIMIT:'La limite de 100 documents de test par 24 heures est atteinte.'};
function create(deps){
 const doc=deps.document||root.document,browser=deps.browser||root,fetchImpl=deps.fetchImpl||((...a)=>browser.fetch(...a));
 let owner=null,version=0,panel=null,profile=null,documents=null,dialog=null,loading=false,notice='',focusAfterLoad=false,reloadPending=false;const controllers=new Set(),urls=new Set();
 const automation=root.NaiteaInvoiceAutomation?.create({...deps,getProfile:()=>profile,openProfile:()=>legalSettings()});
 const node=(tag,value,cls)=>{const e=doc.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e;};
 const button=(value,fn,primary=false)=>{const b=node('button',value,primary?'btn':'btn secondary');b.type='button';b.addEventListener('click',fn);return b;};
 const current=v=>v===version&&UUID.test(owner||'')&&deps.isCurrent(owner);
 function reset(){automation?.reset();version++;for(const c of controllers)c.abort();controllers.clear();for(const u of urls)browser.URL.revokeObjectURL(u);urls.clear();dialog?.remove();dialog=null;panel=null;owner=null;profile=documents=null;loading=reloadPending=false;notice='';}
 async function request(path,{body,pdf=false}={}){
  const v=version,uid=owner;if(!current(v))throw Error('Stale');
  const s=await deps.getClient().auth.getSession();if(!current(v)||s.error||s.data?.session?.user?.id!==uid||!s.data.session.access_token)throw Error('Stale');
  const controller=new AbortController();controllers.add(controller);
  try{
   const r=await fetchImpl(path,{method:body?'POST':'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(22000)]),headers:{Authorization:'Bearer '+s.data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(!current(v))throw Error('Stale');
   if(pdf&&r.ok){if(!(r.headers.get('content-type')||'').startsWith('application/pdf'))throw Error('Invalid PDF');const blob=await r.blob();if(!current(v)||blob.size>4*1024*1024)throw Error('Invalid PDF');return blob;}
   const result=await r.json();if(!current(v))throw Error('Stale');
   if(!r.ok){const e=Error(ERRORS[result.error]||'Les documents n’ont pas pu être vérifiés. Actualise pour réessayer.');e.known=[400,404,409,429].includes(r.status)&&Object.hasOwn(ERRORS,result.error);e.code=result.error;throw e;}
   if(result.mode!=='test')throw Error('Invalid mode');return result;
  }finally{controllers.delete(controller);}
 }
 function validList(value){return value?.ownerId===owner&&Array.isArray(value.documents)&&value.documents.length<=100&&typeof value.hasMore==='boolean'&&value.documents.every(d=>UUID.test(d.id||'')&&/^TEST-\d{4}-\d{6}$/.test(d.number||'')&&['invoice','deposit','complement','credit'].includes(d.type)&&typeof d.title==='string'&&typeof d.familyName==='string'&&Number.isSafeInteger(d.amountCents)&&d.amountCents>0&&Number.isFinite(Date.parse(d.createdAt)));}
 async function load(){
  if(loading||!panel?.isConnected)return;const v=version;loading=true;profile=documents=null;paint();
  try{const [p,d]=await Promise.all([request('/api/billing-profile'),request('/api/test-invoices')]);if(!current(v))return;if(p.ownerId!==owner||!p.details||p.version!==null&&!UUID.test(p.version||'')||!Array.isArray(p.missing)||!validList(d))throw Error('Invalid response');profile=p;documents=d;}
  catch{if(current(v))notice='Les informations de facturation n’ont pas pu être chargées. Actualise pour réessayer.';}
  finally{if(current(v)){loading=false;paint();if(reloadPending){reloadPending=false;load();}else if(focusAfterLoad){focusAfterLoad=false;panel?.scrollIntoView({block:'start',behavior:'smooth'});panel?.querySelector('h2')?.focus({preventScroll:true});}}}
 }
 async function download(d,status){
  const v=version;try{if(status)status.textContent='Préparation du PDF…';const blob=await request('/api/test-invoices/'+d.id+'/pdf',{pdf:true});if(!current(v))return;const url=browser.URL.createObjectURL(blob);urls.add(url);const a=node('a');a.href=url;a.download=d.number+'.pdf';doc.body.append(a);a.click();a.remove();browser.setTimeout(()=>{browser.URL.revokeObjectURL(url);urls.delete(url);},1000);if(status)status.textContent='PDF de test téléchargé.';}
  catch{if(current(v)&&status?.isConnected)status.textContent='Le PDF n’a pas pu être téléchargé. Réessaie.';}
 }
 function closeDialog(refresh=false){if(root.NaiteaWorkspacePanels)root.NaiteaWorkspacePanels.remove(dialog);else dialog?.remove();dialog=null;if(refresh)load();}
 function present(box){if(!root.NaiteaWorkspacePanels?.open(box))box.showModal();}
 function modal(title){
  closeDialog();const box=node('dialog',undefined,'naitea-manual-dialog naitea-invoice-dialog');box.setAttribute('aria-labelledby','naiteaInvoiceDialogTitle');const h=node('h2',title);h.id='naiteaInvoiceDialogTitle';box.append(h);doc.body.append(box);dialog=box;return box;
 }
 function field(form,label,name,value,{type='text',max=200,required=false,options=null}={}){
  const wrap=node('label',undefined,'field'),input=node(options?'select':type==='textarea'?'textarea':'input');input.name=name;input.id='naiteaBilling-'+name;input.setAttribute('aria-label',label);wrap.htmlFor=input.id;wrap.append(node('span',label));
  if(options){for(const [key,label]of Object.entries(options)){const o=node('option',label);o.value=key;input.append(o);}input.value=String(value);}
  else{if(type==='textarea')input.rows=3;else input.type=type;input.value=value;input.maxLength=max;}
  input.required=required;wrap.append(input);form.append(wrap);return input;
 }
 function legalSettings(){
  if(!profile||!deps.isWritable())return;const v=version,p=profile,s=p.details,box=modal('Mes informations de facturation'),form=node('form');form.id='naiteaBillingProfileForm';
  box.append(node('p','Ces coordonnées restent dans ton espace privé et sur tes documents. Elles ne modifient pas ta fiche publique.','fine'));
  const grid=node('div',undefined,'naitea-invoice-fields');form.append(grid);
  field(grid,'Nom et prénom ou dénomination sociale','name',s.name,{max:150});field(grid,'Nom commercial (facultatif)','tradeName',s.tradeName,{max:150});
  const entity=field(grid,'Statut juridique','entity',s.entity,{options:{unset:'À préciser',ei:'Entreprise individuelle / micro-entreprise',company:'Société',association:'Association'}});
  const company=node('div',undefined,'naitea-invoice-fields');company.classList.add('naitea-invoice-wide');grid.append(company);field(company,'Forme juridique','legalForm',s.legalForm,{max:50});field(company,'Capital social (€)','capital',s.capital,{max:40});
  field(grid,'Adresse professionnelle','street',s.street);field(grid,'Code postal','postalCode',s.postalCode,{max:5});field(grid,'Ville','city',s.city,{max:150});field(grid,'Email professionnel','email',s.email,{type:'email',max:180});field(grid,'Téléphone professionnel (facultatif)','phone',s.phone,{type:'tel',max:30});
  field(grid,'SIREN (9 chiffres)','siren',s.siren,{max:9}).inputMode='numeric';field(grid,'SIRET (facultatif, 14 chiffres)','siret',s.siret,{max:14}).inputMode='numeric';field(grid,'Immatriculation, si applicable','register',s.register,{max:150});
  const regime=field(grid,'Régime de TVA','taxRegime',s.taxRegime,{options:{unset:'À préciser',franchise:'Franchise en base de TVA',taxed:'TVA facturée',exempt:'Exonération spécifique'}});
  const taxed=node('div',undefined,'naitea-invoice-fields');taxed.classList.add('naitea-invoice-wide');grid.append(taxed);field(taxed,'Numéro de TVA français','vatId',s.vatId,{max:13});field(taxed,'Taux de TVA pour ce modèle','vatRate',s.vatRate,{options:{2000:'20 %',1000:'10 %',550:'5,5 %',210:'2,1 %',0:'0 %'}});
  const debit=node('label',undefined,'naitea-invoice-check'),cb=node('input');cb.type='checkbox';cb.name='vatOnDebits';cb.checked=s.vatOnDebits;debit.append(cb,node('span','Option pour le paiement de la TVA d’après les débits'));taxed.append(debit);
  const references=root.NaiteaTaxReferences||[],lawField=node('div',undefined,'naitea-invoice-wide');grid.append(lawField);
  const law=field(lawField,'Choisir une référence légale','taxReferenceChoice','',{options:{'':'Choisir une référence',...Object.fromEntries(references.map(x=>[x.id,x.label])),other:'Autre référence à renseigner'}});
  const exemption=field(lawField,'Référence légale de l’exonération','exemption',s.exemption,{max:300,type:'textarea'}),lawInfo=node('p',undefined,'fine'),sourceLink=node('a','Consulter le texte officiel');sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';lawField.append(lawInfo,sourceLink);
  law.value=s.taxRegime==='franchise'?'franchise':references.find(x=>x.mention===s.exemption)?.id||(s.exemption?'other':'');
  field(grid,'Conditions d’escompte','discount',s.discount);field(grid,'Mentions complémentaires (facultatives)','extra',s.extra,{max:600});
  const update=()=>{company.hidden=entity.value!=='company';taxed.hidden=regime.value!=='taxed';lawField.hidden=!['franchise','exempt'].includes(regime.value);const chosen=references.find(x=>x.id===law.value);exemption.readOnly=!!chosen;lawInfo.textContent=chosen?.note||'Renseigne le fondement applicable à ton activité.';sourceLink.hidden=!chosen;if(chosen)sourceLink.href=chosen.url;};
  law.addEventListener('change',()=>{const chosen=references.find(x=>x.id===law.value);if(chosen){regime.value=chosen.regime;exemption.value=chosen.mention;}else{regime.value='exempt';exemption.value='';}update();});
  entity.addEventListener('change',update);regime.addEventListener('change',()=>{if(regime.value==='franchise'){law.value='franchise';exemption.value=references.find(x=>x.id==='franchise')?.mention||s.exemption;}else if(regime.value==='exempt'&&law.value==='franchise'){law.value='';exemption.value='';}update();});if(s.taxRegime==='franchise')exemption.value=references.find(x=>x.id==='franchise')?.mention||s.exemption;update();
  const state=node('p',p.missing.length?'À compléter pour préparer un document : '+p.missing.join(', ')+'.':'Informations prêtes pour les documents de test.');state.setAttribute('role','status');form.append(state);
  const actions=node('div',undefined,'naitea-manual-actions'),back=button('Fermer',()=>closeDialog()),save=node('button','Enregistrer mes informations','btn');save.type='submit';actions.append(back,save);form.append(actions);box.append(form);
  let payload=null,busy=false;box.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeDialog();});
  form.addEventListener('submit',async e=>{
   e.preventDefault();e.stopImmediatePropagation();if(busy||!current(v))return;
   if(!payload){if(!form.reportValidity())return;const details={...s};for(const input of form.elements)if(input.name&&Object.hasOwn(details,input.name))details[input.name]=input.type==='checkbox'?input.checked:input.name==='vatRate'?Number(input.value):input.value.trim();payload={details,expected_version:p.version};}
   busy=true;for(const input of form.elements)input.disabled=true;state.textContent='Enregistrement…';
   try{const result=await request('/api/billing-profile',{body:payload});if(!current(v))return;if(!['SAVED','ALREADY_SAVED'].includes(result.code)||!UUID.test(result.version||''))throw Error('Invalid');closeDialog();notice='Informations de facturation enregistrées.';await load();}
   catch(error){if(!current(v)||dialog!==box)return;if(error.known){payload=null;state.textContent=error.message;if(error.code==='BILLING_PROFILE_CHANGED'){closeDialog();notice=error.message;await load();return;}for(const input of form.elements)input.disabled=false;}else{state.textContent='Réponse non confirmée. Vérifie ce même enregistrement avant de modifier les champs.';save.textContent='Vérifier cet enregistrement';}}
   finally{busy=false;save.disabled=back.disabled=false;}
  });present(box);form.querySelector('input')?.focus();
 }
 async function preview(d){
  const v=version,box=modal(d.label),state=node('p','Chargement du document…');state.setAttribute('role','status');box.append(state);box.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});present(box);
  try{const result=await request('/api/test-invoices/'+d.id);if(!current(v)||dialog!==box)return;const item=result.document;if(result.ownerId!==owner||item?.id!==d.id||!item.snapshot?.buyer||!item.snapshot?.seller)throw Error('Invalid');
   state.textContent='Document de test sans valeur fiscale. Cet aperçu ne déclenche aucun envoi. Consulte le suivi des emails dans Facturation.';box.append(node('strong',d.number),node('p',d.familyName+' · '+money(d.amountCents)),node('h3','Aperçu de l’email'),node('p','À : '+item.snapshot.buyer.email),node('p','Objet : '+d.label+' '+d.number));
   box.append(node('pre','Bonjour '+d.familyName+',\n\nVoici votre '+(d.type==='credit'?'avoir':'facture')+' de test '+d.number+' pour « '+d.title+' ».\nMontant : '+money(d.amountCents)+'.\n\nLe PDF est joint à cet aperçu. Ce document est réservé aux tests, sans valeur comptable ni fiscale. Aucun débit ni remboursement réel.\n\n'+item.snapshot.seller.name,'naitea-invoice-email'));
   const actions=node('div',undefined,'naitea-manual-actions');actions.append(button('Fermer',()=>closeDialog()),button('Télécharger le PDF de test',()=>download(d,state),true));box.append(actions);
  }catch{if(current(v)&&dialog===box){state.textContent='Ce document n’a pas pu être chargé.';box.append(button('Fermer',()=>closeDialog()));}}
 }
 async function prepare(row,manual=false){
  if(!deps.isWritable())return;
  if(!profile||!documents){notice='Charge les informations de facturation avant de préparer un document.';paint();return;}
  const kind=manual?'manual':row.kind,id=manual?row.id:row.bookingId;
  const existing=documents.documents.find(d=>d.sourceKind===kind&&d.sourceId===id&&d.type!=='credit');if(existing)return preview(existing);
  if(!profile.version||profile.missing.length){legalSettings();return;}
  const v=version,box=modal('Préparer une facture de test'),form=node('form');form.id='naiteaTestInvoiceForm';
  const addressStatus=node('p','Recherche des coordonnées de facturation…'),lookupClose=button('Fermer',()=>closeDialog());addressStatus.setAttribute('role','status');box.append(addressStatus,lookupClose);box.addEventListener('cancel',()=>{if(!box.querySelector('form')){box.remove();if(dialog===box)dialog=null;}});present(box);
  let remembered;
  try{remembered=await request('/api/billing-address?'+new URLSearchParams({source_kind:kind,source_id:id}));if(!current(v)||dialog!==box)return;if(remembered.ownerId!==owner||remembered.details!==null&&typeof remembered.details!=='object')throw Error('Invalid');}
  catch{if(current(v)&&dialog===box)addressStatus.textContent='Les coordonnées de facturation n’ont pas pu être vérifiées. Réessaie avant de préparer la facture.';return;}
  lookupClose.remove();
  addressStatus.textContent=remembered.source==='reservation'?'Adresse renseignée lors de la réservation.':remembered.source==='invoice'?'Adresse reprise de la dernière facture.':remembered.source==='family'?'Adresse reprise de la fiche famille.':'Cette adresse sera réutilisée pour les prochains documents de la famille.';
  box.append(node('p',row.title),node('p',(row.familyName||'Famille')+' · '+money(row.amountCents)),node('p','Le montant et le destinataire proviennent du règlement enregistré. Le document sera conservé avec les coordonnées légales actuelles.','fine'));
  const saved=remembered.details||{street:'',postalCode:'',city:'',addressOpposed:false};
  const grid=node('div',undefined,'naitea-invoice-fields');form.append(grid);const street=field(grid,'Adresse de facturation de l’acheteur','street',saved.street),postal=field(grid,'Code postal','postalCode',saved.postalCode,{max:5}),city=field(grid,'Ville','city',saved.city);
  const opposed=node('input');opposed.type='checkbox';opposed.name='addressOpposed';opposed.id='naiteaInvoiceBuyerOpposed';opposed.checked=saved.addressOpposed===true;const label=node('label',undefined,'naitea-invoice-check');label.append(opposed,node('span','L’acheteur particulier s’oppose à communiquer son adresse de facturation.'));form.append(label);
  const update=()=>{for(const input of [street,postal,city]){input.disabled=opposed.checked;input.required=!opposed.checked;}};opposed.addEventListener('change',update);update();postal.inputMode='numeric';postal.pattern='[0-9]{5}';
  const status=node('p','Document de test, sans valeur fiscale. Aucun email n’est envoyé.');status.setAttribute('role','status');form.append(status);const actions=node('div',undefined,'naitea-manual-actions'),back=button('Fermer',()=>{closeDialog(true);}),save=node('button','Créer le document de test','btn');save.type='submit';actions.append(back,save);form.append(actions);box.append(form);
  let payload=null,busy=false;box.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeDialog(true);});
  form.addEventListener('submit',async e=>{
   e.preventDefault();e.stopImmediatePropagation();if(busy||!current(v))return;
   if(!payload){if(!form.reportValidity())return;payload={source_kind:kind,source_id:id,expected_version:profile.version,request_id:browser.crypto.randomUUID(),buyer_address:{street:opposed.checked?'':street.value.trim(),postalCode:opposed.checked?'':postal.value.trim(),city:opposed.checked?'':city.value.trim(),country:'France',addressOpposed:opposed.checked}};}
   busy=true;status.textContent='Création du document…';for(const input of form.elements)input.disabled=true;
   try{const result=await request('/api/test-invoices',{body:payload});if(!current(v))return;if(!['CREATED','ALREADY_CREATED'].includes(result.code)||!UUID.test(result.id||''))throw Error('Invalid');closeDialog();notice=result.code==='ALREADY_CREATED'?'Ce règlement possède déjà son document. Aucun doublon créé.':'Document de test créé.';focusAfterLoad=true;await load();}
   catch(error){if(!current(v)||dialog!==box)return;if(error.known){payload=null;status.textContent=error.message;if(['BILLING_PROFILE_CHANGED','BILLING_INCOMPLETE','INVOICE_SOURCE_UNAVAILABLE','INVOICE_SOURCE_UNVERIFIED','INVOICE_REQUEST_CHANGED'].includes(error.code)){closeDialog();notice=error.message;await load();return;}for(const input of form.elements)input.disabled=false;update();}else{status.textContent='Réponse non confirmée. Vérifie la même création pour éviter un doublon.';save.textContent='Vérifier cette création';}}
   finally{busy=false;save.disabled=back.disabled=false;}
  });street.focus();
 }
 function paint(){
  if(!panel?.isConnected)return;panel.replaceChildren();const heading=node('h2','Factures de test');heading.tabIndex=-1;panel.append(heading,node('p','Ateliers et rendez-vous. Documents réservés aux tests, sans valeur fiscale.','fine'));
  const status=node('p',loading?'Chargement des informations de facturation…':notice);status.setAttribute('role','status');panel.append(status);if(loading)return;
  const controls=node('div',undefined,'naitea-manual-actions');if(profile&&deps.isWritable())controls.append(button('Mes informations de facturation',legalSettings));controls.append(button('Actualiser les documents',()=>load()));panel.append(controls);
  if(!deps.isWritable())panel.append(node('p','La création de documents est temporairement désactivée. Les documents existants restent consultables.','fine'));
  if(profile?.missing.length)panel.append(node('p','À compléter : '+profile.missing.join(', ')+'. Les paiements restent visibles dans leur onglet.','fine'));
  if(automation&&profile){const target=node('section',undefined,'naitea-invoice-automation');panel.append(target);automation.mount(target);}
  if(!documents)return;if(!documents.documents.length)panel.append(node('p','Aucun document créé. Prépare le document d’un règlement depuis « Paiements Stripe » ou « Règlements déclarés ».'));
  for(const d of documents.documents){const item=node('article',undefined,'naitea-invoice-row');item.dataset.invoiceId=d.id;item.append(node('strong',d.number+' · '+d.label),node('p',d.title+' · '+d.familyName),node('p',new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeZone:'Europe/Paris'}).format(new Date(d.createdAt))+' · '+(d.type==='credit'?'-':'')+money(d.amountCents)));
   if(d.type==='credit')item.append(node('p','Correction de saisie. Aucun remboursement effectué.','fine'));
   const actions=node('div',undefined,'naitea-manual-actions');actions.append(button('Voir le document et l’email',()=>preview(d)),button('Télécharger le PDF',()=>download(d,status)));item.append(actions);panel.append(item);
  }
  if(documents.hasMore)panel.append(node('p','Les 100 documents les plus récents sont affichés.','fine'));panel.append(node('p','Les bons cadeaux payés côté serveur seront raccordés dans une prochaine étape.','fine'));
 }
 function mount(target){const uid=deps.getOwner();if(!UUID.test(uid||'')||!deps.isCurrent(uid))return;if(owner!==uid)reset();owner=uid;panel=target;if(!loading)load();else{reloadPending=true;paint();}}
 return {mount,prepare,reset,isOpen:()=>!!dialog};
}
const api={create};if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaProInvoices=api;
})(globalThis);
