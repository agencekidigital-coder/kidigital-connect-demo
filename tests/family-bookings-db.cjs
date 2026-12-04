// Full historical schema in an isolated PostgreSQL engine; synthetic accounts only.
const {setup}=require('./helpers/access-database.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',C='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const session=id=>id.slice(0,8)+'-2222-4222-8222-'+id.slice(-12);
(async()=>{const db=await setup(),q=async(sql,args=[])=>(await db.query(sql,args)).rows,r=async(sql,args=[])=>(await q(sql,args))[0]?.r,checks=[];
 const admin=async()=>db.exec('reset role');
 const login=async id=>{await admin();await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,session_id:session(id),role:'authenticated',aal:'aal1',is_anonymous:false})]);await db.exec('set role authenticated');};
 const server=async()=>db.exec('reset role;set role service_role');
 const settings=(enabled,revision=null,accept=true)=>r('select public.naitea_save_family_booking_settings($1,$2,$3) r',[{enabled,public_name:'Camille Accompagnement',public_email:'pro@example.test'},revision,accept]);
 try{
  await db.exec(fs.readFileSync('supabase/migrations/20261202130724_synced_professional_family_page.sql','utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261203143530_controlled_family_bookings.sql','utf8'));
  for(const name of ['20261203224733_workshop_archive_privacy_ack.sql','20261204084048_google_calendar_private_foundation.sql','20261204084321_google_calendar_server_sync.sql','20261204084355_google_calendar_availability_guards.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8'));
  for(const [id,slug]of [[A,'cabinet-a'],[B,'cabinet-b'],[C,'cabinet-c']]){
   await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,slug+'@example.test']);await q('insert into auth.sessions(id,user_id) values($1,$2)',[session(id),id]);
   await q("insert into public.naitea_profiles(id,business_name,full_name,workshop_catalog_slug,public_details_enabled,profile_details) values($1,'Activité Exemple','Identité privée',$2,true,$3)",[id,slug,{cancellation:'Annulation possible jusqu’à 48 heures avant.'}]);
  }
  await q("insert into naitea_access_private.members(professional_id,status) values($1,'active'),($2,'active')",[A,B]);await q('update naitea_access_private.settings set enforced=true');
  const svc=randomUUID(),svcB=randomUUID(),rule=randomUUID(),ruleB=randomUUID(),wa=randomUUID(),wb=randomUUID();
  await q("insert into public.naitea_services(id,professional_id,title,duration_minutes,price_cents,status,modality,modalities,location,booking_instructions) values($1,$2,'Soutien parental',60,4500,'active','home',array['home'],'À domicile','Prévoir une tenue confortable.'),($3,$4,'Soutien parental B',60,4500,'active','home',array['home'],'À domicile','')",[svc,A,svcB,B]);
  const day=(await r("select ((now() at time zone 'Europe/Paris')::date+3)::text r")),weekday=Number(await r("select extract(isodow from $1::date)::integer r",[day]));
  for(const [id,owner,service]of [[rule,A,svc],[ruleB,B,svcB]])await q("insert into public.naitea_service_availability(id,professional_id,service_id,weekday,start_minute,end_minute,modality,options) values($1,$2,$3,$4,540,720,'home',$5)",[id,owner,service,weekday,[{modality:'home',location_label:'À domicile',location_details:'Lille'}]]);
  for(const [id,owner,slug]of [[wa,A,'atelier-a'],[wb,B,'atelier-b']])await q("insert into public.naitea_workshops(id,professional_id,title,description,starts_at,capacity,price_cents,status,public_slug,category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city) values($1,$2,'Massage bébé','Atelier non médical',now()+interval '10 days',1,2500,'published',$3,'Massage bébé','Europe/Paris',array['Jeunes parents'],'venue','Maison de test','1 rue Exemple','59000','Lille')",[id,owner,slug]);
  await login(C);await assert.rejects(()=>settings(false),/BETA_ACCESS_REQUIRED/);await login(A);
  await assert.rejects(()=>settings(true,null,false),/FAMILY_CONTRACT_REQUIRED/);let saved=await settings(false);assert.equal(saved.code,'SAVED');
  assert.equal((await settings(false,null)).code,'ALREADY_SAVED');await assert.rejects(()=>settings(true),/FAMILY_SETTINGS_CHANGED/);
  saved=await settings(true,saved.revision);const config=await r('select public.naitea_family_booking_settings() r');assert.equal(config.enabled,true);assert.equal(config.profile_path,'/professionnelle/cabinet-a');
  await assert.rejects(()=>q('select * from naitea_family_private.settings'),/permission denied/);await assert.rejects(()=>r("select public.naitea_family_booking_context('workshop',$1) r",[wa]),/permission denied/);
  await login(B);await settings(true);assert.equal((await r('select public.naitea_family_booking_settings() r')).mail_jobs.length,0);
  await db.exec('reset role;set role anon');await assert.rejects(()=>r('select public.naitea_family_booking_settings() r'),/permission denied/);await assert.rejects(()=>r('select naitea_family_private.my_settings() r'),/permission denied/);checks.push('owner settings, contract, revision, anonymous and private schema protections');
  await server();const pol=(await r("select public.naitea_family_booking_context('workshop',$1) r",[wa])).policy,polB=(await r("select public.naitea_family_booking_context('workshop',$1) r",[wb])).policy;
  const details={first_name:'Parent',last_name:'Exemple',phone:'+33612345678',coparent:false,coparent_first_name:null,coparent_last_name:null,child:false,child_first_name:null,child_age:null,newsletter:false};
  const book=(w,request=randomUUID(),version=pol.version,price=2500,email='parent@example.test')=>r("select public.naitea_book_family_workshop_with_privacy($1,$2,1,$3,$4,$5,$6,$7,'family-privacy-2026-12-03') r",[w,email,request,'a'.repeat(64),details,version,price]);
  assert.equal((await book(wa,randomUUID(),'0'.repeat(64))).code,'POLICY_CHANGED');assert.equal((await book(wa,randomUUID(),pol.version,2600)).code,'CHANGED');
  const key=randomUUID(),booked=await book(wa,key);assert.equal(booked.code,'CONFIRMED');assert.equal((await book(wa,key)).code,'ALREADY_REQUESTED');assert.equal((await book(wa,randomUUID(),pol.version,2500,'other@example.test')).code,'FULL');
  const other=await book(wb,randomUUID(),polB.version);assert.equal(other.code,'CONFIRMED');
  await admin();let records=await q('select id,is_test,newsletter_requested_at,family_id from public.naitea_bookings order by id');assert(records.every(x=>x.is_test===false&&x.newsletter_requested_at===null));assert.equal((await q("select * from public.naitea_families where email='parent@example.test'")).length,2);assert.notEqual(records[0].family_id,records[1].family_id);checks.push('real workshop booking, atomic capacity, duplicate request, tariff and policy checks, separate CRM per professional');
  const link=await r('select booking_link r from public.naitea_services where id=$1',[svc]),linkB=await r('select booking_link r from public.naitea_services where id=$1',[svcB]);
  const slot=(await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,svc,day]))[0],slotB=(await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[B,svcB,day]))[0];assert(slot);
  const address={street:'1 rue Fictive',postalCode:'59000',city:'Lille',country:'France'},request=randomUUID();
  const ap=(o={})=>r("select public.naitea_book_family_appointment_with_privacy($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'family-privacy-2026-12-03') r",[o.link||link,o.rule||rule,o.start||slot.starts_at,'home',o.request||request,'parent@example.test','Parent','Exemple','+33612345678',o.price??4500,60,'unsure',o.address===undefined?address:o.address,o.policy||pol.version]);
  await server();assert.equal((await ap({address:null})).code,'ADDRESS_REQUIRED');assert.equal((await ap({price:4600})).code,'CHANGED');const appointment=await ap();assert.equal(appointment.code,'CONFIRMED');assert.equal((await ap()).code,'ALREADY_REQUESTED');assert.equal((await ap({request:randomUUID()})).code,'FULL');
  assert.equal((await ap({link:linkB,rule:ruleB,start:slotB.starts_at,policy:polB.version,request:randomUUID()})).code,'CONFIRMED');
  await admin();assert.equal((await q("select id from public.naitea_families where email='parent@example.test'")).length,2);const stored=(await q('select * from public.naitea_appointments where id=$1',[appointment.id]))[0];assert.equal(stored.is_test,false);assert.deepEqual(stored.family_visit_address,address);assert.equal(stored.booking_instructions,'Prévoir une tenue confortable.');assert.equal(stored.family_booking_terms.unit_price_cents,4500);checks.push('appointment slot lock, home address, immutable instructions and terms, existing CRM family reused');
  await login(B);assert.equal(await r('select public.naitea_family_appointment_details($1) r',[appointment.id]),null);await login(A);assert.deepEqual((await r('select public.naitea_family_appointment_details($1) r',[appointment.id])).visit_address,address);const agenda=await r('select public.naitea_my_agenda($1,7) r',[day]);assert(agenda.appointments.some(x=>x.id===appointment.id));const ownFamily=(await q("select id from public.naitea_families where email='parent@example.test'"));assert.equal(ownFamily.length,1);assert.equal((await q('select id from public.naitea_bookings where family_id=$1',[ownFamily[0].id])).length,1);checks.push('real bookings are readable in the existing agenda and linked CRM under owner RLS');
  // Cancellation is committed before mail dispatch; obsolete confirmations are skipped.
  await r('select public.naitea_cancel_manual_appointment($1) r',[appointment.id]);await server();let job=await r("select public.naitea_claim_family_mail($1,'appointment',$2) r",[A,appointment.id]);assert.equal(job.event_kind,'cancelled');assert.equal(job.email,'parent@example.test');const jid=job.id;
  assert.equal(await r('select public.naitea_record_family_mail($1,$2,$3) r',[jid,randomUUID(),'accepted']),false);assert.equal(await r('select public.naitea_record_family_mail($1,$2,$3) r',[jid,job.claim,'uncertain']),true);assert.equal(await r("select public.naitea_claim_family_mail($1,'appointment',$2) r",[A,appointment.id]),null);
  await admin();await q("update naitea_family_private.mail_jobs set claimed_at=now()-interval '3 minutes' where id=$1",[jid]);await server();job=await r("select public.naitea_claim_family_mail($1,'appointment',$2) r",[A,appointment.id]);assert.equal(job.id,jid);assert.equal(await r('select public.naitea_record_family_mail($1,$2,$3) r',[jid,job.claim,'accepted']),true);assert.equal(await r("select public.naitea_claim_family_mail($1,'appointment',$2) r",[A,appointment.id]),null);
  await admin();assert.equal((await q("select state from naitea_family_private.mail_jobs where entity_id=$1 and event_kind='confirmed'",[appointment.id]))[0].state,'skipped');checks.push('cancellation queue, stale confirmation skipped, same provider job key, bounded retries, claim ownership');
  const cancelled=await r('select public.naitea_cancel_with_notifications($1,$2,$3,$4,$5) r',[A,booked.id,'booking','Indisponibilité exceptionnelle','contact@naitea.fr']);assert.equal(cancelled.code,'CANCELLED');
  const cancellationJob=await r("select public.naitea_claim_family_mail($1,'workshop',$2) r",[A,booked.id]);assert.equal(cancellationJob.event_kind,'cancelled');assert.equal(cancellationJob.email,'parent@example.test');assert.equal(cancellationJob.model.seats,1);
  checks.push('real workshop cancellation queues the family recipient despite legacy pilot mail guard');


  // New archive workflow: preserve history and never silently cancel attendees.
  await login(A);await assert.rejects(()=>r('select public.naitea_archive_workshop($1,true) r',[wb]),/WORKSHOP_NOT_FOUND/);
  await login(B);await assert.rejects(()=>r('select public.naitea_archive_workshop($1,true) r',[wb]),/WORKSHOP_HAS_ACTIVE_BOOKINGS/);
  await login(A);assert.equal((await r('select public.naitea_archive_workshop($1,true) r',[wa])).code,'SAVED');
  assert.equal((await r('select public.naitea_archive_workshop($1,true) r',[wa])).code,'ALREADY_SAVED');
  const archived=(await q('select status,archived_at from public.naitea_workshops where id=$1',[wa]))[0];assert(archived.archived_at);assert.equal(archived.status,'draft');
  await assert.rejects(()=>q("update public.naitea_workshops set title='Unexpected edit' where id=$1",[wa]),/WORKSHOP_ARCHIVED/);
  await db.exec('reset role;set role anon');assert.equal(await r('select public.naitea_public_workshop_slug($1) r',['atelier-a']),null);
  await login(A);await r('select public.naitea_archive_workshop($1,false) r',[wa]);assert.equal((await q('select status,archived_at from public.naitea_workshops where id=$1',[wa]))[0].archived_at,null);
  checks.push('archive is owner-only, idempotent and reversible, keeps history, hides public offers and requires canceling active future bookings first');
  await admin();const proof=(await q('select privacy_notice_version,privacy_acknowledged_at from public.naitea_appointments where id=$1',[appointment.id]))[0];assert.equal(proof.privacy_notice_version,'family-privacy-2026-12-03');assert(proof.privacy_acknowledged_at);
  assert((await q('select privacy_notice_version from public.naitea_bookings')).every(x=>x.privacy_notice_version==='family-privacy-2026-12-03'));
  await db.exec('reset role;set role anon');await assert.rejects(()=>r("select public.naitea_book_family_workshop($1,'parent@example.test',1,$2,$3,$4,$5,2500) r",[wa,randomUUID(),'a'.repeat(64),details,pol.version]),/permission denied/);
  await server();assert.equal((await r("select public.naitea_book_family_workshop_with_privacy($1,'parent@example.test',1,$2,$3,$4,$5,2500,'wrong-version') r",[wa,randomUUID(),'a'.repeat(64),details,pol.version])).code,'PRIVACY_REQUIRED');
  checks.push('dated privacy proof is saved atomically, incorrect versions and anonymous calls to the legacy family RPC cannot create new reservations');
  // Calendar flow is tied to an existing session, one use, and current cohort membership.
  await login(A);assert.equal((await r('select public.naitea_calendar_state() r')).connected,false);
  const hash='1'.repeat(64),flow=await r('select public.naitea_calendar_begin($1) r',[hash]);assert.equal(flow.ownerId,A);assert.equal(flow.sessionId,session(A));
  const cs=(action,owner=A,data={})=>r('select public.naitea_calendar_server($1,$2,$3) r',[action,owner,data]);
  await assert.rejects(()=>cs('load'),/permission denied/);await assert.rejects(()=>q('select tokens from naitea_private.calendar_connections'),/permission denied/);
  await server();assert.equal(await cs('consume',A,{hash,session:session(B)}),null);assert.equal((await cs('consume',A,{hash,session:session(A)})).ownerId,A);assert.equal(await cs('consume',A,{hash,session:session(A)}),null);
  assert.equal((await cs('connect',A,{hash,tokens:'encrypted-fixture-'.repeat(8),calendar:'fixture-calendar@example.test'})).code,'CONNECTED');
  await admin();assert.equal((await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,svc,day])).length,0,'unverified Google availability fails closed');
  await server();let connection=await cs('load'),claim=await cs('claim',A,{generation:connection.generation});assert(claim.lease);assert.equal(await cs('claim',A,{generation:connection.generation}),null);
  const from=await r("select (now()-interval '1 day')::text r"),until=await r("select (now()+interval '367 days')::text r"),block={start:slot.starts_at,end:slot.ends_at},claimData={generation:claim.generation,lease:claim.lease};
  assert.equal(await cs('busy',A,{...claimData,lease:randomUUID(),from,until,blocks:[block]}),null);
  await cs('busy',A,{...claimData,from,until,blocks:[block]});
  await admin();const availableAfterGoogle=await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,svc,day]);assert(availableAfterGoogle.length>0);assert(availableAfterGoogle.every(x=>Date.parse(x.starts_at)>=Date.parse(slot.ends_at)||Date.parse(x.busy_until)<=Date.parse(slot.starts_at)));
  const snapshot=await cs('snapshot',A,claimData);assert(Array.isArray(snapshot));assert(snapshot.every(x=>!Object.hasOwn(x,'family_name')&&!Object.hasOwn(x,'email')&&!Object.hasOwn(x,'phone')));
  await login(B);const stateB=await r('select public.naitea_calendar_state() r');assert.equal(stateB.connected,false);const ownAgenda=await r('select public.naitea_my_agenda($1,7) r',[day]);assert.equal(ownAgenda.google_busy.length,0);
  await login(A);const stateA=await r('select public.naitea_calendar_state() r');assert.equal(stateA.connected,true);assert(!Object.hasOwn(stateA,'tokens'));assert.equal((await r('select public.naitea_my_agenda($1,7) r',[day])).google_busy.length,1);
  await assert.rejects(()=>q("update public.naitea_workshops set starts_at=$1,status='published' where id=$2",[slot.starts_at,wa]),/GOOGLE_CALENDAR_BUSY/);
  await admin();await q("update naitea_private.calendar_connections set busy_checked_at=now()-interval '4 minutes' where professional_id=$1",[A]);assert.equal((await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,svc,day])).length,0);
  await login(A);await r('select public.naitea_calendar_disconnect() r');await server();assert.equal(await cs('busy',A,{...claimData,from,until,blocks:[block]}),null);await admin();assert.equal((await q('select * from naitea_private.calendar_busy')).length,0);assert((await q('select * from naitea_private.appointment_slots_for_owner($1,$2,$3)',[A,svc,day])).length>0);
  checks.push('Google OAuth one-use session binding, private encrypted storage, isolated busy periods, overlapping-slot exclusion, stale-data closure, claim isolation and disconnect invalidation');
  await login(A);const current=await r('select public.naitea_family_booking_settings() r');await settings(false,current.revision);await server();assert.equal(await r("select public.naitea_family_booking_context('workshop',$1) r",[wa]),null);assert.equal((await r("select public.naitea_family_booking_notice('cabinet-a') r")).contact_email,'pro@example.test');
  await admin();await q("update naitea_access_private.members set status='suspended' where professional_id=$1",[B]);await server();assert.equal(await r("select public.naitea_family_booking_context('workshop',$1) r",[wb]),null);await login(B);await assert.rejects(()=>r('select public.naitea_family_booking_settings() r'),/BETA_ACCESS_REQUIRED/);checks.push('pause preserves reservations and notice; suspension blocks every new family entrypoint');
  await admin();const audit=await q("select n.nspname,p.proname,p.prosecdef,has_function_privilege('anon',p.oid,'execute') anon from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='naitea_family_private'");assert(audit.every(x=>!x.anon));
  const report={status:'passed',checks,real_provider_writes:0,real_emails:0,real_payments:0};fs.mkdirSync('/workspace/artifacts/naitea-family-bookings',{recursive:true});fs.writeFileSync('/workspace/artifacts/naitea-family-bookings/database.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await db.close();}
})().catch(e=>{console.error(e.message,e.where,e.internalQuery,e.query?.slice(-500));process.exitCode=1;});
