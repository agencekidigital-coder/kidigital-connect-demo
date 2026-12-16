/* Real built professional UI; fictional identities, ledger, PDF settings and transport. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {sdk,service,A,B}=require('./browser-workspace-ux.cjs'),ROOT=path.resolve(__dirname,'..'),PUBLIC=path.join(ROOT,'dist/public'),BASE='https://gift-dashboard.example.test',OUT='/workspace/artifacts/naitea-gift-purchase-dashboard';
(async()=>{fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),report=[];
try{for(const width of [1440,390,320]){
 const errors=[],external=[],writes=[],billing={enabled:false,mode:null,known:false,profileReady:false,ready:false};let count=3,delay=null,wrongOwner=false;
 const c=await browser.newContext({viewport:{width,height:1000},locale:'fr-FR'});await c.addInitScript(f=>window.__ux=f,{owner:A,a:A,service,workshops:[],appointments:[],family:{},rules:[],absences:[],rpcs:[],queries:[],writes:[]});
 await c.route('**/*',async route=>{const r=route.request(),u=new URL(r.url()),id=r.headers().authorization==='Bearer b.b.b'?B:A;
  if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});if(u.origin!==BASE){external.push(u.origin);return route.abort();}
  if(u.pathname==='/api/deployment')return route.fulfill({json:{mode:'preview',businessData:'account-business-data',accountProfile:true,workshopPersistence:true,workshopPublication:true,servicePersistence:true,publicProfilePersistence:true,familyProfile:true,familyBeta:true,realBookings:true}});
  if(u.pathname==='/api/public-config')return route.fulfill({json:{url:'https://fixture.supabase.co',publishableKey:'sb_publishable_abcdefghijklmnopqrstuvwxyz'}});
  if(u.pathname==='/api/access')return route.fulfill({json:{ownerId:id,status:'active'}});if(u.pathname==='/api/workshops')return route.fulfill({json:{workshops:[],truncated:false}});
  if(u.pathname==='/api/gift-models')return route.fulfill({json:{available:false}});
  if(u.pathname==='/api/professional-profile')return route.fulfill({json:{ownerId:id,profile:{business_name:'Camille Accompagnement',public_details_enabled:true,public_email:'pro@example.test',public_phone:'+33612345678',public_website:null,public_google_url:null,google_reviews_visible:false,google_rating:null,google_review_count:null,profile_details:{job:'Doula',city:'Lille'},profile_revision:randomUUID(),public_profile_path:'/professionnelle/camille-accompagnement-doula-lille',workshop_catalog_slug:'cabinet-a'}}});
  if(u.pathname==='/api/family-preview')return route.fulfill({json:{profile:{},services:[],workshops:[],has_portrait:false}});
  if(u.pathname==='/api/live-payment-connect'&&u.search==='?view=gifts'){
   assert.equal(r.method(),'GET');
   return route.fulfill({json:{owner:wrongOwner?B:id,
    metrics:id===A?{created:1,offeredCents:2000,usedCents:0,refundedCents:2000}:{created:0,offeredCents:0,usedCents:0,refundedCents:0},
    purchases:id===A?[{title:'Bon cadeau réel',state:'paid',fulfilled:true,amountCents:2000,refundedCents:2000,date:'2026-12-16T13:28:20Z'}]:[]}});
  }
  if(u.pathname==='/api/gift-booking-payments'){
   if(r.method()==='POST'){const body=r.postDataJSON();writes.push({id,...body});assert.equal(id,A);assert.equal(body.action,'billing');billing.enabled=body.enabled;billing.mode=body.mode;billing.known=body.known;billing.ready=body.enabled;return route.fulfill({json:{owner:A,billing}});}
   const snapshot={owner:wrongOwner?B:id,enabled:true,path:null,purchases:id===A?[{id:'cccccccc-cccc-4ccc-8ccc-000000000001',title:'Bon cadeau <script>fiction</script>',amount_cents:10000,state:'paid',refund_status:null,document_number:null,credit_number:null,path:'/bon-cadeau.html?suivi='+'a'.repeat(64)+'#modele=dddddddd-dddd-4ddd-8ddd-dddddddddddd'}]:[],metrics:{created:id===A?count:0,offeredCents:id===A?count*10000:0,refundedCents:0},billing:{...billing}};
   if(delay&&id===A){const release=delay;delay=null;await release.promise;}
   try{return await route.fulfill({json:snapshot});}catch{return;}
  }
  if(u.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{error:'No external provider'}});
  const file=path.resolve(PUBLIC,'.'+(u.pathname==='/pro'?'/pro.html':u.pathname));if(!file.startsWith(PUBLIC+'/'))return route.abort();try{return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.ttf':'font/ttf','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});}catch{return route.fulfill({status:404});}
 });
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(BASE+'/pro');await p.waitForFunction(()=>typeof __switchUser==='function');await p.evaluate(()=>document.querySelector('.sidebar [data-nav=cadeaux]').click());
 await p.locator('[data-gift-live-count]').getByText('1',{exact:true}).waitFor();
 assert.match(await p.locator('[data-gift-live-value]').innerText(),/20/);
 await p.locator('[data-gift-live-rows]').getByText(/20.*Remboursé/).waitFor();
 assert.equal(await p.getByRole('link',{name:'Gérer les remboursements'}).getAttribute('href'),'/parametres-paiements#liveSales');
 assert.equal(await p.locator('[data-gift-test-history]').evaluate(e=>e.open),false);
 await p.getByText('Historique des achats de test',{exact:true}).click();
 await p.locator('[data-gift-paid-count]').getByText('3',{exact:true}).waitFor();assert.match(await p.locator('[data-gift-paid-value]').innerText(),/300/);assert.equal(await p.locator('.berceau-gift-list').isVisible(),false);assert.equal(await p.locator('[data-gift-orders-rows] script').count(),0);assert.match(await p.locator('[data-gift-orders-rows]').innerText(),/<script>fiction<\/script>/);assert.equal(await p.locator('[data-gift-billing-form] [name=enabled]').isDisabled(),true);
 billing.profileReady=true;await p.locator('[data-gift-orders-refresh]').click();await p.locator('[data-gift-billing-form] [name=enabled]').waitFor();await p.waitForFunction(()=>!document.querySelector('[data-gift-billing-form] [name=enabled]').disabled);await p.locator('[data-gift-billing-form] [name=mode]').selectOption('multiple');await p.locator('[data-gift-billing-form] [name=enabled]').check();await p.getByRole('button',{name:'Enregistrer l’envoi automatique',exact:true}).click();await p.getByText('Le PDF sera joint aux confirmations des prochains achats de test.',{exact:true}).waitFor();assert.equal(writes.length,1);assert.equal(writes[0].enabled,true);
 count=4;await p.locator('[data-gift-orders-refresh]').click();await p.locator('[data-gift-paid-count]').getByText('4',{exact:true}).waitFor();
 let release;delay={promise:new Promise(r=>release=r)};const request=p.waitForRequest(r=>r.url().endsWith('/api/gift-booking-payments'));await p.locator('[data-gift-orders-refresh]').click();await request;await p.evaluate(id=>__switchUser(id),B);release();
 await p.locator('[data-gift-live-count]').getByText('0',{exact:true}).waitFor();
 if(!await p.locator('[data-gift-test-history]').evaluate(e=>e.open))await p.getByText('Historique des achats de test',{exact:true}).click();
 await p.locator('[data-gift-paid-count]').getByText('0',{exact:true}).waitFor();
 assert.equal(await p.locator('[data-gift-live-rows]').innerText(),'');
 assert.equal(await p.locator('[data-gift-orders-rows]').innerText(),'');assert(!JSON.stringify(await p.evaluate(()=>Object.fromEntries(Object.entries(localStorage)))).includes('suivi='));
 await p.evaluate(id=>__switchUser(id),A);await p.locator('[data-gift-live-count]').getByText('1',{exact:true}).waitFor();
 if(!await p.locator('[data-gift-test-history]').evaluate(e=>e.open))await p.getByText('Historique des achats de test',{exact:true}).click();
 await p.locator('[data-gift-paid-count]').getByText('4',{exact:true}).waitFor();wrongOwner=true;await p.locator('[data-gift-orders-refresh]').click();await p.getByText('Connexion à vérifier.',{exact:true}).waitFor();assert.equal(await p.locator('[data-gift-orders-rows]').innerText(),'');wrongOwner=false;await p.locator('[data-gift-orders-refresh]').click();await p.locator('[data-gift-paid-count]').getByText('4',{exact:true}).waitFor();
 await p.screenshot({path:path.join(OUT,'dashboard-'+width+'.png'),fullPage:true});if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))console.log('OVERFLOW',width,await p.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&true).slice(0,12).map(e=>({tag:e.tagName,id:e.id,class:e.className,right:e.getBoundingClientRect().right,position:getComputedStyle(e).position,width:innerWidth,scroll:document.documentElement.scrollWidth}))));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await p.evaluate(()=>__switchUser(null));await p.waitForFunction(()=>!document.querySelector('[data-gift-paid-count]'));assert.equal(await p.locator('[data-gift-orders-rows]').innerText(),'');assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.push({width,storedMetrics:true,refresh:true,billingOptIn:true,accountIsolation:true,staleResponseBlocked:true,wrongOwnerBlocked:true});await c.close();
}}finally{await browser.close();}fs.writeFileSync(path.join(OUT,'browser.json'),JSON.stringify({report,productionWrites:0},null,2));console.log(JSON.stringify({report,productionWrites:0}));})().catch(error=>{console.error(error);process.exitCode=1;});
