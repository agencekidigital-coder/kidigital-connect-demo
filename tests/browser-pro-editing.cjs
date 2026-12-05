// Real /pro bundle, synthetic accounts and inference response. No remote writes.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const {sdk,service,workshops,A,B}=require('./browser-workspace-ux.cjs');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4194',OUT='/workspace/artifacts/naitea-pro-editing-2026-12-05';
if(!['127.0.0.1','localhost'].includes(new URL(BASE).hostname))throw Error('Local fixtures only');
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),errors=[],blocked=[],report=[];
 try{for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:900},locale:'fr-FR',timezoneId:'Europe/Paris'});let accept=true,failAI=false,holdAI=false,release;
  await context.addInitScript(f=>{window.__ux=f;},{owner:A,a:A,service:{...service,payment_mode:'onsite'},workshops,appointments:[],family:{},rules:[],absences:[],rpcs:[],queries:[],writes:[],drafts:[]});
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk.replace("f.writes.push({table,operation,payload,filters});","f.writes.push({table,operation,payload,filters});if(table==='naitea_services'&&operation==='update')Object.assign(f.service,payload);")});
   if(u.origin!==BASE){blocked.push(u.origin);return route.abort();}
   if(u.pathname==='/api/deployment')return route.fulfill({json:{accountProfile:true,workshopPersistence:true,workshopPublication:true,realBookings:true,familyBeta:true,workshopDescriptionAI:true}});
   if(u.pathname==='/api/public-config')return route.fulfill({json:{url:'https://fixtureproject.supabase.co',publishableKey:'sb_publishable_'+'a'.repeat(30)}});
   if(u.pathname==='/api/workshops')return route.fulfill({json:{workshops:await req.frame().evaluate(()=>__ux.owner===__ux.a?__ux.workshops:[]),truncated:false}});
   if(u.pathname==='/api/workshop-description'){
    if(req.method()!=='POST')return route.fulfill({status:405,json:{error:'POST required'}});
    await req.frame().evaluate(p=>__ux.drafts.push(p),req.postDataJSON());if(holdAI)await new Promise(resolve=>release=resolve);
    return route.fulfill(failAI?{status:503,json:{error:'L’aide IA est momentanément indisponible. Ta description est conservée.'}}:{json:{ownerId:A,text:'Une proposition IA à adapter pour les familles.',generatedBy:'ai',requiresReview:true}});
   }
   if(u.pathname==='/api/payment-notifications')return route.fulfill({json:{ownerId:A,mode:'test',notifications:[],hasMore:false}});
   if(u.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{error:'FIXTURE_DISABLED'}});
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>accept?d.accept():d.dismiss());
  const nav=async id=>{if(width>700)await page.locator('.sidebar [data-nav="'+id+'"]').first().click();else await page.evaluate(id=>document.querySelector('.sidebar [data-nav="'+id+'"]')?.click(),id);};
  const noInnerScroll=async selector=>assert.deepEqual(await page.locator(selector).evaluateAll(elements=>elements.filter(e=>e.scrollHeight>e.clientHeight+2&&['auto','scroll'].includes(getComputedStyle(e).overflowY)).map(e=>e.tagName+'.'+e.className)),[]);
  await page.goto(BASE+'/pro');await page.waitForFunction(()=>typeof __switchUser==='function');await nav('offers');
  const cards=page.locator('.naitea-offer-card'),card=cards.first();await card.getByRole('button',{name:'Modifier',exact:true}).waitFor();
  assert.equal(await card.getByRole('button',{name:'Voir les détails',exact:true}).count(),0);assert.equal(await card.getByRole('button',{name:'Dépublier',exact:true}).locator('xpath=ancestor::details').count(),0);
  await page.screenshot({path:OUT+'/accompagnements-'+width+'.png',fullPage:true});
  await card.getByRole('button',{name:'Dépublier',exact:true}).click();await page.locator('.naitea-service-tab[aria-pressed=true]').getByText(/Brouillons/).waitFor();await card.getByRole('button',{name:'Publier',exact:true}).click();await page.locator('.naitea-service-tab[aria-pressed=true]').getByText(/Actifs/).waitFor();
  const statuses=await page.evaluate(()=>__ux.writes.filter(w=>w.table==='naitea_services').map(w=>w.payload.status));assert.deepEqual(statuses,['draft','active']);assert.equal(await page.evaluate(()=>__ux.writes.some(w=>w.table==='naitea_appointments')),false);
  await card.getByRole('button',{name:'Modifier',exact:true}).click();const serviceForm=page.locator('#naiteaPrivateServiceForm');await serviceForm.waitFor();await noInnerScroll('#naiteaPrivateServiceForm');await serviceForm.locator('[name=description]').fill('Une présentation conservée pendant la modification.');
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));assert((await page.evaluate(()=>scrollY))>0);await page.screenshot({path:OUT+'/accompagnement-formulaire-'+width+'.png',fullPage:true});
  accept=false;await nav('rendezvous');assert.equal(await serviceForm.isVisible(),true);accept=true;await nav('rendezvous');
  const google=page.getByRole('link',{name:'Connecter à Google Agenda',exact:true});await google.waitFor();assert.equal(await google.getAttribute('href'),'/parametres-agenda');
  const gap=await page.evaluate(()=>{const a=document.querySelector('.naitea-planning-actions>a').getBoundingClientRect(),b=document.querySelector('.naitea-planning-actions .naitea-agenda-primary').getBoundingClientRect();return Math.max(b.left-a.right,b.top-a.bottom);});assert(gap>=19);
  await page.screenshot({path:OUT+'/agenda-actions-'+width+'.png',fullPage:true});
  await nav('ateliers');await page.locator('[data-workshop-filter=draft]').click();await page.locator('.naitea-workshop-grid').getByRole('button',{name:'Modifier',exact:true}).first().click();
  const form=page.locator('#naiteaPrivateWorkshopForm');await form.waitFor();assert.equal(await page.locator('#app').isVisible(),false);assert.equal(await page.locator('.modalback').count(),0);assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.locator('#modalHost').getAttribute('role'),'main');await noInnerScroll('#modalHost,#modalHost .modal,#modalHost .modalbody,#naiteaPrivateWorkshopForm');
  const description=form.locator('[name=description]'),before=await description.inputValue();await form.getByRole('button',{name:'Aide à la rédaction IA',exact:true}).click();await form.getByRole('button',{name:'Utiliser cette proposition',exact:true}).waitFor();assert.equal(await description.inputValue(),before);
  assert.deepEqual(Object.keys((await page.evaluate(()=>__ux.drafts))[0]).sort(),['audiences','category','consent','title']);assert.deepEqual((await page.evaluate(()=>__ux.drafts))[0].audiences,['Jeunes parents','Bébés']);
  accept=false;await form.getByRole('button',{name:'Utiliser cette proposition',exact:true}).click();assert.equal(await description.inputValue(),before);accept=true;await form.getByRole('button',{name:'Utiliser cette proposition',exact:true}).click();assert.match(await description.inputValue(),/proposition IA/);assert.equal((await page.evaluate(()=>__ux.writes)).length,2);
  failAI=true;await form.getByRole('button',{name:'Aide à la rédaction IA',exact:true}).click();await form.getByText(/momentanément indisponible/).waitFor();assert.match(await description.inputValue(),/proposition IA/);assert.equal(await form.getByRole('button',{name:'Aide à la rédaction IA',exact:true}).isEnabled(),true);
  await noInnerScroll('#modalHost,#modalHost .modal,#modalHost .modalbody,#naiteaPrivateWorkshopForm');await page.screenshot({path:OUT+'/atelier-ia-'+width+'.png',fullPage:true});
  accept=false;await page.getByRole('button',{name:'Fermer',exact:true}).first().click();assert.equal(await form.isVisible(),true);accept=true;await page.getByRole('button',{name:'Fermer',exact:true}).first().click();await form.waitFor({state:'hidden'});assert.equal(await page.locator('#app').isVisible(),true);
  await page.locator('.naitea-workshop-grid').getByRole('button',{name:'Modifier',exact:true}).first().click();failAI=false;holdAI=true;await page.locator('#naiteaPrivateWorkshopForm').getByRole('button',{name:'Aide à la rédaction IA',exact:true}).click();await page.waitForFunction(()=>__ux.drafts.length===3);await page.evaluate(id=>__switchUser(id),B);release();await page.waitForFunction(()=>!document.querySelector('#naiteaPrivateWorkshopForm'));assert.doesNotMatch(await page.locator('body').innerText(),/Une proposition IA/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);report.push({width,checks:['direct-edit-and-publish','publication-preserves-bookings','service-page-scroll','spaced-google-action','inline-workshop-page','unsaved-close-protection','ai-explicit-accept','ai-failure-retains-text','ai-no-automatic-save','late-result-account-isolation']});await context.close();
 }assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);fs.writeFileSync(OUT+'/report.json',JSON.stringify({report,errors,blocked},null,2));console.log(JSON.stringify({status:'passed',report}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
