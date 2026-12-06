(function(root){
 'use strict';
 const valid=v=>typeof v==='string'&&v===v.trim()&&/^https:\/\/call\.whatsapp\.com\/video\/[A-Za-z0-9_-]{16,128}$/.test(v);
 const messages={WHATSAPP_LINK_UNAVAILABLE:'Ce lien a déjà été utilisé ou retiré. Crée un nouveau lien WhatsApp.',WHATSAPP_EXPIRED:'Ce lien ne peut pas couvrir la date du rendez-vous. Ajoute un lien récent dans les 28 jours précédant la visio.',WHATSAPP_APPOINTMENT_UNAVAILABLE:'Ce rendez-vous WhatsApp n’est plus disponible. Actualise ton agenda.',WHATSAPP_MAIL_BUSY:'Un email est en cours d’envoi. Patiente quelques instants avant de changer le lien.',WHATSAPP_CAPACITY:'Tu disposes déjà de suffisamment de liens. Ajoute-en après les prochaines réservations.',AUTH_REQUIRED:'Reconnecte-toi à ton espace professionnel.',ACCESS_REQUIRED:'Ton accès à la bêta doit être actif.'};
 async function request(client,input=null,isCurrent=()=>true,signal){
  const session=await client.auth.getSession(),s=session.data?.session;
  if(!isCurrent()||!s?.access_token||!s.user?.id)throw Error('Reconnecte-toi à ton espace professionnel.');
  const r=await fetch('/api/whatsapp',{method:input?'POST':'GET',credentials:'same-origin',cache:'no-store',signal,headers:{Authorization:'Bearer '+s.access_token,...(input?{'Content-Type':'application/json'}:{})},...(input?{body:JSON.stringify(input)}:{})});
  const data=await r.json();if(!isCurrent())throw Error('Session modifiée.');
  if(!r.ok)throw Error(messages[data.code]||'WhatsApp est temporairement indisponible. Réessaie.');
  if(data.ownerId!==s.user.id)throw Error('Session modifiée.');
  return data;
 }
 function mount(host,{client,owner,isCurrent=()=>true}){
  let disposed=false,busy=false;const controller=new AbortController(),alive=()=>!disposed&&isCurrent();
  const node=(tag,value='')=>{const n=document.createElement(tag);n.textContent=value;return n;};
  const status=node('p','Chargement des liens WhatsApp…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const form=node('form'),label=node('label','Un lien d’appel vidéo par ligne'),area=node('textarea');area.rows=4;area.maxLength=5000;area.required=true;area.placeholder='https://call.whatsapp.com/video/…';area.setAttribute('aria-label','Liens d’appel vidéo WhatsApp');label.append(area);form.append(label);
  const confirmLabel=node('label'),fresh=node('input');fresh.type='checkbox';fresh.required=true;confirmLabel.append(fresh,document.createTextNode(' J’ai créé ces nouveaux liens aujourd’hui dans WhatsApp.'));form.append(confirmLabel);
  const actions=node('div');actions.className='tester-actions';const add=node('button','Ajouter mes liens');add.type='submit';add.className='tester-button';const reload=node('button','Actualiser');reload.type='button';reload.className='tester-button secondary';actions.append(add,reload);form.append(actions);
  const list=node('ul');list.className='whatsapp-links';host.replaceChildren(status,form,list);
  const controls=()=>{host.querySelectorAll('button,input,textarea').forEach(n=>{n.disabled=busy;});};
  function paint(data){
   if(data.ownerId!==owner||!Array.isArray(data.available)||!Number.isSafeInteger(data.waiting))throw Error('Informations WhatsApp indisponibles.');
   status.textContent=data.available.length+' lien(s) prêt(s) pour les prochaines réservations.'+(data.waiting?' '+data.waiting+' rendez-vous attend(ent) un lien.':'');list.replaceChildren();
   for(const link of data.available){const li=node('li'),date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeZone:'Europe/Paris'}).format(new Date(link.valid_until)),remove=node('button','Retirer');remove.type='button';remove.className='tester-button secondary';remove.addEventListener('click',()=>run({action:'remove_link',id:link.id}));li.append(node('span','Lien …'+link.suffix+' · à utiliser avant le '+date+' '),remove);list.append(li);}
  }
  async function run(input=null){if(busy||!alive())return;busy=true;controls();status.textContent='Enregistrement…';try{const data=await request(client,input,alive,controller.signal);if(!alive())return;paint(data);if(input?.action==='add_links'){area.value='';fresh.checked=false;status.textContent+=' Les liens seront attribués automatiquement, un par rendez-vous.';}}catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;controls();}}}
  form.addEventListener('submit',e=>{e.preventDefault();const urls=area.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!fresh.checked||urls.length<1||urls.length>20||urls.some(s=>!valid(s))||new Set(urls).size!==urls.length){status.textContent='Ajoute entre 1 et 20 liens vidéo WhatsApp distincts, un par ligne, puis confirme leur création aujourd’hui.';return;}run({action:'add_links',urls});});
  reload.addEventListener('click',()=>run());run();
  return {dispose(){disposed=true;controller.abort();host.replaceChildren();}};
 }
 const api={valid,mount,saveLink:(client,appointment,url,isCurrent)=>{if(!valid(url))return Promise.reject(Error('Colle un lien d’appel vidéo WhatsApp : https://call.whatsapp.com/video/…'));return request(client,{action:'set_link',appointment,url},isCurrent);}};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaWhatsApp=api;
})(typeof globalThis!=='undefined'?globalThis:this);
