/* Professional forms use the document scroll, including the legacy editor tools. */
(function(root){
 'use strict';
 let installed=false,app,host,trigger,position=0,opened=false;
 function sync(){
  if(!app||!host)return;
  opened=host.childElementCount>0;
  app.hidden=opened;host.hidden=!opened;
  host.setAttribute('role','main');
 }
 function begin(){
  if(!opened){trigger=document.activeElement;position=root.scrollY;}
  app.after(host);host.classList.add('main','naitea-inline-page');
 }
 function focus(){sync();root.scrollTo({top:0,behavior:'instant'});const heading=host.querySelector('h2,h1');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}
 function restore(){sync();if(!host.childElementCount){root.scrollTo({top:position,behavior:'instant'});if(trigger?.isConnected)trigger.focus({preventScroll:true});}}
 function mayLeave(){
  if(host.querySelector('form[data-panel-saving="true"]'))return false;
  return !host.querySelector('form[data-panel-dirty="true"]')||root.confirm('Quitter ce formulaire sans enregistrer tes modifications ?');
 }
 function install({showModal,closeModal}){
  if(installed)return;app=document.getElementById('app');host=document.getElementById('modalHost');if(!app||!host)return;
  installed=true;sync();
  const close=(...args)=>{closeModal(...args);restore();};
  const userClose=()=>{
   if(!mayLeave())return false;
   const native=host.querySelector(':scope>.naitea-inline-content');
   if(native){native.dispatchEvent(new Event('cancel',{cancelable:true}));if(native.isConnected)return false;}
   close();return true;
  };
  const show=(...args)=>{
   begin();showModal(...args);
   const panel=host.querySelector('.modal');
   if(panel){panel.setAttribute('role','region');panel.removeAttribute('aria-modal');host.replaceChildren(panel);}
   focus();
  };
  for(const name of ['input','change'])document.addEventListener(name,event=>{const form=event.target.closest?.('form');if(form&&host.contains(form))form.dataset.panelDirty='true';},true);
  document.addEventListener('click',event=>{
   if(!host.childElementCount)return;
   const target=event.target.closest?.('[data-nav],[data-action="close-modal"]');if(!target)return;
   if(!userClose()){event.preventDefault();event.stopImmediatePropagation();return;}
  },true);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&host.childElementCount){event.preventDefault();event.stopImmediatePropagation();userClose();}},true);
  root.addEventListener('beforeunload',event=>{if(host.querySelector('form[data-panel-dirty="true"]')){event.preventDefault();event.returnValue='';}});
  // Some older tools retained a reference to the original modal function.
  // Normalize those calls too, before the next browser paint.
  new MutationObserver(()=>{
   const legacy=host.querySelector(':scope>.modalback>.modal');
   if(legacy){begin();legacy.setAttribute('role','region');legacy.removeAttribute('aria-modal');host.replaceChildren(legacy);focus();}
   else if(opened&&!host.childElementCount)restore();else sync();
  }).observe(host,{childList:true});
  return {show,close};
 }
 function open(element){
  if(!installed)return false;
  begin();element.removeAttribute('open');element.setAttribute('role','region');element.removeAttribute('aria-modal');element.classList.add('naitea-inline-content');host.replaceChildren(element);focus();return true;
 }
 function remove(element){const here=installed&&host.contains(element);element?.remove();if(here)restore();}
 root.NaiteaWorkspacePanels={install,open,remove};
})(globalThis);
