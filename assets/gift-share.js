/* Dedicated public model preview: no account SDK, local storage or analytics. */
(async()=>{
 'use strict';const P=NaiteaPlatformTools,S=NaiteaGiftStudio,B=BerceauTools,form=document.getElementById('giftShareForm'),card=document.getElementById('giftShareCard'),status=document.getElementById('giftShareStatus'),query=new URLSearchParams(location.search);
 document.body.classList.toggle('gift-share-embed',query.get('embed')==='1');
 const fragment=new URLSearchParams(location.hash.slice(1)),token=fragment.get('cadeaux'),slug=fragment.get('modele');let p;
 if(slug){try{if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(slug))throw Error();const response=await fetch('/api/gift-models',{headers:{'X-Naitea-Gift-Model':slug},credentials:'omit',cache:'no-store',redirect:'error'});if(!response.ok)throw Error();const result=await response.json();if(!NaiteaGiftPublication.valid(result.document))throw Error();p=result.document;}catch{status.textContent='Ce modèle partagé est indisponible. Demande un nouveau lien à la professionnelle.';return;}}else p=P.decodeGift(token);
 if(!p){status.textContent='Ce lien de bon cadeau est incomplet ou invalide. Demande un nouveau lien à la professionnelle.';return;}
 document.getElementById('giftShareTitle').textContent='Le bon cadeau de '+(p.business||p.professional||'votre professionnelle');
 const select=document.getElementById('giftShareOffer'),offers=p.offers.filter(o=>o.price>=5&&o.price<=1000),wanted=query.get('offre');
 if(wanted&&!offers.some(o=>o.id===wanted)){status.textContent='Cette prestation ne figure pas dans ce modèle. Demande un nouveau lien à la professionnelle.';return;}
 const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);};
 option('','Un montant au choix');offers.forEach(o=>option(o.id,o.title));select.value=wanted||'';form.hidden=false;status.textContent='Modèle de démonstration. Utilise des prénoms fictifs pour cet essai.';
 function current(){const offer=offers.find(o=>o.id===select.value),amount=offer?Math.round(offer.price*100):Math.round((p.config.amounts[0]||30)*100);return{gift:{recipient:form.elements.recipient.value,buyerName:form.elements.sender.value,message:form.elements.message.value,valueCents:amount,code:'DEMO-EXEMPLE',expiresAt:B.expiresInMonths(new Date(),p.config.months),scope:{offers:p.config.offers,workshops:p.config.workshops},professional:p.business},label:offer?.title||'Ateliers et accompagnements au choix'};}
 function paint(){const {gift,label}=current();card.innerHTML=S.render(NaiteaGiftPublication.displayDesign(p.design),gift,label);}
 form.addEventListener('input',paint);form.addEventListener('change',paint);
 form.addEventListener('submit',async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;try{await document.fonts.ready;const {gift,label}=current(),blob=await S.exportPNG(p.design,gift,label),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Naitea-bon-cadeau-exemple.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);status.textContent='Exemple téléchargé. Ce bon de démonstration n’a aucune valeur réelle.';}catch(error){status.textContent=error.message;}finally{button.disabled=false;}});paint();
})();
