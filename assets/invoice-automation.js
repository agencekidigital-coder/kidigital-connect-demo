/* Authenticated delivery controls; no private data is persisted in the browser. */
(function(root){
'use strict';
const STATES={queued:'En attente',claimed:'Préparation',blocked:'À compléter',sending:'Transmission en cours',accepted:'Pris en charge par email',failed:'Envoi refusé',unknown:'Envoi à vérifier',cancelled:'Envoi annulé'};
const REASONS={address_missing:'Complète l’adresse dans Mes familles ou prépare la facture depuis le règlement.',profile_changed:'Vérifie et confirme à nouveau tes informations de facturation.',source_unavailable:'Le règlement a été corrigé ou n’est plus confirmé.',preparation_failed:'La préparation a été interrompue. Tu peux la reprendre.',provider_rejected:'L’email n’a pas été accepté. Contacte Naïtea avant de relancer.',response_uncertain:'La réponse du service email est incertaine. Contacte Naïtea avant tout nouvel envoi.',disabled:'L’envoi automatique a été désactivé.',corrected:'Une correction du document a été enregistrée.'};
function create(deps){
 const browser=deps.browser||root,doc=deps.document||root.document,fetchImpl=deps.fetchImpl||((...a)=>browser.fetch(...a));let host=null,owner=null,data=null,serial=0,controller=null,busy=false,notice='';
 const node=(tag,value,cls)=>{const n=doc.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;};
 const button=(value,fn)=>{const b=node('button',value,'btn secondary');b.type='button';b.addEventListener('click',fn);return b;};
 function reset(){serial++;controller?.abort();controller=null;host=owner=data=null;busy=false;notice='';}
 const current=v=>v===serial&&host?.isConnected&&deps.isCurrent(owner);
 async function request(body){const v=serial,s=await deps.getClient().auth.getSession();if(!current(v)||s.data?.session?.user?.id!==owner||!s.data.session.access_token)throw Error('Stale');controller=new AbortController();const r=await fetchImpl('/api/invoice-automation',{method:body?'POST':'GET',credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+s.data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});const result=await r.json();if(!current(v))throw Error('Stale');if(!r.ok){const e=Error('Unavailable');e.code=result.error;throw e;}if(result.mode!=='test'||!body&&(result.ownerId!==owner||!Array.isArray(result.jobs)||result.jobs.some(j=>!Object.hasOwn(STATES,j.state))))throw Error('Invalid');return result;}
 async function load(){if(busy)return;const v=serial;busy=true;paint();try{data=await request();}catch(e){if(current(v)){data=null;notice=e.code==='AUTOMATION_DISABLED'?'L’envoi automatique n’est pas activé sur cet aperçu.':'Le suivi des envois n’a pas pu être chargé. Actualise pour réessayer.';}}finally{if(current(v)){busy=false;paint();}}}
 async function save(body){if(busy)return;const v=serial;busy=true;notice='';paint();try{await request(body);if(!current(v))return;data=await request();notice=body.action==='retry'?'La préparation reprendra au prochain passage.':body.enabled?'Envoi automatique activé pour les nouveaux règlements de test.':'Envoi automatique désactivé.';}catch(e){if(current(v))notice=e.code==='BILLING_PROFILE_CHANGED'?'Tes informations légales ont changé. Actualise-les avant de confirmer.':e.code==='AUTOMATION_RETRY_FORBIDDEN'?'Cet envoi ne peut pas être relancé automatiquement.':e.code==='AUTOMATION_CHANGED'?'Le réglage a changé dans un autre onglet. Actualise avant de réessayer.':'Le résultat n’a pas pu être confirmé. Actualise le suivi avant une nouvelle action.';}finally{if(current(v)){busy=false;paint();}}}
 function paint(){if(!host)return;host.replaceChildren(node('h3','Factures et emails automatiques'));const status=node('p',notice);status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.append(status);
  if(!data){if(busy)status.textContent='Chargement du suivi des envois…';else host.append(button('Actualiser le suivi des envois',load));return;}
  host.append(node('p','Après un nouveau règlement vérifié, Naïtea prépare la facture de test et joint son PDF à un email. Traitement toutes les 5 minutes.','fine'),node('p','Test limité à contact@naitea.fr. Les anciens règlements ne sont pas envoyés.','fine'));
  host.append(node('strong',data.enabled?'Envoi automatique activé':'Envoi automatique désactivé'));
  const profile=deps.getProfile(),actions=node('div',undefined,'naitea-manual-actions');
  if(data.writesEnabled&&deps.isWritable()){
   if(!data.enabled||!data.profileConfirmed){
    if(!profile?.version||profile.missing.length)actions.append(button('Compléter mes informations de facturation',()=>deps.openProfile()));
    else{const label=node('label',undefined,'naitea-invoice-check'),check=node('input');check.type='checkbox';label.append(check,node('span','J’ai vérifié mes informations légales, mon régime de TVA et mon adresse professionnelle.'));host.append(label);const enable=button(data.enabled?'Confirmer mes informations et continuer':'Activer les factures et emails de test',()=>save({action:'settings',enabled:true,expected_version:data.version,profile_version:profile.version}));enable.disabled=true;check.addEventListener('change',()=>enable.disabled=busy||!check.checked);actions.append(enable);}
   }
   if(data.enabled)actions.append(button('Désactiver l’envoi automatique',()=>save({action:'settings',enabled:false,expected_version:data.version,profile_version:null})));
  }
  actions.append(button('Actualiser le suivi des envois',load));host.append(actions);
  if(data.enabled&&!data.profileConfirmed)host.append(node('p','Tes informations légales ont changé. Confirme-les pour poursuivre les nouvelles préparations.','fine'));
  for(const j of data.jobs){const row=node('article',undefined,'naitea-invoice-delivery-row');row.dataset.deliveryId=j.id;row.append(node('strong',(j.number||'Facture à préparer')+' · '+STATES[j.state]),node('p',new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(j.createdAt)),'fine'));if(REASONS[j.reason])row.append(node('p',REASONS[j.reason],'fine'));if(j.state==='blocked'&&data.enabled&&data.writesEnabled)row.append(button('Reprendre la préparation',()=>save({action:'retry',job_id:j.id,expected_version:data.version})));host.append(row);}
  for(const b of host.querySelectorAll('button'))if(busy)b.disabled=true;
 }
 function mount(target){const uid=deps.getOwner();if(!uid||!deps.isCurrent(uid))return;if(owner!==uid)reset();if(host!==target){serial++;controller?.abort();controller=null;busy=false;host=target;owner=uid;load();}else paint();}
 return {mount,reset};
}
root.NaiteaInvoiceAutomation={create};
})(globalThis);
