import test from 'node:test';
import assert from 'node:assert/strict';
import tracking from '../assets/landing/tracking.js';
import { landingTrackingEnabled, landingPrivacyResponse } from '../server/landing-tracking.mjs';
import { legalResponse } from '../server/privacy-notice.mjs';
test('tracking is restricted to the canonical landing, excluding credentials, private referrers and every other app route', () => {
  for (const p of ['/', '/decouvrir', '/decouvrir/?utm_source=whatsapp&utm_campaign=beta-2026']) assert.equal(tracking.eligible('https://naitea.fr'+p),true,p);
  for (const p of ['/pro','/connexion.html','/familles','/professionnelle/test','/accompagnement-test-lille','/reservation/confirmer','/?email=parent%40example.test','/?access_token=secret','/#access_token=secret','/?vue=parents','/?embed=1','/?utm_source=parent%40example.test']) assert.equal(tracking.eligible('https://naitea.fr'+p),false,p);
  assert.equal(tracking.eligible('https://preview.workers.dev/'),false);
  assert.equal(tracking.eligible('https://naitea.fr/','https://naitea.fr/pro?token=private'),false);
  assert.equal(tracking.eligible('https://naitea.fr/','https://naitea.fr/familles'),false);
  assert.equal(tracking.eligible('https://naitea.fr/','https://naitea.fr/blog/article-public'),true);
  assert.equal(landingTrackingEnabled(new URL('https://naitea.fr/'),{}),false);
  assert.equal(landingTrackingEnabled(new URL('https://naitea.fr/'),{NAITEA_ENVIRONMENT:'production',NAITEA_LANDING_TRACKING_ENABLED:'true'}),true);
  assert.equal(landingTrackingEnabled(new URL('https://naitea.fr/pro'),{NAITEA_LANDING_TRACKING_ENABLED:'true'}),false);
});
test('the public landing notice describes separate purposes, cookies, withdrawal, recordings and transfers without any tracker', async () => {
  const request=new Request('https://naitea.fr/confidentialite-landing'),response=landingPrivacyResponse(request),html=await response.text();
  assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
  for (const s of ['Google Analytics','Microsoft Clarity','enregistrements','180 jours','_clck','hors de l’Espace','contact@naitea.fr','Préférences cookies']) assert(html.includes(s),s);
  assert(!/<script|<iframe/.test(html));
  assert.equal(await landingPrivacyResponse(new Request(request.url,{method:'HEAD'})).text(),'');
  const general=await legalResponse(new Request('https://naitea.fr/confidentialite'),{landingTracking:true}).text();assert(general.includes('href="/confidentialite-landing"'));assert(!general.includes('Le site n’utilise aucun traceur publicitaire ou de mesure d’audience.'));
});
