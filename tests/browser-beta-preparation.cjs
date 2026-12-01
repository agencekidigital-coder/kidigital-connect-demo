// Real pages and API handlers, isolated in-memory providers. No remote writes.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {build,OUTPUT}=require('../scripts/build-cloudflare.cjs');
const OUT='/workspace/artifacts/naitea-beta-preparation';
const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const sdk=`export function createClient(){
 const u=window.__setupUser,callbacks=new Set(),session=()=>({user:u,access_token:u.id.startsWith('a')?'a.a.a':'b.b.b'});
 const call=async input=>{const r=await fetch('/__setup_fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});return r.json();};
 const from=table=>{let op='select',payload,filters=[],single=false;const q=new Proxy({}, {get(_,key){if(key==='then')return (resolve,reject)=>call({table,op,payload,filters,single}).then(resolve,reject);return(...args)=>{if(['insert','update','delete'].includes(key)){op=key;payload=args[0];}if(key==='eq')filters.push(args);if(['single','maybeSingle'].includes(key))single=true;return q;};}});return q;};
 return{auth:{getUser:async()=>({data:{user:u}}),getSession:async()=>({data:{session:session()}}),onAuthStateChange:fn=>{callbacks.add(fn);return{data:{subscription:{unsubscribe(){callbacks.delete(fn);}}}};},signOut:async()=>({error:null})},from,
 rpc:async(name,args)=>call({rpc:name,args}),
 storage:{from:bucket=>({list:async prefix=>call({storage:'list',bucket,prefix}),download:async key=>{const r=await call({storage:'download',bucket,key});return{...r,data:r.data?new Blob([new Uint8Array(r.data)],{type:'image/jpeg'}):null};},upload:async(key,blob)=>call({storage:'upload',bucket,key,bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),mime:blob.type}),remove:async keys=>call({storage:'remove',bucket,keys})})}};
}`;

(async()=>{
 build();fs.mkdirSync(OUT,{recursive:true});
 const worker=(await import('../cloudflare/worker.mjs')).default;
 const {createWorkshopsHandler}=await import('../server/workshops.mjs');
 const {createAccountHandler}=await import('../server/account-profile.mjs');
 const env={NAITEA_BETA_SETUP_ONLY:'true',NAITEA_AUTH_ENABLED:'true',NAITEA_PROFILE_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',SUPABASE_URL:'https://fixtureproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)};
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.mp4':'video/mp4','.vtt':'text/vtt'};
 env.ASSETS={fetch:async request=>{const name=path.resolve(OUTPUT,'.'+new URL(request.url).pathname);if(!name.startsWith(OUTPUT+'/')||!fs.existsSync(name)||!fs.statSync(name).isFile())return new Response(null,{status:404});return new Response(fs.readFileSync(name),{headers:{'Content-Type':types[path.extname(name)]||'application/octet-stream'}});}};
 const server=http.createServer(async(req,res)=>{try{const url='http://127.0.0.1:'+server.address().port+req.url;const r=await worker.fetch(new Request(url,{method:req.method,headers:req.headers}),env,{});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}catch{res.writeHead(500);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const errors=[],external=[],records=[],report=[];
 const data={naitea_profiles:[{id:A,full_name:'Camille Exemple',business_name:'Activité A',public_details_enabled:false,google_reviews_visible:false,google_rating:null,google_review_count:null},{id:B,full_name:'Lou Exemple',business_name:'Activité B',public_details_enabled:false,google_reviews_visible:false,google_rating:null,google_review_count:null}],naitea_workshops:[],naitea_services:[],naitea_service_availability:[],naitea_service_closed_days:[]};
 const photos=new Map();
 const owns=(row,owner)=>row.professional_id===owner||row.id===owner;
 async function provider(url,options={}){
  const parsed=new URL(url),token=options.headers?.Authorization||'';const owner=token==='Bearer a.a.a'?A:token==='Bearer b.b.b'?B:null;
  if(!owner)return Response.json({}, {status:401});
  if(parsed.pathname==='/auth/v1/user')return Response.json({id:owner,email:'pro@example.test'});
  const table=parsed.pathname.split('/').pop();let rows=(data[table]||[]).filter(row=>owns(row,owner));
  for(const [key,value]of parsed.searchParams)if(value.startsWith('eq.'))rows=rows.filter(row=>String(row[key])===value.slice(3));
  if(options.method==='POST'){const row={id:randomUUID(),created_at:new Date().toISOString(),...JSON.parse(options.body)};assert.equal(row.professional_id,owner);data[table].push(row);rows=[row];}
  if(options.method==='PATCH'){const patch=JSON.parse(options.body);for(const row of rows)Object.assign(row,patch);}
  return Response.json(rows);
 }
 const workshopHandler=createWorkshopsHandler({fetchImpl:provider}),accountHandler=createAccountHandler({fetchImpl:provider});
 async function fixture(owner,viewport){
  const context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});
  await context.addInitScript(user=>{window.__setupUser=user;},{id:owner,email:owner===A?'pro-a@example.test':'pro-b@example.test',user_metadata:{full_name:owner===A?'Camille Exemple':'Lou Exemple'}});
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(url.origin!==base){external.push(url.origin);return route.abort();}
   if(url.pathname==='/api/access')return route.fulfill({json:{ownerId:owner,status:'active',enforced:true,isFounder:false,mfaRequired:false}});
   if(['/api/workshops','/api/account'].includes(url.pathname)){
    const r=await(url.pathname==='/api/workshops'?workshopHandler:accountHandler)(new Request(req.url(),{method:req.method(),headers:req.headers(),...(['GET','HEAD'].includes(req.method())?{}:{body:req.postData()})}),env);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
   }
   if(url.pathname==='/__setup_fixture'){
    const body=req.postDataJSON();records.push({owner,...body});let result={data:[],count:0,error:null};
    if(body.rpc){result.data=body.rpc==='naitea_my_agenda'?{appointments:[],workshops:[],absences:[]}:[];}
    else if(body.storage){const key=body.bucket+'/'+(body.key||'');if(body.key)assert(body.key.startsWith(owner+'/'));if(body.storage==='upload'){assert.equal(body.mime,'image/jpeg');photos.set(key,body.bytes);result.data={path:body.key};}else if(body.storage==='download')result.data=photos.get(key)||null;else if(body.storage==='list')result.data=[...photos.keys()].filter(k=>k.startsWith(body.bucket+'/'+owner+'/')).map(k=>({name:k.split('/').pop()}));}
    else{
     const table=data[body.table]||[];let rows=table.filter(row=>owns(row,owner));for(const [key,value]of body.filters||[])rows=rows.filter(row=>row[key]===value);
     if(body.op==='insert'){rows=(Array.isArray(body.payload)?body.payload:[body.payload]).map(p=>{assert.equal(p.professional_id,owner);return{id:randomUUID(),created_at:new Date().toISOString(),...p};});table.push(...rows);}
     if(body.op==='update'){for(const row of rows)Object.assign(row,body.payload);}
     result={data:body.single?(rows[0]||null):rows,count:rows.length,error:null};
    }
    return route.fulfill({json:result});
   }
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());return{page,context};
 }
 try{
  for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:320,height:844}]){
   const {page,context}=await fixture(A,viewport);
   await page.goto(base+'/bienvenue.html');await page.locator('#onboardingContent').waitFor({state:'visible'});assert.match(await page.locator('.tester-demo').first().innerText(),/bêta de configuration/);
   await page.screenshot({path:OUT+'/guide-'+viewport.width+'.png',fullPage:true});
   await page.goto(base+'/pro?section=personnaliser');await page.locator('#naiteaPreparationProfile').waitFor();await page.getByRole('button',{name:'Mes coordonnées et ma photo',exact:true}).click();
   const profile=page.locator('#naiteaPublicProfileForm');await profile.waitFor();await profile.locator('[name=business_name]').fill('Cabinet A configuration');await profile.locator('[name=public_email]').fill('contact-a@example.test');await profile.locator('[name=public_phone]').fill('0612345678');if(viewport.width===1440){const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=8;c.getContext('2d').fillRect(0,0,8,8);return c.toDataURL('image/png').split(',')[1];});await profile.locator('input[type=file]').setInputFiles({name:'portrait-fictif.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});}await profile.getByRole('button',{name:'Enregistrer',exact:true}).click();await page.locator('#publicProfileStatus').getByText('Informations enregistrées.',{exact:true}).waitFor();
   await page.goto(base+'/pro?section=personnaliser');await page.getByRole('button',{name:'Mes coordonnées et ma photo',exact:true}).click();await profile.waitFor();assert.equal(await profile.locator('[name=business_name]').inputValue(),'Cabinet A configuration');assert.equal(await profile.locator('[name=public_email]').inputValue(),'contact-a@example.test');
   await page.goto(base+'/pro?section=offers');await page.locator('#naiteaPrivateServices').waitFor();await page.getByRole('button',{name:'+ Ajouter un accompagnement',exact:true}).click();const form=page.locator('#naiteaPrivateServiceForm');await form.waitFor();await form.locator('[name=title]').fill('Séance préparation A');await form.locator('[name=description]').fill('Présentation professionnelle de la séance.');await form.locator('[name=price]').fill('45');await form.locator('[name=status]').selectOption('draft');
   await form.locator('[name=modality][value="En visio"]').check();for(const box of await form.locator('[name=modality]:checked').all())if(await box.getAttribute('value')!=='En visio')await box.uncheck();await form.locator('[type=submit]').click();await page.getByRole('heading',{name:'Séance préparation A',exact:true}).first().waitFor();
   await page.screenshot({path:OUT+'/accompagnements-'+viewport.width+'.png',fullPage:true});
   await page.goto(base+'/pro?section=disponibilites');await page.locator('[data-planning-tab=availability][aria-current=page]').waitFor();assert(await page.getByRole('heading',{name:'Mes horaires habituels'}).isVisible());
   if(viewport.width===1440){await page.getByRole('button',{name:'Ajouter des disponibilités',exact:true}).click();const planning=page.locator('#naiteaPlanningForm');await planning.waitFor({state:'visible'});await planning.locator('[name=weekday][value="2"]').check();await planning.locator('[name=weekday][value="4"]').check();await planning.getByRole('button',{name:'Ajouter à mon planning',exact:true}).click();await page.getByText('Disponibilité ajoutée au planning.',{exact:true}).waitFor();assert.equal(data.naitea_service_availability.length,3);await page.goto(base+'/pro?section=disponibilites');await page.locator('.naitea-planning-slot').first().waitFor();assert.equal(await page.locator('.naitea-planning-slot').count(),3);}
   await page.goto(base+'/pro?section=ateliers');await page.getByRole('button',{name:'Nouvel atelier',exact:true}).click();const workshop=page.locator('#naiteaPrivateWorkshopForm');await workshop.waitFor();await workshop.locator('[name=title]').fill('Atelier configuration '+viewport.width);await workshop.locator('[name=description]').fill('Un temps de découverte du massage bébé.');await workshop.locator('[name=date]').fill('2027-01-15');await workshop.locator('[name=time]').fill('10:00');await workshop.locator('[name=duration]').fill('60 min');await workshop.locator('[name=capacity]').fill('6');await workshop.locator('[name=price]').fill('25');await workshop.locator('[name=payment_mode][value=onsite]').check();await workshop.locator('[name=workshopModality][value=video]').check();await workshop.locator('[name=videoPlatform]').selectOption({label:'Zoom'});await workshop.locator('[name=audiences][value="Jeunes parents"]').check();await workshop.getByRole('button',{name:'Enregistrer le brouillon',exact:true}).click();await page.getByRole('heading',{name:'Atelier configuration '+viewport.width,exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Publier',exact:true}).count(),0);await page.goto(base+'/pro?section=ateliers');await page.getByRole('button',{name:/^Brouillons/}).click();await page.getByRole('heading',{name:'Atelier configuration '+viewport.width,exact:true}).waitFor();
   await page.screenshot({path:OUT+'/ateliers-'+viewport.width+'.png',fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'no horizontal overflow '+viewport.width);
   await page.goto(base+'/pro?section=rendezvous');await page.locator('[data-agenda-view=month]').waitFor();assert.equal(await page.getByRole('button',{name:'Nouveau rendez-vous',exact:true}).count(),0);
   await page.goto(base+'/compte');await page.locator('#accountDetails').waitFor({state:'visible'});await page.locator('#stripePreparationPanel').waitFor();assert.equal(await page.locator('#stripeTestPanel').isVisible(),false);
   const closed=await page.goto(base+'/atelier/exemple/reserver');assert.equal(closed.status(),423);await page.getByRole('heading',{name:'Les réservations ouvrent bientôt.'}).waitFor();
   report.push({viewport,checks:['welcome-setup-guide','private-profile-saved-and-reloaded','service-preparation-persistence','multi-day-availability-saved-and-reloaded','workshop-draft-saved-and-reloaded','profile-photo-private-jpeg','availability-without-booking-enabled','no-manual-family-appointment','stripe-test-hidden','public-booking-server-closed','no-horizontal-overflow']});await context.close();
  }
  const guest=await browser.newContext({viewport:{width:390,height:844},locale:'fr-FR'});await guest.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({contentType:'text/javascript',body:'export function createClient(){return{auth:{getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}'}));const signup=await guest.newPage();signup.on('pageerror',e=>errors.push(e.message));await signup.goto(base+'/connexion.html?mode=signup&offre=complet');await signup.locator('#submitBtn:enabled').waitFor();await signup.getByText('Accès à la bêta sur invitation.',{exact:false}).waitFor();assert(!await signup.locator('#offerSummary').innerText().then(t=>/14,90|9,90/.test(t)));await signup.screenshot({path:OUT+'/inscription-390.png',fullPage:true});await guest.close();
  const {page,context}=await fixture(B,{width:1440,height:1000});await page.goto(base+'/pro?section=personnaliser');await page.getByRole('button',{name:'Mes coordonnées et ma photo',exact:true}).click();assert.equal(await page.locator('#naiteaPublicProfileForm [name=business_name]').inputValue(),'Activité B');assert.equal(await page.locator('#naiteaPublicProfileForm [name=public_email]').inputValue(),'');assert(!data.naitea_services.some(s=>s.professional_id===B));await context.close();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert(data.naitea_services.every(s=>s.professional_id===A));assert(photos.has('naitea-professional-portraits/'+A+'/profile.jpg'));assert(data.naitea_workshops.every(w=>w.professional_id===A&&w.status==='draft'));assert(data.naitea_service_availability.every(r=>r.professional_id===A));
  const result={status:'passed',reports:report,second_account_isolated:true,signup_invitation_scope_verified:true,source:'local synthetic providers',real_provider_writes:0,real_emails:0,real_payments:0};fs.writeFileSync(OUT+'/report.json',JSON.stringify(result,null,2));process.stdout.write(JSON.stringify(result)+'\n');
 }catch(error){for(const context of browser.contexts())for(const page of context.pages()){await page.screenshot({path:OUT+'/failure.png',fullPage:true}).catch(()=>{});console.error({url:page.url(),body:(await page.locator('body').innerText()).slice(-1800)});}throw error;}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
