// Native concurrency checks in a disposable LOCAL database. No hosted URL or
// credential is accepted; the existing synthetic cluster uses a Unix socket.
const {Client}=require('pg'),{randomBytes,randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const socket='/tmp/naitea-postgres/socket',port=55439,database='naitea_test_family_checkout_'+randomBytes(6).toString('hex');
const connect=async name=>{const c=new Client({host:socket,port,user:'postgres',database:name,ssl:false});await c.connect();return c;};
const parameters=args=>args.map(v=>v&&typeof v==='object'&&!(v instanceof Date)&&!Buffer.isBuffer(v)?JSON.stringify(v):v);
(async()=>{
 assert(fs.statSync(socket).isDirectory());const admin=await connect('postgres');let client,one,two,created=false;
 try{
  const version=Number((await admin.query('show server_version_num')).rows[0].server_version_num);assert(version>=170000&&version<180000);
  for(const name of ['anon','authenticated','service_role']){
   const r=(await admin.query('select rolsuper,rolbypassrls from pg_roles where rolname=$1',[name])).rows[0];
   if(!r)await admin.query('create role '+name+(name==='service_role'?' bypassrls':''));else assert.equal(r.rolsuper,false);
  }
  await admin.query('create database '+database);created=true;client=await connect(database);
  const db={
   exec:sql=>client.query(sql.replace(/create role anon;|create role authenticated;|create role service_role bypassrls;/g,'')),
   query:(sql,args=[])=>client.query(sql,parameters(args)),
   transaction:async fn=>{await client.query('begin');try{const result=await fn(db);await client.query('commit');return result;}catch(e){await client.query('rollback');throw e;}},
   close:async()=>{}
  };
  await db.exec('create extension btree_gist');await require('./helpers/access-database.cjs').legacy(db);
  await db.exec(fs.readFileSync(path.resolve(__dirname,'../docs/sql/cohort_access.sql'),'utf8'));
  for(const name of fs.readdirSync(path.resolve(__dirname,'../supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.resolve(__dirname,'../supabase/migrations',name),'utf8'));
  const {fixture,A,SERVICE,LINK,WORKSHOP}=await import('./helpers/family-checkout-fixture.mjs'),f=await fixture({database:db});
  await db.query("update public.naitea_services set payment_mode='choice',deposit_cents=null where id=$1",[SERVICE]);
  await db.query("update public.naitea_workshops set payment_mode='choice',deposit_cents=null,capacity=1 where id=$1",[WORKSHOP]);
  const policy=await f.value('select naitea_family_private.policy($1) r',[A]),details={first_name:'Parent',last_name:'Exemple',phone:'+33612345678',coparent:false,coparent_first_name:null,coparent_last_name:null,child:false,child_first_name:null,child_age:null,newsletter:false};
  one=await connect(database);two=await connect(database);
  async function race(kind,payload,otherSQL,otherArgs){
   await one.query('begin');await one.query('set local role service_role');
   const first=(await one.query('select public.naitea_prepare_family_checkout($1,$2) r',[kind,JSON.stringify(payload)])).rows[0].r;assert.equal(first.code,'HELD');
   const pending=two.query(otherSQL,parameters(otherArgs)).then(r=>r.rows[0].r,e=>e);
   await new Promise(resolve=>setTimeout(resolve,200));
   const waiting=(await admin.query('select wait_event_type from pg_stat_activity where pid=$1',[two.processID])).rows[0];assert.equal(waiting.wait_event_type,'Lock','the second connection must wait for the real database lock');
   await one.query('commit');const second=await pending;if(second instanceof Error)throw second;assert.equal(second.code,'FULL');return {first:first.code,second:second.code,secondWaitedForLock:true};
  }
  const shared={request:randomUUID(),returnHash:'a'.repeat(64),email:'pro@example.test',mode:'choice',deposit:null,policy:policy.version,privacy:'family-privacy-2026-12-06',testAck:true,legal:null};
  const appointment=await race('appointment',{...shared,offer:LINK,price:9000,rule:f.slot.rule_id,start:new Date(f.slot.starts_at).toISOString(),modality:'practice',duration:60,first:'Parent',last:'Exemple',phone:'+33612345678',coparent:'no',visitAddress:null},
   'select public.naitea_book_family_appointment_with_privacy($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) r',
   [LINK,f.slot.rule_id,f.slot.starts_at,'practice',randomUUID(),'ordinary-parent@example.test','Parent','Exemple','+33612345678',9000,60,'no',null,policy.version,'family-privacy-2026-12-06']);
  const workshop=await race('workshop',{...shared,request:randomUUID(),returnHash:'b'.repeat(64),offer:WORKSHOP,price:5000,seats:1,details},
   'select public.naitea_book_family_workshop_with_privacy($1,$2,$3,$4,$5,$6,$7,$8,$9) r',
   [WORKSHOP,'another-parent@example.test',1,randomUUID(),'c'.repeat(64),details,policy.version,5000,'family-privacy-2026-12-06']);
  assert.equal((await db.query("select count(*)::int n from public.naitea_appointments where starts_at=$1 and status='pending'",[f.slot.starts_at])).rows[0].n,1);
  assert.equal((await db.query("select sum(seats)::int n from public.naitea_bookings where workshop_id=$1 and status='pending'",[WORKSHOP])).rows[0].n,1);
  const out='/workspace/artifacts/naitea-family-checkout-2026-12-09';fs.mkdirSync(out,{recursive:true});const report={engine:'PostgreSQL 17',scope:'disposable local database, synthetic people, no provider calls',appointment,workshop};fs.writeFileSync(out+'/postgres-concurrency.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{
  for(const c of [one,two,client])if(c){try{await c.query('rollback');await c.end();}catch{}}
  if(created)await admin.query('drop database '+database+' with (force)');await admin.end();
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
