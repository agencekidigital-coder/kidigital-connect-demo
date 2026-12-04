// Requires the synthetic full-schema fixture in a local PostgreSQL 17 cluster.
// Unix socket only; this script cannot target a hosted Supabase database.
const {spawn,execFileSync}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const database=process.env.NAITEA_TEST_PG_DATABASE||'postgres';if(!/^(?:postgres|naitea_test_[a-z0-9_]+)$/.test(database))throw Error('Synthetic local database required');
const socket='/tmp/naitea-postgres/socket',psql='/tmp/naitea-postgres/root/usr/lib/postgresql/17/bin/psql',args=['-h',socket,'-p','55439','-U','postgres','-d',database,'-v','ON_ERROR_STOP=1','-At'];
const query=sql=>execFileSync(psql,[...args,'-c',sql],{encoding:'utf8'}).trim();
async function race(sql1,sql2){
 const first=spawn(psql,args,{stdio:['pipe','pipe','pipe']});let out='',error='',started=false,second;
 first.stdout.on('data',part=>{out+=part;if(!started&&out.includes('CONFIRMED')){started=true;second=new Promise((resolve,reject)=>{const p=spawn(psql,[...args,'-c',sql2]);let s='',e='';p.stdout.on('data',d=>s+=d);p.stderr.on('data',d=>e+=d);p.on('close',code=>code===0?resolve(s):reject(Error(e)));});}});
 first.stderr.on('data',p=>error+=p);first.stdin.end('begin;\n'+sql1+';\nselect pg_sleep(2);\ncommit;\n');
 await new Promise((resolve,reject)=>first.on('close',code=>code===0?resolve():reject(Error(error))));assert(started,'first reservation committed to its held transaction');const other=await second;
 const row=s=>JSON.parse(s.split('\n').find(line=>line.startsWith('{')));assert.equal(row(out).code,'CONFIRMED');assert.equal(row(other).code,'FULL');return {first:row(out).code,second:row(other).code};
}
(async()=>{
 assert(fs.statSync(socket).isDirectory());const version=query('show server_version');assert(version.startsWith('17.'));
 const owner=query("select id from public.naitea_profiles where id=(select id from auth.users where email='recipe-family-pro@example.invalid')");assert(/^[a-f0-9-]{36}$/.test(owner));
 const workshop=query(`insert into public.naitea_workshops(professional_id,title,description,starts_at,capacity,price_cents,status,category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city) values('${owner}','Concurrence fictive','Non médical',now()+interval '20 days',1,2500,'published','Parentalité','Europe/Paris',array['Jeunes parents'],'venue','Maison fictive','1 rue Exemple','59000','Lille') returning id`).split('\n')[0];
 assert(/^[a-f0-9-]{36}$/.test(workshop));const policy=`(public.naitea_family_booking_context('workshop','${workshop}')->'policy'->>'version')`,details=`'{"first_name":"Parent","last_name":"Fictif","phone":"+33612345678","coparent":false,"child":false,"newsletter":false}'::jsonb`;
 const workshopSql=email=>`select public.naitea_book_family_workshop_with_privacy('${workshop}','${email}',1,'${randomUUID()}',repeat('${email[0]}',64),${details},${policy},2500,'family-privacy-2026-12-03')`;
 const workshopRace=await race(workshopSql('a@example.invalid'),workshopSql('b@example.invalid'));assert.equal(query(`select sum(seats) from public.naitea_bookings where workshop_id='${workshop}' and status='confirmed'`),'1');
 const service=JSON.parse(query(`select json_build_object('id',id,'link',booking_link)::text from public.naitea_services where professional_id='${owner}' limit 1`));
 const slot=JSON.parse(query(`select row_to_json(s)::text from naitea_private.appointment_slots_for_owner('${owner}','${service.id}',(now() at time zone 'Europe/Paris')::date+3) s limit 1`));
 const appointmentSql=email=>`select public.naitea_book_family_appointment_with_privacy('${service.link}','${slot.rule_id}','${slot.starts_at}','home','${randomUUID()}','${email}','Parent','Fictif','+33612345678',2500,60,'no','{"street":"1 rue Exemple","postalCode":"59000","city":"Lille","country":"France"}',${policy},'family-privacy-2026-12-03')`;
 const appointmentRace=await race(appointmentSql('a@example.invalid'),appointmentSql('b@example.invalid'));assert.equal(query(`select count(*) from public.naitea_appointments where professional_id='${owner}' and status='confirmed' and starts_at='${slot.starts_at}'`),'1');
 const report={status:'passed',version,scope:'local Unix-socket cluster with synthetic people, no provider connection',workshopRace,appointmentRace};fs.writeFileSync('/workspace/artifacts/naitea-family-bookings/postgres-concurrency.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
})().catch(error=>{console.error(error);process.exitCode=1;});
