/* Historical-refund action and real email shell; all providers are synthetic. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const PUBLIC=path.resolve(__dirname,'../dist/public'),OUT='/workspace/artifacts/naitea-payment-emails-2026-12-10';
const sdk=`export function createClient(){return{auth:{getUser:async()=>({data:{user:{id:window.__owner,email:'pro@example.test'}}}),getSession:async()=>({data:{session:{user:{id:window.__owner},access_token:'a.a.a'}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}`;
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});
 const {fixture,A,SERVICE,BASE}=await import('./helpers/payment-test-fixture.mjs'),{paymentTestEmail}=await import('../server/workshop-email.mjs');
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),report=[],errors=[],external=[];
 try{for(const width of [1440,390,320]){
  const f=await fixture(),command=async body=>{const r=await f.handler(new Request(BASE+'/api/family-payment-test',{method:'POST',headers:{Origin:BASE,Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify(body)}),f.env);assert.equal(r.status,200,await r.clone().text());return r.json();};
  await command({action:'connect'});for(const a of f.accounts.values())a.active=true;
  const trial=await command({action:'create',serviceId:SERVICE,scenario:'deposit',startsAt:new Date(Date.now()+86400000).toISOString(),requestId:randomUUID(),sendEmail:true});
  const session=[...f.sessions.values()][0];session.status='complete';session.payment_status='paid';session.payment_intent='pi_BrowserReceipt';await f.event(session);
  const refund={id:'re_HistoricalBrowser',status:'succeeded',amount:2700,currency:'eur',payment_intent:session.payment_intent};f.refunds.set(refund.id,refund);
  await f.db.query("select naitea_payment_test_private.worker('refund',$1,$2,$3)",[A,trial.trial.id,{refund:refund.id,status:'succeeded'}]);
  const previews={};for(const booking of [false,true])for(const event of ['confirmed','refunded']){
   const key='/preview-'+(booking?'booking':'trial')+'-'+event,content=paymentTestEmail({title:'Accompagnement parental',starts_at:'2026-12-14T09:00:00Z',amount_cents:2700,total_cents:9000},{booking,event,origin:BASE});previews[key]=content.htmlContent;if(width===1440)fs.writeFileSync(OUT+key+'.html',content.htmlContent);
  }
  const context=await browser.newContext({viewport:{width,height:1000},locale:'fr-FR',timezoneId:'Europe/Paris'});await context.addInitScript(id=>window.__owner=id,A);
  await context.route('**/*',async route=>{try{
   const req=route.request(),u=new URL(req.url());
   if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(u.origin!==BASE&&!(u.origin==='https://naitea.fr'&&u.pathname.startsWith('/assets/'))){external.push(u.origin);return route.abort();}
   if(previews[u.pathname])return route.fulfill({contentType:'text/html;charset=utf-8',body:previews[u.pathname]});
   if(u.pathname==='/api/public-config')return route.fulfill({json:{url:f.env.SUPABASE_URL,publishableKey:f.env.SUPABASE_PUBLISHABLE_KEY}});
   if(u.pathname==='/api/family-payment-test'){
    const r=await f.handler(new Request(u,{method:req.method(),headers:req.headers(),...(req.postDataBuffer()?{body:req.postDataBuffer()}:{})}),f.env);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
   }
   const file=path.resolve(PUBLIC,'.'+(u.pathname==='/paiements-test'?'/paiements-test.html':u.pathname));assert(file.startsWith(PUBLIC+'/'));
   return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'});
  }catch(e){errors.push(e.stack);return route.abort();}});
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(BASE+'/paiements-test');const card=page.locator('[data-trial-id="'+trial.trial.id+'"]');await card.waitFor();assert.equal(f.mail.length,1);
   await card.getByRole('button',{name:'Recevoir la confirmation du remboursement',exact:true}).click();
   await card.getByText('Confirmation du remboursement acceptée par le service d’envoi',{exact:true}).waitFor();assert.equal(f.mail.length,2);assert.equal(f.refunds.size,1);
   assert.equal(await card.getByRole('button',{name:'Recevoir la confirmation du remboursement',exact:true}).count(),0);
   await page.reload();await card.waitFor();assert.equal(f.mail.length,2);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/refund-receipt-action-'+width+'.png',fullPage:true});
   for(const key of Object.keys(previews)){
    await page.goto(BASE+key);await page.waitForFunction(()=>document.querySelector('.email-logo')?.naturalWidth>0);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
    assert.equal(await page.locator('.email-logo').count(),1);await page.screenshot({path:OUT+key+'-'+width+'.png',fullPage:true});
   }
   report.push({width,explicitHistoricalReceipt:true,receiptReloadDoesNotResend:true,sameRefund:true,allFourBrandedEmails:true,logoLoaded:true,noHorizontalOverflow:true});
  }catch(e){await page.screenshot({path:OUT+'/failure-'+width+'.png',fullPage:true});console.error(await page.locator('body').innerText());throw e;}
  finally{await context.close();await f.db.close();}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);fs.writeFileSync(OUT+'/browser.json',JSON.stringify({report,errors,external},null,2));console.log(JSON.stringify({report,errors,external}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
