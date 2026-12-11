/* Shared gift models contain public design material only. No issued gift or family records. */
(function(root,factory){
 const node=typeof module==='object'&&module.exports;
 const api=factory(node?require('./gift-studio.js'):root.NaiteaGiftStudio,node?require('./gift-template.js'):root.NaiteaGiftTemplate,node?require('./platform-tools.js'):root.NaiteaPlatformTools);
 if(node)module.exports=api;else root.NaiteaGiftPublication=api;
})(globalThis,function(S,T,P){
 'use strict';
 const MAX_BYTES=4*1024*1024;
 const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
 const clean=(v,n)=>String(v||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,n);
 const stable=v=>JSON.stringify(v,(_k,x)=>plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 function image(src){
  if(S.publicImage(src))return true;
  if(!T.safeImage(src)||!src.startsWith('data:'))return false;
  try{
   const [head,encoded]=src.split(','),b=atob(encoded.slice(0,32));
   return head==='data:image/png;base64'&&b.startsWith('\x89PNG\r\n\x1a\n')||head==='data:image/jpeg;base64'&&b.startsWith('\xff\xd8\xff')||head==='data:image/webp;base64'&&b.startsWith('RIFF')&&b.slice(8,12)==='WEBP';
  }catch{return false;}
 }
 function snapshot(state,design){
  const d=P.giftDesign(design||state.berceau?.giftDesign,state.brand),raw=P.publicGiftConfig(state);
  const format=S.format(d.format,d.template),paper={id:format.id,width:format.width,height:format.height};
  let final;
  if(d.template==='imported'){
   const imported=T.normalize({...d.imported,fonts:d.fonts?.length?d.fonts:d.imported?.fonts});if(!imported.fonts?.length)delete imported.fonts;if(!imported.image)throw Error('Importe le visuel avant de créer ton lien.');
   final={template:'imported',format:paper,imported};
  }else{
   const studio=S.canvas(S.model(d,raw.business||raw.professional));studio.baseTemplate=null;
   final={template:'custom',format:paper,studio};
  }
  const document={version:2,business:clean(raw.business||raw.professional,150),config:{amounts:raw.config.amounts,months:raw.config.months,offers:raw.config.offers,workshops:raw.config.workshops,enabled:raw.config.enabled,custom:raw.config.custom,min:raw.config.min,max:raw.config.max},offers:raw.offers,design:final};
  if(!valid(document))throw Error('Le modèle dépasse 4 Mo ou contient une image non prise en charge. Réduis le poids des photos.');
  return document;
 }
 function valid(doc){
  if(!plain(doc)||doc.version!==2||Object.keys(doc).sort().join(',')!=='business,config,design,offers,version'||typeof doc.business!=='string'||doc.business!==clean(doc.business,150))return false;
  const c=doc.config;
  if(!plain(c)||!['amounts,months,offers,workshops','amounts,custom,enabled,max,min,months,offers,workshops'].includes(Object.keys(c).sort().join(','))||!Array.isArray(c.amounts)||c.amounts.length>8||c.amounts.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<5||x>1000)||!Number.isInteger(c.months)||c.months<1||c.months>24||typeof c.offers!=='boolean'||typeof c.workshops!=='boolean')return false;
  if(Object.hasOwn(c,'enabled')&&(typeof c.enabled!=='boolean'||typeof c.custom!=='boolean'||!Number.isFinite(c.min)||!Number.isFinite(c.max)||c.min<5||c.max>1000||c.min>c.max))return false;
  if(!Array.isArray(doc.offers)||doc.offers.length>40||doc.offers.some(o=>!plain(o)||Object.keys(o).sort().join(',')!=='id,price,title'||typeof o.id!=='string'||o.id!==clean(o.id,80)||typeof o.title!=='string'||o.title!==clean(o.title,100)||typeof o.price!=='number'||!Number.isFinite(o.price)||o.price<0||o.price>1000))return false;
  const d=doc.design;if(!plain(d)||!plain(d.format))return false;
  const f=S.format(d.format,d.template),format={id:f.id,width:f.width,height:f.height};
  if(stable(d.format)!==stable(format))return false;
  if(d.template==='imported'){
   if(Object.keys(d).sort().join(',')!=='format,imported,template'||stable(T.normalize(d.imported))!==stable(d.imported)||!image(d.imported.image))return false;
  }else if(d.template==='custom'){
   if(Object.keys(d).sort().join(',')!=='format,studio,template'||stable((()=>{const c=S.canvas(d.studio);if(!Object.hasOwn(d.studio,'fonts'))delete c.fonts;return c;})())!==stable(d.studio)||d.studio.baseTemplate!==null||d.studio.layers.some(l=>l.type==='image'&&!image(l.src)))return false;
  }else return false;
  return new TextEncoder().encode(JSON.stringify(doc)).length<=MAX_BYTES;
 }
 function url(slug,origin,offer=''){
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(slug||''))throw Error('Lien de modèle invalide.');
  const u=new URL('/bon-cadeau.html',origin);if(offer)u.searchParams.set('offre',offer);u.hash='modele='+slug;return u.href;
 }
 function displayDesign(d){
  if(d.template!=='imported'||d.format.id!=='original')return d;
  const ratio=d.imported.width/d.imported.height,width=ratio<1?105:148;
  return{...d,format:{id:'custom',width,height:Math.round(width/ratio/.85)}};
 }
 return{MAX_BYTES,snapshot,valid,image,stable,url,displayDesign};
});
