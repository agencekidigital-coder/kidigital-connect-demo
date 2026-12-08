/* Real built UI, synthetic users and local image bytes. All provider requests are intercepted. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..'),PUBLIC=path.join(ROOT,'dist/public'),OUT=path.join(ROOT,'artifacts/service-gift-editing'),BASE='http://127.0.0.1:4194';
const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const sdk=`export function createClient(){
 const f=window.__edit,callbacks=new Set();f.coverBlobs={};
 const session=()=>f.owner?{user:{id:f.owner},access_token:'a.a.a'}:null;
 window.__switchUser=owner=>{f.owner=owner;for(const fn of callbacks)fn(owner?'SIGNED_IN':'SIGNED_OUT',session());};
 function query(table){let single=false,operation='select',payload,filters=[];const q=new Proxy({},{get(_,key){
  if(key==='then')return(resolve,reject)=>{
   let data=table==='naitea_services'?f.services.filter(s=>s.professional_id===f.owner):[];
   if(operation!=='select'){
    f.writes.push({table,operation,payload,filters});if(f.rejectSave){f.rejectSave=false;return Promise.resolve({error:{code:'42501'}}).then(resolve,reject);}
    if(operation==='insert'){const row={...payload,id:crypto.randomUUID(),created_at:new Date().toISOString()};f.services.push(row);data=[row];}
    else if(operation==='update'){data=f.services.filter(s=>filters.every(([k,v])=>s[k]===v));for(const row of data)Object.assign(row,payload);}
   }
   return Promise.resolve({data:single?(data[0]||null):data,count:data.length,error:null}).then(resolve,reject);
  };return(...args)=>{if(['insert','update','delete'].includes(key)){operation=key;payload=args[0];}if(key==='eq')filters.push(args);if(['single','maybeSingle'].includes(key))single=true;return q;};
 }});return q;}
 return{auth:{getSession:async()=>({data:{session:session()}}),getUser:async()=>({data:{user:session()?.user||null}}),onAuthStateChange:fn=>{callbacks.add(fn);return{data:{subscription:{unsubscribe(){callbacks.delete(fn);}}}};},signOut:async()=>{window.__switchUser(null);return{};}},from:query,rpc:async()=>({data:[],error:null}),
 storage:{from:bucket=>({list:async()=>({data:[],error:null}),download:async key=>({data:f.coverBlobs[key]||null,error:null}),upload:async(key,blob,options)=>{f.uploads.push({bucket,key,size:blob.size,type:blob.type,options});f.coverBlobs[key]=blob;return{error:null};},remove:async keys=>{keys.forEach(k=>delete f.coverBlobs[k]);return{error:null};}})}};
}`;
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),report=[];
 try{for(const width of [1440,390,320]){
  const context=await browser.newContext({viewport:{width,height:1000},locale:'fr-FR',timezoneId:'Europe/Paris'}),errors=[],external=[];
  await context.addInitScript(owner=>{window.__edit={owner,services:[],writes:[],uploads:[]};},A);
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(u.origin!==BASE){external.push(u.origin);return route.abort();}
   if(u.pathname==='/api/deployment')return route.fulfill({json:{accountProfile:true,workshopPersistence:true,workshopPublication:true,realBookings:true,familyBeta:true,servicePersistence:true}});
   if(u.pathname==='/api/public-config')return route.fulfill({json:{url:'https://fixtureproject.supabase.co',publishableKey:'sb_publishable_'+'a'.repeat(30)}});
   if(u.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{error:'FIXTURE_DISABLED'}});
   const file=path.resolve(PUBLIC,'.'+(u.pathname==='/pro'?'/pro.html':u.pathname==='/_vercel/image'?u.searchParams.get('url')||'':u.pathname));if(!file.startsWith(PUBLIC+'/'))return route.abort();
   try{return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.ttf':'font/ttf','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});}catch{return route.fulfill({status:404});}
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(BASE+'/pro');try{await page.waitForFunction(()=>typeof __switchUser==='function');}catch(error){console.error(JSON.stringify({errors,external,body:(await page.locator('body').innerText()).slice(0,1000)}));throw error;}
  const nav=async id=>page.evaluate(id=>document.querySelector('.sidebar [data-nav="'+id+'"]')?.click(),id);
  await nav('offers');await page.getByRole('button',{name:'+ Ajouter un accompagnement',exact:true}).click();
  const form=page.locator('#naiteaPrivateServiceForm');await form.waitFor();
  assert.equal(await form.getByRole('button',{name:'Publier',exact:true}).count(),1);
  const positions=await form.getByRole('button',{name:/^(Enregistrer|Publier)$/}).evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().top));assert.equal(positions.length,2);assert(Math.abs(positions[0]-positions[1])<1,'Save and Publish stay alongside each other on mobile');
  await form.getByRole('button',{name:'Publier',exact:true}).click();assert.equal(await page.evaluate(()=>__edit.writes.length),0,'invalid publication writes nothing');
  await form.locator('[name=title]').fill('Accompagnement de test');await form.locator('[name=price]').fill('50');await form.locator('[name=officeAddress]').fill('1 rue de Test, Lille');
  const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1200;c.height=800;const x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,600,800);x.fillStyle='#00dd00';x.fillRect(600,0,600,800);return c.toDataURL('image/png').split(',')[1];});
  await form.getByLabel('Choisir une photo de couverture').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await form.getByText('Photo prête à être enregistrée.',{exact:true}).waitFor();
  const range=async(host,key,value)=>host.locator('[data-crop='+key+']').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},String(value));
  await range(form,'zoom',3);await range(form,'x',100);await form.getByText('Photo prête à être enregistrée.',{exact:true}).waitFor();
  const pixel=await form.locator('.naitea-crop-preview').evaluate(c=>Array.from(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data));assert(pixel[1]>200&&pixel[0]<50);
  await page.screenshot({path:path.join(OUT,'accompagnement-cadrage-'+width+'.png'),fullPage:true});
  await form.getByRole('button',{name:'Publier',exact:true}).click();await form.waitFor({state:'detached'});
  const saved=await page.evaluate(()=>({writes:__edit.writes,uploads:__edit.uploads,services:__edit.services}));
  assert.equal(saved.services.length,1);assert.equal(saved.services[0].status,'active');assert.equal(saved.writes[0].payload.professional_id,A);assert.equal(saved.uploads.length,1);assert(saved.uploads[0].key.startsWith(A+'/'));assert.equal(saved.uploads[0].type,'image/jpeg');
  const storedPixel=await page.evaluate(async()=>{const blob=Object.values(__edit.coverBlobs)[0],im=await createImageBitmap(blob),c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return{ratio:im.width/im.height,pixel:Array.from(x.getImageData(c.width/2,c.height/2,1,1).data)};});
  assert(Math.abs(storedPixel.ratio-16/9)<.02);assert(storedPixel.pixel[1]>190&&storedPixel.pixel[0]<60);
  await page.locator('.naitea-offer-card').getByRole('button',{name:'Modifier',exact:true}).click();await form.getByRole('button',{name:'Recadrer la photo actuelle',exact:true}).waitFor();await form.getByRole('button',{name:'Recadrer la photo actuelle',exact:true}).click();await form.getByText('Photo prête à être enregistrée.',{exact:true}).waitFor();
  await form.getByRole('button',{name:'Enregistrer',exact:true}).click();await form.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>__edit.services[0].status),'active');
  await page.getByRole('button',{name:'+ Ajouter un accompagnement',exact:true}).click();await form.locator('[name=title]').fill('Brouillon de test');await form.locator('[name=officeAddress]').fill('1 rue de Test, Lille');await form.getByRole('button',{name:'Enregistrer',exact:true}).click();await form.waitFor({state:'detached'});
  const card=page.locator('.naitea-offer-card').filter({hasText:'Brouillon de test'});assert.equal(await card.getByRole('button',{name:'Publier',exact:true}).locator('xpath=ancestor::details').count(),0);await card.getByRole('button',{name:'Publier',exact:true}).click();await page.getByText('Accompagnement publié.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'+ Ajouter un accompagnement',exact:true}).click();await form.locator('[name=title]').fill('Paiement non activé');await form.locator('[name=price]').fill('50');await form.locator('[name=officeAddress]').fill('1 rue de Test, Lille');await form.locator('[name=payment_mode][value=online]').check();const before=await page.evaluate(()=>__edit.writes.length);await form.getByRole('button',{name:'Publier',exact:true}).click();await form.getByText(/paiement de test sera activé/).waitFor();assert.equal(await page.evaluate(()=>__edit.writes.length),before);
  await form.getByRole('button',{name:'Retour',exact:true}).click();
  await nav('cadeaux');const gift=page.locator('#naiteaGiftDesign');await gift.waitFor();await gift.locator('[name=template][value=photo]').check();await gift.locator('[data-gift-image=photo]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await gift.getByText(/Cadrage prêt/).waitFor();await range(gift.locator('[data-gift-photo-cropper]'),'zoom',2);await range(gift.locator('[data-gift-photo-cropper]'),'x',100);await gift.getByText(/Cadrage prêt/).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('kidigital-connect-v1')).berceau.giftDesign?.photo||''),'','new gift crop is not saved before the model');
  await page.evaluate(()=>{window.__originalToBlob=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(callback,...args){const c=this;window.__resumeCrop=()=>window.__originalToBlob.call(c,callback,...args);};});await range(gift.locator('[data-gift-photo-cropper]'),'y',100);await page.waitForFunction(()=>typeof __resumeCrop==='function');
  await gift.locator('[data-gift-image=logo]').setInputFiles({name:'invalid.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg></svg>')});await gift.getByRole('button',{name:'Enregistrer mon modèle',exact:true}).click();await gift.getByText(/Attends la fin du cadrage/).waitFor();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('kidigital-connect-v1')).berceau.giftDesign?.photo||''),'','an invalid logo cannot bypass a pending photo crop');
  await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=window.__originalToBlob;window.__resumeCrop();});await gift.getByText(/Cadrage prêt/).waitFor();
  await page.screenshot({path:path.join(OUT,'bon-cadeau-cadrage-'+width+'.png'),fullPage:true});await gift.getByRole('button',{name:'Enregistrer mon modèle',exact:true}).click();await gift.getByText('Modèle enregistré pour les prochains bons.',{exact:true}).waitFor();
  const photo=await page.evaluate(()=>JSON.parse(localStorage.getItem('kidigital-connect-v1')).berceau.giftDesign.photo);assert(photo.startsWith('data:image/jpeg;base64,'));
  const giftPixel=await page.evaluate(async url=>{const im=await createImageBitmap(await(await fetch(url)).blob()),c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return{ratio:im.width/im.height,pixel:Array.from(x.getImageData(c.width/2,c.height/2,1,1).data)};},photo);assert(Math.abs(giftPixel.ratio-560/1100)<.005);assert(giftPixel.pixel[1]>190&&giftPixel.pixel[0]<60);
  await page.locator('[data-mode=parent]:visible').first().click();await page.locator('[data-berceau=buy-gift]').first().click();const purchase=page.locator('#berceauBuyGift');
  for(const [name,value] of Object.entries({recipient:'Test fictif',buyerFirstName:'Acheteur',buyerLastName:'Fictif',phone:'0600000000',buyerEmail:'gift@example.test'}))await purchase.locator('[name='+name+']').fill(value);
  await purchase.locator('[name=billingAddressOpposed]').check();await purchase.locator('[name=consent]').check();await purchase.locator('[type=submit]').click();await page.locator('.naitea-gift-code').waitFor();
  const [downloaded]=await Promise.all([page.waitForEvent('download'),page.locator('[data-berceau=download-gift]').click()]);const pngFile=path.join(OUT,'bon-cadeau-'+width+'.png');await downloaded.saveAs(pngFile);
  const exported=await page.evaluate(async base64=>{const im=await createImageBitmap(await(await fetch('data:image/png;base64,'+base64)).blob()),c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return{width:im.width,height:im.height,pixel:Array.from(x.getImageData(1320,550,1,1).data)};},fs.readFileSync(pngFile).toString('base64'));assert.equal(exported.width,1748);assert.equal(exported.height,1240);assert(exported.pixel[1]>190&&exported.pixel[0]<60,'download uses the saved crop');
  await page.getByRole('button',{name:'Fermer',exact:true}).first().click();await page.locator('[data-mode=pro]:visible').first().click();await nav('offers');await nav('cadeaux');const giftRecrop=gift.getByRole('button',{name:'Recadrer la photo actuelle',exact:true});await giftRecrop.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await giftRecrop.click();await gift.getByText(/Cadrage prêt/).waitFor();assert.equal(await gift.locator('[data-gift-photo-cropper] [data-crop=zoom]').inputValue(),'1');assert.equal(await page.locator('#naiteaGiftDesignPreview svg image').first().getAttribute('href'),photo);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await gift.locator('[data-gift-photo-cropper] .naitea-image-cropper').evaluate(e=>e.scrollHeight>e.clientHeight+2&&['auto','scroll'].includes(getComputedStyle(e).overflowY)),false);
  await nav('offers');await page.getByRole('button',{name:'+ Ajouter un accompagnement',exact:true}).click();await form.getByLabel('Choisir une photo de couverture').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await page.evaluate(owner=>__switchUser(owner),B);await page.waitForFunction(()=>!document.querySelector('#naiteaPrivateServiceForm'));assert.equal(await page.locator('.naitea-crop-preview').count(),0);assert.equal(await page.evaluate(()=>__edit.uploads.length),2,'no upload during another account’s image preparation');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.push({width,directPublication:true,cardPublication:true,privateCoverCropStored:true,existingPhotoRecrop:true,activeEditPreserved:true,paymentGatePreserved:true,giftCropPreviewAndPersistence:true,accountChangeCancels:true});await context.close();
 }}finally{await browser.close();}
 fs.writeFileSync(path.join(OUT,'verification.json'),JSON.stringify({report,providerWrites:0},null,2));console.log(JSON.stringify({report,providerWrites:0}));
})().catch(error=>{console.error(error);process.exitCode=1;});
