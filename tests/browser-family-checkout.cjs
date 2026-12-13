/* Built Worker, actual SQL and HTML forms; all Stripe/email traffic is synthetic. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const PUBLIC=path.resolve(__dirname,'../dist/public');
const INVOICES=process.env.NAITEA_VERIFY_FAMILY_DOCUMENTS==='true',OUT=INVOICES?'/workspace/artifacts/naitea-family-booking-invoices':'/workspace/artifacts/naitea-family-checkout-2026-12-09';
const sdk=`export function createClient(){const f=window,callbacks=new Set();const user=()=>f.__owner?{id:f.__owner,email:f.__owner.startsWith('a')?'pro@example.test':'other@example.test'}:null;const session=()=>user()?{user:user(),access_token:f.__owner.startsWith('a')?'a.a.a':'b.b.b'}:null;f.__switchUser=id=>{f.__owner=id;for(const cb of callbacks)cb(id?'SIGNED_IN':'SIGNED_OUT',session());};return{auth:{getUser:async()=>({data:{user:user()}}),getSession:async()=>({data:{session:session()}}),onAuthStateChange:fn=>(callbacks.add(fn),{data:{subscription:{unsubscribe(){callbacks.delete(fn)}}}})}}}`;
const escape=v=>v.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});
 const {fixture,A,B,LINK,WORKSHOP,ORIGIN}=await import('./helpers/family-checkout-fixture.mjs');
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const reports=[],errors=[],external=[],consoleErrors=[];
 try{
  for(const width of [1440,390,320]){
   console.log('viewport',width);
   const f=await fixture();
   if(INVOICES){const {emptyBillingProfile}=await import('../server/test-invoice-model.mjs');await f.q('insert into public.naitea_billing_profiles(professional_id,details) values($1,$2)',[A,{...emptyBillingProfile(),name:'Camille Exemple',entity:'ei',street:'1 rue Fictive',postalCode:'69001',city:'Lyon',email:'seller@example.test',siren:'732829320',taxRegime:'taxed',vatId:'FR44732829320'}]);}

   const previousFetch=globalThis.fetch;globalThis.fetch=f.fetchImpl;
   const worker=(await import('../cloudflare/worker.mjs?browser='+width)).default;
   const env={...f.env,ASSETS:{fetch:async request=>{
    const file=path.resolve(PUBLIC,'.'+new URL(request.url).pathname);
    if(!file.startsWith(PUBLIC+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return new Response(null,{status:404});
    return new Response(fs.readFileSync(file),{headers:{'Content-Type':({'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'}});
   }}};
   const context=await browser.newContext({viewport:{width,height:1000},locale:'fr-FR',timezoneId:'Europe/Paris'});
   await context.addInitScript(id=>window.__owner=id,A);
   // Browser redirects fulfilled by Playwright can skip subsequent interception.
   // Validate every real redirect, then follow it through a bounded fixture page.
   const redirect=async(route,target)=>{
    const url=new URL(target,ORIGIN);assert([ORIGIN,'https://checkout.stripe.com'].includes(url.origin));
    return route.fulfill({status:200,contentType:'text/html;charset=utf-8',body:'<!doctype html><meta http-equiv="refresh" content="0;url='+escape(url.href)+'">'});
   };
   await context.route('**/*',async route=>{
    try{
     const req=route.request(),u=new URL(req.url());
     if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
     if(u.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'text/javascript',body:"document.querySelectorAll('.cf-turnstile').forEach(e=>{const i=document.createElement('input');i.type='hidden';i.name='cf-turnstile-response';i.value=e.dataset.action==='appointment_booking'?'appointment-challenge':'workshop-challenge';e.after(i)});"});
     if(u.origin==='https://checkout.stripe.com'){
      const session=f.sessions.get(u.pathname.split('/').pop());assert(session,'known hosted test session');
      if(req.method()==='POST'){
       const action=new URLSearchParams(req.postData()).get('action');assert(['pay','cancel'].includes(action));
       if(action==='pay'){
        session.status='complete';session.payment_status='paid';session.payment_intent='pi_Browser'+width+session.client_reference_id.replaceAll('-','');
        assert.equal((await f.event(session)).status,200);assert.equal((await f.event(session)).status,200);
       }
       return redirect(route,action==='pay'?session._back:session._cancel);
      }
      return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><h1>Paiement Stripe simulé</h1><form method="post"><button name="action" value="pay">Payer avec une carte de test</button><button name="action" value="cancel">Revenir sans payer</button></form>'});
     }
     if(u.origin!==ORIGIN){external.push(u.origin);return route.abort();}
     const response=await worker.fetch(new Request(u,{method:req.method(),headers:req.headers(),...(req.postDataBuffer()?{body:req.postDataBuffer()}:{})}),env,{waitUntil(){}});
     if([302,303,307,308].includes(response.status))return redirect(route,response.headers.get('Location'));
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }catch(error){errors.push(error.stack);return route.fulfill({status:500,body:'Synthetic fixture failure'});}
   });
   const page=await context.newPage();page.setDefaultTimeout(15000);
   page.on('pageerror',error=>errors.push(error.message));
   page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
   const screenshot=async name=>{
    assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),'no horizontal overflow: '+name);
    await page.screenshot({path:OUT+'/'+name+'-'+width+'.png',fullPage:true});
   };
   try{
    await page.goto(ORIGIN+'/paiements-test');await page.locator('#familyCheckoutSection').waitFor();
    assert.equal(await page.locator('#familyCheckoutOffers a').count(),2);
    if(INVOICES){await page.getByRole('button',{name:'Activer les factures automatiques',exact:true}).click();await page.getByRole('button',{name:'Désactiver les factures automatiques',exact:true}).waitFor();await screenshot('automatic-invoice-setting');}
    const appointmentLink=await page.locator('#familyCheckoutOffers a').filter({hasText:'Soutien parental'}).getAttribute('href');
    const query=new URLSearchParams({date:f.day});
    await page.goto(ORIGIN+appointmentLink+'?'+query);
    await page.locator('.naitea-book-time').first().click();await page.locator('.naitea-mode-choice').first().click();
    await page.locator('[name=payment_test_ack]').waitFor();
    await page.locator('[name=first_name]').fill('Parent');await page.locator('[name=last_name]').fill('Exemple');
    await page.locator('[name=parent_email]').fill('pro@example.test');await page.locator('[name=phone]').fill('0612345678');
    await page.locator('[name=coparent][value=unsure]').check();
    if(INVOICES){await page.locator('[name=billing_street]').fill('12 rue Exemple');await page.locator('[name=billing_postal_code]').fill('75001');await page.locator('[name=billing_city]').fill('Paris');}
    for(const name of ['privacy_ack','policy_ack','ack','payment_test_ack'])await page.locator('[name='+name+']').check();
    await screenshot('appointment-form');
    await page.locator('form').filter({has:page.locator('[name=payment_test_ack]')}).locator('button[type=submit]').click();
    await page.getByRole('button',{name:'Payer avec une carte de test',exact:true}).click();
    await page.getByRole('heading',{name:'Réservation de test confirmée',exact:true}).waitFor();
    assert.match(await page.locator('.naitea-booking-recap').innerText(),/27,00/);assert.match(await page.locator('.naitea-booking-recap').innerText(),/63,00/);
    assert.equal(f.sessions.size,1);assert.equal(f.emails.length,1);await screenshot('appointment-confirmed');
    if(INVOICES)assert.equal(f.emails[0].attachment.length,1);
    await page.goto(ORIGIN+'/paiements-test');await page.locator('#familyCheckoutRows article').waitFor();
    const card=page.locator('#familyCheckoutRows article').filter({hasText:'Soutien parental'});
    if(INVOICES){const downloaded=page.waitForEvent('download');await card.getByRole('button',{name:/Facture d’acompte TEST-.*PDF/}).click();const file=await downloaded;assert.match(file.suggestedFilename(),/^TEST-\d{4}-\d{6}\.pdf$/);await file.saveAs(OUT+'/invoice-'+width+'.pdf');assert.equal(fs.readFileSync(OUT+'/invoice-'+width+'.pdf').toString('base64'),f.emails[0].attachment[0].content);}
    await card.locator('summary').click();await card.getByRole('button',{name:'Confirmer le remboursement et l’annulation',exact:true}).click();
    await card.getByText('Paiement remboursé et réservation annulée',{exact:true}).waitFor();
    assert.equal(f.emails.length,2);assert.equal(await f.value("select status r from public.naitea_appointments limit 1"),'cancelled');
    if(INVOICES){assert.equal(f.emails[1].attachment.length,1);await card.getByRole('button',{name:/Avoir TEST-.*PDF/}).waitFor();}
    await screenshot('owner-refunded');
    // Choosing another account must clear the former owner's booking and links.
    await page.evaluate(id=>window.__switchUser(id),B);
    await page.waitForFunction(()=>!document.querySelector('#familyCheckoutRows').textContent.includes('Soutien parental'));
    assert.equal(await page.locator('#familyCheckoutRows article').count(),0);
    // The usual public workshop detail page must expose its paid booking CTA.
    await page.goto(ORIGIN+'/atelier/'+f.workshopSlug);
    await page.getByRole('link',{name:'Réserver une place',exact:true}).click();
    await page.locator('[name=first_name]').fill('Parent');await page.locator('[name=last_name]').fill('Exemple');
    await page.locator('[name=parent_email]').fill('pro@example.test');await page.locator('[name=phone]').fill('0612345678');
    await page.locator('[name=seats]').selectOption('2');
    if(INVOICES){await page.locator('[name=billing_opposed]').check();assert.equal(await page.locator('[name=billing_street]').isDisabled(),true);}
    for(const name of ['privacy_ack','policy_ack','ack','payment_test_ack'])await page.locator('[name='+name+']').check();
    await screenshot('workshop-form');
    await page.getByRole('button',{name:'Continuer vers le paiement sécurisé',exact:true}).click();
    if(INVOICES){
     await page.getByRole('button',{name:'Payer avec une carte de test',exact:true}).click();await page.getByRole('heading',{name:'Réservation de test confirmée',exact:true}).waitFor();assert.equal(f.emails.length,3);assert.equal(f.emails[2].attachment.length,1);assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),0);
     await page.goto(ORIGIN+'/paiements-test');const workshopCard=page.locator('#familyCheckoutRows article').filter({hasText:'Atelier parental'});await workshopCard.locator('summary').click();await workshopCard.getByRole('button',{name:'Confirmer le remboursement et l’annulation',exact:true}).click();await workshopCard.getByText('Paiement remboursé et réservation annulée',{exact:true}).waitFor();assert.equal(f.emails.length,4);assert.equal(f.emails[3].attachment.length,1);assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),2);await screenshot('workshop-invoice-and-credit');
    }else{
    await page.getByRole('button',{name:'Revenir sans payer',exact:true}).click();
    await page.getByRole('heading',{name:'Paiement en attente',exact:true}).waitFor();
    assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),0);
    await page.getByRole('button',{name:'Abandonner ce paiement de test',exact:true}).click();
    await page.getByRole('heading',{name:'Paiement non finalisé',exact:true}).waitFor();
    assert.equal(await f.value('select public.naitea_available_workshop_seats($1) r',[WORKSHOP]),2);assert.equal(f.emails.length,2);
    await screenshot('workshop-released');
    }
    await f.q("update public.naitea_workshops set payment_mode='choice',deposit_cents=null where id=$1",[WORKSHOP]);
    await page.goto(ORIGIN+'/atelier/'+f.workshopSlug+'/reserver');
    await page.locator('[name=payment_method][value=onsite]').check();
    assert.equal(await page.locator('[name=payment_test_ack]').isDisabled(),true);
    assert.equal(await page.locator('[name=payment_test_ack]').isVisible(),false);
    if(INVOICES){assert.equal(await page.locator('[data-family-billing]').isVisible(),false);assert.equal(await page.locator('[data-family-billing]').evaluate(e=>e.disabled),true);assert.equal(await page.evaluate(()=>new FormData(document.querySelector('.naitea-booking-form')).has('billing_street')),false);}
    await page.locator('[name=payment_method][value=online]').check();
    assert.equal(await page.locator('[name=payment_test_ack]').isEnabled(),true);
    assert.equal(await page.locator('[name=payment_test_ack]').getAttribute('required'),'');
    if(INVOICES){assert.equal(await page.locator('[data-family-billing]').isVisible(),true);assert.equal(await page.locator('[data-family-billing]').evaluate(e=>e.disabled),false);}
    await page.goto(ORIGIN+appointmentLink+'?embed=1&'+query);
    await page.locator('.naitea-book-time').first().click();await page.locator('.naitea-mode-choice').first().click();
    assert.equal(await page.locator('form').count(),0);assert.equal(await page.locator('.cf-turnstile').count(),0);
    assert(await page.getByRole('link',{name:/Continuer/}).count());await screenshot('embedded-selection');
    reports.push({width,automaticInvoice:INVOICES,archivedDownload:INVOICES,refundCredit:INVOICES,appointmentDepositConfirmed:true,oneConfirmationEmail:true,fullRefundCancelsAndFreesSlot:true,accountSwitchClearsPriorOwner:true,workshopDetailOpensNormalForm:true,twoSeatHold:true,paidWorkshopInvoiceAndCredit:INVOICES,cancelReturnKeepsHold:!INVOICES,explicitAbandonFreesSeats:!INVOICES,iframeSelectionOnly:true,noHorizontalOverflow:true});
   }catch(error){await page.screenshot({path:OUT+'/failure-'+width+'.png',fullPage:true});fs.writeFileSync(OUT+'/failure.html',await page.content());console.error('page',page.url(),'body',(await page.locator('body').innerText()).slice(0,2000),'SQL errors',f.calls.filter(c=>c.sqlError),'console errors',consoleErrors);throw error;}
   finally{globalThis.fetch=previousFetch;await context.close();await f.db.close();}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(OUT+'/browser.json',JSON.stringify({scope:'built Worker + actual SQL + synthetic providers; no external traffic',reports,errors,external,consoleErrors},null,2));
  console.log(JSON.stringify({reports,errors,external,consoleErrors}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
