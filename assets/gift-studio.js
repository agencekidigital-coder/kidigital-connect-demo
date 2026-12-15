/* Local gift design, bounded layers and print geometry. No network or account access. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./gift-template.js'):root.NaiteaGiftTemplate,typeof module==='object'&&module.exports?require('./photo-catalog.js'):root.NaiteaPhotos);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaGiftStudio=api;
})(globalThis,function(T,photos){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=(v,a,b,f)=>Math.max(a,Math.min(b,typeof v==='number'&&Number.isFinite(v)?v:f));
 const hex=(v,f)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:f;
 let renderId=0;
 const Brand=typeof module==='object'&&module.exports?require('./brand-tools.js'):globalThis.NaiteaBrandTools;
 const fonts={sans:'"Source Sans 3", Arial, sans-serif',serif:'Georgia, serif'};
 const formats=[{id:'a6-landscape',name:'Bon cadeau paysage',width:148,height:105},{id:'a6-portrait',name:'Carte portrait',width:105,height:148},{id:'square',name:'Carte carrée',width:148,height:148},{id:'dl',name:'Bon allongé',width:210,height:99},{id:'custom',name:'Format libre',width:148,height:105}];
 const templates=[['classic','Épuré'],['arch','Arche'],['photo','Avec une photo'],['ribbon','Ruban tendre'],['botanical','Feuillage'],['collage','Instants en famille'],['festive','Fêtes'],['frame','Cadre délicat'],['imported','Mon visuel'],['custom','Créer sur mesure']];
 function format(v={},template='classic'){
  if(typeof v==='string')v={id:v};if(!v||typeof v!=='object')v={};
  if(v.id==='original'&&template==='imported')return{id:'original',name:'Format du visuel importé',width:148,height:105};
  const f=formats.find(f=>f.id===v.id)||formats[0];return{...f,width:f.id==='custom'?Math.round(num(v.width,50,250,148)):f.width,height:f.id==='custom'?Math.round(num(v.height,50,250,105)):f.height};
 }
 function layer(v,index=0){
  if(!v||typeof v!=='object'||!['text','field','image','shape'].includes(v.type))return null;
  if(v.type==='field'&&!Object.hasOwn(T.LABELS,v.field))return null;
  const width=num(v.width,4,96,60),height=num(v.height,3,80,10);
  const result={id:/^[a-z0-9-]{1,36}$/.test(v.id||'')?v.id:'layer-'+index,type:v.type,x:num(v.x,0,100-width,8),y:num(v.y,0,86-height,20),width,height,fontSize:num(v.fontSize,10,90,28),font:v.font==='serif'?'serif':'sans',bold:v.bold===true,align:['left','center','right'].includes(v.align)?v.align:'left',color:hex(v.color,'#590425'),background:hex(v.background,'#fef8ed'),opaque:v.opaque===true};
  if(v.type==='field'){result.field=v.field;result.prefix=String(v.prefix||'').slice(0,60);}
  if(v.type==='text')result.text=String(v.text||'').slice(0,400);
  if(v.type==='shape')result.shape=['rect','circle','line'].includes(v.shape)?v.shape:'rect';
  if(v.type==='image'){result.role=v.role==='logo'?'logo':'photo';result.src=T.safeImage(v.src);result.fit=v.fit==='contain'?'contain':'cover';result.zoom=num(v.zoom,1,3,1);result.panX=num(v.panX,0,100,50);result.panY=num(v.panY,0,100,50);result.imageWidth=num(v.imageWidth,1,10000,1400);result.imageHeight=num(v.imageHeight,1,10000,1000);if(!result.src)return null;}
  return result;
 }
 function canvas(v={}){
  if(!v||typeof v!=='object')v={};const seen=new Set(),layers=[];
  for(const entry of Array.isArray(v.layers)?v.layers.slice(0,24):[]){const l=layer(entry,layers.length);if(l&&!seen.has(l.id)){layers.push(l);seen.add(l.id);}}
  return{version:1,baseTemplate:templates.some(([id])=>id===v.baseTemplate)?v.baseTemplate:null,background:hex(v.background,'#fef8ed'),fonts:Brand.fonts(v.fonts),motif:['none','arch','ribbon','botanical','sunrise','festive','frame'].includes(v.motif)?v.motif:'none',accent:hex(v.accent,'#590425'),layers};
 }
 function imageLayer(src,box,id='photo'){
  const p=photos.find(p=>p.src===src);return layer({id,type:'image',src,...box,imageWidth:box.imageWidth||p?.width||(box.role==='logo'?1000:560),imageHeight:box.imageHeight||p?.height||(box.role==='logo'?400:1100)});
 }
 const decoration='/assets/gift-art/eucalyptus.jpg';
 function publicImage(src){return src===decoration||photos.some(p=>p.src===src)||(typeof module==='object'&&module.exports?require('./berceau-tools.js'):globalThis.BerceauTools)?.pictograms.some(p=>p.src===src)===true;}
 function seed(d,business=''){
  const f=format(d.format,d.template),portrait=f.height>f.width*1.1,t=d.template,c=hex(d.accent,'#590425');
  const baseBg=hex(d.background,'#fef8ed'),baseInk=hex(d.text,'#590425'),dark=t==='festive';
  const palettes={classic:['#fbf8f2','#590425'],ribbon:['#eadbd0','#590425'],botanical:['#f5f4ed','#30473a'],collage:['#fffaf3','#590425'],photo:['#f5e8dc','#590425'],frame:['#f7f0e5','#5f4337']};
  const background=dark?c:baseBg.toLowerCase()==='#fef8ed'?(palettes[t]?.[0]||baseBg):baseBg;
  const ink=dark?'#fef8ed':baseInk.toLowerCase()==='#590425'?(palettes[t]?.[1]||baseInk):baseInk;
  const layers=[],add=v=>layers.push(layer(v)),field=(id,name,x,y,w,h,size,prefix='')=>add({id,type:'field',field:name,x,y,width:w,height:h,fontSize:size,color:ink,prefix});
  const hasPhoto=t==='photo'||t==='collage',botanical=t==='botanical';
  let x=10,w=80,titleY=18,titleHeight=17,align='center',positions=[43,53,63,73,81],heights=[8,8,9,8,5];
  if(hasPhoto){
   const srcs=t==='collage'?[d.photo||'/assets/photos/parentalite-12.jpg','/assets/photos/parentalite-5.jpg','/assets/photos/parentalite-10.jpg']:[d.photo||'/assets/photos/parentalite-11.jpg'];
   if(portrait){srcs.forEach((src,i)=>layers.push(imageLayer(src,{x:5+i*90/srcs.length,y:4,width:88/srcs.length,height:27,panY:i===0?18:45},'photo-'+i)));titleY=34;titleHeight=10;positions=[47,55,63,73,81];heights=[6,6,9,7,5];}
   else{srcs.forEach((src,i)=>layers.push(imageLayer(src,{x:62,y:3+i*80/srcs.length,width:35,height:78/srcs.length,panY:i===0?18:45},'photo-'+i)));x=7;w=50;align='left';titleY=15;titleHeight=20;}
  }else if(botanical){
   layers.push(imageLayer(decoration,{x:0,y:0,width:portrait?100:32,height:portrait?29:86,imageWidth:1600,imageHeight:2400,panX:35,panY:42},'eucalyptus'));
   if(portrait){titleY=34;titleHeight=11;positions=[47,55,63,73,81];heights=[6,6,9,7,5];}else{x=39;w=53;align='left';titleY=17;}
  }else if(t==='arch'){x=10;w=72;align='left';titleY=20;}
  if(t==='custom')return canvas({baseTemplate:'custom',background,fonts:d.fonts,accent:c,motif:'none',layers:[{id:'title',type:'text',text:d.title||'Carte cadeau',x:10,y:15,width:80,height:17,font:'serif',fontSize:66,color:ink},{id:'recipient',type:'field',field:'recipient',prefix:'Pour : ',x:10,y:43,width:80,height:10,fontSize:28,color:ink},{id:'amount',type:'field',field:'amount',x:10,y:68,width:80,height:12,fontSize:48,color:ink}]});
  if(business)add({id:'business',type:'text',text:business.toUpperCase(),x,y:portrait&&(hasPhoto||botanical)?31:6,width:w,height:portrait&&(hasPhoto||botanical)?3:7,fontSize:15,align,color:ink});
  add({id:'title',type:'text',text:!d.title||d.title==='Un moment à offrir'?'Carte cadeau':d.title,x,y:titleY,width:w,height:titleHeight,font:'serif',fontSize:70,color:ink,align});
  if(!(portrait&&(hasPhoto||botanical)))add({id:'subtitle',type:'text',text:d.subtitle||'Un moment pour vous, à votre rythme.',x,y:titleY+titleHeight,width:w,height:7,fontSize:20,color:ink,align});
  field('recipient','recipient',x,positions[0],w,heights[0],29,'Pour : ');
  field('sender','sender',x,positions[1],w,heights[1],25,'Offert par : ');
  field('service','service',x,positions[2],w,heights[2],26);
  field('amount','amount',x,positions[3],w,heights[3],42);
  field('message','message',x,positions[4],w,heights[4],18);
  if(d.logo)layers.push(imageLayer(d.logo,{x:portrait&&(hasPhoto||botanical)?42:hasPhoto?7:43,y:portrait&&(hasPhoto||botanical)?31:4,width:hasPhoto&&!portrait?18:14,height:portrait&&(hasPhoto||botanical)?4:10,fit:'contain',role:'logo',imageWidth:d.logoSize?.width,imageHeight:d.logoSize?.height},'logo'));
  const motif=['arch','ribbon','festive','frame','sunrise'].includes(t)?t:'none';
  return canvas({baseTemplate:t,background,fonts:d.fonts,accent:dark?'#f4ccad':c,motif,layers});
 }
 function model(d,business=''){
  const f=format(d.format,d.template),h=1000*f.height/f.width;
  if(d.template==='imported'){
   const im=T.normalize(d.imported),area={x:0,y:0,w:1000,h:h*.85},scale=Math.min(area.w/im.width,area.h/im.height),iw=im.width*scale,ih=im.height*scale,ix=(1000-iw)/2,iy=(area.h-ih)/2;
   const layers=[imageLayer(im.image,{x:ix/10,y:iy/h*100,width:iw/10,height:ih/h*100},'artwork')];
   if(layers[0]){Object.assign(layers[0],{x:ix/10,y:iy/h*100,width:iw/10,height:ih/h*100,fit:'contain',imageWidth:im.width,imageHeight:im.height});}
   for(const v of im.fields)layers.push({...v,type:'field',field:v.id,id:v.id,x:(ix+v.x*iw/100)/10,y:(iy+v.y*ih/100)/h*100,width:v.width*iw/1000,height:v.height*ih/h,fontSize:v.fontSize*iw/1000});
   return{...f,h,background:'#ffffff',accent:'#590425',motif:'none',layers:layers.filter(Boolean),fonts:Brand.fonts(d.fonts?.length?d.fonts:im.fonts),imported:true,coordinate:{x:ix,y:iy,width:iw,height:ih}};
  }
  const stored=canvas(d.studio),m=d.template==='custom'||stored.baseTemplate===d.template?stored:seed(d,business);return{...f,h,...m};
 }
 function photoBox(l,b){
  const scale=(l.fit==='contain'?Math.min(b.width/l.imageWidth,b.height/l.imageHeight):Math.max(b.width/l.imageWidth,b.height/l.imageHeight))*l.zoom,w=l.imageWidth*scale,h=l.imageHeight*scale;
  return{x:b.x+(b.width-w)*l.panX/100,y:b.y+(b.height-h)*l.panY/100,width:w,height:h};
 }
 function values(gift,label){return{...T.values(gift,label),business:String(gift.professional||'').slice(0,100)};}
 function content(l,v){return l.type==='field'?(l.prefix||'')+(v[l.field]||''):l.text||'';}
 function motifSVG(m){
  const c=m.accent,h=m.h;
  if(m.motif==='frame')return`<rect x="22" y="22" width="956" height="${h*.86-30}" rx="12" fill="none" stroke="${c}" stroke-width="2"/><rect x="34" y="34" width="932" height="${h*.86-50}" rx="8" fill="none" stroke="${c}" stroke-width="1"/>`;
  if(m.motif==='arch')return`<path d="M785 ${h*.83}V${h*.4}A250 ${h*.28} 0 0 1 1285 ${h*.4}V${h*.83}" fill="none" stroke="${c}" stroke-width="38" opacity=".12"/>`;
  if(m.motif==='ribbon')return`<path d="M48 0V${h*.85}M0 64H1000" stroke="${c}" stroke-width="26" opacity=".16"/><path d="M49 65C-25-10 135 0 49 65C160-10 180 130 49 65L86 160M49 65L20 160" fill="none" stroke="${c}" stroke-width="5"/>`;
  if(m.motif==='sunrise')return`<path d="M335 75A165 85 0 0 1 665 75" fill="${c}" opacity=".13"/><path d="M350 78A150 73 0 0 1 650 78M370 78A130 53 0 0 1 630 78" fill="none" stroke="${c}" stroke-width="3" opacity=".4"/>`;
  if(m.motif==='botanical')return[0,1].map(side=>`<g transform="translate(${side?970:30} ${side?h*.78:20}) rotate(${side?180:0})" stroke="${c}" fill="${c}" opacity=".45"><path d="M0 0Q70 75 55 170" fill="none" stroke-width="2"/>${[20,55,90,125].map((y,i)=>`<ellipse cx="${i%2?54:24}" cy="${y}" rx="10" ry="23" transform="rotate(${i%2?40:-40} ${i%2?54:24} ${y})"/>`).join('')}</g>`).join('');
  if(m.motif==='festive')return[80,230,790,925].map((x,i)=>`<path d="M${x} 12V${i%2?72:120}" stroke="${c}" stroke-width="2"/><path d="M${x} ${i%2?72:120}l8 17 18 2-13 12 4 18-17-9-17 9 4-18-13-12 18-2z" fill="${c}" opacity=".6"/>`).join('');
  return'';
 }
 function render(d,gift,label='',editable=false,mode='demo'){
  if(d.template==='imported'&&(!T.normalize(d.imported).image||format(d.format,d.template).id==='original'))return T.render(gift,{...d.imported,fonts:Brand.fonts(d.fonts?.length?d.fonts:d.imported?.fonts)},label,editable,mode);
  const m=model(d,gift.professional||''),v=values(gift,label),warnings=[],clip='gift-clip-'+(++renderId)+'-';
  const layers=m.layers.map((l,i)=>{
   const b={x:l.x*10,y:l.y*m.h/100,width:l.width*10,height:l.height*m.h/100};
   const attr=editable?(m.imported&&l.type==='field'?` data-gift-field="${l.id}"`:` data-studio-layer="${l.id}"`)+` tabindex="0" role="button" aria-label="Déplacer ${esc(l.type==='field'?T.LABELS[l.field]:l.type==='image'?'la photo':l.type==='shape'?'la forme':l.text.slice(0,35))}"`:'';
   let body='';
   if(l.type==='image'){const p=photoBox(l,b);body=`<defs><clipPath id="${clip+i}"><rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}"/></clipPath></defs><image href="${esc(l.src)}" x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" preserveAspectRatio="${l.fit==='contain'?'xMidYMid meet':'xMidYMid slice'}" clip-path="url(#${clip+i})"/>`;}
   else if(l.type==='shape'){body=l.shape==='circle'?`<ellipse cx="${b.x+b.width/2}" cy="${b.y+b.height/2}" rx="${b.width/2}" ry="${b.height/2}" fill="${l.color}"/>`:`<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${l.shape==='line'?3:b.height}" rx="8" fill="${l.color}"/>`;}
   else{const a=T.layout(l,content(l,v),m.h,undefined,m.fonts);if(a.overflow)warnings.push(l.type==='field'?T.LABELS[l.field]:'Texte');body=(l.opaque?`<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="${l.background}"/>`:'')+`<text x="${a.textX}" y="${a.baseline}" font-family="${esc(fontFamily(l.font,m.fonts))}" font-size="${a.size}" font-weight="${l.bold?'600':'400'}" text-anchor="${a.anchor}" fill="${l.color}">${a.lines.map((s,i)=>`<tspan x="${a.textX}" dy="${i?a.lineHeight:0}">${esc(s)}</tspan>`).join('')}</text>`;}
   if(editable)body+=`<rect class="gift-layer-outline naitea-gift-field-zone" x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="transparent"/>`;
   return`<g${attr}>${body}</g>`;
  }).join('');
  const footerY=m.h*.86,footerText=[v.amount+' · Code '+v.code,'Valable jusqu’au '+v.expires+' · '+T.giftNotice(v,mode)];
  return`<article class="naitea-gift-art gift-studio-art"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${m.h}" class="naitea-imported-gift-canvas" role="img" aria-label="Carte cadeau ${m.width} par ${m.height} millimètres"><rect width="1000" height="${m.h}" fill="${m.background}"/>${motifSVG(m)}${layers}${m.coordinate?`<rect data-gift-coordinate-space x="${m.coordinate.x}" y="${m.coordinate.y}" width="${m.coordinate.width}" height="${m.coordinate.height}" fill="none"/>`:''}<rect x="0" y="${footerY}" width="1000" height="${m.h-footerY}" fill="#fffdf9"/><text fill="#590425" font-size="16" font-family="&quot;Source Sans 3&quot;, Arial">${footerText.map((s,i)=>`<tspan x="30" y="${footerY+28+i*26}">${i===0?esc(v.amount)+' · Code <tspan class="naitea-gift-code">'+esc(v.code)+'</tspan>':esc(s)}</tspan>`).join('')}</text></svg>${warnings.length?'<p role="status" class="naitea-gift-template-warning">Agrandis la zone de texte avant de télécharger : '+esc(warnings.join(', '))+'.</p>':''}</article>`;
 }
 function privateImages(d){const m=model(d);return m.layers.some(l=>l.type==='image'&&!publicImage(l.src))||(m.fonts||[]).some(f=>f.src.startsWith('data:'));}
 function publicFonts(v){return Brand.fonts(v).filter(f=>!f.src.startsWith('data:'));}
 function fontFamily(role,assets=[]){return Brand.fontFamily(role,assets);}
 const loadedFonts=new Map();
 async function ensureFonts(d){const m=d.layers?d:model(d);if(typeof FontFace==='undefined')return;await Promise.allSettled((m.fonts||[]).map(async f=>{const key=f.family+'|'+f.src;if(!loadedFonts.has(key))loadedFonts.set(key,(async()=>{let b;if(f.src.startsWith('data:')){const raw=atob(f.src.split(',')[1]);if(raw.length>2200000)throw Error('Police trop volumineuse');b=Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer;}else{const r=await fetch(f.src,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Police indisponible');b=await r.arrayBuffer();}if(b.byteLength>2200000)throw Error('Police trop volumineuse');const face=await new FontFace(f.family,b).load();document.fonts.add(face);})().catch(e=>{loadedFonts.delete(key);throw e;}));return loadedFonts.get(key);}));}
 function publicCanvas(v){const c=canvas(v);c.fonts=publicFonts(c.fonts);c.layers=c.layers.filter(l=>l.type!=='image'||publicImage(l.src));return c;}
 function crc(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return(c^0xffffffff)>>>0;}
 async function density(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer()),chunk=new Uint8Array(21),v=new DataView(chunk.buffer);v.setUint32(0,9);chunk.set([112,72,89,115],4);v.setUint32(8,11811);v.setUint32(12,11811);chunk[16]=1;v.setUint32(17,crc(chunk.slice(4,17)));return new Blob([bytes.slice(0,33),chunk,bytes.slice(33)],{type:'image/png'});
 }
 async function exportPNG(d,gift,label='',mode='demo'){
  await ensureFonts(d);
  if(d.template==='imported'&&format(d.format,d.template).id==='original')return T.exportGift(gift,{...d.imported,fonts:Brand.fonts(d.fonts?.length?d.fonts:d.imported?.fonts)},label,mode);
  const m=model(d),v=values(gift,label);await ensureFonts(m);for(const l of m.layers)if(['text','field'].includes(l.type)&&T.layout(l,content(l,v),m.h,undefined,m.fonts).overflow)throw Error('Agrandis la zone de texte avant de télécharger.');
  // Rasterize the same inert SVG used by the preview, embedding only validated local image bytes.
  const doc=new DOMParser().parseFromString(render(d,gift,label,false,mode),'text/html'),svg=doc.querySelector('svg');
  for(const im of svg.querySelectorAll('image')){const src=im.getAttribute('href');if(src.startsWith('/')){if(!publicImage(src)&&!T.safeImage(src))throw Error('Photo non autorisée.');const response=await fetch(src,{redirect:'error'});if(!response.ok)throw Error('Photo indisponible.');const blob=await response.blob();const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});im.setAttribute('href',data);}}
  const fontResponse=await fetch('/assets/landing/SourceSans3-Variable.woff2',{redirect:'error'});if(!fontResponse.ok)throw Error('Police indisponible.');
  const fontBytes=new Uint8Array(await fontResponse.arrayBuffer());let binary='';for(const b of fontBytes)binary+=String.fromCharCode(b);const style=document.createElementNS('http://www.w3.org/2000/svg','style');let extraFonts='';for(const f of m.fonts||[]){try{let data=f.src;if(!data.startsWith('data:')){const r=await fetch(f.src,{redirect:'error'});if(!r.ok)continue;const b=await r.arrayBuffer();if(b.byteLength>2200000)continue;data=await new Promise(resolve=>{const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.readAsDataURL(new Blob([b],{type:f.src.endsWith('.ttf')?'font/ttf':'font/woff2'}));});}extraFonts+='@font-face{font-family:'+JSON.stringify(f.family)+';src:url('+data+');font-weight:400}';}catch{}}style.textContent=extraFonts+'@font-face{font-family:\'Source Sans 3\';src:url(data:font/woff2;base64,'+btoa(binary)+') format(\"woff2\");font-weight:200 900}';svg.prepend(style);
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
  try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=Math.round(m.width/25.4*300);c.height=Math.round(m.height/25.4*300);c.getContext('2d').drawImage(im,0,0,c.width,c.height);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('Téléchargement indisponible.');return density(blob);}finally{URL.revokeObjectURL(url);}
 }
 function formatIcon(id){const portrait=id==='a6-portrait',square=id==='square',long=id==='dl',w=portrait?36:long?74:58,h=portrait?68:square?58:long?34:42;return`<svg viewBox="0 0 100 90" aria-hidden="true"><rect x="${50-w/2}" y="${45-h/2}" width="${w}" height="${h}" rx="8" fill="#f1d6c1" stroke="#590425" stroke-width="2"/><path d="M50 ${45-h/2}v${h}M${50-w/2} 45h${w}" stroke="#bf5b45" stroke-width="5"/><path d="M50 44C25 18 34 8 50 31C66 8 75 18 50 44" fill="none" stroke="#590425" stroke-width="3"/></svg>`;}
 return{formats,templates,format,layer,canvas,seed,model,render,privateImages,publicCanvas,exportPNG,formatIcon,photos,publicImage,photoBox,publicFonts,fontFamily,ensureFonts};
});
