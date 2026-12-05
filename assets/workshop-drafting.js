/* Only public workshop metadata goes to the drafting endpoint. No automatic save. */
(function(root){
 'use strict';
 function attach({form,client,owner,isCurrent,task='workshop'}){
  const description=form.elements.description;if(!description)return;
  const service=task==='service',offer=service?'accompagnement':'atelier',formatter=root.NaiteaOfferDescription;
  const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value)e.textContent=value;if(cls)e.className=cls;return e;};
  const button=(label,action)=>{const b=node('button',label,'btn secondary');b.type='button';b.addEventListener('click',action);return b;};
  const box=node('section',undefined,'naitea-ai-drafting'),state=node('p'),proposal=node('div',undefined,'naitea-ai-proposal'),actions=node('div',undefined,'naitea-ai-actions');let text='',busy=false;
  state.setAttribute('role','status');proposal.hidden=actions.hidden=true;
  const valid=()=>form.isConnected&&isCurrent();
  const generate=button('Aide à la rédaction IA',async()=>{
   if(busy||!valid())return;
   const title=form.elements.title.value.trim(),category=service?'':form.elements.category.value==='__custom'?form.elements.customCategory?.value.trim():form.elements.category.value;
   if(!title||!service&&!category){state.textContent=service?'Renseigne d’abord le nom de ton accompagnement.':'Renseigne d’abord le titre et la catégorie de ton atelier.';return;}
   const audiences=service?String(form.elements.audience.value||'').split(' · ').filter(Boolean):[...form.querySelectorAll('[name="target_audiences"]:checked,[name="targetAudience"]:checked,[name="audiences"]:checked')].map(e=>e.value);
   busy=true;generate.disabled=true;generate.dataset.aiBusy='true';state.textContent='Préparation de ta proposition…';
   try{
    const r=await client.auth.getSession();if(!valid()||r.error||r.data?.session?.user?.id!==owner||!r.data.session.access_token)throw Error('Reconnecte-toi pour utiliser l’aide IA.');
    const response=await fetch(service?'/api/service-description':'/api/workshop-description',{method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(35000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+r.data.session.access_token},body:JSON.stringify({title,...(!service?{category}:{}),audiences,consent:true})}),result=await response.json();if(!valid())return;
    if(!response.ok)throw Error(result.error||'La proposition n’a pas pu être préparée.');
    if(result.ownerId!==owner||result.generatedBy!=='ai'||typeof result.text!=='string'||!result.text.trim())throw Error('La proposition n’a pas pu être vérifiée.');
    text=result.text;if(formatter){proposal.innerHTML=formatter.render(text);proposal.classList.add('naitea-formatted-description');}else proposal.textContent=text;proposal.hidden=actions.hidden=false;state.textContent='Proposition à relire et personnaliser. Ta description actuelle reste conservée tant que tu ne cliques pas sur « Utiliser cette proposition ».';
   }catch(error){if(valid())state.textContent=error.name==='TimeoutError'?'La préparation prend trop de temps. Ta description est conservée. Réessaie.':error.message||'L’aide IA est indisponible. Ta description est conservée.';}
   finally{busy=false;generate.dataset.aiBusy='false';if(valid())generate.disabled=form.dataset.panelSaving==='true';}
  });
  actions.append(button('Utiliser cette proposition',()=>{
   if(!valid()||!text)return;
   if(description.value.trim()&&!root.confirm('Remplacer ta description actuelle par cette proposition ?'))return;
   description.value=text;description.dispatchEvent(new Event('input',{bubbles:true}));proposal.hidden=actions.hidden=true;state.textContent='Proposition insérée. Relis et adapte le texte, puis enregistre ton '+offer+'.';
  }),button('Écarter la proposition',()=>{text='';proposal.textContent='';proposal.hidden=actions.hidden=true;state.textContent='Ta description est conservée.';}));
  box.append(node('p','Prépare un brouillon à partir du '+(service?'nom et du public de ton accompagnement':'titre, de la catégorie et du public de ton atelier')+' avec l’IA de Cloudflare. Renseigne uniquement des informations publiques, sans coordonnées ni données de santé.'),generate,state,proposal,actions);description.closest('.field').append(box);
 }
 root.NaiteaWorkshopDrafting={attach};
})(globalThis);
