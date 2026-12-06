// Real built pages and WhatsApp HTTP handler; all accounts/providers are fixtures.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {sdk:baseSDK,service}=require('./browser-workspace-ux.cjs');
(async()=>{
 const {createWhatsAppHandler}=await import('../server/whatsapp.mjs'),{env,A,B,ID}=await import('./helpers/family-booking-fixture.mjs');
 const BASE='http://127.0.0.1:4194',OUT='/workspace/artifacts/naitea-whatsapp-2026-12-06',PUBLIC=path.resolve('dist/public'),video='https://call.whatsapp.com/video/NaiteaSyntheticFixtureOnly';fs.mkdirSync(OUT,{recursive:true});
 const sdk=baseSDK.replace("user:{id:f.owner}","user:{id:f.owner,email:f.owner===f.a?'camille@example.test':'lea@example.test'}").replace("rpc:async(name,args)=>{f.rpcs.push({name,args});", "rpc:async(name,args)=>{f.rpcs.push({name,args});if(name==='naitea_family_appointment_details')return {data:f.owner===f.a?{meeting_url:f.meetingUrl||null,meeting_provider:'whatsapp',meeting_state:f.meetingUrl?'ready':'pending'}:null,error:null};");
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),errors=[],outside=[],reports=[];
 try{for(const width of [1440,390,320]){
  let meetingURL=null;const pools=new Map([[A,[]],[B,[]]]),mutations=[];
  const handler=createWhatsAppHandler({fetchImpl:async(url,options)=>{
   const who=options.headers.Authorization==='Bearer a.a.a'?A:B;
   if(url.endsWith('/auth/v1/user'))return Response.json({id:who});
   assert(url.endsWith('/rpc/naitea_whatsapp'));const {p_action:action,p_data:data}=JSON.parse(options.body),stock=pools.get(who);if(action!=='state')mutations.push({who,action,data});
   if(action==='add_links')for(const u of data.urls)stock.push({id:randomUUID(),suffix:u.slice(-6),valid_until:new Date(Date.now()+28*86400000).toISOString()});
   if(action==='remove_link')stock.splice(stock.findIndex(v=>v.id===data.id),1);
   if(action==='set_link')meetingURL=data.url;
   return Response.json({ownerId:who,available:stock,waiting:who===A&&!meetingURL?1:0,code:'SAVED'});
  }});
  const context=await browser.newContext({viewport:{width,height:900},locale:'fr-FR',timezoneId:'Europe/Paris'});
  await context.addInitScript(({A,B,ID,service})=>{const day=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());window.__ux={owner:A,a:A,b:B,service:{...service,professional_id:A,payment_mode:'onsite'},appointments:[{id:ID,kind:'appointment',title:'Visio WhatsApp fictive',starts_at:day+'T13:00:00Z',ends_at:day+'T14:00:00Z',status:'confirmed',family_name:'Parent fictif',modality:'video',location_details:'WhatsApp',price_cents:0,payment_status:'not_applicable',booking_source:'online'}],workshops:[],family:{},rules:[],absences:[],rpcs:[],queries:[],writes:[],drafts:[]};},{A,B,ID,service});
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});if(u.origin!==BASE){outside.push(u.origin);return route.abort();}
   if(u.pathname==='/api/public-config')return route.fulfill({json:{url:'https://fixtureproject.supabase.co',publishableKey:'sb_publishable_'+'a'.repeat(30)}});
   if(u.pathname==='/api/deployment')return route.fulfill({json:{accountProfile:true,workshopPersistence:true,workshopPublication:true,realBookings:true,familyBeta:true,servicePersistence:true}});
   if(u.pathname==='/api/google-calendar')return route.fulfill({json:{ownerId:(await req.frame().evaluate(()=>__ux.owner)),connected:false,configured:false}});
   if(u.pathname==='/api/workshops')return route.fulfill({json:{workshops:[],truncated:false}});
   if(u.pathname==='/api/payment-notifications')return route.fulfill({json:{ownerId:A,mode:'test',notifications:[],hasMore:false}});
   if(u.pathname==='/api/whatsapp'){
    const r=await handler(new Request(u,{method:req.method(),headers:req.headers(),...(req.postDataBuffer()?{body:req.postDataBuffer()}:{})}),env);if(r.ok)await req.frame().evaluate(url=>__ux.meetingUrl=url,meetingURL);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
   }
   if(u.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{code:'FIXTURE_DISABLED'}});
   const mapped={'/pro':'/pro.html','/parametres-agenda':'/parametres-agenda.html'}[u.pathname]||u.pathname,target=path.resolve(PUBLIC,'.'+mapped);
   if(!target.startsWith(PUBLIC+'/')||!fs.existsSync(target)||!fs.statSync(target).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'})[path.extname(target)]||'application/octet-stream',body:fs.readFileSync(target)});
  });
  const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(BASE+'/parametres-agenda');await page.locator('#whatsappWorkspace').getByText(/0 lien\(s\) prêt\(s\)/).waitFor();await page.getByLabel('Liens d’appel vidéo WhatsApp').fill(video);await page.locator('#whatsappWorkspace input[type=checkbox]').check();await page.getByRole('button',{name:'Ajouter mes liens',exact:true}).click();await page.locator('#whatsappWorkspace').getByText(/1 lien\(s\) prêt\(s\)/).waitFor();assert.equal(mutations.filter(m=>m.action==='add_links').length,1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:OUT+'/whatsapp-settings-'+width+'.png',fullPage:true});await page.evaluate(B=>__switchUser(B),B);await page.locator('#whatsappWorkspace').getByText(/0 lien\(s\) prêt\(s\)/).waitFor();assert.equal(await page.locator('.whatsapp-links li').count(),0);
  await page.goto(BASE+'/pro');await page.waitForFunction(()=>typeof __switchUser==='function');await page.evaluate(()=>document.querySelector('.sidebar [data-nav="offers"]')?.click());const card=page.locator('.naitea-offer-card').first();await card.getByRole('button',{name:'Modifier',exact:true}).click();await page.locator('[name=videoPlatform]').selectOption('WhatsApp');assert.equal(await page.locator('[name=videoPlatform]').inputValue(),'WhatsApp');
  await page.evaluate(()=>document.querySelector('.sidebar [data-nav="rendezvous"]')?.click());await page.locator('.naitea-agenda-event.appointment').first().click();const detail=page.locator('.naitea-agenda-detail');await detail.locator('.naitea-whatsapp-editor').waitFor();
  await detail.getByLabel('Nouveau lien d’appel vidéo WhatsApp').fill('https://wa.me/33600000000');await detail.getByRole('button',{name:'Enregistrer et transmettre le lien'}).click();await detail.getByText('Colle un lien d’appel vidéo WhatsApp : https://call.whatsapp.com/video/…',{exact:true}).waitFor();assert.equal(mutations.filter(m=>m.action==='set_link').length,0);
  await detail.getByLabel('Nouveau lien d’appel vidéo WhatsApp').fill(video);await detail.getByRole('button',{name:'Enregistrer et transmettre le lien'}).click();const join=detail.getByRole('link',{name:'Rejoindre WhatsApp',exact:true});await join.waitFor();assert.equal(await join.getAttribute('href'),video);assert.equal(await join.getAttribute('rel'),'noopener noreferrer');assert.equal(await detail.locator('.naitea-whatsapp-editor').isVisible(),false);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.screenshot({path:OUT+'/whatsapp-appointment-'+width+'.png',fullPage:true});
  await page.evaluate(B=>__switchUser(B),B);await join.waitFor({state:'hidden'});assert.equal(await page.getByRole('link',{name:'Rejoindre WhatsApp',exact:true}).count(),0);reports.push({width,stock:true,providerChoice:true,chatUrlRejected:true,joinButton:true,accountIsolation:true,noOverflow:true});await context.close();
 }assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);const result={status:'passed',reports,realCalls:0,realEmails:0};fs.writeFileSync(OUT+'/browser.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
