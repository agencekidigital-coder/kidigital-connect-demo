/* Local beta help and user-reviewed feedback. No report upload or private context capture. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
 else{root.NaiteaBetaGuide=api;const start=()=>{api.startFeedback(root.document,root);api.startHelpLinks(root.document,root);};if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',start,{once:true});else start();}
})(globalThis,function(){
'use strict';
const AREAS=Object.freeze({compte:'Connexion et compte',offers:'Accompagnements',disponibilites:'Disponibilités',rendezvous:'Agenda et rendez-vous',ateliers:'Ateliers',familles:'Familles',facturation:'Facturation',communication:'Communication et studio',autre:'Autre'});
const SECTIONS=Object.freeze(['dashboard','personnaliser','offers','disponibilites','rendezvous','ateliers','familles','facturation','communication']);
const DEVICES=Object.freeze({ordinateur:'Ordinateur',telephone:'Téléphone',tablette:'Tablette'});
function sectionFromURL(value){try{const u=new URL(value);if(!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))||u.username||u.password||u.hash)return '';return /^\/pro\/?$/.test(u.pathname)&&[...u.searchParams.keys()].length===1&&u.searchParams.getAll('section').length===1&&SECTIONS.includes(u.searchParams.get('section'))?u.searchParams.get('section'):'';}catch{return '';}}
function redact(value){return value.replace(/\b(?:sb_secret_|sk_live_|sk_test_|whsec_)[A-Za-z0-9_-]+/gi,'[accès masqué]').replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[jeton masqué]').replace(/((?:access_token|refresh_token|token|password|code)\s*[=:]\s*)[^\s&#]+/gi,'$1[masqué]');}
function report(fields,now=new Date()){
 if(!fields||!Object.hasOwn(AREAS,fields.area)||!Object.hasOwn(DEVICES,fields.device))throw Error('Choisis une rubrique et un appareil.');
 const clean=(key,max,required=false)=>{const s=typeof fields[key]==='string'?fields[key].normalize('NFC').trim():'';if(s.length>max||required&&!s||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s))throw Error('Vérifie les champs du rapport.');return redact(s);};
 const goal=clean('goal',1000,true),observed=clean('observed',1000,true),steps=clean('steps',1500);
 const date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(now));
 return ['Retour sur la bêta Naïtea','Date : '+date+' (heure de Paris)','Rubrique : '+AREAS[fields.area],'Appareil : '+DEVICES[fields.device],'','Ce que je voulais faire',goal,'','Ce qui s’est passé',observed,...(steps?['','Étapes pour reproduire',steps]:[])].join('\n');
}
function mailURL(text){if(typeof text!=='string'||text.length>5000)throw Error('Invalid report');return 'mailto:contact@naitea.fr?'+new URLSearchParams({subject:'Retour sur la bêta Naïtea',body:text}).toString();}
function startFeedback(doc,browser){
 const form=doc.getElementById('betaFeedbackForm');if(!form||form.dataset.ready)return;form.dataset.ready='true';
 const preview=doc.getElementById('betaFeedbackPreview'),text=doc.getElementById('betaFeedbackText'),status=doc.getElementById('betaFeedbackStatus'),mail=doc.getElementById('betaFeedbackMail');let current='',objectURL=null;
 const clear=()=>{current='';text.value='';preview.hidden=true;status.textContent='';mail.href='mailto:contact@naitea.fr';if(objectURL){browser.URL.revokeObjectURL(objectURL);objectURL=null;}};
 form.addEventListener('input',clear);form.addEventListener('change',clear);
 form.addEventListener('submit',event=>{event.preventDefault();clear();if(!form.reportValidity())return;try{const fields=Object.fromEntries(new browser.FormData(form));current=report(fields);text.value=current;mail.href=mailURL(current);preview.hidden=false;status.textContent='Rapport préparé sur cet appareil. Vérifie son contenu avant de le partager.';text.focus();}catch(e){status.textContent=e.message;}});
 doc.getElementById('betaFeedbackCopy').addEventListener('click',async()=>{if(!current)return;const value=current;try{await browser.navigator.clipboard.writeText(value);if(current===value)status.textContent='Rapport copié. Tu peux le coller dans ton message.';}catch{if(current===value){text.focus();text.select();status.textContent='Sélectionne le rapport et copie-le depuis ton appareil.';}}});
 doc.getElementById('betaFeedbackDownload').addEventListener('click',()=>{if(!current)return;if(objectURL)browser.URL.revokeObjectURL(objectURL);objectURL=browser.URL.createObjectURL(new browser.Blob([current],{type:'text/plain;charset=utf-8'}));const a=doc.createElement('a');a.href=objectURL;a.download='retour-beta-naitea.txt';doc.body.append(a);a.click();a.remove();status.textContent='Rapport téléchargé. Aucun envoi automatique.';});
 doc.addEventListener('naitea:account-cleared',()=>{form.reset();clear();});browser.addEventListener('pagehide',()=>{form.reset();clear();});
 doc.getElementById('betaFeedbackFields').disabled=false;
}
function startHelpLinks(doc,browser){
 if(!/^\/pro\/?$/.test(browser.location.pathname))return;
 const add=nav=>{if(!nav||nav.querySelector('[data-beta-help]'))return;const box=doc.createElement('div');box.className='naitea-beta-help';box.dataset.betaHelp='true';for(const [label,hash]of [['Guide de démarrage',''],['Faire un retour','#retours']]){const a=doc.createElement('a');a.textContent=label;a.href='/bienvenue.html'+hash;a.target='_blank';a.rel='noopener';box.append(a);}nav.append(box);};
 const sidebar=doc.querySelector('.sidebar');add(sidebar?.querySelector('.nav'));if(sidebar){const observer=new browser.MutationObserver(()=>add(sidebar.querySelector('.nav')));observer.observe(sidebar,{childList:true,subtree:true});}
 const modal=doc.getElementById('modalHost');if(modal){const observer=new browser.MutationObserver(()=>add(modal.querySelector('.modalbody .nav')));observer.observe(modal,{childList:true,subtree:true});}
}
return Object.freeze({AREAS,SECTIONS,sectionFromURL,redact,report,mailURL,startFeedback,startHelpLinks});
});
