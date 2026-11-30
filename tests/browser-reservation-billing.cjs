// Browser -> real public handlers -> capture transaction in disposable PostgreSQL.
// Prior booking engines use the same adapters as reservation-billing-db.cjs; no provider calls.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const {seedReservation,validProfile,address,A,ids,PGlite}=require('./helpers/reservation-billing-db.cjs');
const {asUser,invoiceGateway,env:invoiceEnv,origin}=require('./helpers/test-invoices-gateway.cjs');
const {randomUUID}=require('node:crypto');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4200',OUT='/workspace/artifacts/naitea-reservation-billing';
if(!['localhost','127.0.0.1'].includes(new URL(BASE).hostname))throw Error('Disposable local fixtures only');
(async()=>{
 const [{createBookingHandler},{createPublicAppointmentHandler},{createBillingAddressHandler},{createTestInvoicesHandler}]=await Promise.all([import('../server/bookings.mjs'),import('../server/public-appointments.mjs'),import('../server/billing-address.mjs'),import('../server/test-invoices.mjs')]);
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']}),errors=[],forbidden=[],report=[];fs.mkdirSync(OUT,{recursive:true});
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
  const db=new PGlite();await seedReservation(db);await asUser(db,A,'select public.naitea_save_billing_profile($1,null)',[validProfile()]);
  const dt=new Date(Date.now()+5*86400000),day=dt.toISOString().slice(0,10),start=day+'T09:00:00Z',end=day+'T10:00:00Z';
  const env={...invoiceEnv,NAITEA_BOOKING_BILLING_ENABLED:'true',NAITEA_BOOKING_ORIGIN:origin,NAITEA_BOOKING_TEST_EMAIL:'contact@naitea.fr'};let lastId=null,sent=0;
  const service={title:'Massage bébé',price_cents:2000,duration_minutes:60,payment_mode:'onsite',slots:[{rule_id:ids[0],starts_at:start,ends_at:end,modality:'practice'}]};
  const q=async(s,a=[])=>(await db.query(s,a)).rows;
  const fetchImpl=async(input,init)=>{const u=new URL(input),a=init.body&&String(init.body).startsWith('{')?JSON.parse(init.body):{};
   if(u.hostname==='challenges.cloudflare.com')return Response.json({success:true,hostname:new URL(origin).hostname,action:a.action||'workshop_booking'});
   if(u.hostname==='api.brevo.com'){assert(!String(init.body).includes('12 rue de la Facture'));sent++;return Response.json({messageId:'fixture'});}
   assert.equal(u.origin,env.SUPABASE_URL);
   if(u.pathname.endsWith('naitea_public_workshop_slug'))return Response.json({id:ids[8],slug:'atelier-test',title:'Atelier massage bébé',starts_at:start,price_cents:2000,capacity:8,modality:'video',timezone_name:'Europe/Paris',payment_mode:'onsite'});
   if(u.pathname.endsWith('naitea_available_workshop_seats'))return Response.json(8);
   if(u.pathname.endsWith('naitea_resolve_appointment_link'))return Response.json({link:A});
   if(u.pathname.endsWith('naitea_public_appointment_month'))return Response.json([{date:day,modalities:['practice']}]);
   if(u.pathname.endsWith('naitea_public_appointment_service'))return Response.json(service);
   if(u.pathname.endsWith('naitea_reserve_with_billing')){await db.exec('reset role');await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role:'service_role'})]);await db.exec('set role service_role');try{const r=(await q('select public.naitea_reserve_with_billing($1,$2,$3) as r',[a.p_action,a.p_args,a.p_billing]))[0].r;lastId=a.p_args.p_request||a.p_args.p_request_key;return Response.json(a.p_action==='appointment'?{...r,title:service.title,price_cents:2000,starts_at:start,ends_at:end,modality:'practice'}:r);}finally{await db.exec('reset role');}}
   if(u.pathname.endsWith('naitea_record_appointment_mail'))return Response.json(true);
   assert.fail('Unexpected fixture request '+u.pathname);
  };
  const booking=createBookingHandler({fetchImpl}),appointment=createPublicAppointmentHandler({fetchImpl:async(u,i)=>new URL(u).hostname==='challenges.cloudflare.com'?Response.json({success:true,hostname:new URL(origin).hostname,action:'appointment_booking'}):fetchImpl(u,i)}),billing=createBillingAddressHandler({fetchImpl:invoiceGateway(db,A)}),invoices=createTestInvoicesHandler({fetchImpl:invoiceGateway(db,A)});
  const context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});
  await context.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
   if(url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'text/javascript',body:"const f=document.querySelector('form.naitea-booking-form'),i=document.createElement('input');i.type='hidden';i.name='cf-turnstile-response';i.value='fixture';f.append(i);"});
   if(url.origin!==new URL(BASE).origin){forbidden.push(url.origin);return route.abort();}
   if(url.pathname==='/fixture/pro')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/naitea.css"><link rel="stylesheet" href="/assets/berceau.css"><link rel="stylesheet" href="/assets/pro-invoices.css"><body><main><h1>Facturation</h1><section id="documents"></section><button id="prepare">Préparer la facture</button></main><script src="/assets/billing-tax-references.js"></script><script src="/assets/pro-invoices.js"></script><script>const uid="'+A+'";const editor=NaiteaProInvoices.create({getClient:()=>({auth:{getUser:async()=>({data:{user:{id:uid}}}),getSession:async()=>({data:{session:{user:{id:uid},access_token:"a.a.a"}}})}}),getOwner:()=>uid,isCurrent:id=>id===uid,isWritable:()=>true});editor.mount(document.getElementById("documents"));document.getElementById("prepare").onclick=()=>editor.prepare({kind:"appointment",bookingId:"'+lastId+'",title:"Massage bébé",familyName:"Camille Exemple",amountCents:2000});</script></body></html>'});
   let handler,extra;
   if(url.pathname==='/atelier/atelier-test/reserver'){handler=booking;extra='atelier-test';}
   else if(url.pathname==='/accompagnement/'+A){handler=appointment;extra=A;}
   else if(url.pathname==='/api/billing-address')handler=billing;
   else if(url.pathname==='/api/billing-profile'||url.pathname.startsWith('/api/test-invoices'))handler=invoices;
   if(!handler)return route.continue();
   const response=await handler(new Request(origin+url.pathname+url.search,{method:req.method(),headers:{...req.headers(),...(req.method()==='POST'?{origin}:{})},...(req.method()==='POST'?{body:req.postData()}:{})}),env,extra);return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  async function completeParent(opposed){await page.getByLabel(/Prénom/).first().fill('Camille');await page.getByLabel(/^Nom/).first().fill('Exemple');await page.getByLabel(/Email|Adresse email/).fill('contact@naitea.fr');await page.getByLabel(/Téléphone/).fill('0612345678');const toggle=page.locator('[data-billing-opposed]');assert.equal(await toggle.isChecked(),false);await page.locator('#billing_street').fill('12 rue de la Facture');await page.locator('#billing_postal_code').fill('59000');await page.locator('#billing_city').fill('Lille');await toggle.check();assert.equal(await page.locator('#billing_street').isEnabled(),false);assert.equal(await page.locator('#billing_street').isVisible(),false);await toggle.uncheck();assert.equal(await page.locator('#billing_street').inputValue(),'12 rue de la Facture');if(opposed)await toggle.check();await page.locator('[name=ack]').check();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
  await page.goto(BASE+'/atelier/atelier-test/reserver');await completeParent(false);await page.screenshot({path:OUT+'/atelier-'+viewport.width+'.png',fullPage:true});await page.getByRole('button',{name:'Confirmer mon inscription',exact:true}).click();await page.getByRole('heading',{name:'Votre inscription est confirmée !'}).waitFor();
  const workshopId=lastId;await asUser(db,A,'select public.naitea_invoice_billing_address($1,$2) as r',['workshop',workshopId]).then(rows=>assert.equal(rows[0].r.details.street,'12 rue de la Facture'));
  for(const opposed of [false,true]){await page.goto(BASE+'/accompagnement/'+A+'?date='+day+'&time='+encodeURIComponent(start)+'&slot='+encodeURIComponent(ids[0]+'|practice|'+start));await page.getByLabel('Non',{exact:true}).check();await completeParent(opposed);await page.screenshot({path:OUT+'/rendez-vous-'+(opposed?'opposition-':'')+viewport.width+'.png',fullPage:true});await page.getByRole('button',{name:'Confirmer mon rendez-vous',exact:true}).click();await page.getByRole('heading',{name:'Votre rendez-vous est confirmé !'}).waitFor();const found=(await asUser(db,A,'select public.naitea_invoice_billing_address($1,$2) as r',['appointment',lastId]))[0].r;assert.equal(found.source,'reservation');assert.equal(found.details.addressOpposed,opposed);}
  // Actual private UI reuses the captured choice. No authentication to a real provider.
  await db.exec('reset role');await q("update public.naitea_appointments set status='confirmed',payment_status='paid',amount_paid_cents=price_cents,balance_due_cents=0 where id=$1",[lastId]);await q("insert into public.naitea_appointment_test_payments values($1,'paid','eur',now(),2000)",[lastId]);
  await page.goto(BASE+'/fixture/pro');await page.getByRole('button',{name:'Mes informations de facturation',exact:true}).waitFor();await page.getByRole('button',{name:'Préparer la facture',exact:true}).click();await page.getByText('Adresse renseignée lors de la réservation.',{exact:true}).waitFor();assert.equal(await page.locator('#naiteaInvoiceBuyerOpposed').isChecked(),true);await page.screenshot({path:OUT+'/facture-prefill-'+viewport.width+'.png'});await page.getByRole('button',{name:'Créer le document de test',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});await page.getByText(/TEST-2026-000001/).waitFor();assert.equal(sent,3);report.push({viewport,checks:['public-workshop-form','appointment-address-and-opposition','required-fields-disable-and-restore','private-postgres-capture','invoice-prefill-from-reservation','immutable-test-invoice-created','responsive'],simulatedEmails:sent,realProviderWrites:0});await context.close();await db.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(forbidden,[]);const result={status:'passed',report,errors,forbidden};fs.writeFileSync(OUT+'/report.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
