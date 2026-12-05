const {test}=require('node:test'),assert=require('node:assert/strict');
const description=require('../assets/offer-description.js');
test('existing AI headings and bullet labels become bold text and lists without visible markers',()=>{
 const input='**Atelier de Parentalité : Le Bain Enveloppé**\n\nBienvenue aux familles.\n\n**Programme de l’atelier :**\n- **Accueil et Présentation** : Un moment pour échanger.\n- **Pratique guidée** : À adapter.\n\n**Public concerné :**\nJeunes parents et bébés.';
 const html=description.render(input);assert.match(html,/<strong>Atelier de Parentalité : Le Bain Enveloppé<\/strong>/);assert.match(html,/<ul><li><strong>Accueil et Présentation<\/strong> : Un moment pour échanger\.<\/li>/);assert.match(html,/<strong>Public concerné :<\/strong>/);assert.equal(html.includes('**'),false);
 assert.equal(description.plain('**Présentation**\nTexte'),'Présentation\nTexte');
});
test('description rendering escapes all input HTML and never adds links, event handlers or embedded media',()=>{
 const html=description.render('**<img src=x onerror=alert(1)>**\n\n<script>alert(1)</script>\n<a href="javascript:alert(1)">texte</a>');
 assert.match(html,/<strong>&lt;img/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<(?:img|script|a|iframe|svg)\b/i);assert.equal(description.render('**inachevé').includes('**'),false);
});
test('plain multiline descriptions stay readable and supported heading styles share the same rendering',()=>{
 assert.equal(description.render('Une ligne\r\nLa suite\r\n\r\nAutre paragraphe'),'<p>Une ligne<br>La suite</p><p>Autre paragraphe</p>');assert.equal(description.render('## Public concerné'),'<p><strong>Public concerné</strong></p>');assert.equal(description.render('__Présentation__'),'<p><strong>Présentation</strong></p>');assert.equal(description.render(null),'');
});
test('family profile uses formatted descriptions for both individual services and workshops',()=>{
 const page=require('../assets/professional-page.js');const html=page.render({profile:{business_name:'Cabinet fictif',profile_details:{}},services:[{status:'active',title:'Séance',description:'**La séance**\nTexte individuel',duration_minutes:60,price_cents:5000,modalities:['video']}],workshops:[{status:'published',title:'Atelier',description:'**Au programme**\n- Découverte',starts_at:'2026-12-10T09:00:00Z',price_cents:2000,target_audiences:[]}]});
 assert.match(html,/<strong>La séance<\/strong>/);assert.match(html,/<strong>Au programme<\/strong>/);assert.equal(html.includes('**'),false);
});
