/* Pointer and keyboard controls for the same bounded gift layers used by export. */
(function(root){
 'use strict';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 root.NaiteaGiftCanvasControls={attach(o){
  const {preview,toolbar,host}=o,doc=preview.ownerDocument;
  let position=null,gesture=null,editing=null,disposed=false,pending=false;
  const active=()=>o.canvas().layers.find(l=>l.id===o.selected());
  const svg=()=>preview.querySelector('svg.naitea-imported-gift-canvas');
  const make=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  const spacer=make('div','gift-toolbar-space');preview.before(spacer);
  const add=make('div','gift-canvas-addbar');preview.before(add);
  function button(parent,label,fn,text=label){const b=make('button','',text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.addEventListener('click',fn);parent.append(b);return b;}
  const addFile=make('input');addFile.type='file';addFile.accept='image/png,image/jpeg,image/webp';addFile.hidden=true;add.append(addFile);
  button(add,'Ajouter un texte sur la carte',()=>{o.add('text');queueMicrotask(()=>edit());},'+ Texte');
  button(add,'Ajouter une photo sur la carte',()=>addFile.click(),'+ Photo');
  button(add,'Ajouter une forme sur la carte',()=>o.add('shape'),'+ Forme');
  const palette=make('div','gift-canvas-palette');palette.hidden=true;
  const info=make('p','fine');info.textContent='Ces informations se rempliront automatiquement à la commande.';
  function chooseList(kind){palette.replaceChildren();if(!palette.hidden&&palette.dataset.kind===kind){palette.hidden=true;return;}palette.dataset.kind=kind;palette.hidden=false;
   if(kind==='field'){for(const [id,label]of Object.entries(root.NaiteaGiftTemplate.LABELS))button(palette,label,()=>{o.add('field',id);palette.hidden=true;});palette.append(info);}
   else{const personal=(o.brand()?.pictograms||[]).map(p=>({src:p.src,label:p.name})),list=[...personal,...root.BerceauTools.pictograms].slice(0,24);for(const p of list){const b=button(palette,'Ajouter '+p.label,()=>{o.addImage(p.src,400,400);palette.hidden=true;},'');const image=make('img');image.src=p.src;image.alt=p.label;b.append(image);} }
  }
  button(add,'Ajouter un pictogramme sur la carte',()=>chooseList('icon'),'+ Picto');
  button(add,'Ajouter une information de commande',()=>chooseList('field'),'+ Info');preview.after(palette);if(o.simpleFields)for(const b of add.querySelectorAll('button'))b.hidden=!b.getAttribute('aria-label').includes('information de commande');
  addFile.addEventListener('change',async()=>{const f=addFile.files[0];if(!f)return;const target=o.canvas();pending=true;o.say('Préparation de la photo…');try{const p=await root.NaiteaGiftTemplate.importImage(f,{transparent:f.type!=='image/jpeg',card:false});if(!disposed&&o.current()&&o.canvas()===target){o.addImage(p.image,p.width,p.height);o.say('Photo ajoutée. Enregistre ton modèle pour la conserver.');}}catch(e){if(!disposed&&o.current())o.say(e.message);}finally{pending=false;addFile.value='';}});
  const moveBar=button(toolbar,'Déplacer la barre d’outils',()=>{},'⠿');moveBar.className='gift-toolbar-grip';toolbar.prepend(moveBar);
  moveBar.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();const p=preview.getBoundingClientRect(),r=toolbar.getBoundingClientRect();gesture={kind:'toolbar',pointer:e.pointerId,x:e.clientX,y:e.clientY,left:r.left-p.left,top:r.top-p.top};moveBar.setPointerCapture(e.pointerId);});
  moveBar.addEventListener('keydown',e=>{if(!e.key.startsWith('Arrow'))return;e.preventDefault();const p=preview.getBoundingClientRect(),r=toolbar.getBoundingClientRect(),step=e.shiftKey?30:10;position={x:r.left-p.left+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:r.top-p.top+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)};mark();});
  moveBar.title='Glisse pour déplacer la barre. Double-clique pour la ranger.';moveBar.addEventListener('dblclick',e=>{e.preventDefault();e.stopPropagation();position=null;mark();});
  const editButton=button(toolbar,'Modifier le texte directement',()=>edit(),'Écrire');
  const font=make('select');font.setAttribute('aria-label','Police de cet élément');for(const [id,label]of [['serif','Titres de ma charte'],['sans','Textes de ma charte']]){const n=make('option','',label);n.value=id;font.append(n);}toolbar.append(font);font.addEventListener('change',()=>o.change(l=>l.font=font.value));
  const size=make('input');size.type='number';size.min='10';size.max='90';size.setAttribute('aria-label','Taille du texte');size.className='gift-inline-size';toolbar.append(size);size.addEventListener('change',()=>o.change(l=>l.fontSize=clamp(Number(size.value)||28,10,90)));
  const color=make('input');color.type='color';color.setAttribute('aria-label','Couleur de cet élément');toolbar.append(color);color.addEventListener('input',()=>o.change(l=>l.color=color.value));
  const swatches=make('div','gift-brand-colors');swatches.setAttribute('role','group');swatches.setAttribute('aria-label','Couleurs de ma charte');toolbar.append(swatches);let colorSignature='';
  function brandColors(l){const list=root.NaiteaBrandTools.colors(o.brand()),signature=JSON.stringify(list);if(signature!==colorSignature){colorSignature=signature;swatches.replaceChildren();for(const item of list){const b=button(swatches,item.label+' de ma charte : '+item.value,()=>o.change(layer=>layer.color=item.value),'');b.className='gift-brand-swatch';b.dataset.brandColor=item.value;b.style.backgroundColor=item.value;}}swatches.hidden=l.type==='image';for(const b of swatches.children)b.setAttribute('aria-pressed',String(b.dataset.brandColor.toLowerCase()===l.color.toLowerCase()));}
  const bold=button(toolbar,'Mettre en gras',()=>o.change(l=>l.bold=!l.bold),'G');
  const align=button(toolbar,'Changer l’alignement',()=>o.change(l=>l.align=l.align==='left'?'center':l.align==='center'?'right':'left'),'≡');
  const duplicate=button(toolbar,'Dupliquer cet élément',()=>o.duplicate(),'⧉');duplicate.hidden=o.simpleFields===true;
  const shape=make('select');shape.setAttribute('aria-label','Type de forme');for(const [id,label]of [['rect','Rectangle'],['circle','Rond'],['line','Trait']]){const n=make('option','',label);n.value=id;shape.append(n);}toolbar.append(shape);shape.addEventListener('change',()=>o.change(l=>l.shape=shape.value));
  const selection=make('div','gift-canvas-selection');selection.hidden=true;preview.append(selection);
  for(const direction of ['nw','ne','sw','se']){const h=button(selection,'Redimensionner depuis le coin '+({nw:'haut gauche',ne:'haut droit',sw:'bas gauche',se:'bas droit'}[direction]),()=>{},'');h.dataset.canvasHandle=direction;h.className='gift-canvas-handle '+direction;h.addEventListener('pointerdown',e=>beginResize(e,direction));}
  const hint=make('p','gift-canvas-hint');hint.textContent='Double-clique sur un texte pour l’écrire. Tire un coin pour redimensionner ; double-clique sur une photo pour la recadrer.';preview.after(hint);
  function rect(l){const r=svg()?.getBoundingClientRect();if(!r)return null;return{x:r.x+l.x*r.width/100,y:r.y+l.y*r.height/100,width:l.width*r.width/100,height:l.height*r.height/100,svg:r};}
  function mark(){
   const l=active(),r=l&&rect(l),valid=o.current()&&!!l&&!!r,base=preview.getBoundingClientRect();add.hidden=hint.hidden=!o.current();palette.hidden=palette.hidden||!o.current();selection.hidden=!valid||!!editing;
   spacer.hidden=!o.current();spacer.style.height=o.current()&&innerWidth>=1100?'84px':'0px';if(!valid){closeEditor(false);return;}
   if(position&&toolbar.parentElement!==preview){preview.append(toolbar);if(gesture?.kind==='toolbar')try{moveBar.setPointerCapture(gesture.pointer);}catch{}}else if(!position&&toolbar.parentElement!==spacer)spacer.append(toolbar);if(!selection.isConnected)preview.append(selection);
   editButton.hidden=font.hidden=size.hidden=bold.hidden=align.hidden=!['text','field'].includes(l.type);color.hidden=l.type==='image';shape.hidden=l.type!=='shape';
   if(doc.activeElement!==size)size.value=l.fontSize;color.value=l.color;font.value=l.font;bold.setAttribute('aria-pressed',String(l.bold));shape.value=l.shape||'rect';brandColors(l);for(const option of font.options){const asset=(o.canvas().fonts||[]).find(f=>f.role===option.value);option.textContent=(option.value==='serif'?'Titres de ma charte':'Textes de ma charte')+(asset?' · '+asset.family:'');}
   const mobile=innerWidth<1100;toolbar.style.position=position?'absolute':mobile?'fixed':'relative';toolbar.style.maxWidth=position||mobile?'calc(100vw - 28px)':'100%';const x=position?.x??0,y=position?.y??0;
   toolbar.style.left=position?clamp(x,-base.left+12,innerWidth-base.left-toolbar.offsetWidth-12)+'px':mobile?'12px':'0px';toolbar.style.top=position?clamp(y,-base.top+8,Math.max(-base.top+8,innerHeight-base.top-toolbar.offsetHeight-65))+'px':mobile?'auto':'0px';toolbar.style.bottom=mobile&&!position?'72px':'';
   if(r){Object.assign(selection.style,{left:(r.x-base.x)+'px',top:(r.y-base.y)+'px',width:r.width+'px',height:r.height+'px'});if(editing)placeEditor(editing,l,r,base);}
  }
  function beginResize(e,direction){const l=active(),r=l&&rect(l);if(!l||!r||!o.current())return;e.preventDefault();e.stopPropagation();closeEditor(true);gesture={kind:'resize',pointer:e.pointerId,x:e.clientX,y:e.clientY,direction,start:{...l},r,saved:false};e.currentTarget.setPointerCapture(e.pointerId);}
  function move(e){if(!gesture||gesture.pointer!==e.pointerId||!o.current())return;const g=gesture,dx=e.clientX-g.x,dy=e.clientY-g.y;
   if(g.kind==='toolbar'){position={x:g.left+dx,y:g.top+dy};mark();return;}
   if(Math.abs(dx)+Math.abs(dy)<2&&!g.saved)return;if(!g.saved){o.snapshot();g.saved=true;}
   const l=active();if(!l)return;const s=g.start,west=g.direction.includes('w'),north=g.direction.includes('n');let width=clamp(s.width+(west?-dx:dx)/g.r.svg.width*100,4,96),height=clamp(s.height+(north?-dy:dy)/g.r.svg.height*100,3,80);const bottom=o.bottom?.()||86;
   if(l.type==='image'&&!o.cropping()&&!e.shiftKey){const factor=Math.abs(width/s.width-1)>Math.abs(height/s.height-1)?width/s.width:height/s.height,scale=Math.min(factor,96/s.width,80/s.height);width=Math.max(4,s.width*scale);height=Math.max(3,s.height*scale);}
   const x=west?s.x+s.width-width:s.x,y=north?s.y+s.height-height:s.y;l.x=clamp(x,0,96);l.y=clamp(y,0,bottom-3);l.width=Math.min(width,100-l.x);l.height=Math.min(height,bottom-l.y);
   if(l.type==='image'&&o.cropping()){
    const h=o.height(),old={x:s.x*10,y:s.y*h/100,width:s.width*10,height:s.height*h/100},p=root.NaiteaGiftStudio.photoBox(s,old),b={x:l.x*10,y:l.y*h/100,width:l.width*10,height:l.height*h/100},scale=Math.max(b.width/l.imageWidth,b.height/l.imageHeight);
    l.zoom=clamp(p.width/l.imageWidth/scale,1,3);const w=l.imageWidth*scale*l.zoom,ih=l.imageHeight*scale*l.zoom;l.panX=Math.abs(b.width-w)>.1?clamp((p.x-b.x)/(b.width-w)*100,0,100):50;l.panY=Math.abs(b.height-ih)>.1?clamp((p.y-b.y)/(b.height-ih)*100,0,100):50;
   }else if(['text','field'].includes(l.type)&&e.shiftKey)l.fontSize=clamp(s.fontSize*width/s.width,10,90);
   o.emit();mark();
  }
  function up(){gesture=null;}
  function placeEditor(input,l,r,base){Object.assign(input.style,{left:(r.x-base.x)+'px',top:(r.y-base.y)+'px',width:r.width+'px',height:Math.max(38,r.height)+'px',fontSize:Math.max(12,l.fontSize*r.svg.width/1000)+'px',fontFamily:root.NaiteaGiftStudio.fontFamily?.(l.font,o.canvas().fonts)||'Georgia',fontWeight:l.bold?'600':'400',textAlign:l.align,color:l.color});}
  function edit(){const l=active();if(!l||!o.current())return false;if(l.type==='image'){o.setCropping(!o.cropping());return true;}if(!['text','field'].includes(l.type))return false;
   if(l.type==='field'&&['code','expires'].includes(l.field)){o.say('Le code et la validité sont remplis automatiquement pour chaque bon. Tu peux modifier leur style et leur position.');return true;}
   closeEditor(true);const input=make('textarea','gift-canvas-text-editor');input.setAttribute('aria-label',l.type==='text'?'Modifier le texte sur la carte':'Modifier l’exemple : '+root.NaiteaGiftTemplate.LABELS[l.field]);input.maxLength=l.type==='text'?400:400;input.rows=2;
   const initial=l.type==='text'?l.text:o.example(l.field);input.value=initial;editing=input;input.dataset.layer=l.id;input.dataset.initial=initial;input.dataset.field=l.type==='field'?l.field:'';input.dataset.saved='false';preview.append(input);mark();input.focus({preventScroll:true});input.select();
   input.addEventListener('input',()=>{const target=active();if(!target||target.id!==input.dataset.layer)return;if(target.type==='field'){try{o.example(target.field,input.value);input.setCustomValidity('');o.say('Valeur d’exemple : elle sera remplacée par les informations de la commande.');}catch(e){input.setCustomValidity(e.message);o.say(e.message);}return;}if(input.dataset.saved==='false'){o.snapshot();input.dataset.saved='true';}target.text=input.value;o.emit();});
   input.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(l.type==='field')o.example(l.field,initial);else{const target=active();if(target)target.text=initial;o.emit();}closeEditor(false);}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();closeEditor(true);}});input.addEventListener('blur',()=>closeEditor(true));
   if(l.type==='field')o.say('Valeur d’exemple : elle sera remplacée par les informations de la commande.');return true;
  }
  function closeEditor(commit){const input=editing;if(!input)return;editing=null;if(commit&&input.validationMessage)o.say(input.validationMessage);input.remove();selection.hidden=false;}
  preview.addEventListener('pointermove',move);preview.addEventListener('pointerup',up);preview.addEventListener('pointercancel',up);moveBar.addEventListener('pointermove',move);moveBar.addEventListener('pointerup',up);moveBar.addEventListener('pointercancel',up);
  const resize=()=>mark();root.addEventListener('resize',resize);
  return{mark,edit,get pending(){return pending;},dispose(){disposed=true;closeEditor(false);root.removeEventListener('resize',resize);preview.removeEventListener('pointermove',move);preview.removeEventListener('pointerup',up);preview.removeEventListener('pointercancel',up);[add,spacer,palette,selection,hint].forEach(n=>n.remove());}};
 }};
})(globalThis);
