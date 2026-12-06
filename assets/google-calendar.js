(function(){
 'use strict';if(document.body?.dataset.page!=='google-calendar')return;
 const $=id=>document.getElementById(id);let client,owner='',generation=0,state=null,busy=false,whatsappView=null;const controllers=new Set();
 const errors={
  CALENDAR_NOT_CONFIGURED:'La connexion Google est encore en préparation.',AUTH_REQUIRED:'Reconnecte-toi à ton compte professionnel.',ACCESS_REQUIRED:'Ton accès à la bêta doit être actif.',
  CALENDAR_SYNC_UNAVAILABLE:'La synchronisation n’a pas abouti. Actualise puis réessaie.',
  CALENDAR_TOKEN_UNAVAILABLE:'La connexion Google n’a pas pu être utilisée. Communique la référence GOOGLE_TOKEN au support.',
  CALENDAR_RECONNECT_REQUIRED:'L’autorisation Google n’est plus valide. Reconnecte ton agenda pour la renouveler.',
  CALENDAR_RATE_LIMIT:'Google limite temporairement les synchronisations. Patiente quelques instants puis réessaie.',
  CALENDAR_BUSY_UNAVAILABLE:'Google n’a pas pu transmettre tes disponibilités. Réessaie. Si le message persiste, communique la référence GOOGLE_BUSY au support.',
  CALENDAR_BUSY_ACCESS_REQUIRED:'Google refuse l’accès aux disponibilités de ton agenda principal. Reconnecte Google Agenda en accordant les deux autorisations.',
  CALENDAR_BUSY_SAVE_UNAVAILABLE:'Tes disponibilités n’ont pas pu être enregistrées dans Naïtea. Réessaie. Si le message persiste, communique la référence GOOGLE_BUSY_SAVE au support.',
  CALENDAR_EVENTS_UNAVAILABLE:'Tes disponibilités ont été vérifiées, mais les événements Naïtea n’ont pas tous pu être synchronisés. Réessaie. Si le message persiste, communique la référence GOOGLE_EVENTS au support.',
  CALENDAR_SYNC_IN_PROGRESS:'Une synchronisation est déjà en cours. Patiente quelques instants puis clique sur « Actualiser ».',
  CALENDAR_STATUS_UNAVAILABLE:'L’état de la synchronisation n’a pas pu être enregistré. Actualise puis réessaie. Référence : GOOGLE_STATUS.'
 };
 const callbackQuery=new URL(location.href).searchParams,callbackReason=callbackQuery.get('reason');let callbackResult=callbackQuery.get('result');if(callbackResult||callbackReason)history.replaceState(null,'','/parametres-agenda');
 const callbackErrors={
  configuration:'La connexion Google est temporairement indisponible. Actualise cette page avant de réessayer.',
  response:'Le retour de Google n’a pas pu être reconnu. Réessaie depuis le bouton de connexion. Référence : GOOGLE_RESPONSE.',
  browser:'Ton navigateur n’a pas conservé la demande de connexion. Réessaie depuis cette page dans le même navigateur.',
  flow:'Cette demande de connexion n’est plus valide. Réessaie depuis le bouton de connexion. Référence : GOOGLE_FLOW.',
  expired:'Ta demande de connexion a expiré après dix minutes. Clique sur « Connecter Google Agenda » pour recommencer.',
  session:'Ta session Naïtea n’a pas pu être vérifiée. Reconnecte-toi à ton espace professionnel puis réessaie.',
  token:'Google n’a pas pu finaliser l’autorisation. Réessaie depuis le bouton de connexion. Si le message persiste, communique la référence GOOGLE_TOKEN au support.',
  permissions:'Les deux autorisations Google sont nécessaires. Recommence et autorise la création du calendrier Naïtea ainsi que la consultation de tes disponibilités.',
  calendar:'Le calendrier Naïtea n’a pas pu être préparé dans Google. Réessaie. Si le message persiste, communique la référence GOOGLE_CALENDAR au support.',
  save:'L’enregistrement de la connexion n’a pas abouti. Réessaie. Si le message persiste, communique la référence GOOGLE_SAVE au support.'
 };
 const labelDate=v=>v?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(v)):'';
 function controls(){
  $('calendarReload').disabled=busy;
  $('calendarConnect').disabled=busy||!state?.configured;
  $('calendarSync').disabled=busy||!state?.configured||!state?.connected;
  $('calendarDisconnect').disabled=busy||!state?.connected;
 }
 function reset(){whatsappView?.dispose();whatsappView=null;generation++;controllers.forEach(c=>c.abort());controllers.clear();owner='';state=null;busy=false;$('calendarOwner').textContent='';$('calendarState').textContent='Vérification de ta connexion…';$('calendarResult').textContent='';$('calendarConfiguration').hidden=true;$('calendarLogin').hidden=true;controls();}
 async function api(snapshot,action=null){
  const session=await client.auth.getSession();if(snapshot!==generation||!session.data?.session?.access_token||session.data.session.user?.id!==owner)throw Error('Connexion à vérifier.');
  const controller=new AbortController();controllers.add(controller);const timer=setTimeout(()=>controller.abort(),60000);
  try{const r=await fetch('/api/google-calendar',{method:action?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+session.data.session.access_token,...(action?{'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify({action})}:{})});const data=await r.json();if(snapshot!==generation)throw Error('Session modifiée.');if(!r.ok)throw Error(errors[data.code]||'Google Agenda est temporairement indisponible.');return data;}finally{clearTimeout(timer);controllers.delete(controller);}
 }
 async function refresh(snapshot){const value=await api(snapshot);if(snapshot!==generation)return;if(value.ownerId!==owner||typeof value.connected!=='boolean'||typeof value.configured!=='boolean')throw Error('Informations incomplètes.');state=value;$('calendarConfiguration').hidden=value.configured;$('calendarConnect').textContent=value.connected?'Reconnecter Google Agenda':'Connecter Google Agenda';$('calendarState').textContent=value.connected?'Google Agenda est connecté. La synchronisation est automatique, même lorsque cette page est fermée.'+(value.busy_checked_at?' Disponibilités vérifiées le '+labelDate(value.busy_checked_at)+'.':' Les disponibilités vont être vérifiées.')+(value.last_sync_at?' Événements synchronisés le '+labelDate(value.last_sync_at)+'.':'')+(value.sync_error==='PENDING'?' La suite des événements sera traitée automatiquement.':value.sync_error?' Une nouvelle tentative automatique est prévue.':''):'Aucun agenda Google connecté.';controls();}
 async function action(kind){if(!state||busy||!owner)return;if(kind==='disconnect'&&!confirm('Déconnecter Google Agenda ? Les événements déjà présents dans Google resteront conservés.'))return;const snapshot=generation;busy=true;controls();$('calendarResult').textContent=kind==='connect'?'Ouverture de Google…':'Traitement en cours…';
  try{const result=await api(snapshot,kind);if(snapshot!==generation)return;if(kind==='connect'){const target=new URL(result.url);if(target.origin!=='https://accounts.google.com'||target.pathname!=='/o/oauth2/v2/auth')throw Error('Lien de connexion invalide.');location.assign(target.href);return;}
   await refresh(snapshot);if(snapshot!==generation)return;$('calendarResult').textContent=kind==='disconnect'?'Google Agenda est déconnecté.':result.code==='PENDING'?'Les premiers événements sont synchronisés. La suite sera traitée automatiquement.':result.code==='DISCONNECTED'?'Connecte d’abord ton agenda Google.':'Tes disponibilités et tes événements ont été synchronisés.';
  }catch(e){if(snapshot===generation)$('calendarResult').textContent=e.message;}finally{if(snapshot===generation){busy=false;controls();}}
 }
 async function load(snapshot){try{const result=await client.auth.getUser();if(snapshot!==generation)return;if(result.error||!result.data?.user){$('calendarState').textContent='Connecte-toi pour gérer ton agenda.';$('calendarLogin').hidden=false;return;}owner=result.data.user.id;$('calendarOwner').textContent=result.data.user.email||'';if(rootWhatsApp())whatsappView=window.NaiteaWhatsApp.mount($('whatsappWorkspace'),{client,owner,isCurrent:()=>snapshot===generation});await refresh(snapshot);if(callbackResult){const code=callbackResult;callbackResult=null;if(code==='connected'&&state?.connected&&state.configured)await action('sync');else $('calendarResult').textContent=code==='cancelled'?'Connexion annulée.':Object.hasOwn(callbackErrors,callbackReason)?callbackErrors[callbackReason]:'La connexion n’a pas abouti. Réessaie depuis ce bouton.';}}catch(e){if(snapshot===generation)$('calendarState').textContent=e.message;}finally{if(snapshot===generation)controls();}}
 function rootWhatsApp(){return window.NaiteaWhatsApp&&$('whatsappWorkspace');}
 function schedule(){reset();const snapshot=generation;setTimeout(()=>load(snapshot),0);}
 for(const [id,kind]of [['Connect','connect'],['Sync','sync'],['Disconnect','disconnect']])$('calendar'+id).addEventListener('click',()=>action(kind));$('calendarReload').addEventListener('click',()=>{if(!busy)schedule();});
 async function start(){try{const r=await fetch('/api/public-config',{cache:'no-store'}),config=await r.json();if(!r.ok||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config?.url)||typeof config.publishableKey!=='string')throw Error();const sdk=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');client=sdk.createClient(config.url,config.publishableKey);client.auth.onAuthStateChange((event,session)=>{if(owner===session?.user?.id&&['TOKEN_REFRESHED','SIGNED_IN','USER_UPDATED'].includes(event))return;schedule();});schedule();}catch{$('calendarState').textContent='Connexion indisponible. Recharge la page pour réessayer.';}}
 start();
})();
