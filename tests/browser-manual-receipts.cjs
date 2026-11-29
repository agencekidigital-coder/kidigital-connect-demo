// Chromium -> real API handlers -> disposable PostgreSQL. No real provider call.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup,asUser,gateway,env,origin,A,B,ids}=require('./helpers/manual-receipts-gateway.cjs');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4197',OUT='/workspace/artifacts/naitea-manual-receipts';
if(!['localhost','127.0.0.1'].includes(new URL(BASE).hostname))throw Error('Local fixtures only');
const sdk=`export function createClient(){
 const f=window.__manual,callbacks=new Set(),session=()=>({user:{id:f.owner},access_token:f.owner.startsWith('a')?'a.a.a':'b.b.b'});
 window.__manualSwitch=owner=>{f.owner=owner;for(const cb of callbacks)cb('SIGNED_IN',session());};
 const query=(table,filters=[])=>new Proxy({},{get(_,key){if(key==='then')return resolve=>(table==='naitea_bookings'?fetch('/fixture/table',{method:'POST',headers:{Authorization:'Bearer '+session().access_token,'Content-Type':'application/json'},body:JSON.stringify({table,filters})}).then(r=>r.json()):Promise.resolve({data:[],count:0,error:null})).then(resolve);return(...args)=>{if(['insert','update','delete','upsert'].includes(key))throw Error('Unexpected direct database write');return query(table,key==='eq'?[...filters,args]:filters);};}});
 return{auth:{getUser:async()=>({data:{user:session().user}}),getSession:async()=>({data:{session:session()}}),onAuthStateChange:cb=>{callbacks.add(cb);return{data:{subscription:{unsubscribe(){callbacks.delete(cb);}}}};}},from:query,rpc:async(name,args)=>{if(['naitea_my_agenda','naitea_my_workshop_booking_counts'].includes(name)){const r=await fetch('/fixture/rpc',{method:'POST',headers:{Authorization:'Bearer '+session().access_token,'Content-Type':'application/json'},body:JSON.stringify({name,args})});return await r.json();}if(!name.startsWith('naitea_my_'))throw Error('Unexpected RPC');return{data:[],error:null};},storage:{from:()=>({list:async()=>({data:[],error:null}),download:async()=>({data:null,error:null})})}};
}`;
(async()=>{
 const [{createFinancialSummaryHandler},{createManualReceiptsHandler},{createPaymentNotificationsHandler}]=await Promise.all([import('../server/financial-summary.mjs'),import('../server/manual-receipts.mjs'),import('../server/payment-notifications.mjs')]);
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[],forbidden=[],report=[];
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
  const db=await setup(),writes=[],trace=[];
  const dates=(await db.query("select to_char(now() at time zone 'Europe/Paris','YYYY-MM') as payment_month,to_char((now()+interval '4 days') at time zone 'Europe/Paris','YYYY-MM') as service_month,to_char((now()+interval '4 days') at time zone 'Europe/Paris','YYYY-MM-DD') as service_day")).rows[0];
  const context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});await context.addInitScript(owner=>{window.__manual={owner,drop:false,hold:false,holdCorrect:false};},A);
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(url.origin!==new URL(BASE).origin){forbidden.push(url.origin);return route.abort();}
   if(url.pathname==='/api/public-config')return route.fulfill({json:{url:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY}});
   if(url.pathname==='/api/deployment')return route.fulfill({json:{accountProfile:true,workshopPersistence:true,workshopPublication:true,realBookings:true,workshopCheckoutConfigured:true,manualReceiptsConfigured:true}});
   const owner=req.headers().authorization==='Bearer b.b.b'?B:A;
   if(url.pathname==='/api/workshops'){
    const rows=(await db.query('select * from public.naitea_workshops where professional_id=$1',[owner])).rows.map(w=>({...w,description:'Atelier fictif.',capacity:8,category:'Massage bébé',modality:'venue',venue_name:'Maison des familles',venue_city:'Lille',target_audiences:['Jeunes parents','Bébés'],pricing_unit:'duo',payment_mode:'onsite',reminder_hours:[],created_at:new Date().toISOString()}));return route.fulfill({json:{workshops:rows,truncated:false}});
   }
   if(url.pathname==='/fixture/rpc'){
    const {name,args}=req.postDataJSON();
    if(name==='naitea_my_workshop_booking_counts'){const rows=await asUser(db,owner,"select workshop_id,sum(seats)::integer as confirmed_seats from public.naitea_bookings where status='confirmed' group by workshop_id");return route.fulfill({json:{data:rows,error:null}});}
    assert.equal(name,'naitea_my_agenda');const result=await asUser(db,owner,'select public.naitea_my_agenda($1,$2) as data',[args.p_day,args.p_days]);return route.fulfill({json:{data:result[0].data,error:null}});
   }
   if(url.pathname==='/fixture/table'){
    const {table,filters}=req.postDataJSON();assert.equal(table,'naitea_bookings');const workshopId=filters.find(([key])=>key==='workshop_id')?.[1];
    const rows=await asUser(db,owner,"select to_jsonb(b)||jsonb_build_object('naitea_manual_payment_targets',(select to_jsonb(t) from public.naitea_manual_payment_targets t where t.workshop_booking_id=b.id)) as value from public.naitea_bookings b where b.workshop_id=$1",[workshopId]);return route.fulfill({json:{data:rows.map(r=>({...r.value,parent_email:'parent@example.test',confirmation_mode:'instant'})),error:null}});
   }
   if(['/api/financial-summary','/api/manual-receipts','/api/manual-receipts/correct','/api/payment-notifications'].includes(url.pathname)){
    const fetchImpl=gateway(db,owner,url.pathname==='/api/financial-summary'?url.searchParams.get('month'):undefined,trace);
    const handler=url.pathname==='/api/financial-summary'?createFinancialSummaryHandler({fetchImpl}):url.pathname==='/api/payment-notifications'?createPaymentNotificationsHandler({fetchImpl}):createManualReceiptsHandler({fetchImpl});
    const headers={...req.headers(),...(req.method()==='POST'?{origin}:{})};
    if(req.method()==='POST')assert.equal(req.headers().origin,new URL(BASE).origin);
    const response=await handler(new Request(origin+url.pathname+url.search,{method:req.method(),headers,...(req.method()==='POST'?{body:req.postData()}:{})}),env),body=await response.json();
    let lost=false,held=false;
    if(url.pathname.startsWith('/api/manual-receipts')){
     writes.push({path:url.pathname,body:req.postDataJSON(),status:response.status,result:body});
     const state=await req.frame().evaluate(()=>({drop:__manual.drop,hold:__manual.hold}));
     if(state.drop){lost=true;await req.frame().evaluate(()=>{__manual.drop=false;});}
     if(state.hold){held=true;await req.frame().evaluate(()=>new Promise(resolve=>{window.__manualRelease=resolve;__manual.hold=false;}));}
    }
    try{return await route.fulfill({status:lost?503:response.status,json:lost?{error:'MANUAL_RECEIPT_UNAVAILABLE'}:body});}catch(error){if(!held)throw error;return;}
   }
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{error:'FIXTURE_DISABLED'}});
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));await page.goto(BASE+'/pro');await page.waitForFunction(()=>typeof __manualSwitch==='function');
  async function finance(){if(viewport.width<700){await page.getByRole('button',{name:'Plus',exact:true}).click();await page.locator('[data-nav="facturation"]:visible').first().click();}else await page.locator('.sidebar [data-nav="facturation"]').click();await page.locator('[data-finance-metric=received]').waitFor();}
  async function month(value){const input=page.getByLabel('Mois affiché');if(await input.inputValue()!==value){await input.fill(value);await input.dispatchEvent('change');await page.locator('[data-finance-metric=received]').waitFor();}}
  const row=()=>page.locator('[data-finance-row="appointment:'+ids[0]+'"]');
  await finance();assert.match(await page.locator('[data-finance-metric=received]').innerText(),/80,00/);
  await month(dates.service_month);await page.getByRole('button',{name:/Soldes à recevoir/}).click();await row().waitFor();assert.match(await row().innerText(),/35,00/);assert.match(await row().innerText(),/15,00/);assert.match(await row().innerText(),/Camille Exemple/);
  await row().getByRole('button',{name:'Enregistrer un règlement',exact:true}).click();await page.getByRole('dialog').waitFor();assert.equal(await page.getByLabel('Montant reçu (€)').inputValue(),'35,00');
  await page.getByLabel('Mode de règlement').selectOption('cash');await page.getByLabel('Montant reçu (€)').fill('36');await page.getByRole('button',{name:'Enregistrer le règlement de test',exact:true}).click();await page.getByText('Le montant dépasse le solde affiché.',{exact:true}).waitFor();assert.equal(writes.length,0);
  await page.getByLabel('Montant reçu (€)').fill('35,00');await page.screenshot({path:path.join(OUT,'declarer-solde-'+viewport.width+'.png'),fullPage:true});
  await page.evaluate(()=>{__manual.drop=true;});await page.getByRole('button',{name:'Enregistrer le règlement de test',exact:true}).click();await page.getByRole('button',{name:'Vérifier cet enregistrement',exact:true}).waitFor();assert.equal(await page.getByLabel('Montant reçu (€)').isDisabled(),true);
  const first=JSON.stringify(writes[0].body);assert.equal((await db.query('select count(*)::integer as n from public.naitea_manual_receipts')).rows[0].n,1);
  await page.getByRole('button',{name:'Vérifier cet enregistrement',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await page.locator('[data-finance-metric=manual] strong').getByText('35,00 €',{exact:true}).waitFor();assert.equal(JSON.stringify(writes[1].body),first);assert.equal(writes[1].result.code,'ALREADY_RECORDED');
  assert.match(await page.locator('[data-finance-metric=received]').innerText(),/80,00/);assert.equal((await db.query('select count(*)::integer as n from public.naitea_manual_receipts')).rows[0].n,1);
  const original=(await db.query('select amount_paid_cents,balance_due_cents from public.naitea_appointments where id=$1',[ids[0]])).rows[0];assert.deepEqual(original,{amount_paid_cents:1500,balance_due_cents:3500});
  await page.screenshot({path:path.join(OUT,'reglement-enregistre-'+viewport.width+'.png'),fullPage:true});
  await page.locator('.naitea-finance-row').getByRole('button',{name:'Voir dans l’agenda',exact:true}).click();await page.locator('.naitea-agenda-calendar').waitFor();await page.locator('[data-event-key="appointment:'+ids[0]+'"]').click();await page.getByText(/Déclaré sur place \(test\) : 35,00/).waitFor();await page.getByText(/Reste à recevoir : 0,00/).waitFor();
  await finance();await month(dates.payment_month);await page.getByRole('button',{name:/Règlements déclarés/}).click();await page.getByRole('button',{name:'Corriger cette déclaration',exact:true}).click();await page.getByLabel('Motif de correction').selectOption('amount_error');await page.getByRole('button',{name:'Annuler cette déclaration de test',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await page.locator('[data-finance-metric=manual] strong').getByText('0,00 €',{exact:true}).waitFor();assert.equal((await db.query('select count(*)::integer as n from public.naitea_manual_receipts')).rows[0].n,2);
  await page.getByText('Déclaration corrigée, exclue des montants reçus.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Corriger cette déclaration',exact:true}).count(),0);await page.screenshot({path:path.join(OUT,'historique-correction-'+viewport.width+'.png'),fullPage:true});
  await month(dates.service_month);await page.getByRole('button',{name:/Soldes à recevoir/}).click();const workshopRow=page.locator('[data-finance-row="workshop:'+ids[6]+'"]');await workshopRow.getByRole('button',{name:'Enregistrer un règlement',exact:true}).click();await page.getByLabel('Mode de règlement').selectOption('cash');await page.getByRole('button',{name:'Enregistrer le règlement de test',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await page.locator('[data-finance-metric=manual] strong').getByText('35,00 €',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Voir mes ateliers',exact:true}).click();await page.getByRole('button',{name:'Inscriptions',exact:true}).click();const paidWorkshop=page.locator('.naitea-booking-entry').filter({hasText:'Acompte payé'});await paidWorkshop.getByText(/Déclaré sur place \(test\) : 35,00/).waitFor();await paidWorkshop.getByText(/Reste à recevoir : 0,00/).waitFor();await page.locator('[data-action="close-modal"]:visible').first().click();
  const feed=await page.evaluate(async()=>{const r=await fetch('/api/payment-notifications',{headers:{Authorization:'Bearer a.a.a'}});return await r.json();});assert.equal(feed.notifications.length,3);const paidNotification=feed.notifications.find(n=>n.kind==='workshop');assert.equal(paidNotification.amountCents,1500);assert.equal(paidNotification.balanceDueCents,0);assert.equal(paidNotification.isDeposit,true);
  await finance();
  await month(dates.service_month);await page.getByRole('button',{name:/Soldes à recevoir/}).click();assert.match(await row().innerText(),/35,00/);await row().getByRole('button',{name:'Enregistrer un règlement',exact:true}).click();await page.getByLabel('Mode de règlement').selectOption('bank_transfer');await page.evaluate(()=>{__manual.hold=true;});await page.getByRole('button',{name:'Enregistrer le règlement de test',exact:true}).click();await page.waitForFunction(()=>typeof __manualRelease==='function');
  await page.evaluate(owner=>__manualSwitch(owner),B);await page.getByRole('dialog').waitFor({state:'hidden'});await page.evaluate(()=>__manualRelease());await page.locator('[data-finance-metric=manual] strong').getByText('0,00 €',{exact:true}).waitFor();assert.doesNotMatch(await page.locator('#naiteaPrivateFinance').innerText(),/Camille Exemple/);assert.equal(await page.locator('[data-finance-row="appointment:'+ids[0]+'"]').count(),0);
  const denied=await page.evaluate(async({booking,requestId})=>{const r=await fetch('/api/manual-receipts',{method:'POST',headers:{Authorization:'Bearer b.b.b','Content-Type':'application/json'},body:JSON.stringify({kind:'appointment',booking_id:booking,amount_cents:1,method:'cash',received_on:new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),expected_due_cents:0,request_id:requestId})});return{status:r.status,body:await r.json()};},{booking:ids[0],requestId:crypto.randomUUID()});assert.equal(denied.status,404);assert.equal((await db.query('select count(*)::integer as n from public.naitea_manual_receipts')).rows[0].n,4);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  report.push({viewport,checks:['real-api-and-postgres-transaction','full-outstanding-amount-prefilled','overpayment-blocked-before-request','lost-response-retry-reuses-request-id','database-idempotency','stripe-fields-and-total-preserved','separate-declared-receipts','agenda-current-balance','correction-keeps-both-history-rows','correction-restores-outstanding-balance','workshop-deposit-settlement-and-bookings-ui','notifications-keep-deposit-identity-and-updated-balance','auth-switch-closes-dialog-and-ignores-late-response','foreign-booking-write-denied','responsive']});
  await context.close();await db.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(forbidden,[]);fs.writeFileSync(path.join(OUT,'report.json'),JSON.stringify({status:'passed',report,errors,forbidden},null,2));console.log(JSON.stringify({status:'passed',report,errors,forbidden},null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
