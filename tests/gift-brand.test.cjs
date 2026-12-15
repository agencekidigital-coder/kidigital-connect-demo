const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../assets/brand-tools.js'),T=require('../assets/gift-template.js'),S=require('../assets/gift-studio.js'),P=require('../assets/platform-tools.js'),G=require('../assets/gift-publication.js');
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const brand={name:'Atelier public',accent:'#112233',secondary:'#445566',third:'#778899',background:'#faf0e0',text:'#223344',titleFont:'Ma police Titres',bodyFont:'Ma police Textes',fontAssets:[{role:'serif',family:'Ma police Titres',src:'/assets/berceau/typographie/NaiteaTitres-Semibold.ttf'},{role:'sans',family:'Ma police Textes',src:'/assets/landing/SourceSans3-Variable.woff2'}]};
const gift={valueCents:10000,recipient:'Léa Exemple',buyerName:'Alex Exemple',message:'Pour vous',code:'DEMO-EXEMPLE',expiresAt:'2027-12-10T12:00:00Z'};
const design=()=>P.giftDesign({template:'imported',imported:{image,width:1400,height:1000,fonts:brand.fontAssets,fields:[{...T.defaultField('recipient'),font:'serif'},{...T.defaultField('amount',1),font:'sans'}]}},brand);
test('all five brand colors retain their own roles and the chosen background',()=>{
 assert.deepEqual(B.colors(brand).map(c=>c.value),['#112233','#445566','#778899','#faf0e0','#223344']);assert.equal(B.palette(brand).background,'#faf0e0');
 assert(B.colors({accent:'red;url(https://evil.test)'}).every(c=>/^#[a-f0-9]{6}$/i.test(c.value)));
});
test('imported cards retain both brand roles in original and print formats and bind the actual family values',()=>{
 for(const format of ['original','a6-landscape','a6-portrait']){
  const d={...design(),format:S.format(format,'imported')},model=S.model(d);assert.deepEqual(model.fonts,brand.fontAssets);
  const html=S.render(d,gift,'Une prestation');assert.match(html,/Ma police Titres/);assert.match(html,/Ma police Textes/);assert.match(html,/Léa Exemple/);assert.match(html,/100,00/);
  const next=S.render(d,{...gift,recipient:'Nouveau prénom',valueCents:6000},'Autre prestation');assert.match(next,/Nouveau prénom/);assert.match(next,/60,00/);assert(!next.includes('Léa Exemple'));
 }
});
test('published imported cards preserve safe fonts and variable fields without private account data',()=>{
 const doc=G.snapshot({brand,auth:{token:'PRIVATE'},berceau:{giftDesign:design(),gifts:[{code:'SECRET'}]},offers:[]});assert(G.valid(doc));assert.deepEqual(doc.design.imported.fonts,brand.fontAssets);assert(!/PRIVATE|SECRET/.test(JSON.stringify(doc)));
 const shown=S.render(G.displayDesign(doc.design),gift,'Une prestation');assert.match(shown,/Ma police Titres/);assert.match(shown,/100,00/);
 const bad=structuredClone(doc);bad.design.imported.fonts[0].src='https://tracker.test/font.ttf';assert(!G.valid(bad));
});
test('legacy imported documents keep their exact shape while fonts are strictly normalized',()=>{
 const old=T.normalize({image,fields:[]});assert(!Object.hasOwn(old,'fonts'));assert.deepEqual(T.normalize(old),old);
 const d=T.normalize({...old,fonts:[...brand.fontAssets,{role:'serif',family:'Other',src:'/api/font?family=Other&weight=400'},{role:'sans',family:'bad',src:'javascript:alert(1)'}]});assert.deepEqual(d.fonts,brand.fontAssets);
});

test('live gift preview, paid voucher and studio samples have distinct notices on all formats',()=>{
 const issued={...gift,code:'NTA-'+'A'.repeat(32)};
 const designs=[P.giftDesign({template:'classic'}), ...['original','a6-landscape'].map(f=>({...design(),format:S.format(f,'imported')}))];
 for(const d of designs){
  const preview=S.render(d,{...gift,code:'À venir'},'Une prestation',false,'preview');
  assert.match(preview,/Aperçu avant paiement/);
  assert.doesNotMatch(preview,/fictif|sans valeur réelle|démonstration/i);
  const card=S.render(d,issued,'Une prestation',false,'issued');
  assert.ok(card.includes(issued.code));
  assert.match(card,/À utiliser sur Naïtea/);
  assert.doesNotMatch(card,/fictif|sans valeur réelle|démonstration|avant paiement/i);
  assert.match(S.render(d,issued,'Une prestation'),/sans valeur réelle/);
  assert.match(S.render(d,gift,'Une prestation',false,'issued'),/sans valeur réelle/);
 }
});
