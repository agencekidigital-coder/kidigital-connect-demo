// Chromium -> actual financial handler -> simulated Supabase. Local use only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4196';
if(!['127.0.0.1','localhost'].includes(new URL(BASE).hostname))throw Error('Local fixtures only');
const OUT='/workspace/artifacts/naitea-finance';
const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',W='cccccccc-cccc-4ccc-8ccc-cccccccccccc',I='dddddddd-dddd-4ddd-8ddd-dddddddddddd',J='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const origin='https://beta.example.com';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'a'.repeat(32),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(32),NAITEA_TURNSTILE_SITE_KEY:'site_key_12345',NAITEA_TURNSTILE_SECRET_KEY:'test_secret_123',NAITEA_BOOKING_BREVO_KEY:'test_brevo_123',NAITEA_BOOKING_SENDER:'contact@naitea.fr',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',NAITEA_STRIPE_TEST_SECRET_KEY:'sk_test_'+'c'.repeat(32),NAITEA_STRIPE_TEST_WEBHOOK_SECRET:'whsec_'+'d'.repeat(32)};
const paid=amount=>({state:'paid',currency:'eur',amount_cents:amount,settled_at:'2026-11-29T10:00:00Z'});
const appointment={id:I,professional_id:A,service_title:'Accompagnement sommeil',starts_at:'2026-12-02T09:00:00Z',price_cents:5000,status:'confirmed',payment_status:'paid',amount_paid_cents:1500,balance_due_cents:3500,naitea_appointment_test_payments:paid(1500)};
const workshop={id:W,workshop_id:J,seats:1,status:'confirmed',payment_status:'paid',amount_paid_cents:2500,balance_due_cents:0,naitea_workshops:{id:J,professional_id:A,title:'Massage bébé',starts_at:'2026-11-29T09:00:00Z',price_cents:2500},naitea_workshop_test_payments:paid(2500)};
const onsite={...workshop,id:J,seats:2,payment_status:'not_applicable',amount_paid_cents:0,balance_due_cents:0,naitea_workshop_test_payments:null,naitea_workshops:{...workshop.naitea_workshops,price_cents:1000}};
function tables(owner,month){
 if(owner!==A)return {naitea_bookings:[],naitea_appointments:[],naitea_workshop_test_payments:[],naitea_appointment_test_payments:[],naitea_family_import_history:[],naitea_manual_receipts:[]};
 const nov=month==='2026-11',dec=month==='2026-12';
 return {naitea_bookings:nov?[workshop,onsite]:[],naitea_appointments:dec?[appointment]:[],naitea_workshop_test_payments:nov?[{booking_id:W,...paid(2500),naitea_bookings:workshop}]:[],naitea_appointment_test_payments:nov?[{appointment_id:I,...paid(1500),naitea_appointments:appointment}]:[],naitea_family_import_history:nov?[{family_id:W,professional_id:A,amount_cents:12000,activity_date:'2026-11-01'}]:[],naitea_manual_receipts:[]};
}
const sdk=`export function createClient(){
 const f=window.__finance,callbacks=new Set(),session=()=>f.owner?{user:{id:f.owner},access_token:f.owner.startsWith('a')?'a.a.a':'b.b.b'}:null;
 window.__switchFinanceUser=owner=>{f.owner=owner;for(const cb of callbacks)cb(owner?'SIGNED_IN':'SIGNED_OUT',session());};
 const query=table=>new Proxy({}, {get(_,key){if(key==='then')return resolve=>Promise.resolve({data:[],count:0,error:null}).then(resolve);return (...args)=>{if(['insert','update','delete','upsert'].includes(key))throw Error('Unexpected database write');return query(table);};}});
 return{auth:{getUser:async()=>({data:{user:session()?.user||null}}),getSession:async()=>({data:{session:session()}}),onAuthStateChange:cb=>{callbacks.add(cb);return{data:{subscription:{unsubscribe(){callbacks.delete(cb);}}}};}},from:query,rpc:async(name,args)=>{f.rpcs.push({name,args});if(name==='naitea_my_agenda')return{data:{appointments:[],workshops:[],absences:[]},error:null};if(!name.startsWith('naitea_my_'))throw Error('Unexpected mutating RPC');return{data:[],error:null};},storage:{from:()=>({list:async()=>({data:[],error:null}),download:async()=>({data:null,error:null})})}};
}`;
(async()=>{
 const {createFinancialSummaryHandler}=await import('../server/financial-summary.mjs');
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[],forbidden=[],report=[],requests=[],providerCalls=[];
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
  const context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});
  await context.addInitScript(data=>{window.__finance=data;},{owner:A,rpcs:[],hold:false,broken:false,foreign:false});
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(url.origin!==new URL(BASE).origin){forbidden.push(url.origin);return route.abort();}
   if(url.pathname==='/api/public-config')return route.fulfill({json:{url:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY}});
   if(url.pathname==='/api/deployment')return route.fulfill({json:{accountProfile:true,workshopPersistence:true,workshopPublication:true,realBookings:true,workshopCheckoutConfigured:true}});
   if(url.pathname==='/api/workshops')return route.fulfill({json:{workshops:[],truncated:false}});
   if(url.pathname==='/api/payment-notifications')return route.fulfill({json:{ownerId:request.headers().authorization==='Bearer b.b.b'?B:A,mode:'test',notifications:[],hasMore:false}});
   if(url.pathname==='/api/financial-summary'){
    assert.equal(request.method(),'GET');requests.push(url.search);
    const state=await request.frame().evaluate(()=>({broken:__finance.broken,hold:__finance.hold,foreign:__finance.foreign}));
    if(state.broken)return route.fulfill({status:503,json:{error:'FINANCIAL_SUMMARY_UNAVAILABLE'}});
    const owner=request.headers().authorization==='Bearer b.b.b'?B:A,data=tables(owner,url.searchParams.get('month'));
    const handler=createFinancialSummaryHandler({fetchImpl:async(input,options)=>{
     const u=new URL(input);providerCalls.push({path:u.pathname,method:options.method});assert.equal(options.method,'GET');assert.equal(u.origin,env.SUPABASE_URL);
     if(u.pathname==='/auth/v1/user')return Response.json({id:owner});
     const rows=data[u.pathname.split('/').at(-1)];assert(Array.isArray(rows));return Response.json(rows,{headers:{'Content-Range':(rows.length?'0-'+(rows.length-1):'*')+'/'+rows.length}});
    }});
    const response=await handler(new Request(origin+url.pathname+url.search,{headers:request.headers()}),env),body=await response.json();
    if(state.foreign)body.ownerId=B;
    if(state.hold)await request.frame().evaluate(()=>new Promise(resolve=>{window.__releaseFinance=resolve;__finance.hold=false;}));
    try{return await route.fulfill({status:response.status,json:body});}catch(error){if(!state.hold)throw error;return;}
   }
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{error:'FIXTURE_DISABLED'}});
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(BASE+'/pro');await page.waitForFunction(()=>typeof __switchFinanceUser==='function');
  async function openFinance(){if(viewport.width<700){await page.getByRole('button',{name:'Plus',exact:true}).click();await page.locator('[data-nav="facturation"]:visible').first().click();}else await page.locator('.sidebar [data-nav="facturation"]').click();}
  await openFinance();await page.locator('[data-finance-metric=received] strong').getByText('40,00 €',{exact:true}).waitFor();
  const collectedColor=await page.locator('[data-finance-metric=collected] h2').evaluate(e=>getComputedStyle(e).color);assert.equal(collectedColor,'rgb(255, 253, 249)');
  assert.match(await page.locator('[data-finance-metric=booked]').innerText(),/45,00/);assert.match(await page.locator('[data-finance-metric=balance]').innerText(),/20,00/);
  assert.match(await page.locator('#naiteaPrivateFinance').innerText(),/Aucun argent réel encaissé/);assert.match(await page.locator('.naitea-finance-imports').innerText(),/120,00/);
  await page.screenshot({path:path.join(OUT,'paiements-novembre-'+viewport.width+'.png'),fullPage:true});
  const before=requests.length;await page.getByLabel('Filtrer la liste').selectOption('appointment');assert.equal(await page.locator('.naitea-finance-row').count(),1);assert.equal(requests.length,before);
  await page.getByLabel('Mois affiché').fill('2026-12');await page.getByLabel('Mois affiché').dispatchEvent('change');await page.locator('[data-finance-metric=booked] strong').getByText('50,00 €',{exact:true}).waitFor();
  assert.match(await page.locator('[data-finance-metric=received]').innerText(),/0,00/);assert.match(await page.locator('[data-finance-metric=balance]').innerText(),/35,00/);
  await page.getByRole('button',{name:'Soldes à recevoir (1)',exact:true}).click();assert.match(await page.locator('.naitea-finance-row').innerText(),/15,00/);assert.match(await page.locator('.naitea-finance-row').innerText(),/35,00/);
  await page.screenshot({path:path.join(OUT,'soldes-decembre-'+viewport.width+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Voir dans l’agenda',exact:true}).click();await page.locator('.naitea-agenda-calendar').waitFor();assert.equal(await page.locator('.naitea-agenda-filters input[type=date]').inputValue(),'2026-12-02');
  await openFinance();await page.locator('[data-finance-metric=received] strong').waitFor();
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));assert.equal(await page.locator('[data-finance-metric]').count(),0);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.locator('[data-finance-metric=booked] strong').getByText('50,00 €',{exact:true}).waitFor();
  await page.evaluate(()=>{__finance.broken=true;});await page.getByRole('button',{name:'Actualiser les montants',exact:true}).click();await page.getByText('Les montants n’ont pas pu être vérifiés. Actualise pour réessayer.',{exact:true}).waitFor();assert.equal(await page.locator('[data-finance-metric]').count(),0);
  await page.evaluate(()=>{__finance.broken=false;__finance.foreign=true;});await page.getByRole('button',{name:'Actualiser les montants',exact:true}).click();await page.getByText('Les montants n’ont pas pu être vérifiés. Actualise pour réessayer.',{exact:true}).waitFor();assert.equal(await page.locator('.naitea-finance-row').count(),0);
  await page.evaluate(()=>{__finance.foreign=false;});await page.getByRole('button',{name:'Actualiser les montants',exact:true}).click();await page.locator('[data-finance-metric=received] strong').waitFor();
  await page.evaluate(()=>{__finance.hold=true;});await page.getByRole('button',{name:'Actualiser les montants',exact:true}).click();await page.waitForFunction(()=>typeof __releaseFinance==='function');
  await page.evaluate(owner=>__switchFinanceUser(owner),B);await page.evaluate(()=>__releaseFinance());await page.locator('[data-finance-metric=received] strong').getByText('0,00 €',{exact:true}).waitFor();assert.doesNotMatch(await page.locator('#naiteaPrivateFinance').innerText(),/Accompagnement sommeil|Massage bébé|40,00|120,00/);
  for(const key of ['booked','balance'])assert.match(await page.locator('[data-finance-metric='+key+'] strong').innerText(),/^0,00/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  const privateRequests=requests.length;await page.goto(BASE+'/familles');await page.waitForLoadState('networkidle');assert.equal(requests.length,privateRequests);assert.equal(await page.locator('#naiteaPrivateFinance').count(),0);
  report.push({viewport,checks:['real-financial-handler-with-simulated-database','settlement-and-service-months-separated','deposit-and-balance-without-double-count','imports-separate','local-kind-filter','open-appointment-agenda','page-hide-clears-financial-dom','failed-fetch-hides-stale-totals','foreign-payload-rejected','account-switch-and-late-response-isolation','responsive','no-financial-feed-on-parent-page','read-only']});
  await context.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(forbidden,[]);assert(providerCalls.every(c=>c.method==='GET'));
 fs.writeFileSync(path.join(OUT,'report.json'),JSON.stringify({report,errors,forbidden,readOnlyProviderCalls:providerCalls.length},null,2));console.log(JSON.stringify({status:'passed',report,errors,forbidden,readOnlyProviderCalls:providerCalls.length},null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
