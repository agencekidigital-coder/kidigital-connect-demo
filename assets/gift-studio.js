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
 const fonts={sans:'"Source Sans 3", Arial, sans-serif',serif:'Georgia, serif'};
 const formats=[{id:'a6-landscape',name:'Bon cadeau paysage',width:148,height:105},{id:'a6-portrait',name:'Carte portrait',width:105,height:148},{id:'square',name:'Carte carrée',width:148,height:148},{id:'dl',name:'Bon allongé',width:210,height:99},{id:'custom',name:'Format libre',width:148,height:105}];
 const templates=[['classic','Épuré'],['arch','Arche'],['photo','Avec une photo'],['ribbon','Ruban tendre'],['botanical','Feuillage'],['collage','Instants en famille'],['sunrise','Soleil doux'],['festive','Fêtes'],['frame','Cadre délicat'],['imported','Mon visuel'],['custom','Créer sur mesure']];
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
  if(v.type==='image'){result.src=T.safeImage(v.src);result.fit=v.fit==='contain'?'contain':'cover';result.zoom=num(v.zoom,1,3,1);result.panX=num(v.panX,0,100,50);result.panY=num(v.panY,0,100,50);result.imageWidth=num(v.imageWidth,1,10000,1400);result.imageHeight=num(v.imageHeight,1,10000,1000);if(!result.src)return null;}
  return result;
 }
 function canvas(v={}){
  if(!v||typeof v!=='object')v={};const seen=new Set(),layers=[];
  for(const entry of Array.isArray(v.layers)?v.layers.slice(0,24):[]){const l=layer(entry,layers.length);if(l&&!seen.has(l.id)){layers.push(l);seen.add(l.id);}}
  return{version:1,background:hex(v.background,'#fef8ed'),motif:['none','arch','ribbon','botanical','sunrise','festive','frame'].includes(v.motif)?v.motif:'none',accent:hex(v.accent,'#590425'),layers};
 }
 function imageLayer(src,box,id='photo'){
  const p=photos.find(p=>p.src===src);return layer({id,type:'image',src,...box,imageWidth:p?.width||560,imageHeight:p?.height||1100});
 }
 function seed(d,business=''){
  const f=format(d.format,d.template),portrait=f.height>f.width*1.1,t=d.template,c=hex(d.accent,'#590425'),text=hex(d.text,'#590425');
  const motif=['arch','ribbon','botanical','sunrise','festive','frame'].includes(t)?t:'none';
  const dark=t==='festive',ink=dark?'#fef8ed':text,hasPhoto=t==='photo'||t==='collage',layers=[];
  const field=(id,field,x,y,w,h=8,size=26,prefix='')=>layer({id,type:'field',field,x,y,width:w,height:h,fontSize:size,color:ink,prefix});
  let x=9,w=82,titleY=12,start=36;
  if(hasPhoto){
   const sources=t==='collage'?[d.photo||'/assets/photos/parentalite-12.jpg','/assets/photos/parentalite-5.jpg','/assets/photos/parentalite-10.jpg']:[d.photo||'/assets/photos/parentalite-11.jpg'];
   if(portrait){sources.forEach((s,i)=>layers.push(imageLayer(s,{x:6+i*(88/sources.length),y:4,width:86/sources.length,height:26},'photo-'+i)));titleY=33;start=49;}
   else{sources.forEach((s,i)=>layers.push(imageLayer(s,{x:65,y:4+i*(78/sources.length),width:31,height:76/sources.length,panY:t==='collage'&&i===0?15:50},'photo-'+i)));x=7;w=54;titleY=12;start=35;}
  }
  const company=layer({id:'business',type:'text',text:business,x,y:portrait&&hasPhoto?30.5:4,width:w,height:portrait&&hasPhoto?3:6,fontSize:14,color:ink,align:hasPhoto?'left':'center'});
  if(t==='custom')return canvas({background:d.background,accent:c,motif:'none',layers:[company,{id:'title',type:'text',text:d.title||'Carte cadeau',x:10,y:12,width:80,height:15,font:'serif',fontSize:58,color:text},field('recipient','recipient',10,40,80,10,28,'Pour : '),field('amount','amount',10,63,80,12,46)]});
  if(business)layers.push(company);
  layers.push(layer({id:'title',type:'text',text:d.title||'Carte cadeau',x,y:titleY,width:w,height:portrait?12:17,font:'serif',fontSize:t==='sunrise'?62:56,color:ink,align:hasPhoto?'left':'center'}));
  if(!hasPhoto||!portrait)layers.push(layer({id:'subtitle',type:'text',text:d.subtitle||'Un moment à offrir',x,y:titleY+(portrait?12:17),width:w,height:8,fontSize:19,color:ink,align:hasPhoto?'left':'center'}));
  const positions=portrait&&hasPhoto?[46,54,62,72,81]:[36,46,56,67,79],heights=portrait&&hasPhoto?[6,6,9,8,5]:[8,8,10,10,6];
  layers.push(field('recipient','recipient',x,positions[0],w,heights[0],27,'Pour : '),field('sender','sender',x,positions[1],w,heights[1],23,'De la part de : '),field('service','service',x,positions[2],w,heights[2],24),field('amount','amount',x,positions[3],w,heights[3],40),field('message','message',x,positions[4],w,heights[4],18));
  if(d.logo)layers.push(imageLayer(d.logo,{x:43,y:2,width:14,height:9},'logo'));
  return canvas({background:dark?c:hex(d.background,'#fef8ed'),accent:dark?'#f4ccad':c,motif,layers});
 }
 function model(d,business=''){
  const f=format(d.format,d.template),h=1000*f.height/f.width;
  if(d.template==='imported'){
   const im=T.normalize(d.imported),area={x:0,y:0,w:1000,h:h*.85},scale=Math.min(area.w/im.width,area.h/im.height),iw=im.width*scale,ih=im.height*scale,ix=(1000-iw)/2,iy=(area.h-ih)/2;
   const layers=[imageLayer(im.image,{x:ix/10,y:iy/h*100,width:iw/10,height:ih/h*100},'artwork')];
   if(layers[0]){layers[0].fit='contain';layers[0].imageWidth=im.width;layers[0].imageHeight=im.height;}
   for(const v of im.fields)layers.push({...v,type:'field',field:v.id,id:v.id,x:(ix+v.x*iw/100)/10,y:(iy+v.y*ih/100)/h*100,width:v.width*iw/1000,height:v.height*ih/h,fontSize:v.fontSize*iw/1000});
   return{...f,h,background:'#ffffff',accent:'#590425',motif:'none',layers:layers.filter(Boolean),imported:true,coordinate:{x:ix,y:iy,width:iw,height:ih}};
  }
  const m=d.template==='custom'?canvas(d.studio):seed(d,business);return{...f,h,...m};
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
  if(m.motif==='arch')return`<path d="M60 ${h*.8}V260A440 220 0 0 1 940 260V${h*.8}" fill="none" stroke="${c}" stroke-width="8" opacity=".15"/>`;
  if(m.motif==='ribbon')return`<path d="M48 0V${h*.85}M0 64H1000" stroke="${c}" stroke-width="26" opacity=".16"/><path d="M49 65C-25-10 135 0 49 65C160-10 180 130 49 65L86 160M49 65L20 160" fill="none" stroke="${c}" stroke-width="5"/>`;
  if(m.motif==='sunrise')return`<path d="M335 75A165 85 0 0 1 665 75" fill="${c}" opacity=".13"/><path d="M350 78A150 73 0 0 1 650 78M370 78A130 53 0 0 1 630 78" fill="none" stroke="${c}" stroke-width="3" opacity=".4"/>`;
  if(m.motif==='botanical')return[0,1].map(side=>`<g transform="translate(${side?970:30} ${side?h*.78:20}) rotate(${side?180:0})" stroke="${c}" fill="${c}" opacity=".45"><path d="M0 0Q70 75 55 170" fill="none" stroke-width="2"/>${[20,55,90,125].map((y,i)=>`<ellipse cx="${i%2?54:24}" cy="${y}" rx="10" ry="23" transform="rotate(${i%2?40:-40} ${i%2?54:24} ${y})"/>`).join('')}</g>`).join('');
  if(m.motif==='festive')return[80,230,790,925].map((x,i)=>`<path d="M${x} 12V${i%2?72:120}" stroke="${c}" stroke-width="2"/><path d="M${x} ${i%2?72:120}l8 17 18 2-13 12 4 18-17-9-17 9 4-18-13-12 18-2z" fill="${c}" opacity=".6"/>`).join('');
  return'';
 }
 function render(d,gift,label='',editable=false){
  if(d.template==='imported'&&format(d.format,d.template).id==='original')return T.render(gift,d.imported,label,editable);
  const m=model(d,gift.professional||''),v=values(gift,label),warnings=[],clip='gift-clip-'+(++renderId)+'-';
  const layers=m.layers.map((l,i)=>{
   const b={x:l.x*10,y:l.y*m.h/100,width:l.width*10,height:l.height*m.h/100};
   const attr=editable?(m.imported&&l.type==='field'?` data-gift-field="${l.id}"`:` data-studio-layer="${l.id}"`)+` tabindex="0" role="button" aria-label="Déplacer ${esc(l.type==='field'?T.LABELS[l.field]:l.type==='image'?'la photo':l.type==='shape'?'la forme':l.text.slice(0,35))}"`:'';
   let body='';
   if(l.type==='image'){const p=photoBox(l,b);body=`<defs><clipPath id="${clip+i}"><rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}"/></clipPath></defs><image href="${esc(l.src)}" x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" preserveAspectRatio="none" clip-path="url(#${clip+i})"/>`;}
   else if(l.type==='shape'){body=l.shape==='circle'?`<ellipse cx="${b.x+b.width/2}" cy="${b.y+b.height/2}" rx="${b.width/2}" ry="${b.height/2}" fill="${l.color}"/>`:`<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${l.shape==='line'?3:b.height}" rx="8" fill="${l.color}"/>`;}
   else{const a=T.layout(l,content(l,v),m.h);if(a.overflow)warnings.push(l.type==='field'?T.LABELS[l.field]:'Texte');body=(l.opaque?`<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="${l.background}"/>`:'')+`<text x="${a.textX}" y="${a.baseline}" font-family="${esc(fonts[l.font])}" font-size="${a.size}" font-weight="${l.bold?'600':'400'}" text-anchor="${a.anchor}" fill="${l.color}">${a.lines.map((s,i)=>`<tspan x="${a.textX}" dy="${i?a.lineHeight:0}">${esc(s)}</tspan>`).join('')}</text>`;}
   if(editable)body+=`<rect class="gift-layer-outline naitea-gift-field-zone" x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="transparent"/>`;
   return`<g${attr}>${body}</g>`;
  }).join('');
  const footerY=m.h*.86,footerText=[v.amount+' · Code '+v.code,'Valable jusqu’au '+v.expires+' · Bon de démonstration sans valeur réelle.'];
  return`<article class="naitea-gift-art gift-studio-art"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${m.h}" class="naitea-imported-gift-canvas" role="img" aria-label="Carte cadeau ${m.width} par ${m.height} millimètres"><rect width="1000" height="${m.h}" fill="${m.background}"/>${motifSVG(m)}${layers}${m.coordinate?`<rect data-gift-coordinate-space x="${m.coordinate.x}" y="${m.coordinate.y}" width="${m.coordinate.width}" height="${m.coordinate.height}" fill="none"/>`:''}<rect x="0" y="${footerY}" width="1000" height="${m.h-footerY}" fill="#fffdf9"/><text fill="#590425" font-size="16" font-family="&quot;Source Sans 3&quot;, Arial">${footerText.map((s,i)=>`<tspan x="30" y="${footerY+28+i*26}">${i===0?esc(v.amount)+' · Code <tspan class="naitea-gift-code">'+esc(v.code)+'</tspan>':esc(s)}</tspan>`).join('')}</text></svg>${warnings.length?'<p role="status" class="naitea-gift-template-warning">Agrandis la zone de texte avant de télécharger : '+esc(warnings.join(', '))+'.</p>':''}</article>`;
 }
 function privateImages(d){return model(d).layers.some(l=>l.type==='image'&&!photos.some(p=>p.src===l.src));}
 function publicCanvas(v){const c=canvas(v);c.layers=c.layers.filter(l=>l.type!=='image'||photos.some(p=>p.src===l.src));return c;}
 function crc(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return(c^0xffffffff)>>>0;}
 async function density(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer()),chunk=new Uint8Array(21),v=new DataView(chunk.buffer);v.setUint32(0,9);chunk.set([112,72,89,115],4);v.setUint32(8,11811);v.setUint32(12,11811);chunk[16]=1;v.setUint32(17,crc(chunk.slice(4,17)));return new Blob([bytes.slice(0,33),chunk,bytes.slice(33)],{type:'image/png'});
 }
 async function exportPNG(d,gift,label=''){
  if(d.template==='imported'&&format(d.format,d.template).id==='original')return T.exportGift(gift,d.imported,label);
  const m=model(d),v=values(gift,label);for(const l of m.layers)if(['text','field'].includes(l.type)&&T.layout(l,content(l,v),m.h).overflow)throw Error('Agrandis la zone de texte avant de télécharger.');
  // Rasterize the same inert SVG used by the preview, embedding only validated local image bytes.
  const doc=new DOMParser().parseFromString(render(d,gift,label),'text/html'),svg=doc.querySelector('svg');
  for(const im of svg.querySelectorAll('image')){const src=im.getAttribute('href');if(src.startsWith('/')){if(!photos.some(p=>p.src===src)&&!T.safeImage(src))throw Error('Photo non autorisée.');const response=await fetch(src,{redirect:'error'});if(!response.ok)throw Error('Photo indisponible.');const blob=await response.blob();const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});im.setAttribute('href',data);}}
  const fontResponse=await fetch('/assets/landing/SourceSans3-Variable.woff2',{redirect:'error'});if(!fontResponse.ok)throw Error('Police indisponible.');
  const fontBytes=new Uint8Array(await fontResponse.arrayBuffer());let binary='';for(const b of fontBytes)binary+=String.fromCharCode(b);const style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent='@font-face{font-family:\'Source Sans 3\';src:url(data:font/woff2;base64,'+btoa(binary)+') format(\"woff2\");font-weight:200 900}';svg.prepend(style);
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
  try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=Math.round(m.width/25.4*300);c.height=Math.round(m.height/25.4*300);c.getContext('2d').drawImage(im,0,0,c.width,c.height);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('Téléchargement indisponible.');return density(blob);}finally{URL.revokeObjectURL(url);}
 }
 function formatIcon(id){const portrait=id==='a6-portrait',square=id==='square',long=id==='dl',w=portrait?36:long?74:58,h=portrait?68:square?58:long?34:42;return`<svg viewBox="0 0 100 90" aria-hidden="true"><rect x="${50-w/2}" y="${45-h/2}" width="${w}" height="${h}" rx="8" fill="#f1d6c1" stroke="#590425" stroke-width="2"/><path d="M50 ${45-h/2}v${h}M${50-w/2} 45h${w}" stroke="#bf5b45" stroke-width="5"/><path d="M50 44C25 18 34 8 50 31C66 8 75 18 50 44" fill="none" stroke="#590425" stroke-width="3"/></svg>`;}
 return{formats,templates,format,layer,canvas,seed,model,render,privateImages,publicCanvas,exportPNG,formatIcon,photos};
});
