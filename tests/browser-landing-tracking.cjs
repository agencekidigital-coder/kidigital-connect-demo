/* Synthetic visits only: every Google/Microsoft request is intercepted, never transmitted. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..'),OUT=path.resolve(ROOT,'artifacts/landing-tracking');
const {KEY,LEGACY_KEY,createChoice}=require('../assets/landing/consent.js');
const {createHandler}=require('../api/landing.js');
let html;createHandler({env:{VERCEL_ENV:'production',NAITEA_PUBLIC_ORIGIN:'https://naitea.fr'}})({method:'GET',headers:{},query:{}},{setHeader(){},status(){return this;},end(v){html=v;}});
html=html.replace('</head>','<meta name="naitea-landing-tracking" content="enabled"></head>');
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),report=[];
 async function visit({width=1440,url='https://naitea.fr/',stored=null,legacy=null}={}){
  const context=await browser.newContext({viewport:{width,height:1000},locale:'fr-FR'}),external=[],errors=[];
  if(stored||legacy)await context.addInitScript(({key,oldKey,stored,legacy})=>{if(sessionStorage.getItem('fixture-seeded'))return;sessionStorage.setItem('fixture-seeded','true');if(stored)localStorage.setItem(key,JSON.stringify(stored));if(legacy)localStorage.setItem(oldKey,JSON.stringify(legacy));},{key:KEY,oldKey:LEGACY_KEY,stored,legacy});
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==new URL(url).origin){external.push(u.href);if(u.hostname==='www.googletagmanager.com')return route.fulfill({contentType:'text/javascript',body:"window.__gaLoaded=true;document.cookie='_ga=fixture; Path=/; Secure; SameSite=Lax';"});if(u.hostname==='www.clarity.ms')return route.fulfill({contentType:'text/javascript',body:"window.__clarityLoaded=true;document.cookie='_clck=fixture; Path=/; Secure; SameSite=Lax';"});return route.abort();}
   if(!u.pathname.startsWith('/assets/'))return route.fulfill({contentType:'text/html',body:html});
   const file=path.resolve(ROOT,'.'+u.pathname);if(!file.startsWith(ROOT+'/assets/'))return route.abort();
   try{return route.fulfill({body:fs.readFileSync(file),contentType:({'.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});}catch{return route.fulfill({status:404});}
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForFunction(()=>window.NaiteaLandingTracking);return{context,page,external,errors};
 }
 try{
  for(const width of [1440,390,320]){
   const {context,page,external,errors}=await visit({width});
   assert.deepEqual(external,[]);const banner=page.locator('#naitea-consent-banner');assert(await banner.isVisible());
   await banner.getByRole('button',{name:'Personnaliser',exact:true}).click();
   assert.equal(await page.locator('[data-consent-purpose]:checked').count(),0);
   await page.getByLabel('Autoriser Google Analytics',{exact:true}).check();
   await page.getByRole('button',{name:'Enregistrer mes choix',exact:true}).click();
   await page.waitForFunction(()=>window.__gaLoaded);
   assert.equal(external.filter(u=>u.includes('googletagmanager')).length,1);assert.equal(external.filter(u=>u.includes('clarity')).length,0);
   const commands=await page.evaluate(()=>dataLayer.map(v=>Array.from(v)));
   assert.deepEqual(commands[0].slice(0,2),['consent','default']);assert.equal(commands[0][2].analytics_storage,'denied');
   assert.equal(commands.find(c=>c[0]==='set')[1].allow_enhanced_conversions,false);assert.equal(commands.find(c=>c[0]==='consent'&&c[1]==='update')[2].ad_user_data,'denied');
   assert.equal(await page.locator('form:not([data-clarity-mask="True"])').count(),0);
   await page.locator('[data-open-consent]').click();await page.getByLabel('Autoriser Microsoft Clarity',{exact:true}).check();await page.getByRole('button',{name:'Enregistrer mes choix',exact:true}).click();
   await page.waitForFunction(()=>window.__clarityLoaded);assert.equal(external.length,2);
   const clarityCommand=await page.evaluate(()=>Array.from(window.clarity.q[0]));assert.deepEqual(clarityCommand,['consentv2',{ad_Storage:'denied',analytics_Storage:'granted'}]);
   await page.locator('[data-open-consent]').click();await page.screenshot({path:path.join(OUT,'choix-'+width+'.png'),fullPage:true});
   await Promise.all([page.waitForNavigation(),page.locator('#naitea-consent-preferences [data-consent-choice=refused]').click()]);
   await page.waitForFunction(()=>window.NaiteaLandingTracking);assert.equal(external.length,2,'withdrawal reload does not load either vendor again');
   assert.equal((await context.cookies()).filter(c=>/^_ga|^_cl/.test(c.name)).length,0);
   assert.equal(await page.evaluate(()=>NaiteaConsent.get().decision),'refused');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
   report.push({width,beforeChoice:0,googleOnly:true,claritySeparate:true,withdrawalStopsBoth:true,masking:true});await context.close();
  }
  const old={version:1,decision:'accepted',necessary:true,analytics:false,advertising:false,savedAt:Date.now(),expiresAt:Date.now()+100000};
  for(const decision of ['accepted','refused']){const f=await visit({legacy:{...old,decision}});assert.equal(f.external.length,0);assert.equal(await f.page.locator('#naitea-consent-banner').isVisible(),decision==='accepted');await f.context.close();}
  for(const url of ['https://naitea.fr/pro','https://naitea.fr/connexion.html','https://naitea.fr/professionnelle/test','https://naitea.fr/accompagnement-test','https://naitea.fr/?email=parent%40example.test','https://naitea.fr/#access_token=secret','https://preview.workers.dev/']){
   const f=await visit({url,stored:createChoice('accepted',Date.now(),{analytics:true,clarity:true})});assert.equal(f.external.length,0,url);await f.context.close();
  }
  const two=await visit({stored:createChoice('accepted',Date.now(),{analytics:true,clarity:true})});await two.page.waitForFunction(()=>__gaLoaded&&__clarityLoaded);
  const other=await two.context.newPage();await other.goto('https://naitea.fr/');await other.waitForFunction(()=>window.NaiteaConsent);await other.evaluate(()=>NaiteaConsent.refuse());
  await two.page.waitForFunction(()=>window.NaiteaConsent?.get()?.decision==='refused'&&!window.__gaLoaded&&!window.__clarityLoaded);assert.equal(two.external.length,4);await two.context.close();
  fs.writeFileSync(path.join(OUT,'verification.json'),JSON.stringify({report,legacyGrantsNotReused:true,privateRoutesAndSensitiveURLsBlocked:7,crossTabWithdrawal:true,externalRequestsTransmitted:0},null,2));
  console.log(JSON.stringify({report,legacyGrantsNotReused:true,privateRoutesAndSensitiveURLsBlocked:7,crossTabWithdrawal:true,externalRequestsTransmitted:0}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
