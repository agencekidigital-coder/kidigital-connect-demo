/* Imported gift artwork stays local. Fields contain canonical gift values, never executable content. */
(function(root,factory){
 'use strict';const api=factory(typeof module==='object'&&module.exports?require('./brand-tools.js'):root.NaiteaBrandTools);if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaGiftTemplate=api;
})(globalThis,function(Brand){
 'use strict';
 const LABELS={sender:'Expéditeur',recipient:'Bénéficiaire',service:'Prestation',amount:'Montant',message:'Message',code:'Code du bon',expires:'Date de validité'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=(v,min,max,fallback)=>Math.max(min,Math.min(max,typeof v==='number'&&Number.isFinite(v)?v:fallback));
 const color=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:fallback;
 function safeImage(v){return typeof v==='string'&&v.length<=1500000&&(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)||/^\/assets\/(?!.*(?:\/\.|\.\.))[-\w/]+\.(?:png|jpe?g|webp)$/i.test(v))?v:'';}
 function defaultField(id,index=0){return{id,x:10,y:38+index*12,width:45,height:10,fontSize:id==='amount'?40:24,font:'sans',bold:id==='amount',align:'left',color:'#590425',opaque:false,background:'#FEF8ED'};}
 function normalize(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))value={};
  const width=number(value.width,1,1600,1400),height=number(value.height,1,1600,1000),ratio=width/height;
  const image=ratio>=.5&&ratio<=2.5?safeImage(value.image):'';
  const seen=new Set(),fields=[];
  for(const f of Array.isArray(value.fields)?value.fields.slice(0,21):[]){
   if(!f||!Object.hasOwn(LABELS,f.id)||seen.has(f.id))continue;seen.add(f.id);
   const base=defaultField(f.id,fields.length),w=number(f.width,8,90,base.width),h=number(f.height,4,50,base.height);
   fields.push({id:f.id,x:number(f.x,0,100-w,base.x),y:number(f.y,0,100-h,base.y),width:w,height:h,fontSize:number(f.fontSize,12,72,base.fontSize),font:f.font==='serif'?'serif':'sans',bold:f.bold===true,align:['left','center','right'].includes(f.align)?f.align:'left',color:color(f.color,base.color),opaque:f.opaque===true,background:color(f.background,base.background)});
   if(fields.length===7)break;
  }
  return{version:1,image,width:Math.round(width),height:Math.round(height),fields:Array.isArray(value.fields)?fields:[defaultField('sender'),defaultField('recipient',1),defaultField('amount',2)],...(Object.hasOwn(value,'fonts')?{fonts:Brand.fonts(value.fonts)}:{})};
 }
 function values(gift,label=''){
  if(!gift||!Number.isSafeInteger(gift.valueCents)||gift.valueCents<0||gift.valueCents>10000000)throw Error('Le montant du bon est invalide.');
  const date=new Date(gift.expiresAt);if(!Number.isFinite(date.getTime()))throw Error('La validité du bon est invalide.');
  const clean=(v,n)=>String(v||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,n);
  return{sender:clean(gift.buyerName,100),recipient:clean(gift.recipient,100),service:clean(label,200),amount:new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(gift.valueCents/100),message:clean(gift.message,400),code:clean(gift.code,40),expires:new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris'}).format(date)};
 }
 function wrap(text,max,measure){
  const lines=[];for(const paragraph of String(text).split(/\r?\n/)){let line='';for(const word of paragraph.split(/\s+/).filter(Boolean)){
   const proposed=line?line+' '+word:word;if(measure(proposed)<=max){line=proposed;continue;}if(line){lines.push(line);line='';}
   for(const char of word){if(line&&measure(line+char)>max){lines.push(line);line=char;}else line+=char;}
  }lines.push(line);}return lines;
 }
 let measuring;
 function measure(text,font,size,bold,assets=[]){
  if(typeof document==='undefined')return text.length*size*.55;
  measuring||=document.createElement('canvas').getContext('2d');measuring.font=(bold?'600 ':'400 ')+size+'px '+Brand.fontFamily(font,assets);return measuring.measureText(text).width;
 }
 function layout(field,text,height,measurement=measure,assets=[]){
  const x=field.x*10,y=field.y*height/100,width=field.width*10,h=field.height*height/100,pad=Math.min(8,width*.03,h*.12);
  let size=field.fontSize,lines;
  do{lines=wrap(text,width-pad*2,t=>measurement(t,field.font,size,field.bold,assets));if(lines.length*size*1.2<=h-pad*2)break;size-=1;}while(size>=8);
  const overflow=size<8;size=Math.max(8,size);
  const anchor=field.align==='center'?'middle':field.align==='right'?'end':'start';
  return{x,y,width,height:h,size,lines,overflow,textX:field.align==='center'?x+width/2:field.align==='right'?x+width-pad:x+pad,baseline:y+pad+size,lineHeight:size*1.2,anchor};
 }
 // Only the verified purchase view opts in to an issued gift. The studio
 // and local examples keep their non-monetary notice by default.
 function giftNotice(v,mode,imported=false){
  if(mode==='preview')return 'Aperçu avant paiement';
  if(mode==='issued'&&/^NTA-[A-F0-9]{32}$/.test(v.code))return 'À utiliser sur Naïtea auprès de la professionnelle.';
  return imported?'DÉMONSTRATION · Bon fictif sans valeur réelle.':'Bon de démonstration sans valeur réelle.';
 }
 function footer(v,mode){return'<div class="naitea-imported-gift-summary"><p><strong>Pour '+esc(v.recipient)+'</strong>'+(v.sender?' · De la part de '+esc(v.sender):'')+'</p><p>'+esc(v.service)+'</p><p><strong>'+esc(v.amount)+'</strong> · Code <span class="naitea-gift-code">'+esc(v.code)+'</span> · Valable jusqu’au '+esc(v.expires)+'</p><p class="fine">'+esc(giftNotice(v,mode,true))+'</p></div>';}
 function render(gift,input,label='',editable=false,mode='demo'){
  const d=normalize(input),v=values(gift,label);if(!d.image)return'<p class="fine">Importe le visuel de ton bon cadeau pour commencer.</p>';
  const h=1000*d.height/d.width,problems=[];
  const fields=d.fields.map(f=>{const box=layout(f,v[f.id],h,undefined,d.fonts);if(box.overflow)problems.push(LABELS[f.id]);
   const attrs=editable?' data-gift-field="'+f.id+'" tabindex="0" role="button" aria-label="Déplacer le champ '+LABELS[f.id]+'"':'';
   return'<g'+attrs+'>'+((f.opaque||editable)?'<rect class="naitea-gift-field-zone" x="'+box.x+'" y="'+box.y+'" width="'+box.width+'" height="'+box.height+'" rx="4" fill="'+(f.opaque?f.background:'transparent')+'"/>':'')+'<text x="'+box.textX+'" y="'+box.baseline+'" font-family="'+esc(Brand.fontFamily(f.font,d.fonts))+'" font-size="'+box.size+'" font-weight="'+(f.bold?'600':'400')+'" text-anchor="'+box.anchor+'" fill="'+f.color+'">'+box.lines.slice(0,Math.max(1,Math.floor(box.height/box.lineHeight))).map((line,i)=>'<tspan x="'+box.textX+'" dy="'+(i?box.lineHeight:0)+'">'+esc(line)+'</tspan>').join('')+'</text></g>';
  }).join('');
  return'<article class="naitea-gift-art naitea-imported-gift"><svg class="naitea-imported-gift-canvas" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 '+h+'" role="img" aria-label="Aperçu du bon cadeau importé"><image href="'+esc(d.image)+'" width="1000" height="'+h+'" preserveAspectRatio="xMidYMid meet"/>'+fields+'</svg>'+footer(v,mode)+(problems.length?'<p class="naitea-gift-template-warning" role="status">Agrandis la zone de ces champs avant de télécharger : '+esc(problems.join(', '))+'.</p>':'')+'</article>';
 }
 async function imageFrom(src){const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Visuel illisible.'));image.src=src;});return image;}
 async function importImage(file,{transparent=false,card=true}={}){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>12*1024*1024)throw Error('Choisis une image PNG, JPG ou WebP de 12 Mo maximum.');
  const src=URL.createObjectURL(file);
  try{
   const image=await imageFrom(src),w=image.naturalWidth,h=image.naturalHeight,ratio=w/h;
   if(!w||!h||w*h>40000000||card&&(ratio<.5||ratio>2.5))throw Error('Choisis un visuel de carte au format portrait ou paysage, moins allongé.');
   const scale=Math.min(1,1600/Math.max(w,h)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Préparation du visuel indisponible.');if(!transparent){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.9,.78,.62,.48]){const data=canvas.toDataURL(transparent?'image/png':'image/jpeg',quality);if(data.length<=1500000)return{image:data,width:canvas.width,height:canvas.height};}
   throw Error('Ce visuel reste trop volumineux. Essaie une image plus légère.');
  }finally{URL.revokeObjectURL(src);}
 }
 async function exportGift(gift,input,label='',mode='demo'){
  const d=normalize(input),v=values(gift,label);if(!d.image)throw Error('Importe le visuel du bon cadeau.');
  const image=await imageFrom(d.image),h=1000*d.height/d.width,boxes=d.fields.map(f=>({field:f,box:layout(f,v[f.id],h,undefined,d.fonts)}));
  if(boxes.some(x=>x.box.overflow))throw Error('Un champ manque de place. Agrandis sa zone avant de télécharger.');
  const canvas=document.createElement('canvas');canvas.width=1600;
  const temporary=canvas.getContext('2d');temporary.font='22px "Source Sans 3", Arial';
  const summaries=['Pour '+v.recipient+(v.sender?' · De la part de '+v.sender:''),v.service,v.amount+' · Code '+v.code+' · Valable jusqu’au '+v.expires,giftNotice(v,mode,true)];
  const lines=summaries.flatMap(t=>wrap(t,1520,s=>temporary.measureText(s).width));const imageHeight=Math.round(h*1.6);canvas.height=imageHeight+40+lines.length*30;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,imageHeight);
  ctx.save();ctx.scale(1.6,1.6);
  for(const {field:f,box:b} of boxes){if(f.opaque){ctx.fillStyle=f.background;ctx.fillRect(b.x,b.y,b.width,b.height);}ctx.font=(f.bold?'600 ':'400 ')+b.size+'px '+Brand.fontFamily(f.font,d.fonts);ctx.fillStyle=f.color;ctx.textAlign=f.align;ctx.textBaseline='alphabetic';b.lines.forEach((s,i)=>ctx.fillText(s,b.textX,b.baseline+i*b.lineHeight));}
  ctx.restore();ctx.font='22px "Source Sans 3", Arial';ctx.fillStyle='#590425';ctx.textAlign='left';lines.forEach((s,i)=>ctx.fillText(s,40,imageHeight+32+i*30));
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Téléchargement indisponible.');return blob;
 }
 function bind({form,host,preview,get,onChange,isCurrent=()=>true,getExample=()=>'',onExampleChange=()=>{},getBrand=()=>({})}){
  let current=normalize(get()),selected=current.fields[0]?.id||null,pending=false,failed=false,revision=0,disposed=false,drag=null,history=[],future=[],direct=null,virtualModel=null;
  const document=host.ownerDocument;
  host.innerHTML='<section class="naitea-gift-template-editor"><h3>Importer mon bon cadeau</h3><p>Choisis le visuel complet de ton bon. Ses photos et son logo sont conservés. Les textes déjà présents restent dans l’image ; un modèle vierge permet d’ajouter facilement les informations variables.</p><label class="field"><span>Mon visuel PNG, JPG ou WebP</span><input type="file" accept="image/png,image/jpeg,image/webp" data-gift-template-file></label><p class="fine">12 Mo maximum. Pour un PDF ou un modèle Canva, exporte d’abord une image PNG ou JPG. Les images sont préparées dans ton navigateur. Utilise un modèle vierge, sans informations personnelles d’une famille.</p><p class="fine">Un montant ou une durée imprimés dans ton visuel ne changent pas automatiquement. Tu peux couvrir leur zone avec le fond opaque d’un champ. La valeur, le code et la validité du bon sont aussi indiqués sous le visuel.</p><div class="naitea-choice-row"><button type="button" class="btn secondary" data-template-history="undo">Annuler</button><button type="button" class="btn secondary" data-template-history="redo">Rétablir</button></div><details class="gift-advanced-settings"><summary>Réglages avancés du visuel importé</summary><div class="naitea-gift-template-tools"><label class="field"><span>Champ à personnaliser</span><select data-template-selected></select></label><div class="naitea-gift-template-add"><label class="field"><span>Ajouter un champ</span><select data-template-add></select></label><button type="button" class="btn secondary" data-template-add-button>Ajouter</button><button type="button" class="btn secondary" data-template-remove>Retirer ce champ</button></div><p class="fine">Déplace les zones dans l’aperçu ou utilise les réglages ci-dessous. Au clavier : flèches pour déplacer un champ, Maj + flèche pour aller plus vite.</p><div class="naitea-gift-template-settings"></div></div></details><p data-template-status role="status" class="fine"></p></section>';
  const file=host.querySelector('[data-gift-template-file]'),status=host.querySelector('[data-template-status]'),tools=host.querySelector('.naitea-gift-template-tools'),selectedInput=host.querySelector('[data-template-selected]'),add=host.querySelector('[data-template-add]'),settings=host.querySelector('.naitea-gift-template-settings');
  const valid=n=>!disposed&&revision===n&&host.isConnected&&isCurrent();
  const publish=()=>{virtualModel=null;current=normalize(current);onChange(current);};
  const selectedField=()=>current.fields.find(f=>f.id===selected)||current.fields[0];
  const toolbar=document.createElement('div');toolbar.className='gift-selection-toolbar';toolbar.hidden=true;toolbar.innerHTML='<button type="button" class="gift-delete-element" aria-label="Supprimer ce champ" title="Supprimer ce champ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>';
  function snapshot(){history.push(JSON.stringify(current));if(history.length>20)history.shift();future=[];}
  function remove(){if(!selectedField()||!isCurrent())return;snapshot();current.fields=current.fields.filter(f=>f.id!==selected);selected=current.fields[0]?.id||null;publish();sync();}
  toolbar.querySelector('button').addEventListener('click',remove);
  function mark(){virtualModel=null;for(const node of preview.querySelectorAll('[data-gift-field]'))node.classList.toggle('is-selected',node.dataset.giftField===selected);const node=preview.querySelector('[data-gift-field="'+selected+'"]');toolbar.hidden=!node||!isCurrent();if(toolbar.hidden){direct?.mark();return;}if(!toolbar.isConnected)preview.append(toolbar);const b=node.getBoundingClientRect(),r=preview.getBoundingClientRect();toolbar.style.left=Math.max(0,Math.min(preview.clientWidth-toolbar.offsetWidth,b.left-r.left))+'px';toolbar.style.top=Math.max(5,b.top-r.top-toolbar.offsetHeight-5)+'px';direct?.mark();}
  function sync(){
   selectedInput.replaceChildren();for(const f of current.fields){const o=document.createElement('option');o.value=f.id;o.textContent=LABELS[f.id];selectedInput.append(o);}selectedInput.value=selected;
   add.replaceChildren();for(const [id,label] of Object.entries(LABELS)){if(current.fields.some(f=>f.id===id))continue;const o=document.createElement('option');o.value=id;o.textContent=label;add.append(o);}host.querySelector('[data-template-add-button]').disabled=!add.options.length;host.querySelector('[data-template-remove]').disabled=!current.fields.length;for(const b of host.querySelectorAll('[data-template-history]'))b.disabled=b.dataset.templateHistory==='undo'?!history.length:!future.length;
   const f=selectedField();settings.replaceChildren();tools.hidden=!current.image;if(!f){settings.textContent='Ajoute un champ pour personnaliser ton visuel.';mark();return;}selected=f.id;
   for(const [key,label,min,max,step] of [['x','Position horizontale',0,100-f.width,1],['y','Position verticale',0,100-f.height,1],['width','Largeur de la zone',8,90,1],['height','Hauteur de la zone',4,50,1],['fontSize','Taille du texte',12,72,1]]){
    const l=document.createElement('label'),s=document.createElement('span'),i=document.createElement('input');s.textContent=label;i.type=key==='fontSize'?'number':'range';i.min=min;i.max=max;i.step=step;i.value=f[key];i.dataset.templateSetting=key;l.append(s,i);settings.append(l);
   }
   for(const [key,label,options] of [['font','Police',[['sans','Textes de ma charte'],['serif','Titres de ma charte']]],['align','Alignement',[['left','À gauche'],['center','Centré'],['right','À droite']]]]){const l=document.createElement('label'),s=document.createElement('span'),i=document.createElement('select');s.textContent=label;i.dataset.templateSetting=key;for(const [value,text] of options){const o=document.createElement('option');o.value=value;o.textContent=text;i.append(o);}i.value=f[key];l.append(s,i);settings.append(l);}
   for(const [key,label] of [['color','Couleur du texte'],['background','Couleur du fond']]){const l=document.createElement('label'),s=document.createElement('span'),i=document.createElement('input');s.textContent=label;i.type='color';i.value=f[key];i.dataset.templateSetting=key;l.append(s,i);settings.append(l);}
   for(const [key,label] of [['bold','Texte en gras'],['opaque','Fond opaque : couvrir le texte de l’image']]){const l=document.createElement('label'),i=document.createElement('input');l.className='checkline';i.type='checkbox';i.checked=f[key];i.dataset.templateSetting=key;l.append(i,document.createTextNode(label));settings.append(l);}
   tools.hidden=!current.image;mark();
  }
  file.addEventListener('change',async()=>{const image=file.files[0];if(!image)return;const n=++revision;pending=true;failed=false;status.textContent='Préparation du visuel…';try{const result=await importImage(image);if(!valid(n))return;snapshot();current={...current,...result};pending=false;const mode=form.querySelector('[name=template][value=imported]');if(mode)mode.checked=true;publish();sync();status.textContent='Visuel prêt. Place les champs puis enregistre ton modèle.';}catch(error){if(valid(n)){failed=true;pending=false;status.textContent=error.message;}}finally{if(valid(n))file.value='';}});
  selectedInput.addEventListener('change',()=>{selected=selectedInput.value;sync();});
  host.querySelector('[data-template-add-button]').addEventListener('click',()=>{if(!add.value)return;snapshot();selected=add.value;current.fields.push(defaultField(selected,0));publish();sync();});
  host.querySelector('[data-template-remove]').addEventListener('click',remove);
  for(const button of host.querySelectorAll('[data-template-history]'))button.addEventListener('click',()=>{const undo=button.dataset.templateHistory==='undo',from=undo?history:future,to=undo?future:history;if(!from.length||!isCurrent())return;to.push(JSON.stringify(current));current=normalize(JSON.parse(from.pop()));selected=current.fields.find(f=>f.id===selected)?.id||current.fields[0]?.id||null;publish();sync();});
  settings.addEventListener('input',e=>{const key=e.target.dataset.templateSetting;if(!key||!selectedField())return;snapshot();const f=selectedField();f[key]=e.target.type==='checkbox'?e.target.checked:['range','number'].includes(e.target.type)?Number(e.target.value):e.target.value;publish();const fresh=selectedField();for(const axis of ['x','y']){const i=settings.querySelector('[data-template-setting='+axis+']');i.max=100-fresh[axis==='x'?'width':'height'];i.value=fresh[axis];}mark();});
  function down(e){const target=e.target.closest?.('[data-gift-field]');if(!target||!current.image||!isCurrent())return;selected=target.dataset.giftField;const f=selectedField(),rect=(preview.querySelector('[data-gift-coordinate-space]')||preview.querySelector('svg'))?.getBoundingClientRect();if(!rect)return;e.preventDefault();drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,startX:f.x,startY:f.y,rect,saved:false};preview.setPointerCapture?.(e.pointerId);sync();mark();}
  function move(e){if(!drag||drag.pointer!==e.pointerId||!isCurrent())return;if(!drag.saved){if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)<3)return;snapshot();drag.saved=true;}const f=selectedField();f.x=drag.startX+(e.clientX-drag.x)/drag.rect.width*100;f.y=drag.startY+(e.clientY-drag.y)/drag.rect.height*100;publish();for(const key of ['x','y'])settings.querySelector('[data-template-setting='+key+']').value=selectedField()[key];mark();}
  const up=()=>{drag=null;};
  function key(e){if(!isCurrent())return;const focused=e.target.closest?.('[data-gift-field]');if(focused)selected=focused.dataset.giftField;if(['Delete','Backspace'].includes(e.key)&&selectedField()&&!e.target.closest('input,textarea,select,[contenteditable]')&&(preview.contains(document.activeElement)||document.activeElement===document.body)){e.preventDefault();remove();return;}const target=e.target.closest?.('[data-gift-field]');if(!target||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();selected=target.dataset.giftField;snapshot();const f=selectedField(),delta=e.shiftKey?5:1;if(e.key==='ArrowLeft')f.x-=delta;if(e.key==='ArrowRight')f.x+=delta;if(e.key==='ArrowUp')f.y-=delta;if(e.key==='ArrowDown')f.y+=delta;publish();sync();queueMicrotask(()=>preview.querySelector('[data-gift-field='+selected+']')?.focus({preventScroll:true}));}
  function area(){const svg=preview.querySelector('svg.naitea-imported-gift-canvas'),h=svg?.viewBox.baseVal.height||1000,space=preview.querySelector('[data-gift-coordinate-space]');return{h,x:Number(space?.getAttribute('x')||0),y:Number(space?.getAttribute('y')||0),width:Number(space?.getAttribute('width')||1000),height:Number(space?.getAttribute('height')||h)};}
  function virtual(){if(virtualModel)return virtualModel;const a=area();return virtualModel={layers:current.fields.map(f=>({...f,id:f.id,type:'field',field:f.id,prefix:'',x:(a.x+f.x*a.width/100)/10,y:(a.y+f.y*a.height/100)/a.h*100,width:f.width*a.width/1000,height:f.height*a.height/a.h,fontSize:f.fontSize*a.width/1000})),fonts:Brand.fonts(current.fonts)};}
  function virtualPublish(){const a=area();if(virtualModel)for(const l of virtualModel.layers){const f=current.fields.find(f=>f.id===l.id);if(!f)continue;Object.assign(f,{x:(l.x*10-a.x)/a.width*100,y:(l.y*a.h/100-a.y)/a.height*100,width:l.width*1000/a.width,height:l.height*a.h/a.height,fontSize:l.fontSize*1000/a.width,font:l.font,bold:l.bold,align:l.align,color:l.color,opaque:l.opaque,background:l.background});}publish();}
  direct=globalThis.NaiteaGiftCanvasControls?.attach({preview,toolbar,host,current:()=>!disposed&&isCurrent(),canvas:virtual,selected:()=>selected,brand:getBrand,simpleFields:true,snapshot,emit:virtualPublish,height:()=>area().h,bottom:()=>{const a=area();return(a.y+a.height)/a.h*100;},cropping:()=>false,setCropping:()=>{},say:t=>status.textContent=t,change:fn=>{snapshot();const l=virtual().layers.find(l=>l.id===selected);if(l){fn(l);virtualPublish();sync();}},add(type,id){if(type!=='field')return;snapshot();if(!current.fields.some(f=>f.id===id))current.fields.push(defaultField(id,0));selected=id;publish();sync();},addImage:()=>{},duplicate:()=>{},example(field,next){return next===undefined?getExample(field):onExampleChange(field,next);}});
  function double(e){const n=e.target.closest?.('[data-gift-field]');if(!isCurrent()||!n&&e.target!==preview)return;if(n)selected=n.dataset.giftField;direct?.edit();}
  preview.addEventListener('dblclick',double);
  preview.addEventListener('pointerdown',down);preview.addEventListener('pointermove',move);preview.addEventListener('pointerup',up);preview.addEventListener('pointercancel',up);document.addEventListener('keydown',key);sync();
  return{host,applyBrand(brand){snapshot();current.fonts=Brand.fonts(brand.fontAssets?.length?brand.fontAssets:Brand.assets(brand));const p=Brand.palette(brand);for(const f of current.fields){f.color=p.text;f.background=p.background;}publish();sync();},get pending(){return pending;},validate(){return pending?'Attends la préparation du visuel.':failed?'Réimporte un visuel valide avant d’enregistrer.':!current.image?'Importe le visuel de ton bon cadeau.':'';},mark,dispose(){disposed=true;direct?.dispose();preview.removeEventListener('dblclick',double);revision++;preview.removeEventListener('pointerdown',down);preview.removeEventListener('pointermove',move);preview.removeEventListener('pointerup',up);preview.removeEventListener('pointercancel',up);document.removeEventListener('keydown',key);toolbar.remove();host.replaceChildren();}};
 }
 return{LABELS,safeImage,defaultField,normalize,values,wrap,layout,giftNotice,render,importImage,exportGift,bind};
});
