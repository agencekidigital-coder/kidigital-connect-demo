const {seedInvoices,validProfile,address,A,B,ids,PGlite}=require('./test-invoices-db.cjs');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
(async()=>{
 const db=new PGlite(),checks=[];const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 const login=async(owner=A,anonymous=false,role='authenticated')=>{await db.exec('reset role');await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:owner,role,is_anonymous:anonymous})]);await db.exec('set role '+role);};
 const fail=async(fn,pattern)=>{let error;try{await fn();}catch(e){error=e;}assert(error,'Expected rejection');assert.match(error.message,pattern);};
 const get=async(kind='family',source=ids[9])=>(await q('select public.naitea_invoice_billing_address($1,$2) as value',[kind,source]))[0].value;
 const save=async(details,revision,family=ids[9])=>(await q('select public.naitea_save_family_billing_address($1,$2,$3) as value',[family,details,revision]))[0].value;
 try{
  await seedInvoices(db);await login();const empty=await get();assert.equal(empty.details,null);assert.equal(empty.source,'empty');assert.match(empty.revision,/^[a-f0-9]{32}$/);checks.push('empty-context-without-invented-address');
  const first=await save(address(),empty.revision);assert.equal(first.code,'SAVED');assert.deepEqual((await get('appointment',ids[0])).details,address());assert.deepEqual((await get('workshop',ids[6])).details,address());checks.push('family-address-reused-for-appointments-and-workshops');
  assert.equal((await save(address(),empty.revision)).code,'ALREADY_SAVED');checks.push('lost-save-response-idempotent');
  const changed={...address(),street:'3 rue de Test'};await fail(()=>save(changed,empty.revision),/BILLING_ADDRESS_CHANGED/);checks.push('stale-save-denied');
  for(const invalid of [{...address(),childName:'Not allowed'},{...address(),addressOpposed:true},{...address(),postalCode:''},{...address(),country:'Belgique'},{...address(),street:'line\nbreak'}])await fail(()=>save(invalid,first.revision),/BILLING_ADDRESS_INVALID/);checks.push('strict-data-minimization-and-explicit-opposition');
  await fail(()=>get('appointment',ids[2]),/BILLING_ADDRESS_UNAVAILABLE/);await fail(()=>get('family','99999999-9999-4999-8999-999999999999'),/BILLING_ADDRESS_UNAVAILABLE/);checks.push('foreign-family-and-source-denied');
  const version=(await q('select public.naitea_save_billing_profile($1,null) as value',[validProfile()]))[0].value.version;
  const invoiceAddress={...address(),street:'4 rue du Dernier Document'};const invoice=(await q("select public.naitea_create_test_invoice('appointment',$1,$2,$3,$4) as value",[ids[0],invoiceAddress,version,randomUUID()]))[0].value;
  const fromInvoice=await get();assert.equal(fromInvoice.source,'invoice');assert.deepEqual(fromInvoice.details,invoiceAddress);assert.notEqual(fromInvoice.revision,first.revision);assert.equal((await get('appointment',ids[5])).details.street,invoiceAddress.street);checks.push('latest-invoice-address-reused-across-bookings');
  await fail(()=>save(changed,first.revision),/BILLING_ADDRESS_CHANGED/);checks.push('new-invoice-invalidates-an-open-address-form');
  await save(changed,fromInvoice.revision);assert.equal((await get()).source,'family');assert.deepEqual((await get()).details,changed);assert.deepEqual((await q('select snapshot from public.naitea_test_invoices where id=$1',[invoice.id]))[0].snapshot.buyer,{...invoiceAddress,name:'Camille Exemple',email:'family@example.test'});checks.push('family-edit-overrides-prefill-without-changing-issued-invoice');
  const opposed={street:'',postalCode:'',city:'',country:'France',addressOpposed:true};await save(opposed,(await get()).revision);assert.deepEqual((await get()).details,opposed);checks.push('recorded-opposition-clears-reusable-street');
  const manual=(await q("select public.naitea_record_manual_receipt('appointment',$1,3500,(now() at time zone 'Europe/Paris')::date,'cash',3500,$2) as r",[ids[0],randomUUID()]))[0].r;assert.deepEqual((await get('manual',manual.entry_id)).details,opposed);checks.push('manual-complement-resolves-canonical-family');
  await login(B);assert.equal((await q('select count(*) as n from public.naitea_family_billing_addresses'))[0].n,0);await fail(()=>get(),/BILLING_ADDRESS_UNAVAILABLE/);await fail(()=>save(address(),first.revision),/BILLING_ADDRESS_UNAVAILABLE/);checks.push('cross-account-rls-and-writes-denied');
  await login(A,true);await fail(()=>get(),/AUTH_REQUIRED/);await fail(()=>save(address(),first.revision),/AUTH_REQUIRED/);assert.equal((await q('select count(*) as n from public.naitea_family_billing_addresses'))[0].n,0);checks.push('anonymous-session-denied');
  await login(A,false,'anon');await fail(()=>get(),/permission denied/);await fail(()=>q('select * from public.naitea_family_billing_addresses'),/permission denied/);checks.push('anonymous-role-denied');
  await login();await fail(()=>q('update public.naitea_family_billing_addresses set details=$1',[address()]),/permission denied/);await fail(()=>q('delete from public.naitea_family_billing_addresses'),/permission denied/);checks.push('direct-mutations-denied');
  await db.exec('reset role');await q('update public.naitea_bookings set family_id=null where id=$1',[ids[7]]);await login();assert.equal((await get('workshop',ids[7])).familyId,null);assert.equal((await get('workshop',ids[7])).details,null);
  const legacy=(await q("select public.naitea_record_manual_receipt('workshop',$1,2000,(now() at time zone 'Europe/Paris')::date,'cash',2000,$2) as r",[ids[7],randomUUID()]))[0].r;
  await q("select public.naitea_create_test_invoice('manual',$1,$2,$3,$4)",[legacy.entry_id,invoiceAddress,version,randomUUID()]);assert.deepEqual((await get('workshop',ids[7])).details,invoiceAddress);assert.equal((await get('workshop',ids[7])).familyId,null);assert.deepEqual((await get('workshop',ids[6])).details,opposed);checks.push('legacy-unlinked-booking-reuses-only-its-own-document');
  const funcs=(await q("select p.prosecdef,has_function_privilege('anon',p.oid,'EXECUTE') as anon from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('naitea_invoice_billing_address','naitea_save_family_billing_address')"));assert(funcs.every(x=>!x.prosecdef&&!x.anon));checks.push('invoker-public-rpc-and-private-owner-checks');
  console.log(JSON.stringify({status:'passed',checks},null,2));
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
