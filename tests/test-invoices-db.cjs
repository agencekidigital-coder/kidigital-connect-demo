// Isolated PostgreSQL, artificial records only. No Supabase or Stripe access.
const {seedDatabase,A,B,ids,PGlite}=require('./manual-receipts-db.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
async function seedInvoices(db){
 await seedDatabase(db);
 await db.exec("alter table public.naitea_families add column email text default 'family@example.test';alter table public.naitea_families add unique(professional_id,id);alter table public.naitea_bookings add column parent_email text default 'family@example.test';alter table public.naitea_bookings add column family_id uuid;update public.naitea_bookings set family_id='"+ids[9]+"';");
 await db.exec(fs.readFileSync(path.resolve(__dirname,'../docs/sql/test_invoices.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.resolve(__dirname,'../docs/sql/family_billing_addresses.sql'),'utf8'));
 if(process.env.NAITEA_VERIFY_INVOICE_AUTOMATION==='true')await db.exec(fs.readFileSync(path.resolve(__dirname,'../docs/sql/invoice_automation.sql'),'utf8'));
}
const validProfile=()=>({name:'Camille Exemple',tradeName:'Ateliers de test',entity:'ei',legalForm:'',capital:'',street:'1 rue du Test',postalCode:'59000',city:'Lille',country:'France',email:'pro@example.test',phone:'',siren:'732829320',siret:'',register:'',taxRegime:'franchise',vatId:'',vatRate:2000,exemption:'',vatOnDebits:false,discount:'Aucun escompte pour paiement anticipé.',extra:''});
const address=()=>({street:'2 rue Exemple',postalCode:'59000',city:'Lille',country:'France',addressOpposed:false});
module.exports={seedInvoices,validProfile,address,A,B,ids,PGlite};
if(require.main===module)(async()=>{
 const db=new PGlite(),checks=[];const q=async(sql,a=[])=>(await db.query(sql,a)).rows;
 const login=async(id=A,anon=false,role='authenticated')=>{await db.exec('reset role');await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,role,is_anonymous:anon})]);await db.exec('set role '+role);};
 const fail=async(fn,re)=>{let e;try{await fn();}catch(x){e=x;}assert(e,'Expected rejection');assert.match(e.message,re);};
 try{
  await seedInvoices(db);await login();
  const save=async(p,version=null)=>(await q('select public.naitea_save_billing_profile($1,$2) as r',[p,version]))[0].r;
  let version=(await save(validProfile())).version;assert(version);checks.push('private-profile-persisted');
  assert.equal((await save(validProfile())).code,'ALREADY_SAVED');checks.push('lost-profile-response-safe-replay');
  await fail(()=>save({...validProfile(),city:'Annecy'}),/BILLING_PROFILE_CHANGED/);checks.push('profile-stale-write-rejected');
  for(const p of [{...validProfile(),professional_id:B},{...validProfile(),siren:'123456789'},{...validProfile(),siret:'73282932000000'},{...validProfile(),country:'Belgique'},{...validProfile(),name:null},{...validProfile(),name:'line\nbreak'},{...validProfile(),vatRate:19}])await fail(()=>save(p,version),/BILLING_INVALID/);checks.push('profile-strict-validation');
  const create=async(kind,id,request=randomUUID(),buyer=address(),v=version)=>(await q('select public.naitea_create_test_invoice($1,$2,$3,$4,$5) as r',[kind,id,buyer,v,request]))[0].r;
  const req=randomUUID(),first=await create('appointment',ids[0],req);assert.equal(first.code,'CREATED');
  assert.equal((await create('appointment',ids[0],req)).id,first.id);assert.equal((await create('appointment',ids[0])).code,'ALREADY_CREATED');checks.push('invoice-idempotent-per-request-and-payment');
  await fail(()=>create('workshop',ids[6],req),/INVOICE_REQUEST_CHANGED/);
  const original=(await q('select * from public.naitea_test_invoices where id=$1',[first.id]))[0];assert.equal(original.amount_cents,1500);assert.equal(original.document_type,'deposit');assert.equal(original.net_cents,1500);assert.equal(original.vat_cents,0);assert.match(original.number,/^TEST-2026-000001$/);assert.equal(original.snapshot.buyer.name,'Camille Exemple');assert.equal(original.snapshot.buyer.email,'family@example.test');checks.push('verified-stripe-deposit-canonical-data-and-sequence');
  await fail(()=>create('appointment',ids[2]),/INVOICE_SOURCE_UNAVAILABLE/);await fail(()=>create('appointment',ids[3]),/INVOICE_SOURCE_UNAVAILABLE/);await fail(()=>create('appointment',ids[4]),/INVOICE_SOURCE_UNVERIFIED/);await fail(()=>create('appointment',ids[1]),/INVOICE_SOURCE_UNVERIFIED/);checks.push('foreign-pending-free-and-unpaid-refused');
  await fail(()=>create('workshop',ids[6],randomUUID(),{...address(),addressOpposed:true}),/INVOICE_INVALID/);
  await fail(()=>create('workshop',ids[6],randomUUID(),{...address(),childName:'Not allowed'}),/INVOICE_INVALID/);checks.push('buyer-minimization-and-explicit-opposition');
  const receipt=(await q("select public.naitea_record_manual_receipt('appointment',$1,3500,(now() at time zone 'Europe/Paris')::date,'cash',3500,$2) as r",[ids[0],randomUUID()]))[0].r;
  const complement=await create('manual',receipt.entry_id);const comp=(await q('select * from public.naitea_test_invoices where id=$1',[complement.id]))[0];assert.equal(comp.document_type,'complement');assert.equal(comp.amount_cents,3500);assert.equal(comp.snapshot.source.previousPaidCents,1500);assert.equal(comp.snapshot.source.serviceTotalCents,5000);assert.match(comp.number,/000002$/);checks.push('complement-separate-without-double-invoicing');
  version=(await save({...validProfile(),name:'Nom modifié'},version)).version;assert.equal((await q('select snapshot from public.naitea_test_invoices where id=$1',[first.id]))[0].snapshot.seller.name,'Camille Exemple');checks.push('seller-snapshot-immutable-after-profile-change');
  await q('select public.naitea_correct_manual_receipt($1,$2,$3)',[receipt.entry_id,'not_received',randomUUID()]);
  const credit=(await q('select * from public.naitea_test_invoices where original_id=$1',[comp.id]))[0];assert.equal(credit.document_type,'credit');assert.equal(credit.amount_cents,3500);assert.equal(credit.snapshot.originalNumber,comp.number);assert.equal(credit.snapshot.seller.name,'Camille Exemple');assert.equal(credit.snapshot.correctionReason,'not_received');assert.match(credit.number,/000003$/);checks.push('manual-correction-appends-credit-and-preserves-original');
  await fail(()=>q('update public.naitea_test_invoices set amount_cents=1 where id=$1',[first.id]),/permission denied/);await fail(()=>q('delete from public.naitea_test_invoices where id=$1',[first.id]),/permission denied/);await fail(()=>q('insert into public.naitea_test_invoices(id) values($1)',[randomUUID()]),/permission denied/);checks.push('direct-invoice-writes-denied');
  await login(B);assert.equal((await q('select count(*) as n from public.naitea_test_invoices'))[0].n,0);assert.equal((await q('select count(*) as n from public.naitea_billing_profiles'))[0].n,0);await fail(()=>create('appointment',ids[0]),/BILLING_INCOMPLETE/);checks.push('cross-account-read-and-create-denied');
  await login(A,true);await fail(()=>create('appointment',ids[5]),/AUTH_REQUIRED/);await fail(()=>save(validProfile(),version),/AUTH_REQUIRED/);assert.equal((await q('select count(*) as n from public.naitea_test_invoices'))[0].n,0);checks.push('anonymous-session-denied');
  await login(A,false,'anon');await fail(()=>q('select * from public.naitea_billing_profiles'),/permission denied/);await fail(()=>create('appointment',ids[5]),/permission denied/);checks.push('anonymous-role-denied');
  await login();version=(await save({...validProfile(),taxRegime:'taxed',vatId:'FR44732829320'},version)).version;const full=await create('appointment',ids[5]);const taxed=(await q('select * from public.naitea_test_invoices where id=$1',[full.id]))[0];assert.equal(taxed.amount_cents,5000);assert.equal(taxed.net_cents,4167);assert.equal(taxed.vat_cents,833);assert.match(taxed.number,/000004$/);checks.push('tax-integer-cents-and-failed-operations-do-not-consume-number');
  const profileB={...validProfile(),name:'Autre compte'};await login(B);const vb=(await save(profileB)).version;await fail(()=>create('appointment',ids[0],randomUUID(),address(),vb),/INVOICE_SOURCE_UNAVAILABLE/);await db.exec('reset role');await q("insert into public.naitea_appointment_test_payments values($1,'paid','eur',now(),7000)",[ids[2]]);await q("update public.naitea_appointments set payment_status='paid',amount_paid_cents=7000,balance_due_cents=0 where id=$1",[ids[2]]);await login(B);const bdoc=await create('appointment',ids[2],randomUUID(),address(),vb);assert.match((await q('select number from public.naitea_test_invoices where id=$1',[bdoc.id]))[0].number,/000001$/);checks.push('separate-professional-number-sequences');
  await db.exec('reset role');await fail(()=>q('update public.naitea_test_invoices set snapshot=$1 where id=$2',[{},first.id]),/INVOICE_IMMUTABLE/);await fail(()=>q('delete from public.naitea_test_invoices where id=$1',[first.id]),/INVOICE_IMMUTABLE/);checks.push('history-immutable-even-through-privileged-writes');
  const functions=await q("select p.prosecdef,has_function_privilege('anon',p.oid,'EXECUTE') as anon from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('naitea_save_billing_profile','naitea_create_test_invoice')");assert(functions.every(x=>!x.prosecdef&&!x.anon));checks.push('public-invoker-wrappers-only');
  assert.deepEqual((await q('select amount_paid_cents,balance_due_cents from public.naitea_appointments where id=$1',[ids[0]]))[0],{amount_paid_cents:1500,balance_due_cents:3500});checks.push('stripe-financial-fields-preserved');
  console.log(JSON.stringify({status:'passed',checks},null,2));
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
