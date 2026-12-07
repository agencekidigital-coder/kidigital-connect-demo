import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {domainRedirect} from '../server/domain-routing.mjs';
import {bookingConfig} from '../server/booking-config.mjs';
import {invoiceDeliveryConfig} from '../server/invoice-delivery.mjs';
import {preparationBlocked} from '../server/beta-preparation.mjs';
import tester from '../assets/tester-onboarding.js';

test('canonical www and HTTP preserve paths and public parameters with one fixed HTTPS destination',()=>{
 for(const [from,to]of [
  ['https://www.naitea.fr/pro?section=personnaliser','https://naitea.fr/pro?section=personnaliser'],
  ['http://naitea.fr/connexion.html?mode=login','https://naitea.fr/connexion.html?mode=login'],
  ['http://www.naitea.fr/professionnelle/mon-cabinet','https://naitea.fr/professionnelle/mon-cabinet'],
  ['https://www.naitea.fr/?next=https://example.test/','https://naitea.fr/?next=https://example.test/']
 ]){
  const response=domainRedirect(new Request(from));assert.equal(response.status,308);assert.equal(response.headers.get('Location'),to);assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.equal(response.headers.get('Cache-Control'),'no-store');
 }
});
test('redirects never replay a login/password form to another origin or accept Host/next as a redirect host',()=>{
 for(const method of ['POST','PATCH','DELETE']){const r=domainRedirect(new Request('https://www.naitea.fr/api/account',{method,body:'private'}));assert.equal(r.status,421);assert.equal(r.headers.get('Location'),null);}
 assert.equal(domainRedirect(new Request('https://naitea.fr/pro',{headers:{Host:'www.naitea.fr'}})),null);
 for(const host of ['naitea.fr.example.test','www.naitea.fr.example.test','naitea-beta.agence-kidigital.workers.dev','127.0.0.1'])assert.equal(domainRedirect(new Request('http://'+host+'/')),null);
});
test('the stable domain deployment enables voluntary family bookings with invitation controls and financial flags closed',()=>{
 const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url))),env=config.vars;
 for(const flag of ['NAITEA_FAMILY_PROFILE_ENABLED','NAITEA_AUTH_ENABLED','NAITEA_PROFILE_ENABLED','NAITEA_COHORT_ACCESS_ENABLED','NAITEA_WORKSHOPS_ENABLED','NAITEA_PUBLICATION_ENABLED','NAITEA_BOOKINGS_ENABLED','NAITEA_FAMILY_BOOKINGS_ENABLED','NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED'])assert.equal(env[flag],'true',flag);
 for(const flag of ['NAITEA_BETA_SETUP_ONLY','NAITEA_MANUAL_RECEIPTS_ENABLED','NAITEA_TEST_INVOICES_ENABLED','NAITEA_BOOKING_BILLING_ENABLED','NAITEA_INVOICE_AUTOMATION_ENABLED','NAITEA_INVOICE_ARCHIVE_ENABLED'])assert.equal(env[flag],'false',flag);
 assert.equal(env.NAITEA_FAMILY_TERMS_VERSION,'family-beta-2026-12-03');assert.equal(config.previews.vars.NAITEA_BETA_SETUP_ONLY,'true');
 assert.equal(config.previews.vars.SUPABASE_URL,'');assert.equal(config.previews.vars.NAITEA_AUTH_ENABLED,'false');assert.equal(config.previews.vars.NAITEA_ENVIRONMENT,'preview');assert.equal(env.NAITEA_BOOKING_ORIGIN,'https://naitea.fr');assert.equal(bookingConfig(env),null);assert.equal(invoiceDeliveryConfig(env),null);
 assert(!config.routes,'DNS attachment is a separate, reviewed step after zone import');
 for(const path of ['/api/stripe-test-connect','/api/workshop-payment-sync','/api/manual-bookings','/reservation/confirmer'])assert.equal(preparationBlocked(path,new URLSearchParams()),true);
 assert(!Object.keys(env).some(k=>k.includes('SECRET')||k.includes('PUBLISHABLE_KEY')));
});
test('signup and recovery use the exact new same-origin callback without moving accounts or carrying session fragments',()=>{
 assert.equal(tester.confirmationURL('https://naitea.fr'),'https://naitea.fr/connexion.html');assert.equal(tester.destination('https://naitea.fr','complet'),'https://naitea.fr/bienvenue.html?offre=complet');
 assert.throws(()=>tester.confirmationURL('https://naitea.fr/#access_token=private'));
 assert.throws(()=>tester.confirmationURL('http://naitea.fr'));
});
