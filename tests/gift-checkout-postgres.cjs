// Real PostgreSQL row/advisory locks; a disposable local database and synthetic people only.
const {Client}=require('pg'),{randomBytes,randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const socket='/tmp/naitea-postgres/socket',port=55439,database='naitea_test_gifts_'+randomBytes(6).toString('hex');
const connect=async name=>{const c=new Client({host:socket,port,user:'postgres',database:name,ssl:false});await c.connect();return c;};
const parameters=args=>args.map(v=>v&&typeof v==='object'&&!(v instanceof Date)&&!Buffer.isBuffer(v)?JSON.stringify(v):v);
(async()=>{
 assert(fs.statSync(socket).isDirectory());const admin=await connect('postgres');let client,one,two,created=false;
 try{
  const version=Number((await admin.query('show server_version_num')).rows[0].server_version_num);assert(version>=170000&&version<180000);
  for(const name of ['anon','authenticated','service_role']){const r=(await admin.query('select rolsuper from pg_roles where rolname=$1',[name])).rows[0];if(!r)await admin.query('create role '+name+(name==='service_role'?' bypassrls':''));else assert.equal(r.rolsuper,false);}
  await admin.query('create database '+database);created=true;client=await connect(database);
  const db={exec:sql=>client.query(sql.replace(/create role anon;|create role authenticated;|create role service_role bypassrls;/g,'')),query:(sql,args=[])=>client.query(sql,parameters(args)),transaction:async fn=>{await client.query('begin');try{const r=await fn(db);await client.query('commit');return r;}catch(e){await client.query('rollback');throw e;}},close:async()=>{}};
  await db.exec('create extension btree_gist');await require('./helpers/access-database.cjs').legacy(db);await db.exec(fs.readFileSync(path.resolve(__dirname,'../docs/sql/cohort_access.sql'),'utf8'));
  for(const n of fs.readdirSync(path.resolve(__dirname,'../supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.resolve(__dirname,'../supabase/migrations',n),'utf8'));
  const {fixture}=await import('./helpers/gift-checkout-fixture.mjs'),{A}=await import('./helpers/family-checkout-fixture.mjs'),f=await fixture({database:db});one=await connect(database);two=await connect(database);
  const {action,challenge,...input}=f.input();input.returnHash='a'.repeat(64);
  await one.query('begin');await one.query('set local role service_role');const first=(await one.query('select public.naitea_prepare_gift_checkout($1) r',[JSON.stringify(input)])).rows[0].r;assert.equal(first.code,'HELD');
  const competing=two.query('select public.naitea_prepare_gift_checkout($1) r',[JSON.stringify({...input,request:randomUUID(),returnHash:'b'.repeat(64)})]);await new Promise(r=>setTimeout(r,150));assert.equal((await admin.query('select wait_event_type from pg_stat_activity where pid=$1',[two.processID])).rows[0].wait_event_type,'Lock');await one.query('commit');assert.equal((await competing).rows[0].r.code,'PENDING');
  const id=first.purchase.id,settlement={account:'acct_FamilyA',session:'cs_test_ConcurrentGift',amount:10000,currency:'eur',outcome:'paid',paymentIntent:'pi_ConcurrentGift'};
  await one.query('begin');const paid=(await one.query("select public.naitea_gift_checkout_worker('settle',null,$1,$2) r",[id,JSON.stringify(settlement)])).rows[0].r;
  const duplicate=two.query("select public.naitea_gift_checkout_worker('settle',null,$1,$2) r",[id,JSON.stringify(settlement)]);await new Promise(r=>setTimeout(r,150));assert.equal((await admin.query('select wait_event_type from pg_stat_activity where pid=$1',[two.processID])).rows[0].wait_event_type,'Lock');await one.query('commit');assert.equal((await duplicate).rows[0].r.code,paid.code);
  await one.query('begin');const mail=(await one.query("select public.naitea_gift_checkout_worker('mail_claim',$1,$2,$3) r",[A,id,JSON.stringify({event:'confirmed'})])).rows[0].r;assert.equal(mail.mail_state,'sending');
  const duplicateMail=two.query("select public.naitea_gift_checkout_worker('mail_claim',$1,$2,$3) r",[A,id,JSON.stringify({event:'confirmed'})]);await new Promise(r=>setTimeout(r,150));await one.query('commit');assert.equal((await duplicateMail).rows[0].r,null);
  assert.equal((await db.query('select count(*)::int n from naitea_gift_checkout_private.purchases where code is not null')).rows[0].n,1);
  const report={engine:'PostgreSQL 17',scope:'disposable local SQL, no external provider',onePendingPurchase:true,oneCodeOnConcurrentSettlement:true,oneMailClaim:true};const out='/workspace/artifacts/naitea-gift-brand-payments-2026-12-11';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/postgres-concurrency.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{for(const c of [one,two,client])if(c){try{await c.query('rollback');await c.end();}catch{}}if(created)await admin.query('drop database '+database+' with (force)');await admin.end();}
})().catch(e=>{console.error(e);process.exitCode=1;});
