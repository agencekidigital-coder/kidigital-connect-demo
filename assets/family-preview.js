(function(root){'use strict';
 const $=id=>document.getElementById(id);let client,version=0,controller,busy=false,queued=false,urls=[],userId='';
 function clear(){version++;controller?.abort();urls.forEach(URL.revokeObjectURL);urls=[];userId='';$('familyContent').replaceChildren();$('familyPublicLink').hidden=true;$('familyLogin').hidden=true;}
 async function load(){
  if(!client)return;if(busy){queued=true;return;}busy=true;$('familyRefresh').disabled=true;
  clear();const v=version;controller=new AbortController();const timer=setTimeout(()=>controller?.abort(),18000);$('familyStatus').textContent='Actualisation de ta fiche…';
  try{
   const auth=await client.auth.getSession();if(v!==version)return;const s=auth.data?.session;
   if(auth.error||!s||s.user?.is_anonymous){$('familyLogin').hidden=false;throw Error('Connecte-toi pour voir ta propre fiche.');}userId=s.user.id;
   const headers={Authorization:'Bearer '+s.access_token},options={headers,credentials:'omit',cache:'no-store',signal:controller.signal};
   const r=await fetch('/api/family-preview',options),model=await r.json();if(v!==version)return;
   if(!r.ok)throw Error(model.error||'Aperçu indisponible. Réessaie.');
   const tasks=[];
   async function photo(path,target,key){const response=await fetch(path,options);if(v!==version||!response.ok)return;const blob=await response.blob();if(v!==version)return;const objectURL=URL.createObjectURL(blob);urls.push(objectURL);target[key]=objectURL;}
   if(model.has_portrait)tasks.push(photo('/api/family-preview?photo=portrait',model,'portrait_url'));
   for(const kind of ['services','workshops'])for(const x of model[kind])if(x.has_cover)tasks.push(photo('/api/family-preview?photo='+kind+'&id='+encodeURIComponent(x.id),x,'photo_url'));
   await Promise.all(tasks);if(v!==version)return;
   $('familyContent').innerHTML=root.NaiteaProfessionalPage.render(model,{privatePreview:true});
   $('familyStatus').textContent='À jour avec les informations enregistrées.'+(model.truncated?' Les 100 premières offres de chaque rubrique sont affichées.':'');
   const slug=model.profile.workshop_catalog_slug;
   if(model.profile.public_details_enabled&&typeof slug==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&slug.length<=180){const path=model.profile.public_profile_path;$('familyPublicLink').href=typeof path==='string'&&/^\/professionnelle\/[a-z0-9-]+(?:\/[a-z0-9-]+\/[a-z0-9-]+)?$/.test(path)?path:'/professionnelle/'+slug;$('familyPublicLink').hidden=false;}
  }catch(e){if(v===version)$('familyStatus').textContent=e.name==='AbortError'?'Le chargement est trop long. Réessaie.':e.message;}
  finally{clearTimeout(timer);busy=false;$('familyRefresh').disabled=false;if(queued){queued=false;setTimeout(load,0);}}
 }
 async function start(){
  $('familyRefresh').addEventListener('click',load);
  try{
   const r=await fetch('/api/public-config',{cache:'no-store'});if(!r.ok)throw Error();const config=await r.json();
   const sdk=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');client=sdk.createClient(config.url,config.publishableKey);
   client.auth.onAuthStateChange((event,session)=>{if(!session||userId&&session.user?.id!==userId){clear();$('familyStatus').textContent='Reconnecte-toi pour ouvrir ton aperçu.';$('familyLogin').hidden=false;}else if(['SIGNED_IN','TOKEN_REFRESHED'].includes(event))setTimeout(load,0);});
   await load();
  }catch{$('familyStatus').textContent='Connexion indisponible. Actualise la page.';}
  root.addEventListener('focus',load);root.addEventListener('naitea:professional-saved',load);
  try{const channel=new BroadcastChannel('naitea-professional-page');channel.onmessage=event=>{if(event.data==='refresh')load();};}catch{}
 }
 start();
})(globalThis);
