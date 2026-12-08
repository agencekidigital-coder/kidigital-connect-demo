/* Authenticated profile editor: owner-scoped drafts, revision checks and a live preview. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaProfileWorkspace=api;})(globalThis,function(root){
 'use strict';
 const fields={business_name:['Nom professionnel','text',160],public_email:['Email professionnel public','email',254],public_phone:['Téléphone professionnel public','tel',40],public_website:['Site internet (https://)','url',500],public_google_url:['Lien vers les avis Google (https://)','url',500],google_rating:['Note moyenne sur 5','number',5],google_review_count:['Nombre total d’avis','number',8]};
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const pick=p=>({...Object.fromEntries([...Object.keys(fields),'public_details_enabled','google_reviews_visible'].map(k=>[k,p[k]??null])),profile_details:{...Object.fromEntries(Object.keys(root.NaiteaProfessionalPage?.fields||{}).map(k=>[k,''])),...Object.fromEntries((root.NaiteaProfessionalPage?.lists||[]).map(k=>[k,[]])),...p.profile_details}});
 function merge(base,local,remote){
  const result={...remote,profile_details:{...remote.profile_details}},conflicts=[];
  const keys=[...new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])].filter(k=>k!=='profile_details');
  function choose(key,b,l,r,put){if(equal(l,b))return;if(!equal(r,b)&&!equal(l,r))conflicts.push({key,local:l,remote:r});put(l);}
  for(const key of keys)choose(key,base[key],local[key],remote[key],v=>result[key]=v);
  for(const key of new Set([...Object.keys(base.profile_details||{}),...Object.keys(local.profile_details||{}),...Object.keys(remote.profile_details||{})]))choose('detail_'+key,base.profile_details?.[key],local.profile_details?.[key],remote.profile_details?.[key],v=>{if(v===undefined)delete result.profile_details[key];else result.profile_details[key]=v;});
  return {profile:result,conflicts};
 }
 function create(d={}){
  let activeTab='profil',tabButtons,brandPanel,importPanel,workspaceGrid;let client,uid='',generation=0,token='',panel,form,status,previewStatus,frame,link,conflictBox,base,model,loaded=false,saving=false,dirty=false,blocked=false,sequence=0,timer,previewTimer,subscription;
  let tabId;try{tabId=sessionStorage.getItem('naitea:profile-tab');if(!tabId){tabId=crypto.randomUUID();sessionStorage.setItem('naitea:profile-tab',tabId);}}catch{tabId=Math.random().toString(36).slice(2);}
  const urls=new Set(),offerURLs=new Set();let photoURL='',photoSequence=0,previewSequence=0,previewDirty=true,frameObserver;
  const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e;};
  const button=(label,fn)=>{const b=node('button',label,'btn secondary');b.type='button';b.addEventListener('click',fn);return b;};
  const key=()=> 'naitea:profile-draft:v1:'+uid+':'+tabId;
  const safe=(g,owner)=>g===generation&&owner===uid;
  const say=value=>{if(status)status.textContent=value;};
  function reset(){activeTab='profil';generation++;clearTimeout(timer);clearTimeout(previewTimer);frameObserver?.disconnect();frameObserver=null;previewSequence++;photoSequence++;urls.forEach(URL.revokeObjectURL);urls.clear();offerURLs.clear();photoURL='';previewDirty=true;token='';panel?.remove();uid='';panel=form=status=frame=base=model=null;loaded=saving=dirty=blocked=false;}
  function values(){return Object.fromEntries([...form.elements].filter(e=>e.name&&e.type!=='file'&&e.type!=='submit').map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]));}
  function fill(raw){for(const [name,value]of Object.entries(raw)){const e=form.elements.namedItem(name);if(!e)continue;if(e.type==='checkbox')e.checked=value===true;else e.value=value??'';}}
  function showProfile(p){const v={};for(const k of Object.keys(fields))v[k]=p[k]??'';v.public_details_enabled=p.public_details_enabled;v.google_reviews_visible=p.google_reviews_visible;for(const k of [...Object.keys(root.NaiteaProfessionalPage.fields),...root.NaiteaProfessionalPage.lists])v['detail_'+k]=Array.isArray(p.profile_details?.[k])?p.profile_details[k].join(', '):p.profile_details?.[k]||'';fill(v);}
  function draft(){if(!uid||!base||!form)return;try{localStorage.setItem(key(),JSON.stringify({revision:base.profile_revision,base:pick(base),values:values(),at:Date.now()}));return true;}catch{say('Le brouillon local est indisponible. Garde cette page ouverte jusqu’à la confirmation d’enregistrement.');return false;}}
  function removeDraft(){try{localStorage.removeItem(key());}catch{}}
  function read(){
   if(!form.checkValidity())throw Error('Complète les champs signalés pour enregistrer. Ta saisie reste conservée dans ce navigateur.');
   const v=values(),p={};for(const k of Object.keys(fields))p[k]=String(v[k]||'').trim()||null;
   if(p.public_phone&&!/^[+0-9 ().-]+$/.test(p.public_phone))throw Error('Vérifie le téléphone professionnel.');
   for(const k of ['public_website','public_google_url'])if(p[k]&&!root.NaiteaProfessionalPage.safeURL(p[k]))throw Error('Utilise une adresse https:// complète.');
   p.google_rating=p.google_rating===null?null:Number(p.google_rating);p.google_review_count=p.google_review_count===null?null:Number(p.google_review_count);
   if((p.google_rating===null)!==(p.google_review_count===null))throw Error('Renseigne la note et le nombre d’avis ensemble, ou laisse les deux champs vides.');
   p.google_reviews_visible=v.google_reviews_visible===true;p.public_details_enabled=v.public_details_enabled===true;
   if(p.google_reviews_visible&&(p.google_rating===null||!/^https:\/\/(share\.google|maps\.app\.goo\.gl|g\.page|([a-z0-9-]+\.)*google\.(com|fr)|goo\.gl)(\/|$)/.test(p.public_google_url||'')))throw Error('Pour afficher les avis, renseigne une note, leur nombre et un lien Google valide.');
   p.profile_details=root.NaiteaProfileEditor.read(form,base.profile_details||{});if(new TextEncoder().encode(JSON.stringify(p.profile_details)).byteLength>24000)throw Error('Ta fiche est trop volumineuse. Raccourcis certains textes avant d’enregistrer.');return p;
  }
  async function session(g,owner){const r=await client.auth.getSession();if(!safe(g,owner)||r.error||r.data?.session?.user?.id!==owner||!r.data.session.access_token)throw Error('Reconnecte-toi pour enregistrer ta fiche.');token=r.data.session.access_token;return token;}
  async function api(method,body,g=generation,owner=uid){
   const bearer=await session(g,owner),r=await fetch('/api/professional-profile',{method,credentials:'same-origin',cache:'no-store',keepalive:method==='PATCH',headers:{Authorization:'Bearer '+bearer,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   const result=await r.json();if(!safe(g,owner))return null;if(r.status===409){const e=Error('PROFILE_CONFLICT');e.conflict=true;throw e;}if(!r.ok||result.ownerId!==owner||!result.profile?.profile_revision){const e=Error(r.status===400?'Vérifie les champs de ta fiche avant de réessayer.':'Enregistrement non confirmé. Ta saisie est conservée ; la prochaine tentative sera automatique.');e.retry=r.status>=500;throw e;}return result.profile;
  }
  function updateLink(){const path=base?.public_profile_path||base?.workshop_catalog_slug&&'/professionnelle/'+base.workshop_catalog_slug;link.hidden=!path;if(path&&/^\/professionnelle\/[a-z0-9-]+(?:\/[a-z0-9-]+\/[a-z0-9-]+)?$/.test(path)){link.href=path;link.textContent=location.origin+path;}else link.hidden=true;}
  function preview(){
   if(!frame||!base)return;let p;try{p=read();}catch{const v=values();p={...base,...Object.fromEntries(Object.keys(fields).map(k=>[k,v[k]])),profile_details:{...base.profile_details}};for(const k of Object.keys(root.NaiteaProfessionalPage.fields))p.profile_details[k]=String(v['detail_'+k]||'');for(const k of root.NaiteaProfessionalPage.lists)p.profile_details[k]=String(v['detail_'+k]||'').split(',').map(s=>s.trim()).filter(Boolean);}
   const view={...(model||{services:[],workshops:[]}),profile:p,portrait_url:form.elements.remove_portrait.checked?'':photoURL};
   // Render the public projection, so private drafts never masquerade as published offers.
   frameObserver?.disconnect();frameObserver=null;const target=frame;
   target.onload=()=>{try{
    if(target!==frame||!target.isConnected)return;
    const doc=target.contentDocument;doc.addEventListener('click',event=>{const href=event.target.closest('a')?.getAttribute('href');if(/^\/bon-cadeau\.html(?:\?parcours=utiliser)?#modele=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(href||'')){event.preventDefault();root.location.assign(href);}});doc.documentElement.style.minHeight=doc.body.style.minHeight='0';
    const size=()=>{if(target!==frame||!target.isConnected)return;const main=doc.querySelector('main'),css=target.contentWindow.getComputedStyle(main);target.style.height=Math.ceil(main.getBoundingClientRect().height+parseFloat(css.marginTop||0)+parseFloat(css.marginBottom||0)+32)+'px';};
    frameObserver=new ResizeObserver(size);frameObserver.observe(doc.body);size();doc.fonts.ready.then(size);
   }catch{}};
   frame.srcdoc='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;self&#39;; font-src &#39;self&#39;; img-src &#39;self&#39; blob:; base-uri &#39;none&#39;; form-action &#39;none&#39;"><link rel="stylesheet" href="/assets/professional-page.css"><link rel="stylesheet" href="/assets/offer-description.css"></head><body><main class="family-main">'+root.NaiteaProfessionalPage.render(view,{livePreview:true})+'</main></body></html>';
  }
  function changed(){dirty=true;sequence++;const local=draft();say(local===false?'Le brouillon local est indisponible. Garde cette page ouverte jusqu’à la confirmation d’enregistrement.':'Modifications en cours…');clearTimeout(timer);timer=setTimeout(save,650);clearTimeout(previewTimer);previewTimer=setTimeout(preview,180);}
  async function conflict(g,owner){
   const remote=await api('GET',null,g,owner);if(!remote||!safe(g,owner))return;
   const merged=merge(pick(base),read(),pick(remote));base=remote;
   if(!merged.conflicts.length){showProfile(merged.profile);dirty=true;draft();preview();say('Les modifications des autres champs ont été récupérées. Enregistrement de ta saisie…');return;}
   blocked=true;form.querySelectorAll('input,textarea,button').forEach(e=>e.disabled=true);conflictBox.replaceChildren(node('h3','Une autre page a modifié les mêmes champs'),node('p','Choisis la valeur à garder. Ta saisie est conservée pendant cette vérification.'));conflictBox.hidden=false;
   let pending=merged.conflicts.length;
   for(const item of merged.conflicts){const box=node('section',undefined,'naitea-profile-conflict');const e=form.elements.namedItem(item.key),label=e?.labels?.[0]?.textContent||item.key;box.append(node('h4',label),node('p','Ta saisie : '+(Array.isArray(item.local)?item.local.join(', '):item.local??'Vide')),node('p','Valeur enregistrée : '+(Array.isArray(item.remote)?item.remote.join(', '):item.remote??'Vide')));
    function choose(value){if(item.key.startsWith('detail_'))merged.profile.profile_details[item.key.slice(7)]=value;else merged.profile[item.key]=value;box.remove();if(--pending===0){showProfile(merged.profile);form.querySelectorAll('input,textarea,button').forEach(e=>e.disabled=false);blocked=false;dirty=true;conflictBox.hidden=true;draft();preview();save();}}
    box.append(button('Garder ma saisie',()=>choose(item.local)),button('Garder la valeur enregistrée',()=>choose(item.remote)));conflictBox.append(box);
   }
   say('Deux versions existent pour certains champs. Choisis les valeurs à conserver.');
  }
  async function save(){
   clearTimeout(timer);if(!loaded||!dirty||saving||blocked||!uid)return;
   let patch;try{patch=read();}catch(e){say(e.message);return;}
   if(equal(patch,pick(base))){dirty=false;removeDraft();say('Toutes les modifications sont enregistrées.');return;}
   const g=generation,owner=uid,n=sequence;saving=true;say('Enregistrement automatique…');
   try{const saved=await api('PATCH',{revision:base.profile_revision,profile:patch},g,owner);if(!saved)return;base=saved;updateLink();if(n===sequence){dirty=false;removeDraft();say('Toutes les modifications sont enregistrées.');}else draft();root.NaiteaProfileEditor.changed();}
   catch(e){if(safe(g,owner)){if(e.conflict){try{await conflict(g,owner);}catch(error){say(error.message);}}else{say(e.message);draft();if(e.retry===false)dirty=false;}}}
   finally{if(safe(g,owner)){saving=false;if(dirty&&!blocked)timer=setTimeout(save,1800);}}
  }
  function flush(){
   if(!dirty||blocked||!uid||!base)return;draft();if(saving||!token)return;let profile;try{profile=read();}catch{return;}
   // The draft remains until a confirmed response is observed after navigation.
   fetch('/api/professional-profile',{method:'PATCH',keepalive:true,credentials:'same-origin',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({revision:base.profile_revision,profile})}).catch(()=>{});
  }
  async function loadPreview(){
   if(!uid||!loaded)return;const g=generation,owner=uid,n=++previewSequence;
   try{const bearer=await session(g,owner),options={credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+bearer}},r=await fetch('/api/family-preview',options),data=await r.json();if(!safe(g,owner)||n!==previewSequence)return;if(!r.ok||!Array.isArray(data.services)||!Array.isArray(data.workshops))throw Error();offerURLs.forEach(u=>{URL.revokeObjectURL(u);urls.delete(u);});offerURLs.clear();model=data;previewDirty=false;previewStatus.textContent='L’aperçu suit ta saisie. Seules les informations enregistrées et les offres publiées sont visibles sur ta fiche publique.';preview();
    if(data.has_portrait&&!photoURL){const r=await fetch('/api/family-preview?photo=portrait',options);if(r.ok){const blob=await r.blob();if(!safe(g,owner)||n!==previewSequence)return;if(blob.type==='image/jpeg'&&blob.size<=2097152){photoURL=URL.createObjectURL(blob);urls.add(photoURL);preview();}}}
    const pictures=[...data.services.filter(s=>s.has_cover).map(s=>['services',s]),...data.workshops.filter(s=>s.has_cover).map(s=>['workshops',s])].slice(0,12);
    await Promise.allSettled(pictures.map(async([kind,item])=>{const r=await fetch('/api/family-preview?photo='+kind+'&id='+encodeURIComponent(item.id),options);if(!r.ok)return;const blob=await r.blob();if(!safe(g,owner)||n!==previewSequence||blob.type!=='image/jpeg'||blob.size>2097152)return;const url=URL.createObjectURL(blob);urls.add(url);offerURLs.add(url);item.photo_url=url;}));if(safe(g,owner)&&n===previewSequence)preview();
   }catch{if(safe(g,owner)&&n===previewSequence)previewStatus.textContent='L’aperçu des offres est momentanément indisponible. Ta fiche peut toujours être enregistrée.';}
  }
  async function photo(remove=false){
   const file=form.elements.portrait.files[0];if(!remove&&!file)return;const g=generation,owner=uid,n=++photoSequence,output=panel.querySelector('[data-photo-status]');output.textContent='Enregistrement de la photo…';
   try{const blob=remove?null:await root.NaiteaProWorkshops.compressCover(file);await session(g,owner);if(!safe(g,owner)||n!==photoSequence)return;const bucket=client.storage.from('naitea-professional-portraits'),r=blob?await bucket.upload(owner+'/profile.jpg',blob,{upsert:true,contentType:'image/jpeg',cacheControl:'0'}):await bucket.remove([owner+'/profile.jpg']);if(!safe(g,owner)||n!==photoSequence)return;if(r.error)throw Error();if(photoURL){URL.revokeObjectURL(photoURL);urls.delete(photoURL);}photoURL=blob?URL.createObjectURL(blob):'';if(photoURL)urls.add(photoURL);form.elements.portrait.value='';form.elements.remove_portrait.checked=false;output.textContent='Photo enregistrée.';preview();root.NaiteaProfileEditor.changed();}
   catch{if(safe(g,owner))output.textContent='La photo n’a pas pu être enregistrée. Sélectionne-la à nouveau pour réessayer.';}
  }
  function build(){
   panel=node('section',undefined,'card naitea-service-panel naitea-profile-workspace');panel.id='naiteaPreparationProfile';panel.append(node('h1','Ma fiche professionnelle'),node('p','Tes informations se sauvegardent automatiquement. L’aperçu montre ta fiche au fur et à mesure de la saisie.'));
   status=node('p','Chargement de ta fiche…');status.setAttribute('role','status');panel.append(status);tabButtons=node('nav',undefined,'naitea-profile-tabs');tabButtons.setAttribute('aria-label','Rubriques de mon profil');for(const [id,title]of [['profil','Profil public'],['marque','Ma charte graphique'],['reseaux','Réseaux sociaux'],['import','Importer mon site']]){const b=button(title,()=>selectTab(id));b.dataset.profileSection=id;tabButtons.append(b);}panel.insertBefore(tabButtons,status);const grid=node('div',undefined,'naitea-profile-workspace-grid'),editor=node('section'),previewPanel=node('section',undefined,'naitea-profile-live');previewPanel.append(node('h2','Vue côté familles'));previewStatus=node('p','Chargement de l’aperçu…');previewPanel.append(previewStatus);frame=node('iframe');frame.title='Aperçu de ma fiche côté familles';frame.setAttribute('sandbox','allow-same-origin');frame.setAttribute('scrolling','no');previewPanel.append(frame);grid.append(editor,previewPanel);workspaceGrid=grid;panel.append(grid);brandPanel=node('section',undefined,'naitea-profile-brand');brandPanel.hidden=true;importPanel=node('section',undefined,'naitea-profile-import');importPanel.hidden=true;panel.append(brandPanel,importPanel);
   form=node('form');form.id='naiteaInlineProfileForm';form.noValidate=true;
   for(const [name,[label,type,max]]of Object.entries(fields)){const wrap=node('label',label),input=node('input');input.name=name;input.id='naiteaInline_'+name;input.type=type;input.maxLength=max;wrap.htmlFor=input.id;if(name==='google_rating'){input.min='1';input.max='5';input.step='0.1';}if(name==='google_review_count'){input.min='1';input.max='10000000';input.step='1';}wrap.append(input);form.append(wrap);}
   function checkbox(name,label){const wrap=node('label',undefined,'checkline'),input=node('input');input.type='checkbox';input.name=name;wrap.append(input,document.createTextNode(' '+label));form.append(wrap);}
   checkbox('google_reviews_visible','Afficher ma note et mon nombre d’avis Google');form.append(node('p','Avis déclarés par tes soins, sans synchronisation Google.','fine'));
   const photoWrap=node('label','Ma photo professionnelle'),file=node('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.name='portrait';photoWrap.append(file);form.append(photoWrap);checkbox('remove_portrait','Retirer ma photo actuelle');const photoStatus=node('p','');photoStatus.dataset.photoStatus='';photoStatus.setAttribute('role','status');form.append(photoStatus);
   checkbox('public_details_enabled','J’autorise la publication de ma présentation, de mes coordonnées et de ma photo. Mes accompagnements actifs et mes ateliers publiés seront visibles.');root.NaiteaProfileEditor.append(form,{});
   const saveButton=node('button','Enregistrer maintenant','btn');saveButton.type='submit';form.append(saveButton);form.querySelectorAll('input,textarea,button').forEach(e=>e.disabled=true);editor.append(form);
   conflictBox=node('section',undefined,'naitea-profile-conflicts');conflictBox.hidden=true;conflictBox.setAttribute('aria-live','polite');editor.append(conflictBox);
   const links=node('div',undefined,'naitea-family-actions');link=node('a','');link.target='_blank';link.rel='noopener noreferrer';link.hidden=true;links.append(link,button('Copier mon lien',async()=>{if(link.hidden){say('Complète ton nom, ton métier et ta ville, puis enregistre ta fiche.');return;}try{await navigator.clipboard.writeText(link.href);say('Lien copié. La fiche est accessible lorsque tu autorises sa publication.');}catch{say('Copie l’adresse affichée sous le formulaire.');}}));editor.append(node('h2','Lien de ma fiche'),links,node('p','Le nom professionnel, le métier et la ville composent ton adresse. Les anciens liens continuent de fonctionner.','fine'));
   form.addEventListener('input',event=>{if(event.target.type!=='file'&&event.target.name!=='remove_portrait')changed();});form.addEventListener('change',event=>{if(event.target.name==='portrait')photo();else if(event.target.name==='remove_portrait'){if(event.target.checked)photo(true);}else changed();});form.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();if(!form.checkValidity()){const e=form.querySelector(':invalid');selectTab(['detail_instagram','detail_facebook','detail_tiktok','detail_linkedin','detail_whatsapp'].includes(e?.name)?'reseaux':'profil');form.reportValidity();return;}dirty=true;save();});
  }
  function selectTab(tab,refresh=true){
   activeTab=tab;for(const b of tabButtons?.querySelectorAll('button')||[])b.setAttribute('aria-pressed',String(b.dataset.profileSection===tab));
   if(!workspaceGrid)return;workspaceGrid.hidden=['marque','import'].includes(tab);brandPanel.hidden=tab!=='marque';importPanel.hidden=tab!=='import';
   const socials=['instagram','facebook','tiktok','linkedin','whatsapp'];
   if(form)for(const e of [...form.elements]){if(!e.name)continue;const social=e.name.startsWith('detail_')&&socials.includes(e.name.slice(7));const label=e.closest('label');if(label&&label.closest('form')===form)label.hidden=tab==='reseaux'?!social:social;}
   for(const n of form?.querySelectorAll('fieldset.naitea-profile-details>legend,fieldset.naitea-profile-details>.fine')||[])n.hidden=tab==='reseaux';
   if(tab==='reseaux'){workspaceGrid.querySelector('.naitea-profile-live').hidden=true;}else workspaceGrid.querySelector('.naitea-profile-live').hidden=false;
   if(tab==='marque'&&d.brandPage){brandPanel.innerHTML=d.brandPage();const sync=node('div');sync.dataset.brandAccountStatus='';brandPanel.prepend(sync);d.brand?.paint();}if(tab==='import'&&d.importPage)importPanel.innerHTML=d.importPage();
  }
  async function load(g,owner){
   try{const p=await api('GET',null,g,owner);if(!p)return;base=p;if(d.brand&&p.business_name)d.brand.setDefaultName(p.business_name);else if(d.getState&&p.business_name){const b=d.getState().brand;if(!b.name||b.name==='Le Cocon de Camille'&&!b.logo&&!b.pictograms?.length){b.name=p.business_name;d.save?.();}}showProfile(p);form.querySelectorAll('input,textarea,button').forEach(e=>e.disabled=false);loaded=true;updateLink();say('Toutes les modifications sont enregistrées.');
    try{for(const k of Object.keys(localStorage))if(k.startsWith('naitea:profile-draft:v1:'+uid+':')){let item;try{item=JSON.parse(localStorage.getItem(k));}catch{}if(!item||!Number.isFinite(item.at)||Date.now()-item.at>=7*86400000)localStorage.removeItem(k);}const saved=JSON.parse(localStorage.getItem(key())||'null');if(saved&&Date.now()-saved.at<7*86400000&&saved.values&&saved.base){fill(saved.values);base={...p,...saved.base,profile_revision:saved.revision};dirty=true;say('Ton brouillon a été récupéré. Vérification avant enregistrement…');draft();timer=setTimeout(save,100);}}catch{}
    preview();loadPreview();
   }catch(e){if(safe(g,owner))say(e.message||'La fiche est indisponible. Actualise pour réessayer.');}
  }
  function mount(app,nextClient,owner){
   if(uid!==owner||client!==nextClient){reset();subscription?.unsubscribe?.();client=nextClient;uid=owner;build();const result=client.auth.onAuthStateChange((event,s)=>{if(uid&&(!s||s.user?.id!==uid)){if(dirty)draft();reset();}else if(s?.user?.id===uid)token=s.access_token||token;});subscription=result.data?.subscription;load(generation,owner);}
   app.replaceChildren(panel);selectTab(activeTab,false);if(loaded&&previewDirty)loadPreview();return panel;
  }
  root.addEventListener?.('pagehide',flush);root.document?.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});root.addEventListener?.('online',()=>{if(dirty)save();});
  function refreshPreview(){previewDirty=true;if(panel?.isConnected&&loaded){clearTimeout(previewTimer);previewTimer=setTimeout(loadPreview,500);}}
  root.addEventListener?.('naitea:professional-saved',refreshPreview);root.addEventListener?.('naitea:brand-loaded',()=>{if(panel?.isConnected&&activeTab==='marque')selectTab('marque');});
  try{const channel=new BroadcastChannel('naitea-professional-page');channel.onmessage=event=>{if(event.data==='refresh')refreshPreview();};}catch{}
  return {mount,reset,flush};
 }
 return {create,merge};
});
