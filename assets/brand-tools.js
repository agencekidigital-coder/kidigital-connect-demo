/* Brand metadata reused by the communication and gift studios. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaBrandTools=api;})(globalThis,function(){
 'use strict';
 const name=s=>typeof s==='string'&&/^[\p{L}\p{N} _'-]{1,80}$/u.test(s);
 const local=['/assets/berceau/typographie/NaiteaTitres-Semibold.ttf','/assets/landing/SourceSans3-Variable.woff2'];
 function safeFont(src){return typeof src==='string'&&src.length<=2800000&&(local.includes(src)||/^\/api\/font\?family=[A-Za-z0-9%+_.-]+&weight=(?:400|500|600|700)$/.test(src)||/^data:font\/(?:ttf|otf|woff|woff2);base64,[A-Za-z0-9+/]+={0,2}$/.test(src));}
 function fonts(value){const seen=new Set();return(Array.isArray(value)?value:[]).slice(0,4).filter(f=>f&&['serif','sans'].includes(f.role)&&name(f.family)&&safeFont(f.src)&&!seen.has(f.role)&&seen.add(f.role)).map(f=>({role:f.role,family:f.family,src:f.src}));}
 function assets(brand={},custom=[]){return fonts([['serif',brand.titleFont],['sans',brand.bodyFont]].filter(([,family])=>name(family)).map(([role,family])=>({role,family,src:family==='Naitea Titres'?local[0]:family==='Source Sans 3'?local[1]:custom.find(f=>f.family===family)?.data||'/api/font?family='+encodeURIComponent(family)+'&weight=400'})));}
 function color(v,f){return /^#[a-f0-9]{6}$/i.test(v||'')?v:f;}
 function palette(b={}){return{accent:color(b.accent,'#590425'),background:color(b.background,color(b.third,'#fef8ed')),text:color(b.text,'#590425')};}
 function colors(b={}){const n=normalize(b);return[['accent','Couleur principale'],['secondary','Couleur secondaire'],['third','Troisième couleur'],['background','Couleur de fond'],['text','Couleur des textes']].map(([key,label])=>({key,label,value:n[key]}));}
 function fontFamily(role,assets=[]){const base=role==='serif'?'Georgia, serif':'"Source Sans 3", Arial, sans-serif',f=fonts(assets).find(f=>f.role===role);return f?JSON.stringify(f.family)+','+base:base;}
 const image=v=>typeof v==='string'&&v.length<=1500000&&(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)||/^\/assets\/(?!.*\.\.)[-\w/]+\.(?:png|jpg|webp)$/.test(v))?v:'';
 function normalize(v={}){const p=palette(v);return{name:String(v.name||'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,160),...p,secondary:color(v.secondary,'#bf5b45'),third:color(v.third,'#fef8ed'),titleFont:name(v.titleFont)?v.titleFont:'Naitea Titres',bodyFont:name(v.bodyFont)?v.bodyFont:'Source Sans 3',logo:image(v.logo),pictograms:(Array.isArray(v.pictograms)?v.pictograms:[]).slice(0,24).filter(p=>p&&image(p.src)).map((p,i)=>({id:/^[\w-]{1,60}$/.test(p.id||'')?p.id:'picto-'+i,name:String(p.name||'Pictogramme').slice(0,100),src:image(p.src)})),fontAssets:fonts(v.fontAssets)};}
 return{fonts,safeFont,assets,palette,colors,fontFamily,normalize};
});
