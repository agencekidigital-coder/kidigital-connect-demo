import test from 'node:test';
import assert from 'node:assert/strict';
import {preparationOnly,preparationBlocked} from '../server/beta-preparation.mjs';
import {bookingConfig} from '../server/booking-config.mjs';
import {createWorkshopsHandler} from '../server/workshops.mjs';
import {invoiceDeliveryConfig} from '../server/invoice-delivery.mjs';

test('setup mode leaves the existing controlled pilot opt-in unchanged and disables privileged booking config',()=>{
 assert.equal(preparationOnly({}),false);assert.equal(preparationOnly({NAITEA_BETA_SETUP_ONLY:'false'}),false);
 assert.equal(bookingConfig({NAITEA_BETA_SETUP_ONLY:'true'}),null);assert.equal(invoiceDeliveryConfig({NAITEA_BETA_SETUP_ONLY:'true'}),null);
});
test('setup has a bounded API allowlist and closes future API endpoints and shared links',()=>{
 for(const path of ['/api/account','/api/account/export','/api/billing-profile','/api/family-booking-email-test','/api/workshops','/api/access','/api/admin','/api/admin/support','/api/deployment','/api/public-config','/api/font','/pro','/compte','/parametres-facturation','/confidentialite','/bienvenue.html'])assert.equal(preparationBlocked(path,new URLSearchParams()),false,path);
 for(const path of ['/api/future-payment','/api/admin/future','/api/account/delete','/api/billing-profile/delete','/api/family-booking-email-test/send','/api/test-invoices','/api/test-invoices/id/pdf','/reservation/paiement','/accompagnement-video','/rendez-vous/cabinet-a','/familles/'])assert.equal(preparationBlocked(path,new URLSearchParams()),true,path);
 for(const key of ['vue','atelier','embed','boutique-cadeaux','gift-preview'])assert.equal(preparationBlocked('/pro',new URLSearchParams({[key]:'1'})),true,key);
});
test('publishing a draft is rejected in setup before any provider request, while ordinary edits still require Auth',async()=>{
 let calls=0;const handler=createWorkshopsHandler({fetchImpl:async()=>{calls++;return Response.json({}, {status:401});}});
 const env={NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BETA_SETUP_ONLY:'true',SUPABASE_URL:'https://fixtureproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'a'.repeat(30)};
 const req=new Request('https://beta.example/api/workshops',{method:'PATCH',headers:{Origin:'https://beta.example',Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify({id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',status:'published'})});
 const r=await handler(req,env);assert.equal(r.status,423);assert.equal((await r.json()).code,'BETA_PREPARATION_ONLY');assert.equal(calls,0);
 const read=await handler(new Request('https://beta.example/api/workshops'),env);assert.equal(read.status,401);assert.equal(calls,0);
});
