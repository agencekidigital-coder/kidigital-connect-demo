// Actual /pro bundle, synthetic Auth and profile API; zero real provider writes.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {sdk,service,workshops,A,B}=require('./browser-workspace-ux.cjs');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4194',OUT='/workspace/artifacts/naitea-enhancements-2026-12-04';
if(!['127.0.0.1','localhost'].includes(new URL(BASE).hostname))throw Error('Local fixtures only');
const initial={business_name:'Camille Accompagnement',public_details_enabled:true,public_email:'pro@example.test',public_phone:'+33612345678',public_website:null,public_google_url:null,google_reviews_visible:false,google_rating:null,google_review_count:null,profile_details:{job:'Doula',city:'Lille',approach:'Un accompagnement adapté à votre famille.'},profile_revision:randomUUID(),public_profile_path:'/professionnelle/camille-accompagnement-doula-lille',workshop_catalog_slug:'cabinet-a'};
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),report=[],errors=[],blocked=[];
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:320,height:820}]){
  let saved=structuredClone(initial),offline=false,hold=false,release,held;const writes=[],context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});
  await context.addInitScript(f=>{window.__ux=f;},{owner:A,a:A,service,workshops:[],appointments:[],family:{},rules:[],absences:[],rpcs:[],queries:[],writes:[]});
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),owner=req.headers().authorization==='Bearer b.b.b'?B:A;
   if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(u.origin!==BASE){blocked.push(u.origin);return route.abort();}
   if(u.pathname==='/api/deployment')return route.fulfill({json:{mode:'preview',businessData:'account-business-data',accountProfile:true,workshopPersistence:true,workshopPublication:true,servicePersistence:true,publicProfilePersistence:true,familyProfile:true,familyBeta:true,realBookings:true}});
   if(u.pathname==='/api/public-config')return route.fulfill({json:{url:'https://fixture.supabase.co',publishableKey:'sb_publishable_abcdefghijklmnopqrstuvwxyz'}});
   if(u.pathname==='/api/access')return route.fulfill({json:{ownerId:owner,status:'active'}});
   if(u.pathname==='/api/workshops')return route.fulfill({json:{workshops:[],truncated:false}});
   if(u.pathname==='/api/professional-profile'){
    if(owner!==A)return route.fulfill({json:{ownerId:B,profile:{...initial,business_name:'Autre professionnelle',profile_details:{}}}});
    if(req.method()==='PATCH'){
     const body=req.postDataJSON();if(hold){hold=false;held=new Promise(resolve=>release=resolve);await held;}
     if(offline)return route.fulfill({status:503,json:{code:'PROFILE_UNAVAILABLE'}});
     if(body.revision!==saved.profile_revision)return route.fulfill({status:409,json:{code:'PROFILE_CONFLICT'}});
     saved={...saved,...body.profile,profile_revision:randomUUID()};writes.push(body);
    }
    return route.fulfill({json:{ownerId:A,profile:saved}});
   }
   if(u.pathname==='/api/family-preview')return route.fulfill({json:{profile:owner===A?saved:{...initial,business_name:'Autre professionnelle'},services:[{...service,status:'active'}],workshops:[],has_portrait:false}});
   if(u.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{code:'FIXTURE_DISABLED'}});
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  async function nav(p,id){await p.evaluate(id=>document.querySelector('.sidebar [data-nav="'+id+'"]')?.click(),id);}
  const form=p=>p.locator('#naiteaInlineProfileForm');
  await page.goto(BASE+'/pro');await page.waitForFunction(()=>typeof __switchUser==='function');await nav(page,'personnaliser');await form(page).locator('[name=detail_approach]').waitFor();await page.waitForFunction(()=>!document.querySelector('#naiteaInlineProfileForm [name=business_name]')?.disabled);
  assert.equal(await page.getByRole('button',{name:'Mes coordonnées et ma photo',exact:true}).count(),0);assert.equal(await page.locator('.naitea-profile-live iframe').isVisible(),true);
  await form(page).locator('[name=detail_approach]').fill('Mon texte sauvegardé automatiquement');await page.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();assert.equal(saved.profile_details.approach,'Mon texte sauvegardé automatiquement');assert(writes.length>0);
  await page.frameLocator('.naitea-profile-live iframe').getByText('Mon texte sauvegardé automatiquement',{exact:true}).waitFor();
  await page.waitForFunction(()=>{const frame=document.querySelector('.naitea-profile-live iframe');return frame?.contentDocument?.documentElement.scrollHeight<=frame.clientHeight+2;});
  assert.equal(await page.locator('.naitea-profile-live iframe').evaluate(e=>getComputedStyle(e).maxHeight),'none');
  await nav(page,'dashboard');await nav(page,'personnaliser');assert.equal(await form(page).locator('[name=detail_approach]').inputValue(),'Mon texte sauvegardé automatiquement');
  // An offline draft survives refresh and is saved when the API recovers.
  offline=true;await form(page).locator('[name=detail_approach]').fill('Texte récupéré après coupure réseau');await page.getByText(/Enregistrement non confirmé/).waitFor();await page.reload();await nav(page,'personnaliser');await page.waitForFunction(()=>document.querySelector('[name=detail_approach]')?.value==='Texte récupéré après coupure réseau');offline=false;await page.evaluate(()=>dispatchEvent(new Event('online')));await page.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();assert.equal(saved.profile_details.approach,'Texte récupéré après coupure réseau');
  // A stale tab merges independent edits; same-field changes require a choice.
  const other=await context.newPage();other.on('pageerror',e=>errors.push(e.message));await other.goto(BASE+'/pro');await other.waitForFunction(()=>typeof __switchUser==='function');await nav(other,'personnaliser');await other.waitForFunction(()=>document.querySelector('[name=business_name]')?.disabled===false);
  await form(page).locator('[name=detail_headline]').fill('Présentation depuis le premier onglet');await page.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();
  await form(other).locator('[name=detail_city]').fill('Roubaix');await other.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();assert.equal(saved.profile_details.headline,'Présentation depuis le premier onglet');assert.equal(saved.profile_details.city,'Roubaix');
  await form(page).locator('[name=detail_approach]').fill('Version choisie dans le premier onglet');await page.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();await form(other).locator('[name=detail_approach]').fill('Version concurrente dans le second onglet');await other.getByText('Une autre page a modifié les mêmes champs',{exact:true}).waitFor();assert.equal(saved.profile_details.approach,'Version choisie dans le premier onglet');await other.getByRole('button',{name:'Garder ma saisie',exact:true}).click();await other.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();assert.equal(saved.profile_details.approach,'Version concurrente dans le second onglet');
  await other.close();await page.reload();await nav(page,'personnaliser');await page.waitForFunction(()=>document.querySelector('[name=business_name]')?.disabled===false);await page.getByText('Toutes les modifications sont enregistrées.',{exact:true}).waitFor();await page.screenshot({path:path.join(OUT,'fiche-professionnelle-'+viewport.width+'.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  // A late save response must never repaint another professional's session.
  hold=true;await form(page).locator('[name=business_name]').fill('Réponse tardive de Camille');await page.waitForTimeout(800);assert.equal(typeof release,'function');await page.evaluate(owner=>__switchUser(owner),B);release();await page.waitForTimeout(500);assert.doesNotMatch(await page.locator('#app').innerText(),/Mon texte sauvegardé|Version concurrente|Réponse tardive de Camille/);
  report.push({viewport,checks:['inline-fields-and-photo','live-preview','autosave','navigate-without-data-loss','offline-draft-restoration','two-tabs-independent-merge','two-tabs-explicit-conflict-resolution','account-isolation-with-late-response','responsive']});await context.close();
 }assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);fs.writeFileSync(path.join(OUT,'profile-browser.json'),JSON.stringify({status:'passed',report,errors,blocked},null,2));console.log(JSON.stringify({status:'passed',report}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
