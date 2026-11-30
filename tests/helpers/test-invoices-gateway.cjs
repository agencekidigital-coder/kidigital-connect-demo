const assert=require('node:assert/strict');
const {seedInvoices,A,B,ids,PGlite}=require('../test-invoices-db.cjs');
const {asUser,gateway,env:manualEnv,origin}=require('./manual-receipts-gateway.cjs');
const env={...manualEnv,NAITEA_TEST_INVOICES_ENABLED:'true'};
async function setup(){const db=new PGlite();await seedInvoices(db);return db;}
function invoiceGateway(db,owner,trace=[]){
 return async(input,init)=>{
  const url=new URL(input);assert.equal(url.origin,env.SUPABASE_URL);assert.equal(init.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(init.headers.Authorization,owner===A?'Bearer a.a.a':'Bearer b.b.b');trace.push({path:url.pathname,method:init.method});
  if(url.pathname==='/auth/v1/user')return Response.json({id:owner});
  if(init.method==='POST'){
   const a=JSON.parse(init.body);let sql,args;
   if(url.pathname.endsWith('/naitea_invoice_billing_address')){sql='select public.naitea_invoice_billing_address($1,$2) as result';args=[a.p_kind,a.p_source];}
   else if(url.pathname.endsWith('/naitea_save_family_billing_address')){sql='select public.naitea_save_family_billing_address($1,$2,$3) as result';args=[a.p_family,a.p_details,a.p_expected_revision];}
   else if(url.pathname.endsWith('/naitea_save_billing_profile')){sql='select public.naitea_save_billing_profile($1,$2) as result';args=[a.p_details,a.p_expected_version];}
   else{assert(url.pathname.endsWith('/naitea_create_test_invoice'));sql='select public.naitea_create_test_invoice($1,$2,$3,$4,$5) as result';args=[a.p_kind,a.p_source,a.p_buyer,a.p_expected_version,a.p_request];}
   try{return Response.json((await asUser(db,owner,sql,args))[0].result);}catch(error){return Response.json({message:error.message},{status:400});}
  }
  assert.equal(init.method,'GET');assert.equal(url.searchParams.get('professional_id'),'eq.'+owner);
  const table=url.pathname.split('/').at(-1);assert(['naitea_billing_profiles','naitea_test_invoices'].includes(table));
  const id=url.searchParams.get('id')?.slice(3),args=id?[owner,id]:[owner];
  const rows=await asUser(db,owner,'select to_jsonb(t) as value from public.'+table+' t where professional_id=$1'+(id?' and id=$2':'')+(table==='naitea_test_invoices'?' order by created_at desc,id desc':'')+' limit 101',args);
  return Response.json(rows.map(r=>r.value));
 };
}
module.exports={setup,asUser,gateway,invoiceGateway,env,origin,A,B,ids};
