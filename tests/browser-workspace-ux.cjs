// Local fixtures only: no real account, provider call, email or payment.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4194';
if(!['127.0.0.1','localhost'].includes(new URL(BASE).hostname))throw Error('Local fixtures only');
const OUT='/workspace/artifacts/naitea-workspace-ux';
const A='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const ids=Array.from({length:24},(_,i)=>'cccccccc-cccc-4ccc-8ccc-'+String(i+1).padStart(12,'0'));
const service={id:ids[20],professional_id:A,title:'Accompagnement sommeil',description:'Un accompagnement adapté à chaque famille.',duration_minutes:60,buffer_minutes:15,price_cents:5000,status:'active',modalities:['practice','video'],modality:'practice',modality_details:{office:{address:'12 rue des Lilas, Lille'},video:{platform:'Google Meet'}},payment_mode:'choice',deposit_cents:null,created_at:'2026-11-01T10:00:00Z',booking_link:ids[20],booking_slug:'accompagnement-sommeil-lille',booking_city:'Lille'};
const workshops=ids.slice(0,16).map((id,i)=>({id,title:['Massage bébé','Portage physiologique','Cercle jeunes parents','Chant prénatal'][i%4]+(i>3?' '+(i+1):''),description:'Un temps de partage pour les parents et leur bébé.',status:i===14?'cancelled':i===15?'published':i%5===0?'draft':'published',starts_at:i===15?'2026-10-05T09:00:00Z':'2026-12-'+String(1+i%12).padStart(2,'0')+'T09:00:00Z',capacity:8,price_cents:2500,category:i%2?'Portage':'Massage bébé',duration_label:'60 min',timezone_name:'Europe/Paris',modality:'venue',venue_name:'Maison des familles',venue_city:'Lille',venue_street:'12 rue des Lilas',venue_postal_code:'59000',target_audiences:['Jeunes parents','Bébés'],pricing_unit:'duo',payment_mode:'onsite',created_at:'2026-11-20T10:00:00Z',reminder_hours:[24]}));
const appointment={id:ids[18],title:'Accompagnement sommeil',starts_at:'2026-12-02T13:00:00Z',ends_at:'2026-12-02T14:00:00Z',status:'confirmed',kind:'appointment',family_name:'Camille Exemple',modality:'video',location_details:'Google Meet',price_cents:5000,payment_status:'paid',amount_paid_cents:5000,balance_due_cents:0,booking_source:'online',confirmation_email_status:'accepted'};
const pending={...appointment,id:ids[19],title:'Massage bébé individuel',starts_at:'2026-12-03T10:00:00Z',ends_at:'2026-12-03T11:00:00Z',status:'pending',payment_status:'pending',amount_paid_cents:0};
const sdk=`export function createClient(){
 const f=window.__ux,callbacks=new Set(),session=()=>f.owner?{user:{id:f.owner},access_token:f.owner.startsWith('a')?'a.a.a':'b.b.b'}:null;
 window.__switchUser=owner=>{f.owner=owner;for(const fn of callbacks)fn(owner?'SIGNED_IN':'SIGNED_OUT',session());};
 function query(table){let single=false,operation='select',payload,filters=[];const q=new Proxy({}, {get(_,key){
  if(key==='then')return (resolve,reject)=>{f.queries.push({table,operation,filters,payload});let data=f.owner===f.a?(table==='naitea_services'?[f.service]:table==='naitea_service_availability'?f.rules:table==='naitea_service_closed_days'?f.absences:table==='naitea_families'?[f.family]:table==='naitea_bookings'?f.bookings:[]):[];
   if(operation!=='select'){f.writes.push({table,operation,payload,filters});data=[{id:payload?.id||'dddddddd-dddd-4ddd-8ddd-dddddddddddd'}];}
   if(table==='naitea_profiles')data=[];return Promise.resolve({data:single?(data[0]||null):data,count:data.length,error:null}).then(resolve,reject);};
  return (...args)=>{if(['insert','update','delete'].includes(key)){operation=key;payload=args[0];}if(key==='eq')filters.push(args);if(['single','maybeSingle'].includes(key))single=true;return q;};
 }});return q;}
 return {auth:{getSession:async()=>({data:{session:session()}}),getUser:async()=>({data:{user:session()?.user||null}}),onAuthStateChange:fn=>{callbacks.add(fn);return{data:{subscription:{unsubscribe(){callbacks.delete(fn);}}}};},signOut:async()=>{window.__switchUser(null);return{};}},from:query,
 rpc:async(name,args)=>{f.rpcs.push({name,args});if(name==='naitea_my_agenda'){
  const owner=f.owner,snapshot=structuredClone(owner===f.a?{appointments:f.appointments,workshops:f.workshops,absences:f.absences}:{appointments:[],workshops:[],absences:[]});
  if(f.holdAgenda){f.holdAgenda=false;await new Promise(resolve=>window.__releaseAgenda=resolve);}
  const start=args.p_day,end=new Date(start+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+args.p_days);const stop=end.toISOString().slice(0,10);
  for(const k of ['appointments','workshops'])snapshot[k]=snapshot[k].filter(x=>x.starts_at.slice(0,10)>=start&&x.starts_at.slice(0,10)<stop);return{data:snapshot,error:null};
 }if(name==='naitea_my_workshop_booking_counts')return{data:f.workshops.map(w=>({workshop_id:w.id,confirmed_seats:3})),error:null};
 if(name==='naitea_search_appointment_families')return{data:[f.family],error:null};
 if(name==='naitea_my_appointment_slots')return{data:[{rule_id:f.rules[0].id,starts_at:args.p_day+'T14:00:00Z',ends_at:args.p_day+'T15:00:00Z',modality:'video',location_details:'Google Meet'}],error:null};
 if(name==='naitea_create_manual_appointment'){f.writes.push({rpc:name,args});return{data:{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd'},error:null};}
 return{data:[],error:null};},storage:{from:()=>({list:async()=>({data:[],error:null}),download:async()=>({data:null,error:null})})}};
}`;
module.exports={sdk,service,workshops,A,B,ids,appointment};
if(require.main===module)(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const errors=[],forbidden=[],report=[];
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}].filter(v=>!process.env.NAITEA_UX_WIDTH||v.width===Number(process.env.NAITEA_UX_WIDTH))){
  const context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});
  await context.addInitScript(data=>{window.__ux=data;}, {owner:A,a:A,service,workshops,appointments:[appointment,pending,{...appointment,id:ids[17],title:'Séance annulée',status:'cancelled'}],family:{id:ids[21],professional_id:A,first_name:'Camille',last_name:'Exemple',email:'parent@example.test'},bookings:[],rules:[{id:ids[22],professional_id:A,service_id:service.id,weekday:3,start_minute:540,end_minute:1020,options:[{modality:'practice',location_details:'12 rue des Lilas, Lille'},{modality:'video',location_details:'Google Meet'}]}],absences:[{id:ids[23],professional_id:A,closed_date:'2026-12-05',end_date:'2026-12-06'}],rpcs:[],queries:[],writes:[]});
  await context.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
   if(url.origin==='https://cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
   if(url.origin!==new URL(BASE).origin){forbidden.push(url.origin);return route.abort();}
   if(url.pathname==='/api/deployment')return route.fulfill({json:{accountProfile:true,workshopPersistence:true,workshopPublication:true,realBookings:true,workshopCheckoutConfigured:true}});
   if(url.pathname==='/api/public-config')return route.fulfill({json:{url:'https://fixtureproject.supabase.co',publishableKey:'sb_publishable_'+'a'.repeat(30)}});
   if(url.pathname==='/api/workshops'){
    if(req.method()==='PATCH'){if(await req.frame().evaluate(()=>{if(__ux.rejectWorkshopOnce){__ux.rejectWorkshopOnce=false;return true;}return false;}))return route.fulfill({status:409,json:{code:'WORKSHOP_BOOKED_FIELDS_LOCKED'}});const payload=req.postDataJSON();const saved=await req.frame().evaluate(p=>{__ux.writes.push({type:'workshop-edit',payload:p});const w=__ux.workshops.find(w=>w.id===p.id);if(Object.hasOwn(p,'archived')){w.archived_at=p.archived?'2026-12-03T00:00:00Z':null;if(p.archived&&w.status==='published')w.status='draft';return __ux.workshops;}Object.assign(w,p);return [w];},payload);return route.fulfill({json:{workshops:saved,truncated:false}});}
    return route.fulfill({json:{workshops:await req.frame().evaluate(()=>__ux.owner===__ux.a?__ux.workshops:[]),truncated:false}});
   }
   if(url.pathname==='/api/appointment-payment-sync'){
    if(req.postDataJSON().expire_test){const state=await req.frame().evaluate(payload=>{__ux.syncCall=payload;const a=__ux.appointments.find(a=>a.id===payload.appointment_id);a.status='cancelled';a.payment_status=__ux.expiredUnstarted?'failed':'expired';return a.payment_status;},req.postDataJSON());return route.fulfill({json:{state}});}
    await req.frame().evaluate(payload=>{__ux.syncCall=payload;},req.postDataJSON());return route.fulfill({json:await req.frame().evaluate(()=>__ux.expiredUnstarted?{state:'pending',reason:'unstarted_checkout_expired',can_expire:true}:__ux.missingSession?{state:'pending',reason:'session_missing',can_expire:false,retry_at:'2026-11-29T15:21:00Z'}:{state:'pending',reason:'checkout_open',can_expire:true})});
   }
   if(url.pathname==='/api/payment-notifications')return route.fulfill({json:{ownerId:req.headers().authorization==='Bearer a.a.a'?A:B,mode:'test',notifications:[],hasMore:false}});
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:423,json:{error:'FIXTURE_DISABLED'}});
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));let acceptDialogs=true;page.on('dialog',d=>acceptDialogs?d.accept():d.dismiss());
  await page.goto(BASE+'/pro');
  const nav=async id=>{if(viewport.width<700){const item=page.locator('#mobilebar [data-nav="'+id+'"]');if(await item.count()){await item.first().click();return;}await page.evaluate(id=>document.querySelector('.sidebar [data-nav="'+id+'"]')?.click(),id);}else await page.locator('.sidebar [data-nav="'+id+'"]').first().click();};
  await page.waitForFunction(()=>typeof __switchUser==='function');await nav('rendezvous');
  await page.locator('#naiteaPrivateServices h1').getByText('Mon agenda',{exact:true}).waitFor();
  if(viewport.width<700)await page.locator('.naitea-agenda-filter-panel>summary').click();
  await page.locator('.naitea-agenda-filters input[type=date]').fill('2026-12-02');await page.locator('.naitea-agenda-filters input[type=date]').dispatchEvent('change');
  await page.locator('[data-agenda-view=week]').click();await page.locator('.naitea-agenda-event.appointment').first().waitFor();assert.equal(await page.locator('.naitea-agenda-grid').evaluate(e=>getComputedStyle(e).display),'grid');
  assert.equal(await page.locator('#naiteaManualAppointmentForm').isVisible(),false);
  await page.locator('.naitea-agenda-event.appointment').filter({hasText:'Accompagnement sommeil'}).first().click();
  await page.locator('.naitea-agenda-detail').getByText(/Payé en ligne/).waitFor();
  assert.match(await page.locator('.naitea-agenda-detail').innerText(),/50,00/);
  assert.equal(await page.getByText('Séance annulée',{exact:true}).count(),0);
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(OUT,'agenda-semaine-'+viewport.width+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Fermer les détails'}).click();
  await page.locator('.naitea-agenda-event.is-pending').click();await page.evaluate(()=>{__ux.missingSession=true;});await page.getByRole('button',{name:'Synchroniser Stripe',exact:true}).click();await page.getByText(/Aucun paiement retrouvé chez Stripe/).waitFor();await page.getByText(/16:21 \(heure de Paris\)/).waitFor();assert.equal(await page.getByRole('button',{name:'Abandonner le paiement de test',exact:true}).isVisible(),false);await page.evaluate(()=>{__ux.missingSession=false;});await page.getByRole('button',{name:'Synchroniser Stripe',exact:true}).click();
  await page.getByText('Stripe confirme que ce paiement n’a pas été finalisé. Tu peux abandonner cette tentative de test.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Abandonner le paiement de test',exact:true}).isVisible(),true);
  assert.equal(await page.evaluate(()=>__ux.syncCall.appointment_id),pending.id);
  await page.getByRole('button',{name:'Fermer les détails'}).click();await page.locator('.naitea-agenda-event.is-pending').click();assert.equal(await page.getByRole('button',{name:'Abandonner le paiement de test',exact:true}).isVisible(),true);await page.getByRole('button',{name:'Abandonner le paiement de test',exact:true}).click();await page.waitForFunction(()=>__ux.syncCall.expire_test===true);await page.locator('.naitea-agenda-event.is-pending').waitFor({state:'hidden'});
  await page.evaluate(a=>{__ux.appointments.push(a);__ux.expiredUnstarted=true;__ux.syncCall=null;},{...pending,id:ids[16],title:'Tentative sans paiement'});
  await page.locator('.naitea-agenda-filters').getByRole('button',{name:'Actualiser',exact:true}).click();await page.locator('.naitea-agenda-event.is-pending').click();await page.getByRole('button',{name:'Synchroniser Stripe',exact:true}).click();await page.getByText(/Cette tentative a expiré et aucun paiement/).waitFor();assert.equal(await page.getByRole('button',{name:'Abandonner le paiement de test',exact:true}).isVisible(),true);
  await page.screenshot({path:path.join(OUT,'paiement-sans-session-'+viewport.width+'.png'),fullPage:true});await page.getByRole('button',{name:'Abandonner le paiement de test',exact:true}).click();await page.waitForFunction(()=>__ux.syncCall.expire_test===true);await page.locator('.naitea-agenda-event.is-pending').waitFor({state:'hidden'});await page.evaluate(()=>{__ux.expiredUnstarted=false;});
  const rpcCount=()=>page.evaluate(()=>__ux.rpcs.filter(r=>r.name==='naitea_my_agenda').length);
  const before=await rpcCount();await page.getByLabel('Événements affichés').selectOption('workshop');assert.equal(await page.locator('.naitea-agenda-event.appointment').count(),0);assert.equal(await rpcCount(),before);
  await page.getByLabel('Événements affichés').selectOption('all');
  await page.locator('[data-agenda-view=month]').click();await page.locator('.view-month .naitea-agenda-day').last().waitFor();assert.equal(await page.locator('.view-month .naitea-agenda-day').count(),42);
  if(viewport.width<700)await page.locator('.naitea-agenda-filter-panel>summary').click();
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(OUT,'agenda-mois-'+viewport.width+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Nouveau rendez-vous',exact:true}).click();await page.locator('#naiteaManualAppointmentForm').waitFor();
  await page.locator('#naiteaManualAppointmentForm select').first().selectOption(service.id);
  await page.locator('#naiteaManualAppointmentForm input[type=search]').fill('Camille');await page.locator('#naiteaManualAppointmentForm').getByRole('button',{name:'Rechercher',exact:true}).click();
  await page.getByRole('button',{name:'Voir les créneaux disponibles'}).click();await page.getByRole('button',{name:'15:00',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Confirmer le rendez-vous',exact:true}).isEnabled(),true);
  await page.getByRole('button',{name:'Confirmer le rendez-vous',exact:true}).click();
  await page.waitForFunction(()=>__ux.writes.some(w=>w.rpc==='naitea_create_manual_appointment'));
  await page.locator('#naiteaManualAppointmentForm').waitFor({state:'hidden'});
  await page.locator('[data-planning-tab=availability]').click();assert.equal(await page.locator('.naitea-agenda-calendar').count(),0);assert.equal(await page.locator('.naitea-absence-form').count(),0);
  await page.locator('#naiteaBookingNotice [name=notice_value]').fill('1');await page.locator('#naiteaBookingNotice').getByRole('button',{name:'Enregistrer le délai',exact:true}).click();await page.getByText('Délai de réservation enregistré.',{exact:true}).waitFor();const noticeWrite=await page.evaluate(()=>__ux.writes.find(w=>w.table==='naitea_services'&&w.payload?.minimum_notice_minutes===60));assert.equal(noticeWrite.payload.minimum_notice_mode,'duration');
  assert.equal(await page.locator('#naiteaPlanningForm').isVisible(),false);
  await page.getByRole('button',{name:'Ajouter des disponibilités',exact:true}).click();await page.locator('#naiteaPlanningForm').waitFor();
  await page.getByRole('button',{name:'Lundi au vendredi',exact:true}).click();assert.equal(await page.locator('#naiteaPlanningForm input[name=weekday]:checked').count(),5);
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(OUT,'disponibilites-'+viewport.width+'.png'),fullPage:true});
  acceptDialogs=false;await page.locator('[data-planning-tab=absences]').click();assert.equal(await page.locator('#naiteaPlanningForm').isVisible(),true);acceptDialogs=true;
  await page.locator('[data-planning-tab=absences]').click();await page.locator('.naitea-absence-form').waitFor();assert.equal(await page.locator('#naiteaPlanningForm').count(),0);
  await nav('ateliers');await page.locator('[data-workshop-filter=upcoming]').waitFor();
  assert((await page.locator('.naitea-workshop-grid').innerText()).includes('Publié'));
  await page.getByLabel('Rechercher un atelier').fill('portage');assert.equal(await page.locator('.naitea-workshop-grid .eventcard').count(),require('../assets/pro-workshops.js').filterWorkshops(workshops,'upcoming','portage').length);
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(OUT,'ateliers-'+viewport.width+'.png'),fullPage:true});
  await page.getByLabel('Rechercher un atelier').fill('');await page.locator('[data-workshop-filter=draft]').click();
  await page.locator('.naitea-workshop-grid').getByRole('button',{name:'Modifier',exact:true}).first().click();await page.locator('#naiteaPrivateWorkshopForm').waitFor();
  const names=await page.locator('#naiteaPrivateWorkshopForm').evaluate(f=>[...f.elements].map(e=>e.name).filter(Boolean));fs.writeFileSync(path.join(OUT,'workshop-form-fields.json'),JSON.stringify(names));
  const editor=page.locator('#naiteaPrivateWorkshopForm');assert.equal(await editor.locator('[name=pricing_unit]').inputValue(),'duo');
  await editor.locator('[name=title]').fill('Massage bébé personnalisé');await editor.getByRole('button',{name:'Enregistrer le brouillon',exact:true}).click();
  await editor.waitFor({state:'hidden'});const changes=await page.evaluate(()=>__ux.writes.find(w=>w.type==='workshop-edit').payload);assert.equal(changes.title,'Massage bébé personnalisé');assert.equal(changes.pricing_unit,'duo');assert.equal(changes.payment_mode,'onsite');
  const publishCard=page.locator('.naitea-workshop-grid .eventcard').filter({hasText:'Portage physiologique 6'});const publish=publishCard.getByRole('button',{name:'Publier',exact:true});await publish.waitFor();assert.equal(await publish.locator('xpath=ancestor::details').count(),0);await publish.click();
  await page.locator('[data-workshop-filter=upcoming][aria-pressed=true]').waitFor();let published=page.locator('.naitea-workshop-grid .eventcard').filter({hasText:'Portage physiologique 6'});
  const modifyPublished=published.getByRole('button',{name:'Modifier',exact:true});assert.equal(await modifyPublished.locator('xpath=ancestor::details').count(),0);await modifyPublished.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await modifyPublished.click();const publishedEditor=page.locator('#naiteaPrivateWorkshopForm');await publishedEditor.waitFor();await publishedEditor.locator('.naitea-description-editor').fill('Nouvelle présentation sans dépublier');await page.evaluate(()=>{__ux.rejectWorkshopOnce=true;});await publishedEditor.getByRole('button',{name:'Enregistrer les modifications',exact:true}).click();await publishedEditor.getByText(/Des familles sont déjà inscrites/).waitFor();assert.equal(await publishedEditor.locator('[name=description]').isEnabled(),true);assert.equal(await publishedEditor.locator('[name=description]').inputValue(),'Nouvelle présentation sans dépublier');await publishedEditor.getByRole('button',{name:'Enregistrer les modifications',exact:true}).click();await publishedEditor.waitFor({state:'hidden'});const updatedPublished=await page.evaluate(()=>__ux.workshops.find(w=>w.title==='Portage physiologique 6'));assert.equal(updatedPublished.status,'published');assert.equal(updatedPublished.description,'Nouvelle présentation sans dépublier');
  await published.locator('summary').click();await published.getByRole('button',{name:'Archiver',exact:true}).click();
  await page.locator('[data-workshop-filter=archived][aria-pressed=true]').waitFor();await page.locator('.naitea-workshop-grid').getByText('Archivé',{exact:true}).waitFor();await page.locator('.naitea-workshop-grid').getByRole('button',{name:'Restaurer',exact:true}).click();await page.locator('[data-workshop-filter=all][aria-pressed=true]').waitFor();
  await nav('rendezvous');await page.locator('[data-planning-tab=calendar]').click();await page.locator('.naitea-agenda-calendar').waitFor();if(viewport.width<700)await page.locator('.naitea-agenda-filter-panel>summary').click();
  await page.evaluate(()=>{__ux.holdAgenda=true;});await page.locator('.naitea-agenda-filters').getByRole('button',{name:'Actualiser',exact:true}).click();await page.waitForFunction(()=>typeof __releaseAgenda==='function');
  await page.evaluate(owner=>__switchUser(owner),B);await page.evaluate(()=>__releaseAgenda());await page.waitForFunction(()=>!document.querySelector('.naitea-agenda-event'));
  assert.doesNotMatch(await page.locator('#app').innerText(),/Camille Exemple|Accompagnement sommeil/);
  const writes=await page.evaluate(()=>__ux.writes);assert.equal(writes.length,7);assert.equal(writes.filter(w=>w.rpc==='naitea_create_manual_appointment').length,1);assert.equal(writes.filter(w=>w.type==='workshop-edit').length,5);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  report.push({viewport,checks:['calendar-3-views','payment-detail-preserved','local-filter-no-rpc','manual-booking-slot-selection-and-save','pending-payment-sync-preserved','unstarted-payment-retry-and-explicit-release','planning-tabs','booking-notice-setting','bulk-weekdays','workshop-search-and-status','draft-editor-save-with-payment-preferences','published-editor-without-unpublishing','recoverable-conflict-keeps-editable-form','account-isolation-with-delayed-response','unsaved-navigation-warning','responsive','no-provider-writes']});await context.close();
 }assert.deepEqual(errors,[]);assert.deepEqual(forbidden,[]);fs.writeFileSync(path.join(OUT,'report.json'),JSON.stringify({report,errors,forbidden},null,2));console.log(JSON.stringify({status:'passed',report,errors,forbidden},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
