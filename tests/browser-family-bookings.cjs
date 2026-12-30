// Actual built Worker, settings page and family handlers. All provider responses are synthetic.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build,OUTPUT}=require('../scripts/build-cloudflare.cjs');
const OUT='/workspace/artifacts/naitea-family-bookings';
(async()=>{
 build();fs.mkdirSync(OUT,{recursive:true});
 const fixtureModule=await import('./helpers/family-booking-fixture.mjs'),{env:baseEnv,origin,A,B,ID,policy,service,workshop,day,start,end,RULE}=fixtureModule;
 const settings=new Map(),pagePreferences=new Map(),reports=[],errors=[],external=[];let current=A,bookingCount=0,emailUncertainOnce=false;
 const user=options=>options.headers?.Authorization==='Bearer b.b.b'?B:A;
 const f=fixtureModule.fixture({responses:{
  user:({options})=>Response.json({id:user(options),email:user(options)===A?'pro-a@example.test':'pro-b@example.test',email_confirmed_at:'2026-12-01T10:00:00Z'}),
  naitea_access_state:({options})=>Response.json({ownerId:user(options),status:'active',isFounder:user(options)===A}),
  naitea_family_booking_settings:({options})=>{const owner=user(options),s=settings.get(owner);return Response.json({ownerId:owner,enabled:s?.enabled||false,public_name:s?.public_name||'',public_email:s?.public_email||'',revision:s?.revision||null,profile_public:true,cancellation_ready:true,profile_path:policy.profile_path,booking_page_content:pagePreferences.get(owner)||'both',mail_jobs:[{id:ID,entity_kind:'appointment',event_kind:'video_ready',state:'accepted',created_at:'2026-12-04T10:00:00Z'}]});},
  naitea_set_booking_page_content:({options,args})=>{pagePreferences.set(user(options),args.p_content);return Response.json(args.p_content);},
  naitea_save_family_booking_settings:({options,args})=>{const owner=user(options),old=settings.get(owner);if((old?.revision||null)!==args.p_expected_revision)return Response.json({message:'FAMILY_SETTINGS_CHANGED'},{status:400});const revision=require('node:crypto').randomUUID();settings.set(owner,{...args.p_details,revision});return Response.json({code:'SAVED',revision});},
  naitea_professional_family_page:({args})=>Response.json({resolved_route:args.p_slug,owner_id:A,profile:{public_profile_path:'/professionnelle/cabinet-a-doula-lille',business_name:'Camille Accompagnement',public_details_enabled:true,workshop_catalog_slug:'cabinet-a',profile_details:{job:'Accompagnante parentale',approach:'Des rencontres pour accompagner votre quotidien.',cancellation:policy.cancellation}},services:[{...service,status:'active',modalities:['home']}],workshops:[{...workshop,status:'published'}]}),
  naitea_family_booking_links:()=>Response.json(settings.get(A)?.enabled?{policy,booking_page_content:pagePreferences.get(A)||'both',services:[{id:ID,path:'/accompagnement-parentalite-lille'}],workshops:[{id:ID,path:'/atelier/atelier-parentalite/reserver'}]}:null),
  naitea_public_appointment_month:({args})=>Response.json(args.p_month.slice(0,7)===day.slice(0,7)?[{date:day,modalities:['home']}]:[]),
  naitea_book_family_workshop_with_privacy:({args})=>{assert.equal(args.p_details.newsletter,false);assert.equal(args.p_parent_email,'parent@example.test');bookingCount++;return Response.json({id:ID,code:'CONFIRMED',send:true});},
  siteverify:({options})=>Response.json({success:true,hostname:new URL(origin).hostname,action:({'fixture-connection-check':'family_setup_check','fixture-email-test':'family_email_test'})[new URLSearchParams(options.body).get('response')]||'workshop_booking'}),
  email:()=>{if(emailUncertainOnce){emailUncertainOnce=false;throw Error('Synthetic network uncertainty');}return Response.json({messageId:'synthetic-message'},{status:201});}
 }});
 const previousFetch=globalThis.fetch;globalThis.fetch=f.fetchImpl;let worker;try{worker=(await import('../cloudflare/worker.mjs')).default;}finally{globalThis.fetch=previousFetch;}
 const env={...baseEnv,ASSETS:{fetch:async request=>{const target=path.resolve(OUTPUT,'.'+new URL(request.url).pathname);if(!target.startsWith(OUTPUT+'/')||!fs.existsSync(target)||!fs.statSync(target).isFile())return new Response(null,{status:404});const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'}[path.extname(target)]||'application/octet-stream';return new Response(fs.readFileSync(target),{headers:{'Content-Type':type}});}}};
 const sdk=`const callbacks=new Set();window.__switchAccount=id=>{window.__fixtureOwner=id;for(const f of callbacks)f('SIGNED_OUT',null)};export function createClient(){return{auth:{getSession:async()=>({data:{session:window.__fixtureOwner?{user:{id:window.__fixtureOwner},access_token:window.__fixtureOwner==='${A}'?'a.a.a':'b.b.b'}:null}}),getUser:async()=>({data:{user:window.__fixtureOwner?{id:window.__fixtureOwner,email:'pro@example.test'}:null}}),onAuthStateChange:f=>{callbacks.add(f);return{data:{subscription:{unsubscribe(){callbacks.delete(f)}}}}}}}}`;
 // A fulfilled HTTP redirect can bypass Playwright interception. Check the
 // real Worker redirect, then load its canonical target through the fixture.
 const openProfile=async page=>{const redirect=await worker.fetch(new Request(origin+'/professionnelle/cabinet-a'),env,{waitUntil(){}});assert.equal(redirect.status,308);assert.equal(redirect.headers.get('Location'),'/professionnelle/cabinet-a-doula-lille');await page.goto(origin+redirect.headers.get('Location'));assert.equal(new URL(page.url()).pathname,'/professionnelle/cabinet-a-doula-lille');};
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:320,height:812}]){
   settings.clear();pagePreferences.clear();current=A;env.NAITEA_BETA_SETUP_ONLY='true';const context=await browser.newContext({viewport,locale:'fr-FR'});
   await context.addInitScript(A=>{window.__fixtureOwner=A;},A);
   await context.route('**/*',async route=>{const request=route.request(),u=new URL(request.url());
    if(u.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(u.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(host,options)=>{host.textContent='Protection du formulaire';if(options.action==='family_email_test'&&window.__holdEmailChallenge){window.__pendingEmailCallback=options.callback;}else window.setTimeout(()=>options.callback(options.action==='family_email_test'?'fixture-email-test':'fixture-connection-check'),10);return 1;},remove:()=>{}};document.querySelectorAll('.cf-turnstile').forEach(e=>{const input=document.createElement('input');input.type='hidden';input.name='cf-turnstile-response';input.value='fixture-challenge';e.after(input)});"});
    if(u.origin!==origin){external.push(u.origin);return route.abort();}
    try{const response=await worker.fetch(new Request(u,{method:request.method(),headers:request.headers(),...(request.postDataBuffer()?{body:request.postDataBuffer()}:{})}),env,{waitUntil(){}});return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});}catch(e){errors.push(e.message);return route.fulfill({status:500,body:'Fixture failure'});}
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/parametres-reservations');await page.locator('#familySetupForm').waitFor({state:'visible'});await page.locator('#familySetupMail').getByText(/Lien Google Meet/).waitFor();
   assert.equal(await page.locator('#familySetupEnabled').isDisabled(),true);assert.equal(await page.locator('#familySetupEnabled').isChecked(),false);
   await page.getByLabel('Ton nom ou la dénomination de ton entreprise').fill('Camille Accompagnement');await page.getByLabel('Ton email de contact professionnel').fill('pro@example.test');await page.getByRole('button',{name:'Enregistrer',exact:true}).click();await page.getByText('Tes nouvelles réservations restent fermées.',{exact:false}).waitFor();
   await page.reload();await page.locator('#familySetupForm').waitFor({state:'visible'});assert.equal(await page.locator('#familyPublicEmail').inputValue(),'pro@example.test');assert.equal(await page.locator('#familySetupEnabled').isDisabled(),true);assert.equal(bookingCount,reports.length);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/preparation-reglages-'+viewport.width+'.png',fullPage:true});
   const closed=await worker.fetch(new Request(origin+'/atelier/atelier-parentalite/reserver'),env,{waitUntil(){}});assert.equal(closed.status,423);
   await page.getByRole('button',{name:'Vérifier les connexions',exact:true}).click();await page.getByText('Protection du formulaire et accès aux emails validés.',{exact:false}).waitFor();assert.equal(await page.locator('#familySetupEnabled').isDisabled(),true);assert.equal(bookingCount,reports.length);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/connexions-verifiees-'+viewport.width+'.png',fullPage:true});
   assert.equal(await page.locator('#familyEmailTestRecipient').innerText(),'pro-a@example.test');
   if(viewport.width===1440){
    await page.evaluate(()=>{window.__holdEmailChallenge=true;});await page.getByRole('button',{name:'Envoyer l’email de test',exact:true}).click();await page.waitForFunction(()=>typeof window.__pendingEmailCallback==='function');assert.equal(await page.locator('#familySetupReload').isDisabled(),true);
    const callsBefore=f.calls.filter(c=>c.name==='email').length;await page.evaluate(B=>window.__switchAccount(B),B);await page.waitForFunction(()=>document.querySelector('#familySetupForm:not([hidden]) #familyPublicEmail')?.value==='');assert.equal(await page.locator('#familyEmailTest').isHidden(),true);assert.equal(await page.locator('#familyEmailTestRecipient').innerText(),'');await page.evaluate(()=>window.__pendingEmailCallback('fixture-email-test'));await page.waitForTimeout(100);assert.equal(f.calls.filter(c=>c.name==='email').length,callsBefore,'a stale challenge cannot send after switching accounts');
    const forbidden=await worker.fetch(new Request(origin+'/api/family-booking-email-test',{method:'POST',headers:{Origin:origin,Authorization:'Bearer b.b.b','Content-Type':'application/json'},body:JSON.stringify({challenge:'fixture-email-test',window:Math.floor(Date.now()/600000)})}),env,{waitUntil(){}});assert.equal(forbidden.status,403);
    await page.evaluate(A=>window.__switchAccount(A),A);await page.waitForFunction(()=>document.querySelector('#familySetupForm:not([hidden]) #familyPublicEmail')?.value==='pro@example.test');await page.evaluate(()=>{window.__holdEmailChallenge=false;});emailUncertainOnce=true;
    await page.getByRole('button',{name:'Envoyer l’email de test',exact:true}).click();await page.getByText('La réponse du service d’envoi n’est pas confirmée.',{exact:false}).waitFor();assert.equal(await page.locator('#familyEmailTestButton').isEnabled(),true);
   }
   await page.getByRole('button',{name:'Envoyer l’email de test',exact:true}).click();await page.getByText('Email de test accepté pour envoi vers pro-a@example.test.',{exact:false}).waitFor();assert.equal(await page.locator('#familyEmailTestButton').isDisabled(),true);assert.equal(await page.locator('#familySetupEnabled').isDisabled(),true);assert.equal(bookingCount,reports.length);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/email-test-'+viewport.width+'.png',fullPage:true});
   env.NAITEA_BETA_SETUP_ONLY='false';await page.reload();await page.locator('#familySetupForm').waitFor({state:'visible'});await page.locator('#familySetupEnabled').check();await page.locator('#familySetupContract').check();await page.getByRole('button',{name:'Enregistrer',exact:true}).click();await page.getByText('Tes réservations sont ouvertes.',{exact:false}).waitFor();
   await page.reload();await page.locator('#familySetupForm').waitFor({state:'visible'});assert.equal(await page.locator('#familySetupEnabled').isChecked(),true);assert.equal(await page.locator('#familyPublicEmail').inputValue(),'pro@example.test');assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/reglages-'+viewport.width+'.png',fullPage:true});
   if(viewport.width===1440){await page.evaluate(B=>window.__switchAccount(B),B);await page.waitForFunction(()=>document.querySelector('#familySetupForm:not([hidden]) #familyPublicEmail')?.value==='');assert.equal(await page.locator('#familySetupEnabled').isChecked(),false);await page.evaluate(A=>window.__switchAccount(A),A);await page.waitForFunction(()=>document.querySelector('#familySetupForm:not([hidden]) #familyPublicEmail')?.value==='pro@example.test');}
   const appointmentLink=origin+'/rendez-vous/cabinet-a';
   assert.equal(await page.locator('#familyAppointmentURL').inputValue(),appointmentLink);
   await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copiedAppointmentLink=text;}}}));
   await page.getByRole('button',{name:'Copier le lien',exact:true}).click();
   await page.getByText('Lien copié.',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.__copiedAppointmentLink),appointmentLink);
   const appointmentRedirect=await worker.fetch(new Request(appointmentLink),env,{waitUntil(){}});
   assert.equal(appointmentRedirect.status,308);
   assert.equal(appointmentRedirect.headers.get('Location'),'/rendez-vous/cabinet-a-doula-lille');
   const directory=origin+appointmentRedirect.headers.get('Location');
   const appointmentChoice=page.getByRole('link',{name:'Soutien parental Voir les créneaux',exact:true});
   const workshopChoice=page.getByRole('link',{name:'Atelier parentalité Réserver une place',exact:true});
   await page.goto(directory);
   await page.getByRole('heading',{name:'Prendre rendez-vous',exact:true}).waitFor();
   assert.equal(await workshopChoice.count(),1);
   assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
   await page.screenshot({path:OUT+'/lien-rendez-vous-'+viewport.width+'.png',fullPage:true});
   if(viewport.width===1440){
    const savedSettings=settings.get(A);
    const choice=page.getByLabel('Offres à afficher');
    for(const mode of ['appointments','workshops','both']){
     await page.goto(origin+'/parametres-reservations');
     await choice.waitFor();
     await choice.selectOption(mode);
     await page.getByLabel('Ton nom ou la dénomination de ton entreprise').fill('Modification en cours');
     await page.getByRole('button',{name:'Enregistrer l’affichage',exact:true}).click();
     await page.getByText('Affichage enregistré.',{exact:true}).waitFor();
     assert.equal(await page.locator('#familyPublicName').inputValue(),'Modification en cours');
     assert.equal(settings.get(A),savedSettings);
     await page.reload();
     await choice.waitFor();
     assert.equal(await choice.inputValue(),mode);
     await page.goto(directory);
     assert.equal(await appointmentChoice.count(),mode==='workshops'?0:1);
     assert.equal(await workshopChoice.count(),mode==='appointments'?0:1);
    }
   }
   await workshopChoice.click();
   await page.getByRole('heading',{name:'Réserver votre atelier',exact:true}).waitFor();
   assert.equal(new URL(page.url()).pathname,'/atelier/atelier-parentalite/reserver');
   await page.goto(directory);
   await appointmentChoice.click();
   await page.locator('#naitea-reservation').waitFor();
   assert.equal(new URL(page.url()).hash,'#naitea-reservation');
   const availableDate=page.locator('a.naitea-cal-day').first();
   if(!await availableDate.count())await page.getByRole('link',{name:'Mois suivant',exact:true}).click();
   await availableDate.waitFor();
   await openProfile(page);await page.getByRole('link',{name:'Prendre rendez-vous',exact:true}).waitFor();await page.getByRole('link',{name:'Réserver ma place',exact:true}).waitFor();assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/fiche-'+viewport.width+'.png',fullPage:true});
   await page.getByRole('link',{name:'Réserver ma place',exact:true}).click();await page.getByRole('heading',{name:'Réserver votre atelier',exact:true}).waitFor();
   await page.locator('[name=first_name]').fill('Parent');await page.locator('[name=last_name]').fill('Exemple');await page.locator('[name=parent_email]').fill('parent@example.test');await page.locator('[name=phone]').fill('06 12 34 56 78');const privacyLink=page.locator('.naitea-booking-consent').getByRole('link',{name:'politique de confidentialité',exact:true});const popupPromise=page.waitForEvent('popup');await privacyLink.click();const privacyPage=await popupPromise;await privacyPage.waitForLoadState();assert.match(await privacyPage.locator('h1').innerText(),/données de réservation/);assert.equal(await page.locator('[name=privacy_ack]').isChecked(),false);await privacyPage.close();await page.locator('[name=privacy_ack]').check();await page.locator('[name=policy_ack]').check();await page.locator('[name=ack]').check();assert.equal(await page.locator('[name=newsletter]').count(),0);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/reservation-atelier-'+viewport.width+'.png',fullPage:true});
   await page.getByRole('button',{name:'Confirmer mon inscription',exact:true}).click();await page.getByRole('heading',{name:'Votre inscription est confirmée !',exact:true}).waitFor();await page.screenshot({path:OUT+'/confirmation-'+viewport.width+'.png',fullPage:true});
   await page.goto(origin+'/accompagnement-parentalite-lille?date='+day+'&time='+encodeURIComponent(start)+'&slot='+encodeURIComponent(RULE+'|home|'+start));await page.getByLabel('Adresse complète *',{exact:true}).waitFor();assert.equal(await page.locator('#visit_city').getAttribute('required'),'');assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:OUT+'/rendez-vous-domicile-'+viewport.width+'.png',fullPage:true});
   await page.goto(origin+policy.notice_path);await page.getByRole('heading',{name:'Vos données de réservation'}).waitFor();assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
   await page.goto(origin+'/parametres-reservations');await page.locator('#familySetupForm').waitFor({state:'visible'});await page.locator('#familySetupEnabled').uncheck();await page.getByRole('button',{name:'Enregistrer',exact:true}).click();await page.getByText('Tes nouvelles réservations restent fermées.',{exact:false}).waitFor();await openProfile(page);assert.equal(await page.getByRole('link',{name:'Réserver ma place',exact:true}).count(),0);
   reports.push({viewport,preparationSettingsSavedWithBookingsClosed:true,connectionsVerifiedInSandboxWithBookingsClosed:true,founderSelfEmailAcceptedBySyntheticProvider:true,settingsPersist:true,ownAccountIsolation:true,publicCallsToAction:true,workshopConfirmed:true,homeAddressRequired:true,privacyNotice:true,pauseHidesCallsToAction:true,noHorizontalOverflow:true});await context.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(bookingCount,3);const probes=f.calls.filter(c=>c.u.hostname==='api.brevo.com'),sandboxProbes=probes.filter(c=>c.args.headers['X-Sib-Sandbox']==='drop'),selfTests=probes.filter(c=>!c.args.headers['X-Sib-Sandbox']);assert.equal(sandboxProbes.length,3);assert.equal(selfTests.length,4);assert(selfTests.every(c=>c.args.to.length===1&&c.args.to[0].email==='pro-a@example.test'));assert.equal(selfTests[0].args.headers.idempotencyKey,selfTests[1].args.headers.idempotencyKey,'an explicit retry keeps the original key');fs.writeFileSync(OUT+'/browser.json',JSON.stringify({status:'passed',reports,source:'built local Worker with synthetic providers',staleAccountChallengeBlocked:true,nonFounderSelfEmailBlocked:true,uncertainRetryKeptIdempotencyKey:true,realEmails:0,realBookings:0,realPayments:0},null,2));console.log(JSON.stringify({status:'passed',reports}));
 }catch(e){for(const c of browser.contexts())for(const p of c.pages()){console.error(p.url(),(await p.locator('body').innerText()).slice(-1600));await p.screenshot({path:OUT+'/failure.png',fullPage:true}).catch(()=>{});}throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
