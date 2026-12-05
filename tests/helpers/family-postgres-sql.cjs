// Generate a schema-only bootstrap and synthetic assertions for a LOCAL database.
// It contains artificial auth/storage schemas and must never be applied to Supabase.
const fs=require('node:fs'),path=require('node:path');
const {PGlite,legacy}=require('./access-database.cjs');
(async()=>{
 const root=path.resolve(__dirname,'../..'),{btree_gist}=require((process.env.NAITEA_PGLITE_PATH||'/tmp/naitea-pg-tests/node_modules/@electric-sql/pglite')+'/dist/contrib/btree_gist.cjs');
 const db=new PGlite({extensions:{btree_gist}}),commands=[];
 try{
  await db.exec('create extension btree_gist');
  const recorder={exec:async sql=>{await db.exec(sql);commands.push(sql);}};await legacy(recorder);
  for(const name of ['docs/sql/cohort_access.sql','supabase/migrations/20261202130724_synced_professional_family_page.sql','supabase/migrations/20261203143530_controlled_family_bookings.sql','supabase/migrations/20261203224733_workshop_archive_privacy_ack.sql','supabase/migrations/20261204084048_google_calendar_private_foundation.sql','supabase/migrations/20261204084321_google_calendar_server_sync.sql','supabase/migrations/20261204084355_google_calendar_availability_guards.sql','supabase/migrations/20261204181423_booking_notice_settings.sql','supabase/migrations/20261204181602_appointment_meeting_storage.sql','supabase/migrations/20261204192311_google_calendar_meet_sync.sql','supabase/migrations/20261204192352_meeting_email_delivery.sql','supabase/migrations/20261204192409_professional_profile_routes.sql','supabase/migrations/20261205123424_hyphenated_professional_profile_slugs.sql']){const sql=fs.readFileSync(path.join(root,name),'utf8');await db.exec(sql);commands.push(sql);}
  const sql='begin;\ncreate extension if not exists btree_gist;\n'+commands.join(';\n')+'\n'+fs.readFileSync(path.join(root,'tests/family-bookings-staging.sql'),'utf8')+'\nrollback;\n';
  const output='/tmp/naitea-family-postgres-validation.sql';fs.writeFileSync(output,sql,{mode:0o600});console.log(JSON.stringify({output,bytes:Buffer.byteLength(sql),scope:'local isolated cluster only, all changes rolled back'}));
 }finally{await db.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
