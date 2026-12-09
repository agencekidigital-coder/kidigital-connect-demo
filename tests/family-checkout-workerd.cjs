/* Local Cloudflare runtime with actual SQL and synthetic provider responses. */
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {build}=require('esbuild'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createHmac}=require('node:crypto');
(async()=>{
 const {fixture,ORIGIN,LINK}=await import('./helpers/family-checkout-fixture.mjs'),f=await fixture();
 const output=await build({entryPoints:['cloudflare/worker.mjs'],bundle:true,format:'esm',platform:'neutral',mainFields:['browser','module','main'],external:['node:*','cloudflare:*'],write:false,logLevel:'silent'});
 const errors=[];
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:output.outputFiles[0].text,compatibilityDate:'2026-11-18',compatibilityFlags:['nodejs_compat'],bindings:f.env,serviceBindings:{ASSETS:()=>new Response(null,{status:404})},outboundService:async request=>{
  try{
   const headers=new Headers(request.headers),body=request.method==='GET'?undefined:await request.text();
   const result=await f.fetchImpl(request.url,{method:request.method,headers,body:headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')?new URLSearchParams(body):body});
   return new Response(await result.arrayBuffer(),{status:result.status,headers:result.headers});
  }catch(error){errors.push(error.message);return new Response('Synthetic provider failure',{status:503});}
 }}));
 try{
  const form=await f.fields('appointment');
  let response=await mf.dispatchFetch(ORIGIN+'/accompagnement/'+LINK,{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/x-www-form-urlencoded'},body:form.toString(),redirect:'manual'});
  assert.equal(response.status,303,await response.clone().text());
  const s=[...f.sessions.values()][0];assert(s);assert.equal(s.amount_total,2700);
  response=await mf.dispatchFetch(s._back);assert.equal(response.status,200);assert.match(await response.text(),/Paiement en attente/);
  s.status='complete';s.payment_status='paid';s.payment_intent='pi_Workerd';
  const raw=JSON.stringify({id:'evt_Workerd',type:'checkout.session.completed',livemode:false,account:s._account,data:{object:s}}),time=Math.floor(Date.now()/1000),signature=createHmac('sha256',f.env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
  for(let i=0;i<2;i++){
   response=await mf.dispatchFetch(ORIGIN+'/api/family-payment-test-webhook',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+signature},body:raw});
   assert.equal(response.status,200,await response.clone().text());
  }
  assert.equal(f.emails.length,1);
  response=await mf.dispatchFetch(s._back);assert.match(await response.text(),/Réservation de test confirmée/);
  assert.match(response.headers.get('content-security-policy'),/checkout\.stripe\.com/);assert.equal(response.headers.get('referrer-policy'),'strict-origin');
  response=await mf.dispatchFetch(ORIGIN+'/api/family-booking-payments',{method:'POST',headers:{Origin:ORIGIN,Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify({action:'refund',id:s.client_reference_id})});
  assert.equal(response.status,200,await response.clone().text());assert.equal(f.emails.length,2);
  assert.equal(await f.value('select status r from public.naitea_appointments limit 1'),'cancelled');
  assert.deepEqual(errors,[]);
  const report={runtime:'Cloudflare workerd',scope:'local only, actual SQL, synthetic Stripe/Brevo',deposit:2700,duplicateWebhookOneEmail:true,fullRefundCancels:true,confirmationAndCancellationEmails:2,providerErrors:errors};
  fs.mkdirSync('/workspace/artifacts/naitea-family-checkout-2026-12-09',{recursive:true});fs.writeFileSync('/workspace/artifacts/naitea-family-checkout-2026-12-09/workerd.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await mf.dispose();await f.db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
