(function(root){
 'use strict';
 const S=root.NaiteaGiftStudio,T=root.NaiteaGiftTemplate;
 root.NaiteaGiftStudioEditor={bind({form,host,preview,get,onChange,isCurrent,getPersonalPhotos=()=>[]}){
  let value=S.canvas(get()),selected=value.layers[0]?.id,revision=0,pending=false,disposed=false,drag=null,history=[],future=[];
  const doc=host.ownerDocument;
  host.innerHTML='<section class="gift-custom-editor"><h3>Créer ma carte sur mesure</h3><p>Ajoute tes textes, photos, formes et champs. Clique sur un élément de l’aperçu pour le déplacer et le modifier. Le code et la validité restent visibles au bas du bon.</p><label class="field"><span>Fond de ma carte</span><input type="color" data-canvas-background></label><div class="gift-custom-add"><button type="button" class="btn secondary" data-add-layer="text">+ Texte</button><button type="button" class="btn secondary" data-add-layer="field">+ Champ du bon</button><button type="button" class="btn secondary" data-add-layer="shape">+ Forme</button><button type="button" class="btn secondary" data-add-layer="image">+ Photo</button></div><div class="naitea-choice-row"><button type="button" class="btn secondary" data-gift-history="undo">Annuler</button><button type="button" class="btn secondary" data-gift-history="redo">Rétablir</button></div><label class="field"><span>Élément sélectionné</span><select data-studio-selected></select></label><div class="gift-custom-controls"></div><div class="naitea-choice-row"><button type="button" class="btn secondary" data-layer-order="back">Reculer</button><button type="button" class="btn secondary" data-layer-order="front">Avancer</button><button type="button" class="btn secondary" data-remove-layer>Supprimer cet élément</button></div><p class="fine" data-studio-status role="status"></p></section>';
  const background=host.querySelector('[data-canvas-background]');background.value=value.background;background.addEventListener('input',()=>{if(!current())return;snapshot();value.background=background.value;emit();});
  const select=host.querySelector('[data-studio-selected]'),controls=host.querySelector('.gift-custom-controls'),status=host.querySelector('[data-studio-status]');
  const current=()=>!disposed&&host.isConnected&&isCurrent();
  function snapshot(){history.push(JSON.stringify(value));if(history.length>30)history.shift();future=[];}
  function emit(){value=S.canvas(value);onChange(value);mark();host.querySelector('[data-gift-history=undo]').disabled=!history.length;host.querySelector('[data-gift-history=redo]').disabled=!future.length;}
  const active=()=>value.layers.find(l=>l.id===selected);
  function mark(){preview.querySelectorAll('[data-studio-layer]').forEach(n=>n.classList.toggle('is-selected',n.dataset.studioLayer===selected));}
  const label=l=>l.type==='field'?T.LABELS[l.field]:l.type==='text'?l.text.slice(0,30)||'Texte':l.type==='shape'?'Forme':'Photo';
  function input(key,name,type='text',options={}){
   const l=doc.createElement('label'),s=doc.createElement('span'),i=doc.createElement(type==='textarea'?'textarea':type==='select'?'select':'input');s.textContent=name;
   if(type==='select')for(const [v,t] of options.values){const o=doc.createElement('option');o.value=v;o.textContent=t;i.append(o);}else if(type!=='textarea')i.type=type;
   Object.entries(options).filter(([k])=>k!=='values').forEach(([k,v])=>i.setAttribute(k,v));i.dataset.studioSetting=key;i.value=active()?.[key]??'';if(type==='checkbox')i.checked=active()?.[key]===true;l.className='field';l.append(s,i);controls.append(l);return i;
  }
  function sync(){
   background.value=value.background;
   if(!value.layers.some(l=>l.id===selected))selected=value.layers[0]?.id;
   select.replaceChildren();for(const l of value.layers){const o=doc.createElement('option');o.value=l.id;o.textContent=label(l);select.append(o);}select.value=selected||'';controls.replaceChildren();const l=active();
   host.querySelector('[data-remove-layer]').disabled=!l;host.querySelectorAll('[data-layer-order]').forEach(b=>b.disabled=!l);
   if(!l){controls.textContent='Commence par ajouter un texte, une photo ou un champ.';return;}
   if(l.type==='text')input('text','Mon texte','textarea',{maxlength:400,rows:3});
   if(l.type==='field'){input('field','Information du bon','select',{values:Object.entries(T.LABELS)});input('prefix','Libellé avant la valeur','text',{maxlength:60});}
   if(l.type==='shape')input('shape','Forme','select',{values:[['rect','Rectangle arrondi'],['circle','Rond / ovale'],['line','Trait']]});
   for(const [k,n,a,b] of [['x','Position horizontale',0,100-l.width],['y','Position verticale',0,86-l.height],['width','Largeur',4,96],['height','Hauteur',3,80]])input(k,n,'range',{min:a,max:b,step:1});
   if(['text','field'].includes(l.type)){input('fontSize','Taille du texte','number',{min:10,max:90});input('font','Police','select',{values:[['sans','Source Sans 3'],['serif','Georgia']]});input('align','Alignement','select',{values:[['left','À gauche'],['center','Centré'],['right','À droite']]});input('bold','Texte en gras','checkbox');input('opaque','Fond opaque','checkbox');input('background','Couleur du fond','color');}
   if(l.type!=='image')input('color','Couleur','color');
   if(l.type==='image'){
    input('zoom','Zoom de la photo','range',{min:1,max:3,step:.05});input('panX','Cadrage horizontal','range',{min:0,max:100,step:1});input('panY','Cadrage vertical','range',{min:0,max:100,step:1});input('fit','Ajustement','select',{values:[['cover','Remplir la zone'],['contain','Conserver la photo entière']]});
    const bank=doc.createElement('div');bank.className='gift-photo-bank';controls.append(bank);photoPicker(bank,src=>{if(!current())return;const p=[...S.photos,...getPersonalPhotos()].find(p=>p.src===src);revision++;pending=false;snapshot();Object.assign(active(),{src,imageWidth:p?.width||1400,imageHeight:p?.height||1000,zoom:1,panX:50,panY:50});emit();sync();},getPersonalPhotos);
    const l=doc.createElement('label');l.className='field';const file=doc.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.dataset.studioFile='';l.append(doc.createTextNode('Importer ma photo'),file);controls.append(l);
    file.addEventListener('change',async()=>{const f=file.files[0];if(!f)return;const n=++revision,id=selected;pending=true;status.textContent='Préparation de la photo…';try{const image=await T.importImage(f);if(!current()||n!==revision||selected!==id)return;snapshot();Object.assign(active(),{src:image.image,imageWidth:image.width,imageHeight:image.height,zoom:1,panX:50,panY:50});emit();status.textContent='Photo prête. Enregistre ton modèle pour la conserver.';}catch(e){if(current()&&n===revision)status.textContent=e.message;}finally{if(n===revision)pending=false;}});
   }
   mark();
  }
  host.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.addLayer){if(value.layers.length>=24){status.textContent='24 éléments maximum par carte.';return;}snapshot();const type=b.dataset.addLayer,id='element-'+Date.now().toString(36)+'-'+value.layers.length,base={id,type,x:12,y:30,width:type==='shape'?30:65,height:type==='image'?35:12,fontSize:30,color:'#590425'};
    if(type==='text')base.text='Mon texte';if(type==='field'){base.field='recipient';base.prefix='Pour : ';}if(type==='shape'){base.shape='rect';base.color='#efd5bf';}if(type==='image')Object.assign(base,{src:S.photos[0].src,imageWidth:S.photos[0].width,imageHeight:S.photos[0].height});value.layers.push(S.layer(base));selected=id;emit();sync();
   }else if(b.hasAttribute('data-remove-layer')&&active()){snapshot();value.layers=value.layers.filter(l=>l.id!==selected);selected=value.layers[0]?.id;emit();sync();}
   else if(b.dataset.layerOrder&&active()){const i=value.layers.findIndex(l=>l.id===selected),to=i+(b.dataset.layerOrder==='front'?1:-1);if(to<0||to>=value.layers.length)return;snapshot();[value.layers[i],value.layers[to]]=[value.layers[to],value.layers[i]];emit();sync();}
   else if(b.dataset.giftHistory){const undo=b.dataset.giftHistory==='undo',from=undo?history:future,to=undo?future:history;if(!from.length)return;to.push(JSON.stringify(value));value=S.canvas(JSON.parse(from.pop()));emitWithoutHistoryReset();sync();}
  });
  function emitWithoutHistoryReset(){onChange(value);mark();host.querySelector('[data-gift-history=undo]').disabled=!history.length;host.querySelector('[data-gift-history=redo]').disabled=!future.length;}
  select.addEventListener('change',()=>{selected=select.value;revision++;pending=false;sync();});
  controls.addEventListener('change',e=>{if(e.target.dataset.studioSetting&&e.target.type!=='range')sync();});
  controls.addEventListener('input',e=>{const key=e.target.dataset.studioSetting;if(!key||!active()||!current())return;snapshot();active()[key]=e.target.type==='checkbox'?e.target.checked:['range','number'].includes(e.target.type)?Number(e.target.value):e.target.value;emit();const l=active();for(const axis of ['x','y']){const i=controls.querySelector('[data-studio-setting='+axis+']');if(i){i.max=(axis==='x'?100:86)-l[axis==='x'?'width':'height'];i.value=l[axis];}}});
  function down(e){const n=e.target.closest?.('[data-studio-layer]');if(!n||!current())return;e.preventDefault();selected=n.dataset.studioLayer;const l=active(),rect=preview.querySelector('svg').getBoundingClientRect();snapshot();drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,startX:l.x,startY:l.y,rect};preview.setPointerCapture?.(e.pointerId);sync();}
  function move(e){if(!drag||drag.pointer!==e.pointerId||!current())return;const l=active();l.x=drag.startX+(e.clientX-drag.x)/drag.rect.width*100;l.y=drag.startY+(e.clientY-drag.y)/drag.rect.height*100;emit();for(const k of ['x','y']){const input=controls.querySelector('[data-studio-setting='+k+']');if(input)input.value=active()[k];}}
  function up(){drag=null;}
  function key(e){const n=e.target.closest?.('[data-studio-layer]');if(!n||!current()||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();selected=n.dataset.studioLayer;const l=active(),d=e.shiftKey?5:1;snapshot();if(e.key==='ArrowLeft')l.x-=d;if(e.key==='ArrowRight')l.x+=d;if(e.key==='ArrowUp')l.y-=d;if(e.key==='ArrowDown')l.y+=d;emit();sync();queueMicrotask(()=>preview.querySelector('[data-studio-layer='+selected+']')?.focus({preventScroll:true}));}
  preview.addEventListener('pointerdown',down);preview.addEventListener('pointermove',move);preview.addEventListener('pointerup',up);preview.addEventListener('pointercancel',up);preview.addEventListener('keydown',key);sync();
  return{host,mark,validate:()=>pending?'Attends la préparation de la photo.':'',replace(next){revision++;pending=false;value=S.canvas(next);history=[];future=[];selected=value.layers[0]?.id;sync();},dispose(){disposed=true;revision++;preview.removeEventListener('pointerdown',down);preview.removeEventListener('pointermove',move);preview.removeEventListener('pointerup',up);preview.removeEventListener('pointercancel',up);preview.removeEventListener('keydown',key);host.replaceChildren();}};
 },photoPicker};
 function photoPicker(host,onSelect,getPersonalPhotos=()=>[]){
  const doc=host.ownerDocument;let category='Toutes';host.innerHTML='<h4>Photothèque Naïtea</h4><label class="field"><span>Catégorie de photos</span><select data-gift-photo-category></select></label><div class="gift-photo-grid"></div><p class="fine">Photos d’illustration sous licence. Elles ne représentent pas des clientes de la professionnelle.</p>';
  const select=host.querySelector('select'),grid=host.querySelector('.gift-photo-grid');for(const name of ['Toutes',...new Set(S.photos.map(p=>p.category)),'Mes photos']){const o=doc.createElement('option');o.value=name;o.textContent=name;select.append(o);}
  function paint(){grid.replaceChildren();const list=category==='Mes photos'?getPersonalPhotos():S.photos.filter(p=>category==='Toutes'||p.category===category);for(const p of list){if(!T.safeImage(p.src))continue;const b=doc.createElement('button');b.type='button';b.className='gift-photo-choice';b.title=p.name;b.dataset.giftPhotoSrc=p.src;b.setAttribute('aria-label','Choisir '+p.name);const im=doc.createElement('img');im.src=p.src;im.alt=p.name;im.loading='lazy';const caption=doc.createElement('span');caption.textContent=p.name;b.append(im,caption);b.addEventListener('click',()=>onSelect(p.src));grid.append(b);}if(!list.length)grid.textContent='Ajoute tes photos depuis la banque d’images ou importe un fichier.';}
  select.addEventListener('change',()=>{category=select.value;paint();});paint();
 }
})(globalThis);
