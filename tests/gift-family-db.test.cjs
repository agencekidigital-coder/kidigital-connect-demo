// Actual migrations and role grants in isolated PostgreSQL. No remote project or family records.
const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/privacy-database.cjs'),G=require('../assets/gift-publication.js');
test('a family gift entry requires both an opted-in professional profile and its own explicitly published model',async()=>{
 const db=await setup(),A='dddddddd-aaaa-4aaa-8aaa-aaaaaaaaaaaa',sid='dddddddd-2222-4222-8222-aaaaaaaaaaaa';
 const q=async(s,a=[])=>(await db.query(s,a)).rows,v=async(s,a=[])=>(await q(s,a))[0]?.r;
 const root=async()=>db.exec('reset role'),login=async()=>{await root();await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:A,session_id:sid,role:'authenticated',aal:'aal1',is_anonymous:false})]);await db.exec('set role authenticated');};
 const projection=async slug=>{await root();await db.exec('set role service_role');return v('select public.naitea_professional_family_page($1) r',[slug]);};
 const document=G.snapshot({brand:{name:'Cocon fictif'},berceau:{giftConfig:{enabled:true,custom:true,min:25,max:250,months:6},giftDesign:{template:'photo'}},offers:[{id:'one',title:'Accompagnement public',price:60}]});
 try{
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[A,'gift-pro@example.test']);await q('insert into auth.sessions(id,user_id) values($1,$2)',[sid,A]);
  await q("insert into public.naitea_profiles(id,business_name,workshop_catalog_slug,public_details_enabled,profile_details) values($1,'Cocon fictif','cocon-fictif',false,$2)",[A,{job:'Doula',city:'Lille'}]);await q("insert into naitea_access_private.members(professional_id,status) values($1,'active')",[A]);await db.exec('update naitea_gift_private.settings set enabled=true');
  const slug='cocon-fictif';assert.equal(await projection(slug),null);await login();const first=(await v("select public.naitea_gift_model_command('publish',$1,null) r",[document])).model;
  assert.equal(await projection(slug),null,'publishing a gift cannot publish a private professional profile');await root();await q('update public.naitea_profiles set public_details_enabled=true where id=$1',[A]);
  let page=await projection(slug);assert.equal(page.gift_model_slug,first.slug);assert.equal(page.profile.business_name,'Cocon fictif');assert(!JSON.stringify(page).includes('gift-pro@example.test'));assert(!JSON.stringify(page).includes('data:image/'));
  await root();const legacy=structuredClone(document);for(const k of ['enabled','custom','min','max'])delete legacy.config[k];assert(G.valid(legacy));assert.equal(await v('select naitea_gift_private.valid_document($1) r',[legacy]),true);
  for(const settings of [{min:1},{max:1001},{custom:'true'},{enabled:null},{min:200,max:100},{extra:'secret'}]){const bad={...document,config:{...document.config,...settings}};assert.equal(G.valid(bad),false);assert.equal(await v('select naitea_gift_private.valid_document($1) r',[bad]),false);}
  await q("update naitea_gift_private.models set updated_at=now()-interval '10 seconds' where professional_id=$1",[A]);await login();const disabled=(await v("select public.naitea_gift_model_command('publish',$1,$2) r",[{...document,config:{...document.config,enabled:false}},first.revision])).model;
  assert.equal((await projection(slug)).gift_model_slug,undefined,'the professional can hide gifts without disabling the whole profile');
  await root();await db.exec('set role anon');await assert.rejects(v('select public.naitea_professional_family_page($1) r',[slug]),/permission denied/);await assert.rejects(q('select * from naitea_gift_private.models'),/permission denied/);
  await root();await q("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);assert.equal(await projection(slug),null);assert(disabled.published);
 }finally{await db.close();}
});
