const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {setup}=require('./helpers/access-database.cjs'),G=require('../assets/gift-publication.js'),S=require('../assets/gift-studio.js');
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',C='cccccccc-cccc-4ccc-8ccc-cccccccccccc',session=id=>id.slice(0,8)+'-2222-4222-8222-'+id.slice(-12);
test('gift publication database enforces live sessions, tenant ownership, strict documents, revocation and disabling without touching business records',async()=>{
 const db=await setup(),q=async(s,a=[])=>(await db.query(s,a)).rows,v=async(s,a=[])=>(await q(s,a))[0]?.r;
 const root=async(s,a=[])=>{await db.exec('reset role');return q(s,a);};
 const login=async(id)=>{await root("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,session_id:session(id),role:'authenticated',aal:'aal1',is_anonymous:false})]);await db.exec('set role authenticated');};
 const anon=()=>db.exec('reset role;set role anon');
 const command=(action,document=null,revision=null)=>v('select public.naitea_gift_model_command($1,$2,$3) r',[action,document,revision]);
 const resolve=slug=>v('select public.naitea_public_gift_model($1) r',[slug]);
 const snapshot=t=>G.snapshot({brand:{name:'Marque '+t},berceau:{giftDesign:{template:t}},offers:[]});
 try{
  await db.exec(fs.readFileSync('supabase/migrations/20261207215624_gift_model_publication.sql','utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261208204503_gift_family_journey.sql','utf8'));
  for(const id of [A,B,C]){await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id.slice(0,8)+'@example.test']);await q('insert into auth.sessions(id,user_id) values($1,$2)',[session(id),id]);}
  for(const id of [A,B,C])await q("insert into public.naitea_profiles(id,business_name) values($1,'Professionnelle fictive')",[id]);
  for(const id of [A,B])await q("insert into naitea_access_private.members(professional_id,status) values($1,'active')",[id]);
  for(const [t] of S.templates.filter(([t])=>t!=='imported'))assert.equal(await v('select naitea_gift_private.valid_document($1) r',[snapshot(t)]),true,'database accepts canonical '+t);
  for(const mutate of [d=>d.design.studio.motif=null,d=>d.design.studio.layers[0].id=null,d=>d.extra='private',d=>d.design.studio.layers[0].src='https://tracker.test/a.png']){const bad=snapshot('collage');mutate(bad);assert.equal(await v('select naitea_gift_private.valid_document($1) r',[bad]),false);}
  await login(A);await assert.rejects(command('get'),/GIFT_DISABLED/);await root('update naitea_gift_private.settings set enabled=true');
  await login(A);assert.equal((await command('get')).model,null);const first=(await command('publish',snapshot('collage'))).model;assert(first.published);assert.equal((await command('publish',snapshot('collage'))).model.revision,first.revision,'uncertain first request repeats idempotently');
  await assert.rejects(q('select * from naitea_gift_private.models'),/permission denied/);
  await login(B);assert.equal((await command('get')).model,null);await assert.rejects(command('publish',snapshot('photo'),first.revision),/GIFT_CHANGED/);const other=(await command('publish',snapshot('botanical'))).model;assert.notEqual(first.slug,other.slug);
  await login(C);await assert.rejects(command('get'),/BETA_ACCESS_REQUIRED/);await assert.rejects(command('publish',snapshot('photo')),/BETA_ACCESS_REQUIRED/);
  await anon();assert.deepEqual(await resolve(first.slug),snapshot('collage'));await assert.rejects(command('get'),/permission denied/);await assert.rejects(q('select * from naitea_gift_private.models'),/permission denied/);
  await login(A);await assert.rejects(command('publish',{...snapshot('photo'),family:{email:'forbidden'}},first.revision),/GIFT_INVALID/);await assert.rejects(command('publish',snapshot('photo'),first.revision),/GIFT_RATE_LIMIT/);
  await root("update naitea_gift_private.models set updated_at=now()-interval '10 seconds' where professional_id=$1",[A]);await login(A);const updated=(await command('publish',snapshot('photo'),first.revision)).model;assert.equal(updated.slug,first.slug);assert.notEqual(updated.revision,first.revision);assert.equal((await command('publish',snapshot('photo'),first.revision)).model.revision,updated.revision);await assert.rejects(command('unpublish',null,first.revision),/GIFT_CHANGED/);
  await command('unpublish',null,updated.revision);await anon();assert.equal(await resolve(first.slug),null);await root('select 1');assert.deepEqual((await q('select document from naitea_gift_private.models where professional_id=$1',[A]))[0].document,{});
  await login(A);const off=(await command('get')).model;await root("update naitea_gift_private.models set updated_at=now()-interval '10 seconds' where professional_id=$1",[A]);await login(A);const republished=(await command('publish',snapshot('arch'),off.revision)).model;assert.notEqual(republished.slug,first.slug);
  await root("update naitea_access_private.members set status='suspended' where professional_id=$1",[A]);await anon();assert.equal(await resolve(republished.slug),null);await login(A);await assert.rejects(command('get'),/BETA_ACCESS_REQUIRED/);
  await root('delete from auth.sessions where user_id=$1',[B]);await login(B);await assert.rejects(command('get'),/AUTH_REQUIRED/);
  await root('update naitea_gift_private.settings set enabled=false');await anon();assert.equal(await resolve(other.slug),null);await root('select 1');assert.equal((await q('select count(*)::int n from naitea_gift_private.models'))[0].n,2);
 }finally{await db.close();}
});
