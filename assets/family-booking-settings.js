(function(){
 'use strict';if(document.body?.dataset.page!=='family-booking-settings')return;
 const $=id=>document.getElementById(id),form=$('familySetupForm'),UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const pageContent=$('familyBookingPageContent'),pageSave=$('familyBookingPageSave'),pageStatus=$('familyBookingPageStatus');
 const errors={FAMILY_NOT_OPEN:'L’ouverture générale est encore en préparation. Tu peux enregistrer tes coordonnées sans activer les réservations.',FAMILY_SETTINGS_INVALID:'Vérifie ton nom et ton email professionnel.',FAMILY_SETTINGS_CHANGED:'Ces réglages ont changé dans un autre onglet. Recharge les informations enregistrées.',FAMILY_PROFILE_REQUIRED:'Publie ta fiche et renseigne tes conditions d’annulation avant d’ouvrir les réservations.',FAMILY_CONTRACT_REQUIRED:'Renseigne ton nom, ton email et accepte les conditions de cette phase non médicale.',AUTH_REQUIRED:'Reconnecte-toi à ton compte professionnel.',ACCESS_REQUIRED:'Ton accès à la bêta doit être actif.'};
 const states={pending:'En attente d’envoi',claimed:'En cours d’envoi',accepted:'Accepté par le service d’envoi',uncertain:'Envoi à vérifier avec Laureen',failed:'Échec de l’envoi : contacte Laureen',skipped:'Envoi devenu inutile'};
 let client,owner='',generation=0,profile=null,payload=null,busy=false,connection=null,delivery=null,deliveryAttempt=null,deliveryComplete=false,connectionSeq=0,connectionBusy=false,widgetId=null,challengeLoader=null;const controllers=new Set();
 Object.assign(errors,{CONNECTION_CONFIG_INCOMPLETE:'Les connexions sont encore en cours de préparation. Réessaie après la publication de la dernière version.',TURNSTILE_REJECTED:'La protection anti-spam n’a pas été validée. Réessaie ; si cela persiste, signale-le à Laureen.',TURNSTILE_UNAVAILABLE:'La protection anti-spam est temporairement indisponible.',BREVO_KEY_REJECTED:'La clé Brevo n’est pas reconnue. Laureen doit vérifier sa configuration.',BREVO_PERMISSION_REQUIRED:'La clé Brevo doit autoriser les emails transactionnels.',BREVO_CHECK_FAILED:'La vérification des emails n’a pas abouti. Aucun email n’a été envoyé.'});
 Object.assign(errors,{EMAIL_TEST_FORBIDDEN:'Ce test est réservé au compte fondatrice et à son adresse de connexion confirmée.',EMAIL_TEST_EXPIRED:'Ce test a expiré. Vérifie d’abord ta boîte email, puis recharge les informations avant un nouveau test.',EMAIL_TEST_REJECTED:'Le service d’envoi a refusé cet email. Vérifie la configuration de l’expéditeur dans Brevo.',EMAIL_TEST_LIMITED:'Le service d’envoi demande de patienter. Vérifie ta boîte email avant de réessayer.',EMAIL_TEST_UNCERTAIN:'La réponse du service d’envoi n’est pas confirmée. Vérifie ta boîte email et les indésirables avant de réessayer ce même test.',EMAIL_TEST_UNAVAILABLE:'Le test n’a pas pu être préparé. Réessaie.'});
 const status=(text,error=false)=>{$('familySetupStatus').textContent=text;$('familySetupStatus').dataset.error=String(error);};
 function notice(title,text,login=false,retry=false){$('familySetupNotice').hidden=false;$('familySetupTitle').textContent=title;$('familySetupMessage').textContent=text;$('familySetupLogin').hidden=!login;$('familySetupRetry').hidden=!retry;}
 function diagnosticButtons(){ $('familyConnectionButton').disabled=connectionBusy||busy||!connection?.ready;$('familyEmailTestButton').disabled=connectionBusy||busy||!connection?.ready||!delivery||deliveryComplete;$('familySetupSave').disabled=$('familySetupReload').disabled=busy||connectionBusy;if(pageSave)pageSave.disabled=pageContent.disabled=busy||connectionBusy;}
 function clearConnection(){connectionSeq++;connectionBusy=false;if(widgetId!==null){try{globalThis.turnstile?.remove(widgetId);}catch{}widgetId=null;}for(const prefix of ['familyConnection','familyEmailTest']){$(prefix+'Challenge').replaceChildren();$(prefix+'Status').textContent='';}diagnosticButtons();}
 function reset(){generation++;controllers.forEach(c=>c.abort());controllers.clear();connection=delivery=deliveryAttempt=null;deliveryComplete=false;clearConnection();$('familyEmailTest').hidden=true;$('familyEmailTestRecipient').textContent='';owner='';profile=payload=null;busy=false;form.reset();form.hidden=true;$('familySetupOwner').textContent='';$('familySetupMail').replaceChildren();$('familySetupReadiness').replaceChildren();$('familySetupFields').disabled=false;diagnosticButtons();status('');if(pageStatus)pageStatus.textContent='';}
 async function request(snapshot,body=null,path='/api/family-booking-settings'){
  const user=owner,session=await client.auth.getSession();if(snapshot!==generation||session.error||session.data?.session?.user?.id!==user||!session.data.session.access_token)throw Error('Connexion à vérifier.');
  const controller=new AbortController();controllers.add(controller);const timer=setTimeout(()=>controller.abort(),['/api/family-booking-check','/api/family-booking-email-test'].includes(path)?40000:18000);
  try{const response=await fetch(path,{method:body?'POST':'GET',credentials:'omit',cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+session.data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();if(snapshot!==generation)throw Error('Session modifiée.');if(!response.ok){const e=Error(errors[data.error]||'Ces réglages sont temporairement indisponibles.');e.code=data.error;e.known=response.status<500;throw e;}return data;}finally{clearTimeout(timer);controllers.delete(controller);}
 }
 function list(id,rows){const host=$(id);host.replaceChildren();for(const value of rows){const li=document.createElement('li');li.textContent=value;host.append(li);}}
 function conditional(){const enabled=$('familySetupEnabled').checked;form.elements.public_name.required=form.elements.public_email.required=enabled;$('familySetupContract').required=enabled;if(profile&&!profile.global_open&&!enabled)$('familySetupEnabled').disabled=true;}
 $('familySetupEnabled').addEventListener('change',conditional);
 async function refresh(snapshot,saved=false){
  const data=await request(snapshot);if(snapshot!==generation)return;
  if(data.ownerId!==owner||typeof data.enabled!=='boolean'||typeof data.public_name!=='string'||typeof data.public_email!=='string'||data.revision!==null&&!UUID.test(data.revision||'')||!Array.isArray(data.mail_jobs)||data.mail_jobs.length>20)throw Error('Informations reçues incomplètes.');
  profile=data;payload=null;form.elements.public_name.value=data.public_name;form.elements.public_email.value=data.public_email;$('familySetupEnabled').checked=data.enabled;$('familySetupEnabled').disabled=!data.global_open&&!data.enabled;$('familySetupContract').checked=false;conditional();
  if(pageContent){
   pageContent.value=['appointments','workshops'].includes(data.booking_page_content)?data.booking_page_content:'both';
   pageStatus.textContent='';
  }
  connection=data.connection?.ready===true&&typeof data.connection.siteKey==='string'&&/^(?:0x4[A-Za-z0-9_-]{10,97}|[123]x[A-Za-z0-9_-]{10,97})$/.test(data.connection.siteKey)?data.connection:null;
  delivery=typeof data.delivery?.recipient==='string'&&data.delivery.recipient.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(data.delivery.recipient)&&Number.isSafeInteger(data.delivery.window)&&data.delivery.window>=0&&Number.isFinite(Date.parse(data.delivery.expiresAt))?data.delivery:null;
  $('familyEmailTest').hidden=!delivery;$('familyEmailTestRecipient').textContent=delivery?.recipient||'';clearConnection();if(!connection)$('familyConnectionStatus').textContent='Le raccordement des emails et de l’anti-spam est encore en préparation.';
  $('familySetupAvailability').textContent=data.global_open?'L’ouverture générale est prête. Tu gardes le choix de recevoir ou de suspendre de nouvelles réservations.':'L’ouverture générale est en préparation. Tu peux enregistrer tes coordonnées ; tes réservations resteront fermées.';
  list('familySetupReadiness',[data.profile_public?'Fiche publique autorisée.':'À faire : autoriser la publication de ta fiche.',data.cancellation_ready?'Conditions d’annulation renseignées.':'À faire : renseigner tes conditions ou le lien vers ta politique d’annulation.']);
  const profilePath=/^\/professionnelle\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.profile_path||'')?data.profile_path:'';
  $('familySetupPublicLink').href=profilePath||'/apercu-familles';
  const appointmentShare=$('familyAppointmentShare');
  if(appointmentShare){
   const appointmentPath=data.global_open===true&&data.profile_public===true?profilePath.replace('/professionnelle/','/rendez-vous/'):'';
   appointmentShare.hidden=!appointmentPath;
   $('familyAppointmentOpen').href=appointmentPath||'#';
   $('familyAppointmentURL').value=appointmentPath?new URL(appointmentPath,location.origin).href:'';
   $('familyAppointmentStatus').textContent='';
  }
  list('familySetupMail',data.mail_jobs.length?data.mail_jobs.map(j=>{if(!UUID.test(j.id||'')||!Object.hasOwn(states,j.state)||!['appointment','workshop'].includes(j.entity_kind)||!['confirmed','cancelled','video_ready'].includes(j.event_kind)||!Number.isFinite(Date.parse(j.created_at)))throw Error('Journal incomplet.');return new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(j.created_at))+' · '+(j.entity_kind==='appointment'?'Rendez-vous':'Atelier')+' · '+({confirmed:'Confirmation',cancelled:'Annulation',video_ready:'Lien Google Meet'}[j.event_kind])+' · '+states[j.state];}):['Aucun envoi enregistré.']);
  $('familySetupNotice').hidden=true;form.hidden=false;$('familySetupFields').disabled=false;$('familySetupSave').textContent='Enregistrer';status(saved?'Réglages enregistrés. '+(data.enabled?'Tes réservations sont ouvertes.':'Tes nouvelles réservations restent fermées.'):'');
 }
 async function load(snapshot){try{const session=await client.auth.getSession();if(snapshot!==generation)return;if(session.error||!session.data?.session?.access_token)return notice('Connecte-toi pour continuer.','Utilise ton compte invité.',true);const checked=await client.auth.getUser();if(snapshot!==generation)return;if(checked.error||!UUID.test(checked.data?.user?.id||'')||checked.data.user.id!==session.data.session.user?.id)return notice('Connexion à vérifier.','Reconnecte-toi.',true);owner=checked.data.user.id;$('familySetupOwner').textContent=checked.data.user.email||'';await refresh(snapshot);}catch(e){if(snapshot===generation)notice('Réglages indisponibles.',e.message,['AUTH_REQUIRED','ACCESS_REQUIRED'].includes(e.code),true);}}
 function schedule(){reset();const snapshot=generation;notice('Vérification de ta connexion…','');setTimeout(()=>load(snapshot),0);}
 form.addEventListener('submit',async e=>{e.preventDefault();if(!profile||!owner||busy||connectionBusy)return;const snapshot=generation;
  if(!payload){const enabled=$('familySetupEnabled').checked;form.elements.public_name.required=form.elements.public_email.required=enabled;$('familySetupContract').required=enabled;if(!form.reportValidity())return;payload={details:{enabled,public_name:form.elements.public_name.value.normalize('NFC').trim(),public_email:form.elements.public_email.value.trim().toLowerCase()},expected_revision:profile.revision,accept_contract:$('familySetupContract').checked};}
  busy=true;$('familySetupFields').disabled=true;diagnosticButtons();status('Enregistrement…');
  try{const result=await request(snapshot,payload);if(snapshot!==generation)return;if(!['SAVED','ALREADY_SAVED'].includes(result.code)||!UUID.test(result.revision||''))throw Error();await refresh(snapshot,true);}catch(error){if(snapshot!==generation)return;if(error.known){payload=null;$('familySetupFields').disabled=false;status(error.message,true);}else{$('familySetupSave').textContent='Vérifier cet enregistrement';status('La réponse n’est pas confirmée. Reprends la même demande avec « Vérifier cet enregistrement », ou recharge les informations enregistrées.',true);}}finally{if(snapshot===generation){busy=false;diagnosticButtons();}}
 });
 $('familySetupReload').addEventListener('click',()=>{if(!busy&&!connectionBusy)schedule();});$('familySetupRetry').addEventListener('click',()=>client?schedule():start());
 $('familyAppointmentCopy')?.addEventListener('click',async()=>{
  const input=$('familyAppointmentURL'),snapshot=generation;
  if(!input.value)return;
  try{
   await navigator.clipboard.writeText(input.value);
   if(snapshot===generation)$('familyAppointmentStatus').textContent='Lien copié.';
  }catch{
   if(snapshot!==generation)return;
   input.focus();
   input.select();
   $('familyAppointmentStatus').textContent='Copie l’adresse sélectionnée.';
  }
 });
 pageContent?.addEventListener('change',()=>{pageStatus.textContent='';});
 pageSave?.addEventListener('click',async()=>{
  if(!profile||!owner||busy||connectionBusy)return;
  const snapshot=generation,value=pageContent.value;
  busy=true;diagnosticButtons();pageStatus.textContent='Enregistrement de l’affichage…';
  try{
   const result=await request(snapshot,{booking_page_content:value});
   if(result.booking_page_content!==value)throw Error();
   pageStatus.textContent='Affichage enregistré.';
  }catch(error){
   if(snapshot===generation)pageStatus.textContent=['AUTH_REQUIRED','ACCESS_REQUIRED'].includes(error.code)?error.message:'L’enregistrement de l’affichage n’a pas pu être confirmé. Réessaie.';
  }finally{
   if(snapshot===generation){busy=false;diagnosticButtons();}
  }
 });
 function loadChallenge(){
  if(globalThis.turnstile?.render)return Promise.resolve(globalThis.turnstile);
  if(challengeLoader)return challengeLoader;
  challengeLoader=new Promise((resolve,reject)=>{const script=document.createElement('script'),timer=setTimeout(()=>fail(),18000);function fail(){clearTimeout(timer);script.remove();challengeLoader=null;reject(Error('La protection anti-spam n’a pas pu être chargée. Réessaie.'));}script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onerror=fail;script.onload=()=>{clearTimeout(timer);if(!globalThis.turnstile?.render)return fail();resolve(globalThis.turnstile);};document.head.append(script);});return challengeLoader;
 }
 async function runDiagnostic(sendEmail=false){
  if(!profile||!owner||!connection||connectionBusy||busy||sendEmail&&(!delivery||deliveryComplete))return;
  if(sendEmail&&!deliveryAttempt)deliveryAttempt={window:delivery.window,recipient:delivery.recipient};
  clearConnection();const snapshot=generation,seq=connectionSeq,siteKey=connection.siteKey,prefix=sendEmail?'familyEmailTest':'familyConnection',attempt=deliveryAttempt;connectionBusy=true;diagnosticButtons();$(prefix+'Status').textContent='Vérification de la protection du formulaire…';let submitted=false;
  const current=()=>snapshot===generation&&seq===connectionSeq&&owner;
  const finish=text=>{if(!current())return;clearConnection();$(prefix+'Status').textContent=text;};
  try{const turnstile=await loadChallenge();if(!current())return;const id=turnstile.render($(prefix+'Challenge'),{sitekey:siteKey,action:sendEmail?'family_email_test':'family_setup_check',size:'compact',callback:async challenge=>{
   if(!current()||submitted)return;submitted=true;$(prefix+'Status').textContent=sendEmail?'Demande d’envoi de ton email de test…':'Vérification de l’accès aux emails…';
   try{const result=await request(snapshot,sendEmail?{challenge,window:attempt.window}:{challenge},sendEmail?'/api/family-booking-email-test':'/api/family-booking-check');if(!current())return;
    if(sendEmail){if(!['EMAIL_TEST_ACCEPTED','EMAIL_TEST_ALREADY_REQUESTED'].includes(result.code)||result.recipient!==attempt.recipient||result.deliveryConfirmed!==false)throw Error();deliveryComplete=true;finish((result.code==='EMAIL_TEST_ACCEPTED'?'Email de test accepté pour envoi vers ':'Ce test a déjà été demandé vers ')+attempt.recipient+'. Vérifie ta boîte de réception et les indésirables. La réception reste à confirmer.');}
    else{if(result.code!=='CONNECTIONS_VERIFIED'||result.turnstile!==true||result.brevoRequestValidated!==true||result.emailSent!==false)throw Error('Le résultat du contrôle est incomplet. Réessaie.');finish('Protection du formulaire et accès aux emails validés. Aucun email n’a été envoyé. La réception reste à tester séparément.');}
   }catch(error){finish(sendEmail&&!error.code?errors.EMAIL_TEST_UNCERTAIN:error.message);}
  },'error-callback':()=>{finish('La protection anti-spam n’a pas été validée. Réessaie.');return true;},'expired-callback':()=>finish('La vérification a expiré. Réessaie.')});if(current())widgetId=id;else try{turnstile.remove(id);}catch{}}catch(error){finish(error.message);}
 }
 $('familyConnectionButton').addEventListener('click',()=>runDiagnostic());$('familyEmailTestButton').addEventListener('click',()=>runDiagnostic(true));
 async function start(){try{const flags=await fetch('/api/deployment',{cache:'no-store',credentials:'omit'}).then(r=>r.ok?r.json():null);if(!flags?.familyBookingSetup)return notice('Ces réglages ne sont pas encore ouverts.','Tu peux déjà préparer tes offres.');const c=await fetch('/api/public-config',{cache:'no-store',credentials:'omit'}).then(r=>r.ok?r.json():null);if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c?.url||'')||typeof c.publishableKey!=='string')throw Error();const sdk=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');client=sdk.createClient(c.url,c.publishableKey);client.auth.onAuthStateChange((event,session)=>{if(owner&&session?.user?.id===owner&&['TOKEN_REFRESHED','SIGNED_IN','USER_UPDATED'].includes(event))return;schedule();});schedule();}catch{notice('Connexion indisponible.','Réessaie un peu plus tard.',false,true);}}
 start();
})();
