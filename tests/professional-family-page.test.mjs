import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfessionalFamilyHandler,familyProfileEnabled,publicFamilyProfileConfigured} from '../server/professional-family-page.mjs';
import core from '../assets/professional-page.js';
import {env as familyEnv,policy,start} from './helpers/family-booking-fixture.mjs';
const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_FAMILY_PROFILE_ENABLED:'true',SUPABASE_URL:'https://fixtureproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30),NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'s'.repeat(30)};
function fixture(configuration=env){const calls=[],data={owner_id:A,has_portrait:true,profile:{business_name:'Cabinet A',public_details_enabled:true,workshop_catalog_slug:'cabinet-a',profile_details:{job:'Accompagnante',hours:'Lundi : 9 h à 17 h'}},services:[{id:A,title:'Accompagnement A',status:'active',has_cover:true,price_cents:4500,duration_minutes:60}],workshops:[]};let authOwner=A,bookingLinks=null;
 const handler=createProfessionalFamilyHandler({fetchImpl:async(input,options={})=>{
  const u=new URL(input);calls.push({u,options});
  if(u.pathname==='/auth/v1/user')return Response.json(authOwner?{id:authOwner}:null,{status:authOwner?200:401});
  if(u.pathname.endsWith('/rpc/naitea_professional_family_page'))return Response.json(data);
  if(u.pathname.endsWith('/rpc/naitea_family_booking_links'))return Response.json(bookingLinks);
  if(u.pathname.startsWith('/storage/v1/object/authenticated/'))return new Response(new Uint8Array([255,216,255,1,255,217]),{headers:{'Content-Type':'image/jpeg'}});
  if(u.pathname.startsWith('/storage/v1/object/list/'))return Response.json([{name:'profile.jpg'},{name:A+'.jpg'}]);
  if(u.pathname.endsWith('/naitea_profiles'))return Response.json([{id:A,...data.profile,profile_revision:A}]);
  const rows=u.pathname.endsWith('naitea_services')?data.services:data.workshops;
  return Response.json(rows.map(x=>({...x,professional_id:A})));
 }});
 const req=(path,options={})=>handler(new Request('https://beta.example'+path,options),configuration);
 return{req,calls,data,setAuth:x=>{authOwner=x;},setBookingLinks:x=>{bookingLinks=x;}};
}
const headers={Authorization:'Bearer a.a.a'};
test('the dedicated booking page lists eligible offers according to the professional’s display choice',async()=>{
 const origin='https://beta.example';
 const config={...familyEnv,NAITEA_BOOKING_ORIGIN:origin,NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED:'true'};
 const f=fixture(config),path='/rendez-vous/cabinet-doula-lille';
 f.data.profile.public_profile_path='/professionnelle/cabinet-doula-lille';
 f.data.resolved_route='cabinet-doula-lille';
 f.data.services[0].description='Accompagnement **personnalisé**';
 f.data.services.push({...f.data.services[0],id:B,title:'Offre en attente'});
 const workshop={id:A,title:'Atelier collectif',status:'published',starts_at:start,price_cents:5000,pricing_unit:'duo',duration_label:'1 h'};
 const expiredId='cccccccc-cccc-4ccc-cccc-cccccccccccc';
 f.data.workshops.push(workshop,{...workshop,id:B,title:'Atelier non réservable'},{...workshop,id:expiredId,title:'Atelier passé',starts_at:'2020-01-01T10:00:00Z'});
 const links={policy,services:[
  {id:A,path:'/accompagnement-cabinet-a'},
  {id:B,path:'/accompagnement-en-attente',test_payment:true,live_payment:false}
 ],workshops:[{id:A,path:'/atelier/collectif/reserver'},{id:B,path:'/atelier/non-reservable/reserver',test_payment:true,live_payment:false},{id:expiredId,path:'/atelier/passe/reserver'}]};
 f.setBookingLinks(links);
 const redirect=await f.req('/rendez-vous/cabinet-a');
 assert.equal(redirect.status,308);
 assert.equal(redirect.headers.get('Location'),path);
 const response=await f.req(path);
 assert.equal(response.status,200);
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow');
 const html=await response.text();
 assert.match(html,/<h1>Prendre rendez-vous<\/h1>/);
 assert.match(html,/href="\/accompagnement-cabinet-a#naitea-reservation"/);
 assert.match(html,/Accompagnement personnalisé/);
 assert.match(html,/60 min · 45,00\s€/);
 assert.match(html,/href="\/atelier\/collectif\/reserver"/);
 assert.match(html,/<time datetime="[^"]+">[^<]+<\/time>/);
 assert.match(html,/1 h · 50,00\s€ \/ duo/);
 assert.match(html,/Réserver une place/);
 assert.doesNotMatch(html,/Offre en attente|Atelier non réservable|Atelier passé|Mon approche|Lundi|owner_id|sb_secret_/);
 for(const [content,present,absent] of [['appointments',/Accompagnement personnalisé/,/Ateliers à venir|Atelier collectif/],['workshops',/Atelier collectif/,/Accompagnements|Accompagnement personnalisé/]]){
  f.setBookingLinks({...links,booking_page_content:content});
  const filtered=await (await f.req(path)).text();
  assert.match(filtered,present);
  assert.doesNotMatch(filtered,absent);
 }
 const profile=await (await f.req(f.data.profile.public_profile_path)).text();
 assert.match(profile,/href="\/accompagnement-cabinet-a"/);
 assert.match(profile,/href="\/atelier\/collectif\/reserver"/);
 f.setBookingLinks({...links,booking_page_content:'workshops',workshops:[]});
 assert.match(await (await f.req(path)).text(),/Aucune réservation disponible/);
 assert.equal(await (await f.req(path,{method:'HEAD'})).text(),'');
 assert.equal((await f.req(path+'/photo/portrait')).status,404);
 f.setBookingLinks(null);
 const paused=await f.req(path);
 assert.match(await paused.text(),/Les rendez-vous en ligne ne sont pas ouverts/);
 f.data.profile.public_details_enabled=false;
 assert.equal((await f.req(path)).status,404);
});

test('canonical profile routes redirect legacy and renamed addresses while keeping photos on the same canonical route',async()=>{
 const f=fixture();f.data.profile.public_profile_path='/professionnelle/cabinet-doula-lille';f.data.resolved_route='cabinet-doula-lille';
 const old=await f.req('/professionnelle/cabinet-a');assert.equal(old.status,308);assert.equal(old.headers.get('Location'),f.data.profile.public_profile_path);
 const renamed=await f.req('/professionnelle/ancien-cabinet/doula/lille');assert.equal(renamed.status,308);assert.equal(renamed.headers.get('Location'),f.data.profile.public_profile_path);
 const segmented=await f.req('/professionnelle/cabinet/doula/lille');assert.equal(segmented.status,308);assert.equal(segmented.headers.get('Location'),f.data.profile.public_profile_path);
 const page=await f.req(f.data.profile.public_profile_path);assert.equal(page.status,200);assert.match(await page.text(),/rel="canonical" href="https:\/\/beta.example\/professionnelle\/cabinet-doula-lille"/);
 const photo=await f.req('/professionnelle/cabinet-a/photo/portrait');assert.equal(photo.status,308);assert.equal(photo.headers.get('Location'),f.data.profile.public_profile_path+'/photo/portrait');
 assert.equal((await f.req(f.data.profile.public_profile_path+'/photo/portrait')).status,200);
 f.data.profile.public_details_enabled=false;assert.equal((await f.req(f.data.profile.public_profile_path)).status,404);
});
test('flat slugs beyond the legacy length limit resolve only with a server-confirmed alias',async()=>{
 const f=fixture(),slug='a'.repeat(80)+'-'+'b'.repeat(80)+'-'+'c'.repeat(80);f.data.profile.public_profile_path='/professionnelle/'+slug;
 assert.equal((await f.req(f.data.profile.public_profile_path)).status,404);f.data.resolved_route=slug;
 assert.equal((await f.req(f.data.profile.public_profile_path)).status,200);assert.equal((await f.req(f.data.profile.public_profile_path+'/photo/portrait')).status,200);
 f.data.profile.public_profile_path='/professionnelle/new-name-doula-lille';assert.equal((await f.req('/professionnelle/'+slug)).headers.get('Location'),f.data.profile.public_profile_path);
});
test('a missing or browser key cannot read a public profile or photo, while private owner preview remains a separate capability',async()=>{
 let calls=0;const handler=createProfessionalFamilyHandler({fetchImpl:async()=>{calls++;throw Error('Must not contact provider');}});
 for(const key of [undefined,'',env.SUPABASE_PUBLISHABLE_KEY,'sb_secret_incomplete']){
  const config={...env,NAITEA_BOOKING_SUPABASE_SECRET:key};assert.equal(familyProfileEnabled(config),true);assert.equal(publicFamilyProfileConfigured(config),false);
  for(const path of ['/professionnelle/cabinet-a','/professionnelle/cabinet-a/photo/portrait']){const r=await handler(new Request('https://beta.example'+path),config);assert.equal(r.status,503);assert.equal(await r.text(),'Cette fiche n’est pas disponible pour le moment.');}
 }
 assert.equal(calls,0);const own=fixture({...env,NAITEA_BOOKING_SUPABASE_SECRET:undefined});assert.equal((await own.req('/api/family-preview',{headers})).status,200);assert.equal(publicFamilyProfileConfigured(env),true);assert.equal(publicFamilyProfileConfigured({...env,NAITEA_FAMILY_PROFILE_ENABLED:'false'}),false);
});
test('family view is opt-in and read-only; disabled and malformed requests stop before provider access',async()=>{
 let calls=0;const handler=createProfessionalFamilyHandler({fetchImpl:async()=>{calls++;throw Error();}});
 assert.equal(familyProfileEnabled({}),false);
 assert.equal((await handler(new Request('https://beta.example/api/family-preview'),{})).status,423);
 for(const [path,status,options]of [['/api/family-preview',401,{}],['/api/family-preview?owner='+B,400,{headers}],['/api/family-preview?photo=services&id='+A+'&id='+B,400,{headers}],['/api/family-preview?photo=portrait&id='+B,400,{headers}],['/api/family-preview?photo=unknown&id='+B,400,{headers}],['/professionnelle/cabinet-a?embed=1',404,{}],['/professionnelle/cabinet-a/photo/portrait/'+B,404,{}],['/professionnelle/cabinet-a',405,{method:'POST'}]])assert.equal((await handler(new Request('https://beta.example'+path,options),env)).status,status,path);
 assert.equal(calls,0);
});
test('private preview verifies Auth, selects only the verified owner with RLS and excludes internal columns',async()=>{
 const f=fixture(),r=await f.req('/api/family-preview',{headers}),data=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('Vary'),'Authorization');assert.match(r.headers.get('Cache-Control'),/private, no-store/);assert(!Object.hasOwn(data,'owner_id'));assert(!Object.hasOwn(data.profile,'id'));assert.equal(data.services[0].professional_id,undefined);
 for(const c of f.calls.filter(c=>c.u.pathname.startsWith('/rest/v1/naitea_'))){assert.equal(c.u.searchParams.get(c.u.pathname.endsWith('profiles')?'id':'professional_id'),'eq.'+A);assert.equal(c.options.headers.Authorization,headers.Authorization);assert.equal(c.options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(c.options.redirect,'manual');}
});
test('foreign provider rows and Auth failures cannot populate the private preview',async()=>{
 const f=fixture();f.setAuth(B);assert.equal((await f.req('/api/family-preview',{headers})).status,403);f.setAuth(null);assert.equal((await f.req('/api/family-preview',{headers})).status,401);
 const g=fixture();g.data.services[0].id='invalid';assert.equal((await g.req('/api/family-preview',{headers})).status,503);
});
test('the public page uses only the bounded server projection and never returns secrets or owner identifiers',async()=>{
 const f=fixture();f.data.services[0].id=B;const r=await f.req('/professionnelle/cabinet-a'),html=await r.text();assert.equal(r.status,200);assert.match(html,/Accompagnement A/);assert.match(html,/Lundi : 9 h à 17 h/);assert.match(html,/Les réservations ouvrent bientôt/);assert(!html.includes(env.NAITEA_BOOKING_SUPABASE_SECRET));assert(!html.includes(A));assert(!html.includes('prendre-rendez-vous'));assert(!html.includes('<script'));
 assert.equal(f.calls[0].options.headers.apikey,env.NAITEA_BOOKING_SUPABASE_SECRET);assert.deepEqual(JSON.parse(f.calls[0].options.body),{p_slug:'cabinet-a'});
 f.data.profile.public_details_enabled=false;assert.equal((await f.req('/professionnelle/cabinet-a')).status,404);
});
test('public photos require an eligible offer from that profile; private photos require a verified owner',async()=>{
 const f=fixture();assert.equal((await f.req('/professionnelle/cabinet-a/photo/services/'+B)).status,404);assert.equal(f.calls.length,1);
 assert.equal((await f.req('/professionnelle/cabinet-a/photo/services/'+A)).headers.get('Content-Type'),'image/jpeg');
 const g=fixture();assert.equal((await g.req('/api/family-preview?photo=portrait',{headers})).status,200);assert(g.calls.some(c=>c.u.pathname.endsWith('/'+A+'/profile.jpg')));
 g.setAuth(B);assert.equal((await g.req('/api/family-preview?photo=portrait',{headers})).status,403);
});
test('public projection rejects drafts and cross-profile slug mismatches',async()=>{
 const f=fixture();f.data.services[0].status='draft';assert.equal((await f.req('/professionnelle/cabinet-a')).status,404);f.data.services=[];assert.equal((await f.req('/professionnelle/cabinet-b')).status,404);
});
test('text and links stay escaped and profile bounds reject scripts, credential URLs and oversized fields',()=>{
 assert.throws(()=>core.details({unknown:'value'}));assert.throws(()=>core.details({job:'x'.repeat(161)}));assert.throws(()=>core.details({instagram:'javascript:alert(1)'}));assert.throws(()=>core.details({facebook:'https://me:password@example.test/'}));assert.throws(()=>core.details({specialties:Array(31).fill('a')}));
 const profile={business_name:'<img onerror=alert(1)>',profile_details:{approach:'<script>alert(1)</script>',instagram:'javascript:alert(1)',cancellationURL:'https://me:secret@example.test/'}};
 const html=core.render({profile,services:[{id:A,title:'<svg onload=alert(1)>',status:'draft',modalities:['home']}],workshops:[]},{privatePreview:true});assert(!html.includes('<script>'));assert(!html.includes('href="javascript:'));assert(!html.includes('https://me:secret'));assert.match(html,/Brouillon privé/);assert.match(html,/&lt;img/);
 assert.deepEqual(core.details({specialties:[' Massage bébé ','Massage bébé'],job:' Accompagnante '}),{specialties:['Massage bébé'],job:'Accompagnante'});
});

test('published gift entries use full-page links, require the gift feature, and never expose the internal model field',async()=>{
 const f=fixture({...env,NAITEA_GIFT_MODELS_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true'});f.data.gift_model_slug=B;
 const r=await f.req('/professionnelle/cabinet-a'),html=await r.text();assert.equal(r.status,200);assert.match(html,/Offrir un bon cadeau/);assert.match(html,/Utiliser un bon cadeau/);assert.match(html,new RegExp('href="/bon-cadeau.html#modele='+B+'"'));assert.match(html,/parcours=utiliser#modele=/);assert(!html.includes('gift_model_slug'));assert(!html.includes('owner_id'));
 const closed=fixture();closed.data.gift_model_slug=B;assert(!(await(await closed.req('/professionnelle/cabinet-a')).text()).includes('Offrir un bon cadeau'));
 for(const path of ['javascript:alert(1)','https://foreign.test/bon-cadeau.html#modele='+B,'/bon-cadeau.html#modele=bad'])assert(!core.render({profile:{},gift_path:path}).includes('Offrir un bon cadeau'));
});
