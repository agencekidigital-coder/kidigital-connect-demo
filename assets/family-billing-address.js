/* Private reusable billing details, independent of the public profile and home visit. */
(function(root){
'use strict';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function create(deps){
 const doc=deps.document||root.document,browser=deps.browser||root,fetchImpl=deps.fetchImpl||((...a)=>browser.fetch(...a));let host=null,uid=null,family=null,data=null,serial=0,controller=null,dialog=null,loading=false;
 const node=(tag,value,cls)=>{const n=doc.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;};
 const button=(label,fn)=>{const b=node('button',label,'btn secondary');b.type='button';b.addEventListener('click',fn);return b;};
 const current=v=>v===serial&&deps.isCurrent(uid,family);
 function reset(){serial++;controller?.abort();controller=null;dialog?.remove();dialog=null;if(host?.isConnected)host.replaceChildren();host=null;uid=family=data=null;loading=false;}
 async function request(body){
  const v=serial,s=await deps.getClient().auth.getSession();if(!current(v)||s.error||s.data?.session?.user?.id!==uid||!s.data.session.access_token)throw Error('Session');controller=new AbortController();
  const r=await fetchImpl('/api/billing-address'+(body?'':'?family_id='+family),{method:body?'POST':'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]),headers:{Authorization:'Bearer '+s.data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const result=await r.json();if(!current(v))throw Error('Stale');if(!r.ok){const e=Error(result.error==='BILLING_ADDRESS_CHANGED'?'L’adresse a changé depuis l’ouverture. Actualise avant de la modifier.':result.error==='BILLING_ADDRESS_INVALID'?'Vérifie l’adresse et le code postal.':'Enregistrement non confirmé. Vérifie la même opération.');e.code=result.error;e.known=[400,404,409].includes(r.status);throw e;}
  if(result.mode!=='test'||!/^[a-f0-9]{32}$/.test(result.revision||''))throw Error('Invalid');return result;
 }
 async function load(){if(loading||!host?.isConnected)return;loading=true;data=null;paint();const v=serial;try{const r=await request();if(!current(v))return;if(r.ownerId!==uid||r.familyId!==family)throw Error('Foreign address');data=r;}catch{}finally{if(current(v)){loading=false;paint();}}}
 function edit(){
  if(!data||!deps.isWritable())return;dialog?.remove();const v=serial,base=data,details=base.details||{street:'',postalCode:'',city:'',country:'France',addressOpposed:false};
  const box=node('dialog',undefined,'naitea-manual-dialog naitea-invoice-dialog');box.setAttribute('aria-labelledby','naiteaFamilyBillingTitle');const title=node('h2','Adresse de facturation');title.id='naiteaFamilyBillingTitle';box.append(title,node('p','Ces coordonnées préremplissent les prochaines factures. Elles restent privées et ne changent pas l’adresse d’une séance à domicile.','fine'));
  const form=node('form');form.id='naiteaFamilyBillingForm';const controls=[];
  const field=(label,key,max=200)=>{const wrap=node('label',undefined,'field'),input=node('input');input.name=key;input.id='naiteaFamilyBilling-'+key;input.setAttribute('aria-label',label);input.value=details[key];input.maxLength=max;wrap.htmlFor=input.id;wrap.append(node('span',label),input);form.append(wrap);controls.push(input);return input;};
  const street=field('Adresse de facturation','street'),postal=field('Code postal','postalCode',5),city=field('Ville','city');postal.pattern='[0-9]{5}';postal.inputMode='numeric';
  const label=node('label',undefined,'naitea-invoice-check'),opposed=node('input');opposed.type='checkbox';opposed.checked=details.addressOpposed;label.append(opposed,node('span','La famille s’oppose à communiquer son adresse de facturation.'));form.append(label);
  const update=()=>{for(const i of controls){i.disabled=opposed.checked;i.required=!opposed.checked;}};opposed.addEventListener('change',update);update();
  const status=node('p','');status.setAttribute('role','status');const actions=node('div',undefined,'naitea-manual-actions'),close=button('Fermer',()=>{box.remove();dialog=null;}),save=node('button','Enregistrer l’adresse','btn');save.type='submit';actions.append(close,save);form.append(status,actions);box.append(form);doc.body.append(box);dialog=box;
  let busy=false,payload=null;box.addEventListener('cancel',e=>{e.preventDefault();if(!busy){box.remove();dialog=null;}});
  form.addEventListener('submit',async e=>{
   e.preventDefault();e.stopImmediatePropagation();if(busy||!current(v))return;if(!payload){if(!form.reportValidity())return;payload={family_id:family,expected_revision:base.revision,details:{street:opposed.checked?'':street.value.trim(),postalCode:opposed.checked?'':postal.value.trim(),city:opposed.checked?'':city.value.trim(),country:'France',addressOpposed:opposed.checked}};}
   busy=true;for(const input of form.elements)input.disabled=true;status.textContent='Enregistrement…';
   try{const result=await request(payload);if(!current(v))return;if(!['SAVED','ALREADY_SAVED'].includes(result.code))throw Error('Invalid');box.remove();dialog=null;await load();}
   catch(error){if(!current(v)||dialog!==box)return;status.textContent=error.message;if(error.known){payload=null;if(error.code==='BILLING_ADDRESS_CHANGED'){box.remove();dialog=null;await load();return;}for(const input of form.elements)input.disabled=false;update();}else save.textContent='Vérifier cet enregistrement';}
   finally{busy=false;save.disabled=close.disabled=false;}
  });box.showModal();street.focus();
 }
 function paint(){
  if(!host?.isConnected)return;host.replaceChildren();host.append(node('h3','Adresse de facturation'));const state=node('p',loading?'Chargement de l’adresse…':'');state.setAttribute('role','status');host.append(state);if(loading)return;
  if(!data){state.textContent='L’adresse de facturation n’a pas pu être chargée.';host.append(button('Actualiser l’adresse',load));return;}
  if(data.details){host.append(node('p',data.details.addressOpposed?'Opposition de la famille enregistrée.':[data.details.street,data.details.postalCode+' '+data.details.city,data.details.country].join('\n'),'naitea-billing-address-value'));if(data.source==='invoice')host.append(node('p','Reprise de la dernière facture de cette famille.','fine'));}
  else host.append(node('p','Aucune adresse de facturation enregistrée.'));
  if(deps.isWritable())host.append(button(data.details?'Modifier l’adresse de facturation':'Ajouter une adresse de facturation',edit));
 }
 function mount(target,fid){const owner=deps.getOwner();if(!UUID.test(owner||'')||!UUID.test(fid||''))return;if(owner!==uid||family!==fid)reset();uid=owner;family=fid;host=target;if(!deps.isCurrent(uid,family))return;if(data||loading)paint();else load();}
 browser.addEventListener('pagehide',reset);return {mount,reset};
}
const api={create};if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaFamilyBillingAddress=api;
})(globalThis);
