/* Declared test settlements. Retry the same request after an uncertain response. */
(function(root){
'use strict';
const METHODS={cash:'Espèces',bank_transfer:'Virement',cheque:'Chèque',card_terminal:'Carte sur terminal externe'};
const REASONS={amount_error:'Erreur de montant',date_error:'Erreur de date',method_error:'Erreur de mode de règlement',duplicate:'Déclaration en double',not_received:'Règlement non reçu'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const money=v=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(v/100);
function cents(value){const match=/^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(value).trim());if(!match)throw Error('Indique un montant valide, avec deux décimales maximum.');const amount=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));if(amount<1||amount>1_000_000_000)throw Error('Indique un montant supérieur à zéro.');return amount;}
function today(){const p=Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return p.year+'-'+p.month+'-'+p.day;}
function create(deps){
 const doc=deps.document||root.document,browser=deps.browser||root,fetchImpl=deps.fetchImpl||((...args)=>browser.fetch(...args));
 let dialog=null,serial=0,controller=null,state=null;
 const node=(tag,value,cls)=>{const e=doc.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e;};
 function reset(){serial++;controller?.abort();controller=null;if(root.NaiteaWorkspacePanels)root.NaiteaWorkspacePanels.remove(dialog);else dialog?.remove();dialog=null;state=null;}
 function close(refresh=false){const trigger=state?.trigger,uncertain=state?.uncertain;reset();if(trigger?.isConnected)trigger.focus();if(refresh||uncertain)deps.onRefresh('Vérifie le relevé avant une nouvelle déclaration.');}
 function open(row,correct=false){
  reset();const owner=deps.getOwner();if(!UUID.test(owner||'')||!deps.isCurrent(owner))return;
  const version=serial;state={row,correct,owner,trigger:doc.activeElement,requestId:browser.crypto.randomUUID(),payload:null,busy:false,uncertain:false};
  dialog=node('dialog',undefined,'naitea-manual-dialog');dialog.id='naiteaManualReceiptDialog';dialog.setAttribute('aria-labelledby','naiteaManualReceiptTitle');
  const title=node('h2',correct?'Corriger une déclaration':'Enregistrer un règlement sur place');title.id='naiteaManualReceiptTitle';
  const summary=node('div',undefined,'naitea-manual-summary');summary.append(node('strong',row.title));if(row.familyName)summary.append(node('p',row.familyName));
  summary.append(node('p','Prestation le '+new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'}).format(new Date(row.startsAt))));
  summary.append(node('p',correct?'Déclaration d’origine : '+money(row.amountCents):'Solde à recevoir : '+money(row.balanceDueCents)));
  const form=node('form');form.id='naiteaManualReceiptForm';
  const field=(label,id,input)=>{const wrap=node('label',undefined,'field');wrap.htmlFor=id;input.id=id;input.setAttribute('aria-label',label);wrap.append(node('span',label),input);form.append(wrap);return input;};
  const select=(values,placeholder)=>{const e=node('select');const first=node('option',placeholder);first.value='';e.append(first);for(const [value,label] of Object.entries(values)){const option=node('option',label);option.value=value;e.append(option);}e.required=true;return e;};
  let amount,date,method,reason;
  if(correct){reason=field('Motif de correction','naiteaManualReason',select(REASONS,'Choisir un motif'));form.append(node('p','Cette action annule une déclaration erronée dans le suivi de test. Elle ne rembourse aucun argent et conserve l’opération d’origine.','fine'));}
  else{
   amount=node('input');amount.type='text';amount.inputMode='decimal';amount.required=true;amount.maxLength=12;amount.value=(row.balanceDueCents/100).toFixed(2).replace('.',',');field('Montant reçu (€)','naiteaManualAmount',amount);
   date=node('input');date.type='date';date.required=true;date.min='2000-01-01';date.max=today();date.value=today();field('Date du règlement déclaré','naiteaManualDate',date);
   method=field('Mode de règlement','naiteaManualMethod',select(METHODS,'Choisir un mode de règlement'));
   form.append(node('p','Déclaration de test saisie par tes soins. Aucun paiement réel ni débit n’est déclenché.','fine'));
   if(row.estimated)form.append(node('p','Le tarif historique n’est pas disponible. Le total estimé de '+money(row.totalCents)+' sera conservé pour cette réservation.','fine'));
  }
  const status=node('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  form.addEventListener('input',()=>{if(state&&!state.busy&&!state.uncertain)status.textContent='';});
  const actions=node('div',undefined,'naitea-manual-actions'),back=node('button','Fermer','btn secondary'),submit=node('button',correct?'Annuler cette déclaration de test':'Enregistrer le règlement de test','btn');back.type='button';submit.type='submit';
  back.addEventListener('click',()=>{if(!state?.busy)close();});actions.append(back,submit);form.append(status,actions);dialog.append(title,summary,form);doc.body.append(dialog);
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(!state?.busy)close();});
  form.addEventListener('submit',async event=>{
   event.preventDefault();event.stopImmediatePropagation();if(!state||state.busy||serial!==version||!deps.isCurrent(owner))return;
   if(!state.payload){
    try{
     if(!form.reportValidity())return;
     if(correct)state.payload={entry_id:row.id,reason:reason.value,request_id:state.requestId};
     else{const value=cents(amount.value);if(value>row.balanceDueCents)throw Error('Le montant dépasse le solde affiché.');state.payload={kind:row.kind,booking_id:row.bookingId,amount_cents:value,received_on:date.value,method:method.value,expected_due_cents:row.balanceDueCents,request_id:state.requestId};}
    }catch(error){status.textContent=error.message;return;}
   }
   state.busy=true;status.textContent='Enregistrement…';for(const control of form.elements)control.disabled=true;
   let known=false;
   try{
    const session=await deps.getClient().auth.getSession();if(serial!==version||!deps.isCurrent(owner))return;
    if(session.error||session.data?.session?.user?.id!==owner||!session.data.session.access_token)throw Error('Session unavailable');
    controller=new AbortController();
    const response=await fetchImpl('/api/manual-receipts'+(correct?'/correct':''),{method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]),headers:{Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(state.payload)});
    const result=await response.json();if(serial!==version||!deps.isCurrent(owner))return;
    if(!response.ok){
     const errors={MANUAL_INVALID:'Vérifie le montant, la date et le mode de règlement.',INVALID_REQUEST:'Vérifie les informations de la déclaration.',MANUAL_AMOUNT_EXCEEDED:'Le montant dépasse le solde disponible.',MANUAL_BALANCE_CHANGED:'Le solde a changé. Le relevé va être actualisé.',MANUAL_UNAVAILABLE:'Cette réservation ou déclaration n’est plus disponible.',MANUAL_ALREADY_CORRECTED:'Cette déclaration a déjà été corrigée.',MANUAL_UNVERIFIED:'Le règlement initial doit être vérifié avant cette déclaration.',MANUAL_REQUEST_CHANGED:'Cette tentative ne correspond plus aux informations d’origine.',MANUAL_RATE_LIMIT:'La limite de 100 déclarations de test par 24 heures est atteinte. Réessaie plus tard.'};
     if([400,404,409,429].includes(response.status)&&Object.hasOwn(errors,result.error)){
      known=true;if(['MANUAL_BALANCE_CHANGED','MANUAL_UNAVAILABLE','MANUAL_ALREADY_CORRECTED','MANUAL_UNVERIFIED','MANUAL_REQUEST_CHANGED'].includes(result.error)){const message=errors[result.error];reset();deps.onRefresh(message);return;}
      state.payload=null;state.requestId=browser.crypto.randomUUID();status.textContent=errors[result.error];return;
     }
     throw Error('Uncertain response');
    }
    if(result.mode!=='test'||!UUID.test(result.entryId||'')||!(correct?['CORRECTED','ALREADY_CORRECTED']:['RECORDED','ALREADY_RECORDED']).includes(result.code))throw Error('Invalid response');
    const receivedMonth=correct?row.receivedOn.slice(0,7):state.payload.received_on.slice(0,7),message=result.code.startsWith('ALREADY_')?'Cette opération figure déjà dans le relevé. Son état vient d’être actualisé.':correct?'Déclaration corrigée. L’opération d’origine reste dans l’historique.':'Règlement de test enregistré.';reset();browser.dispatchEvent(new Event('naitea-manual-receipt-updated'));deps.onSaved(message,receivedMonth);
   }catch{
    if(serial===version&&state&&deps.isCurrent(owner)){state.uncertain=true;status.textContent='Réponse non confirmée. Vérifie cette même opération pour éviter une deuxième déclaration.';submit.textContent='Vérifier cet enregistrement';back.textContent='Fermer et vérifier le relevé';}
   }finally{
    if(serial===version&&state){state.busy=false;controller=null;submit.disabled=back.disabled=false;if(known&&!state.uncertain)for(const control of form.elements)control.disabled=false;}
   }
  });
  if(!root.NaiteaWorkspacePanels?.open(dialog))dialog.showModal();(correct?reason:amount).focus();
 }
 return {record:row=>open(row),correct:row=>open(row,true),reset,isOpen:()=>!!dialog};
}
const api={create,cents,METHODS,REASONS};if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaManualReceipts=api;
})(globalThis);
