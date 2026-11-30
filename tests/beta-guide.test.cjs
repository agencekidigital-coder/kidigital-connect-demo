const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../assets/beta-guide.js');
const fields={area:'disponibilites',device:'telephone',goal:'Ajouter trois jours',observed:'Un jour manque',steps:'Ouvrir les disponibilités\nCocher trois jours'};
test('guide links accept only bounded pro sections and never select an external destination',()=>{
 for(const section of G.SECTIONS)assert.equal(G.sectionFromURL('https://beta.example/pro?section='+section),section);
 assert.equal(G.sectionFromURL('http://127.0.0.1:4201/pro?section=familles'),'familles');
 for(const value of ['javascript:/pro?section=offers','http://remote.test/pro?section=offers','https://me:password@beta.example/pro?section=offers','https://beta.example/pro?section=admin','https://beta.example/pro?section=offers&section=familles','https://beta.example/pro?section=offers&vue=parents','https://beta.example/familles?section=offers','https://beta.example/pro?section=offers#access_token=secret','https://beta.example/pro?section=https://evil.test','broken'])assert.equal(G.sectionFromURL(value),'');
});
test('feedback contains only entered fields and a Paris timestamp, without account context',()=>{
 const text=G.report({...fields,email:'private@example.test',access_token:'secret',family_id:'private-id',url:'https://test/#token=secret'},'2026-11-30T12:00:00Z');
 assert.match(text,/Rubrique : Disponibilités/);assert.match(text,/Appareil : Téléphone/);assert.match(text,/13:00/);assert.match(text,/Cocher trois jours/);assert(!/private@example|access_token|private-id|https:/.test(text));
 assert.match(G.report(fields,'2027-07-01T12:00:00Z'),/14:00/);
});
test('feedback masks secret keys and login tokens before copy, download or mail preparation',()=>{
 const raw='sb_secret_abc123 sk_live_live123 sk_test_fake123 whsec_123\nhttps://beta.test/#access_token=verysecret&refresh_token=another&code=login123\npassword=my-password eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJpZCJ9.c2lnbmF0dXJl';
 const text=G.report({...fields,observed:raw});
 for(const secret of ['sb_secret_abc123','sk_live_live123','sk_test_fake123','whsec_123','verysecret','another','login123','my-password','eyJhbGciOiJIUzI1NiJ9'])assert(!text.includes(secret));
 assert.match(text,/masqué/);
});
test('feedback rejects invalid and oversized input instead of coercing or trusting it',()=>{
 for(const input of [{...fields,area:'constructor'},{...fields,device:'__proto__'},{...fields,goal:' '},{...fields,observed:{name:'not text'}},{...fields,steps:'a'.repeat(1501)},{...fields,goal:'hello\u0000there'}])assert.throws(()=>G.report(input));
 assert.match(G.report({...fields,goal:'e\u0301crire'}),/écrire/);
});
test('mail preparation has one fixed recipient and cannot inject extra email headers',()=>{
 const text='Retour\r\n&bcc=other@example.test?subject=wrong';const u=new URL(G.mailURL(text));assert.equal(u.protocol,'mailto:');assert.equal(u.pathname,'contact@naitea.fr');assert.equal(u.searchParams.get('subject'),'Retour sur la bêta Naïtea');assert.equal(u.searchParams.get('body'),text);assert.equal(u.searchParams.get('bcc'),null);assert.throws(()=>G.mailURL('a'.repeat(5001)));
});
