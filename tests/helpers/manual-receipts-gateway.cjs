// Local provider adapter. All stored data lives in a disposable PostgreSQL engine.
const assert=require('node:assert/strict');
const {seedDatabase,A,B,ids,PGlite}=require('../manual-receipts-db.cjs');
const origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32),NAITEA_MANUAL_RECEIPTS_ENABLED:'true'};
async function setup(){const db=new PGlite();await seedDatabase(db);return db;}
async function asUser(db,owner,query,args=[]){return db.transaction(async tx=>{await tx.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:owner,role:'authenticated',is_anonymous:false})]);await tx.exec('set local role authenticated');return (await tx.query(query,args)).rows;});}
async function snapshot(db,owner,month){
 return db.transaction(async tx=>{
  const rows=async sql=>(await tx.query(sql,[owner])).rows;
  const targets=(await rows('select to_jsonb(t) as value from public.naitea_manual_payment_targets t where professional_id=$1')).map(r=>r.value);
  const payA=(await rows('select to_jsonb(p) as value from public.naitea_appointment_test_payments p join public.naitea_appointments a on a.id=p.appointment_id where a.professional_id=$1')).map(r=>r.value);
  const payW=(await rows('select to_jsonb(p) as value from public.naitea_workshop_test_payments p join public.naitea_bookings b on b.id=p.booking_id join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=$1')).map(r=>r.value);
  const appointments=(await rows('select to_jsonb(a) as value,to_jsonb(f) as family from public.naitea_appointments a join public.naitea_families f on f.id=a.family_id where a.professional_id=$1')).map(r=>({...r.value,naitea_families:r.family,naitea_appointment_test_payments:payA.find(p=>p.appointment_id===r.value.id)||null,naitea_manual_payment_targets:targets.find(t=>t.appointment_id===r.value.id)||null}));
  const bookings=(await rows('select to_jsonb(b) as value,to_jsonb(w) as workshop from public.naitea_bookings b join public.naitea_workshops w on w.id=b.workshop_id where w.professional_id=$1')).map(r=>({...r.value,naitea_workshops:r.workshop,naitea_workshop_test_payments:payW.find(p=>p.booking_id===r.value.id)||null,naitea_manual_payment_targets:targets.find(t=>t.workshop_booking_id===r.value.id)||null}));
  const familyMonth=stamp=>new Intl.DateTimeFormat('fr-CA',{year:'numeric',month:'2-digit',timeZone:'Europe/Paris'}).format(new Date(stamp));
  const inMonth=value=>!month||(typeof month==='object'?new Intl.DateTimeFormat('fr-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Paris'}).format(new Date(value))>=month.from&&new Intl.DateTimeFormat('fr-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Paris'}).format(new Date(value))<=month.to:familyMonth(value)===month);
  const manual=(await rows('select to_jsonb(r) as value from public.naitea_manual_receipts r where professional_id=$1')).map(r=>{const t=targets.find(t=>t.id===r.value.target_id);return {...r.value,naitea_manual_payment_targets:{...t,naitea_appointments:appointments.find(a=>a.id===t.appointment_id)||null,naitea_bookings:bookings.find(b=>b.id===t.workshop_booking_id)||null}};}).filter(r=>!month||(typeof month==='object'?r.received_on>=month.from&&r.received_on<=month.to:r.received_on.slice(0,7)===month));
  return {
   naitea_bookings:bookings.filter(b=>b.status==='confirmed'&&inMonth(b.naitea_workshops.starts_at)),
   naitea_appointments:appointments.filter(a=>a.status==='confirmed'&&inMonth(a.starts_at)),
   naitea_appointment_test_payments:payA.filter(p=>p.state==='paid'&&inMonth(p.settled_at)).map(p=>({...p,naitea_appointments:appointments.find(a=>a.id===p.appointment_id)})),
   naitea_workshop_test_payments:payW.filter(p=>p.state==='paid'&&inMonth(p.settled_at)).map(p=>({...p,naitea_bookings:bookings.find(b=>b.id===p.booking_id)})),
   naitea_family_import_history:[],naitea_manual_receipts:manual
  };
 });
}
function gateway(db,owner,month,trace=[]){
 let dataset;
 return async(input,options)=>{
  const url=new URL(input);assert.equal(url.origin,env.SUPABASE_URL);trace.push({path:url.pathname,method:options.method});
  if(url.pathname==='/auth/v1/user'){assert.equal(options.method,'GET');return Response.json({id:owner});}
  if(url.pathname.startsWith('/rest/v1/rpc/')){
   assert.equal(options.method,'POST');assert.equal(options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);const a=JSON.parse(options.body);
   try{
    let result;if(url.pathname.endsWith('/naitea_record_manual_receipt'))result=await asUser(db,owner,'select public.naitea_record_manual_receipt($1,$2,$3,$4,$5,$6,$7) as value',[a.p_kind,a.p_booking,a.p_amount,a.p_received_on,a.p_method,a.p_expected_due,a.p_request]);
    else{assert(url.pathname.endsWith('/naitea_correct_manual_receipt'));result=await asUser(db,owner,'select public.naitea_correct_manual_receipt($1,$2,$3) as value',[a.p_entry,a.p_reason,a.p_request]);}
    return Response.json(result[0].value);
   }catch(error){return Response.json({message:error.message},{status:400});}
  }
  assert.equal(options.method,'GET');
  const table=url.pathname.split('/').at(-1),q=url.searchParams;
  const ownerPath=table==='naitea_bookings'?'naitea_workshops.professional_id':table==='naitea_workshop_test_payments'?'naitea_bookings.naitea_workshops.professional_id':table==='naitea_appointment_test_payments'?'naitea_appointments.professional_id':'professional_id';
  assert.equal(q.get(ownerPath),'eq.'+owner);
  dataset||=snapshot(db,owner,month);const rows=(await dataset)[table];assert(Array.isArray(rows),'Unknown provider read');
  return Response.json(rows,{headers:{'Content-Range':(rows.length?'0-'+(rows.length-1):'*')+'/'+rows.length}});
 };
}
module.exports={setup,asUser,snapshot,gateway,env,origin,A,B,ids};
