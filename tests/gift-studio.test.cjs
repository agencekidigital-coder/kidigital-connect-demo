const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('../assets/gift-studio.js'),P=require('../assets/platform-tools.js');
const gift={valueCents:3000,recipient:'Camille <script>alert(1)</script>',buyerName:'Alex',code:'DEMO-TEST',expiresAt:'2027-06-07T10:00:00Z',message:'Un moment pour vous.'};
test('gift print formats preserve millimetres and bound custom dimensions',()=>{
 assert.deepEqual(S.format('a6-landscape'),S.formats[0]);assert.equal(S.format('a6-portrait').height,148);
 assert.equal(S.format({id:'custom',width:999,height:-4}).width,250);assert.equal(S.format({id:'custom',width:999,height:-4}).height,50);
 assert.equal(S.format({id:'custom',width:'20',height:NaN}).width,148);assert.equal(S.format('unknown').id,'a6-landscape');
 assert.equal(S.format('original','imported').id,'original');assert.equal(S.format('original','photo').id,'a6-landscape');
});
test('custom canvases reject active sources, bound layers and reserve the canonical footer',()=>{
 const c=S.canvas({background:'red;url(https://evil.test)',layers:[{id:'one',type:'text',text:'<img onerror=alert(1)>',x:999,y:999,width:200,height:200},{id:'one',type:'field',field:'amount'},{type:'field',field:'__proto__'},{type:'image',src:'https://tracker.test/pixel.png'}]});
 assert.equal(c.layers.length,1);assert.equal(c.layers[0].x,4);assert.equal(c.layers[0].y,6);assert.equal(c.background,'#fef8ed');
 assert.equal(S.canvas({layers:Array.from({length:50},(_,i)=>({id:'field-'+i,type:'text',text:'hello'}))}).layers.length,24);
 const d=P.giftDesign({template:'custom',studio:c});const html=S.render(d,gift,'Prestation <img src=x onerror=alert(1)>',true);
 assert(!html.includes('<script>'));assert(!html.includes('<img onerror'));assert(html.includes('&lt;img'));assert(html.includes('30,00'));assert(html.includes('DEMO-TEST'));
});
test('all supplied gift styles reflow across the supplied formats with valid text and image geometry',()=>{
 for(const [template] of S.templates.filter(([t])=>!['custom','imported'].includes(t)))for(const f of S.formats){const d=P.giftDesign({template,format:f}),m=S.model(d);assert(m.layers.length>=5);assert.match(S.render(d,gift,'Un accompagnement individuel'),/Carte cadeau/);for(const l of m.layers){assert(l.x>=0&&l.y>=0);assert(l.x+l.width<=100.001);assert(l.y+l.height<=86.001);assert(Number.isFinite(l.fontSize));}}
});
test('gift share snapshots retain formats, catalogue photos and authored layouts, without issued gift or account data',()=>{
 const d=P.giftDesign({template:'custom',format:'a6-portrait',studio:{layers:[{id:'title',type:'text',text:'Mon cadeau'},{id:'photo',type:'image',src:S.photos.at(-1).src}]}});
 const state={profile:{first:'Professionnelle',email:'PRIVATE'},brand:{name:'Exemple'},offers:[{id:'o1',title:'Portage',price:65}],berceau:{giftDesign:d,gifts:[{code:'SECRET_CODE',recipient:'PRIVATE'}]},auth:{token:'SECRET_TOKEN'}};
 const shared=P.decodeGift(P.encodeGift(state));assert.equal(shared.design.format.id,'a6-portrait');assert.equal(shared.design.studio.layers[1].src,S.photos.at(-1).src);assert.equal(shared.design.studio.layers[0].text,'Mon cadeau');assert(!/PRIVATE|SECRET_/.test(JSON.stringify(shared)));
 state.berceau.giftDesign=P.giftDesign({template:'photo',photo:'data:image/png;base64,YQ=='});assert.throws(()=>P.encodeGift(state),/images importées/);
});
test('extended photo bank contains local licensed assets for every requested subject',()=>{
 assert(S.photos.length>=19);for(const cat of ['Bébés','Enfants','Parents','Femmes enceintes','Futurs parents','Jeunes parents'])assert(S.photos.some(p=>p.category===cat));
 for(const p of S.photos){assert(p.width>0&&p.height>0);assert(fs.statSync(path.join(__dirname,'..',p.src)).size>1000);assert(!p.src.includes('http'));}
});
