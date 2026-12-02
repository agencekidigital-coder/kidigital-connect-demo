(function(root){'use strict';
 const core=root.NaiteaProfessionalPage;if(!core)return;
 function append(form,stored={}){
  const section=document.createElement('fieldset');section.className='naitea-profile-details';
  const legend=document.createElement('legend');legend.textContent='Ma présentation et mes réseaux';section.append(legend);
  const labels={job:'Mon métier',city:'Ville et secteur',headline:'Phrase de présentation',approach:'Mon approche',specialties:'Spécialités (séparées par des virgules)',audiences:'Publics accompagnés (séparés par des virgules)',languages:'Langues (séparées par des virgules)',hours:'Horaires et lieux habituels',areas:'Zone d’intervention',qualifications:'Formations et spécialisations (une par ligne)',accessibility:'Accueil et accessibilité',cancellation:'Conditions d’annulation et de report',cancellationURL:'Lien vers ma politique d’annulation (https://)',instagram:'Instagram (https://)',facebook:'Facebook (https://)',tiktok:'TikTok (https://)',linkedin:'LinkedIn (https://)',whatsapp:'WhatsApp avec indicatif pays (ex. +33…)'};
  for(const [key,label]of Object.entries(labels)){
   const wrap=document.createElement('label');wrap.textContent=label;
   const multi=['approach','hours','areas','qualifications','accessibility','cancellation'].includes(key);
   const input=document.createElement(multi?'textarea':'input');input.name='detail_'+key;input.maxLength=core.fields[key]||3000;
   if(multi)input.rows=4;else input.type=['cancellationURL','instagram','facebook','tiktok','linkedin'].includes(key)?'url':key==='whatsapp'?'tel':'text';
   const value=core.lists.includes(key)?(stored[key]||[]).join(', '):stored[key]||'';
   if(multi)input.textContent=value;else input.setAttribute('value',value);
   wrap.append(input);section.append(wrap);
  }
  const note=document.createElement('p');note.className='fine';note.textContent='Renseigne uniquement des informations professionnelles destinées à être publiques. Les adresses de familles et les renseignements de santé n’ont pas leur place dans cette fiche.';section.append(note);form.append(section);
 }
 function read(form,stored={}){
  const fd=new FormData(form),value={...stored};
  for(const key of [...Object.keys(core.fields),...core.lists])if(fd.has('detail_'+key)){
   const raw=String(fd.get('detail_'+key)||'');value[key]=core.lists.includes(key)?raw.split(',').map(x=>x.trim()).filter(Boolean):raw;
  }
  return core.details(value);
 }
 function changed(){root.dispatchEvent(new CustomEvent('naitea:professional-saved'));try{const channel=new BroadcastChannel('naitea-professional-page');channel.postMessage('refresh');channel.close();}catch{}}
 root.NaiteaProfileEditor={append,read,changed};
})(globalThis);
