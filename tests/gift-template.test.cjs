const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../assets/gift-template.js'),P=require('../assets/platform-tools.js');
const image='data:image/jpeg;base64,YQ==';
const gift={recipient:'Camille <script>alert(1)</script>',buyerName:'Alex',valueCents:9000,code:'DEMO-EXEMPLE',expiresAt:'2027-06-07T12:00:00Z',message:'Un moment pour vous.'};
test('imported layouts keep only bounded, known fields and inert image sources',()=>{
 const d=T.normalize({image,width:1400,height:1000,fields:[{id:'sender',x:Infinity,y:999,width:200,fontSize:999,color:'red;url(https://evil.test)',opaque:true,background:'#123456'},{id:'sender',x:3},{id:'__proto__'},{id:'recipient',x:-100,y:-100}]});
 assert.equal(d.image,image);assert.equal(d.fields.length,2);assert.equal(d.fields[0].width,90);assert.equal(d.fields[0].x,10);assert.equal(d.fields[0].y,90);assert.equal(d.fields[0].fontSize,72);assert.equal(d.fields[0].color,'#590425');assert.equal(d.fields[1].x,0);
 for(const src of ['https://tracker.test/pixel.png','data:image/svg+xml;base64,YQ==','javascript:alert(1)','/assets/../../private.png','data:image/jpeg;base64,'+'Y'.repeat(1500001)])assert.equal(T.normalize({image:src}).image,'');
 assert.equal(T.normalize({image,width:1,height:1600}).image,'');
});
test('gift values come from the issued gift and rendering escapes every variable',()=>{
 const d=T.normalize({image,fields:[{id:'recipient'}, {id:'amount',opaque:true,background:'#ffffff'}]});const html=T.render(gift,d,'Prestation <img src=x onerror=alert(1)>',true);
 assert(html.includes('90,00'));assert(html.includes('DEMO-EXEMPLE'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'));assert(!html.includes('<img src=x'));
 assert.equal(T.values(gift).sender,'Alex');assert.throws(()=>T.values({...gift,valueCents:'9000'}));assert.throws(()=>T.values({...gift,expiresAt:'invalid'}));
});
test('word wrapping preserves all characters, bounds positions and reports text that cannot fit',()=>{
 const f=T.normalize({fields:[{id:'message',x:99,y:99,width:8,height:4,fontSize:72}]}).fields[0];assert.equal(f.x,92);assert.equal(f.y,96);
 const text='unmotvraimenttreslongsansespace';const rows=T.wrap(text,5,s=>s.length);assert.equal(rows.join(''),text);assert(rows.every(s=>s.length<=5));
 assert(T.layout(f,'x'.repeat(400),714,(s,font,size)=>s.length*size).overflow);
});
test('public gift links never carry imported artwork or template fields, and use an ordinary safe fallback',()=>{
 const state={profile:{first:'Pro'},brand:{name:'Exemple'},offers:[],berceau:{giftConfig:{},giftDesign:{template:'imported',imported:{image,fields:[{id:'sender',privateNote:'secret'}]}}}};
 const normalized=P.giftDesign(state.berceau.giftDesign);assert.equal(normalized.template,'imported');assert.equal(normalized.imported.image,image);
 const p=P.publicGiftConfig(state);assert.equal(p.design.template,'classic');assert(!Object.hasOwn(p.design,'imported'));assert(!JSON.stringify(p).includes('base64'));assert(!JSON.stringify(p).includes('secret'));
});
