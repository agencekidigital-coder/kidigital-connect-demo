/* Descriptions keep a text representation in storage. Only this small escaped
   formatting vocabulary becomes HTML, in both the editor and public pages. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaOfferDescription=api;})(globalThis,function(){
 'use strict';
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const normalize=value=>String(value??'').replace(/\r\n?/g,'\n');
 const inline=value=>escape(value).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_\n]+)__/g,'<strong>$1</strong>').replace(/\*\*/g,'');
 function render(value){
  const result=[],paragraph=[];let list='';
  const flush=()=>{if(paragraph.length){result.push('<p>'+paragraph.map(inline).join('<br>')+'</p>');paragraph.length=0;}};
  const close=()=>{if(list){result.push('</'+list+'>');list='';}};
  for(const line of normalize(value).split('\n')){
   if(!line.trim()){flush();close();continue;}
   const bullet=/^\s*(?:([-*•])\s+|\d+[.)]\s+)(.*)$/.exec(line),heading=/^\s*#{1,6}\s+(.+)$/.exec(line);
   if(bullet){flush();const tag=bullet[1]?'ul':'ol';if(list!==tag){close();result.push('<'+tag+'>');list=tag;}result.push('<li>'+inline(bullet[2])+'</li>');continue;}
   close();if(heading){flush();result.push('<p><strong>'+inline(heading[1]).replace(/<\/?strong>/g,'')+'</strong></p>');}else paragraph.push(line);
  }
  flush();close();return result.join('');
 }
 const plain=value=>normalize(value).replace(/^\s*#{1,6}\s+/gm,'').replace(/\*\*|__/g,'');
 function fromDOM(editor){
  const text=node=>{
   if(node.nodeType===3)return node.nodeValue.replace(/\u00a0/g,' ');
   if(node.nodeType!==1||['SCRIPT','STYLE','IFRAME','OBJECT','IMG'].includes(node.nodeName))return '';
   if(node.nodeName==='BR')return '\n';
   const value=[...node.childNodes].map(text).join('');
   if(node.nodeName==='LI')return '- '+value.trim()+'\n';
   if(['UL','OL'].includes(node.nodeName))return '\n'+value+'\n';
   if(['P','DIV'].includes(node.nodeName))return value+'\n\n';
   if(['STRONG','B'].includes(node.nodeName)||Number(node.style?.fontWeight)>=600||node.style?.fontWeight==='bold')return value.split('\n').map(s=>s.trim()?'**'+s+'**':s).join('\n');
   return value;
  };
  return [...editor.childNodes].map(text).join('').replace(/\*\*\*\*/g,'').replace(/\n{3,}/g,'\n\n').trim();
 }
 function attach(source){
  if(!source||source.dataset.descriptionEditor)return;
  source.dataset.descriptionEditor='true';const doc=source.ownerDocument,form=source.form;
  const wrapper=doc.createElement('div'),toolbar=doc.createElement('div'),bold=doc.createElement('button'),editor=doc.createElement('div'),status=doc.createElement('p');
  wrapper.className='naitea-description-field';toolbar.className='naitea-description-toolbar';editor.className='naitea-description-editor naitea-formatted-description';status.className='naitea-description-validation';status.setAttribute('role','status');
  editor.contentEditable='true';editor.setAttribute('role','textbox');editor.setAttribute('aria-multiline','true');editor.id=(source.id||form.id+'-description')+'-editor';
  const label=source.closest('.field')?.querySelector('label');if(label){label.id=editor.id+'-label';editor.setAttribute('aria-labelledby',label.id);label.addEventListener('click',()=>editor.focus());}else editor.setAttribute('aria-label','Description');
  const required=source.required,max=source.maxLength>0?source.maxLength:5000;editor.setAttribute('aria-required',String(required));source.required=false;source.hidden=true;source.classList.add('naitea-description-source');
  bold.type='button';bold.className='btn secondary';bold.textContent='Gras';bold.setAttribute('aria-label','Mettre la sélection en gras');bold.setAttribute('aria-pressed','false');
  bold.addEventListener('pointerdown',e=>e.preventDefault());
  let syncing=false;
  const valid=()=>{const ok=source.value.length<=max&&(!required||plain(source.value).trim());editor.setAttribute('aria-invalid',String(!ok));status.textContent=ok?'':source.value.length>max?'Raccourcis la description à '+max+' caractères maximum.':'Renseigne la description.';return !!ok;};
  const sync=()=>{syncing=true;source.value=fromDOM(editor);source.dispatchEvent(new Event('input',{bubbles:true}));syncing=false;valid();bold.setAttribute('aria-pressed',String(doc.queryCommandState?.('bold')===true));};
  bold.addEventListener('click',()=>{if(source.disabled)return;editor.focus();doc.execCommand('bold',false);sync();});
  editor.addEventListener('input',()=>{if(!source.disabled)sync();});
  const paste=(event,value)=>{event.preventDefault();if(source.disabled)return;const selection=doc.getSelection();if(!selection?.rangeCount||!editor.contains(selection.anchorNode))return;const range=selection.getRangeAt(0);range.deleteContents();const template=doc.createElement('template');template.innerHTML=render(value);const last=template.content.lastChild;range.insertNode(template.content);if(last){range.setStartAfter(last);range.collapse(true);selection.removeAllRanges();selection.addRange(range);}sync();};
  editor.addEventListener('paste',event=>paste(event,event.clipboardData?.getData('text/plain')||''));
  editor.addEventListener('drop',event=>{event.preventDefault();});
  source.addEventListener('input',()=>{if(!syncing){editor.innerHTML=render(source.value);valid();}});
  const disabled=()=>{editor.contentEditable=String(!source.disabled);bold.disabled=source.disabled;};
  new MutationObserver(disabled).observe(source,{attributes:true,attributeFilter:['disabled']});
  form.addEventListener('submit',event=>{if(!valid()){event.preventDefault();event.stopImmediatePropagation();editor.focus();}},true);
  toolbar.append(bold);wrapper.append(toolbar,editor,status);source.after(wrapper);editor.innerHTML=render(source.value);disabled();
  return {editor,sync};
 }
 return {render,plain,normalize,fromDOM,attach};
});
