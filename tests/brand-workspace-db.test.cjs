const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {setup}=require('./helpers/access-database.cjs'),B=require('../assets/brand-tools.js');
test('private branding uses the live account, rejects owner switching, conflicts and active sources, and is never public',async()=>{
 const db=await setup(),A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',C='cccccccc-cccc-4ccc-8ccc-cccccccccccc',session=id=>id.slice(0,8)+'-2222-4222-8222-'+id.slice(-12),q=async(s,a=[])=>(await db.query(s,a)).rows,v=async(s,a=[])=>(await q(s,a))[0]?.r;
 const root=async(s,a=[])=>{await db.exec('reset role');return q(s,a);};const login=async id=>{await root("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,session_id:session(id),role:'authenticated',aal:'aal1',is_anonymous:false})]);await db.exec('set role authenticated');};
 const command=(owner,value=null,revision=null)=>v('select public.naitea_brand_workspace($1,$2,$3) r',[owner,value,revision]);
 try{
  for(const name of ['20261207215624_gift_model_publication.sql','20261208133819_professional_brand_workspace.sql','20261208204503_gift_family_journey.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'));
  for(const id of [A,C]){await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id.slice(0,8)+'@example.test']);await q('insert into auth.sessions(id,user_id) values($1,$2)',[session(id),id]);await q("insert into public.naitea_profiles(id,business_name) values($1,'Activité fictive')",[id]);await q("insert into naitea_access_private.members(professional_id,status) values($1,'active')",[id]);}
  const first=B.normalize({name:'Atelier de famille',accent:'#30473a',titleFont:'Naitea Titres',fontAssets:B.assets({titleFont:'Naitea Titres',bodyFont:'Source Sans 3'})});
  assert.equal(await v('select naitea_gift_private.valid_brand($1) r',[first]),true);
  await login(A);await assert.rejects(command(A),/GIFT_DISABLED/);await root('update naitea_gift_private.settings set enabled=true');await login(A);const saved=await command(A,first);assert.equal(saved.owner,A);assert.deepEqual(saved.brand.value,first);assert.equal((await command(A,first)).brand.revision,saved.brand.revision);
  await login(C);assert.equal((await command(C)).brand,null);await assert.rejects(command(A,first),/BRAND_OWNER_CHANGED/);await assert.rejects(q('select * from naitea_gift_private.brands'),/permission denied/);
  await db.exec('reset role;set role anon');await assert.rejects(command(A),/permission denied/);await assert.rejects(q('select * from naitea_gift_private.brands'),/permission denied/);
  await login(A);await assert.rejects(command(A,{...first,families:[]},saved.brand.revision),/BRAND_INVALID/);await assert.rejects(command(A,{...first,logo:'https://tracker.test/a.png'},saved.brand.revision),/BRAND_INVALID/);
  const changed=await command(A,{...first,name:'Mon nouveau nom'},saved.brand.revision);await assert.rejects(command(A,{...first,name:'Écrasement périmé'},saved.brand.revision),/BRAND_CHANGED/);assert.notEqual(changed.brand.revision,saved.brand.revision);
  const G=require('../assets/gift-publication.js'),font={role:'serif',family:'Import Exemple',src:'data:font/ttf;base64,'+fs.readFileSync('assets/berceau/typographie/NaiteaTitres-Semibold.ttf').toString('base64')};
  const branded=B.normalize({...first,titleFont:font.family,fontAssets:[font]}),withFont=await command(A,branded,changed.brand.revision);assert.deepEqual(withFont.brand.value.fontAssets,[font]);
  const document=G.snapshot({brand:branded,berceau:{giftDesign:{template:'classic',fonts:[font]}},offers:[]});assert(G.valid(document));const shared=(await v("select public.naitea_gift_model_command('publish',$1,null) r",[document])).model;assert.deepEqual(await v('select public.naitea_public_gift_model($1) r',[shared.slug]),document);
  await root('delete from auth.sessions where user_id=$1',[A]);await login(A);await assert.rejects(command(A),/AUTH_REQUIRED/);
 }finally{await db.close();}
});
