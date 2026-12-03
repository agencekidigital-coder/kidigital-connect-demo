import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountExportHandler } from '../server/account-export.mjs';
import { legalResponse, PRIVACY_VERSION, privacyPage } from '../server/privacy-notice.mjs';
import { emptyBillingProfile } from '../server/test-invoice-model.mjs';

const A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const env = { NAITEA_AUTH_ENABLED: 'true', NAITEA_PROFILE_ENABLED: 'true', NAITEA_COHORT_ACCESS_ENABLED: 'true', SUPABASE_URL: 'https://export-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30) };
const token = Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: B })).toString('base64url') + '.fixture';
const json = (body, status = 200) => Response.json(body, { status });
const req = (options = {}, suffix = '') => new Request('https://naitea.fr/api/account/export' + suffix, { ...options, headers: { Authorization: 'Bearer ' + token, ...options.headers } });
function fixture({ rows, profiles, states = ['active', 'active'], providerFailure } = {}) {
  const calls = [];
  const handler = createAccountExportHandler({ fetchImpl: async (target, options) => {
    const url = new URL(target); calls.push({ url, options });
    assert.equal(url.origin, env.SUPABASE_URL); assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY); assert.equal(options.redirect, 'manual');
    if (providerFailure && url.pathname.includes(providerFailure)) return new Response('provider-private-response', { status: 500 });
    if (url.pathname === '/auth/v1/user') return json({ id: A, email: 'a@example.test', raw_app_meta_data: { secret: 'private' } });
    if (url.pathname.endsWith('/naitea_access_state')) return json({ ownerId: A, status: states.shift() || 'suspended' });
    if (url.pathname.endsWith('/naitea_profiles')) { assert.equal(url.searchParams.get('id'), 'eq.' + A); assert.equal(url.searchParams.get('limit'), '2'); return json(profiles || [{ id: A, full_name: 'Camille', profile_details: { job: 'Accompagnante' }, business_name: 'Activité A', unrequested_secret: 'private' }]); }
    if (url.pathname.endsWith('/naitea_billing_profiles')) { assert.equal(url.searchParams.get('professional_id'), 'eq.' + A); assert.equal(url.searchParams.get('select'), 'professional_id,details'); return json([{ professional_id: A, details: { ...emptyBillingProfile(), name: 'Camille Exemple', siren: '732829320' } }]); }
    assert.equal(url.searchParams.get('professional_id'), 'eq.' + A); assert.equal(url.searchParams.get('order'), 'id.asc'); assert.notEqual(url.searchParams.get('select'), '*');
    assert(!/families|bookings|invoices|payments|sessions|mfa/.test(url.pathname));
    if (rows) return json(rows(url));
    return json(url.pathname.endsWith('/naitea_services') ? [{ id: A, professional_id: A, title: 'Portage', customer_email: 'private-family@example.test' }] : []);
  } });
  return { handler, calls };
}

test('configuration export uses verified identity, explicit columns, current cohort access and user RLS', async () => {
  const { handler, calls } = fixture(); const response = await handler(req(), env); assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /^attachment; filename="naitea-ma-configuration-\d{4}-\d{2}-\d{2}\.json"$/);
  assert.match(response.headers.get('cache-control'), /private, no-store/); assert.equal(response.headers.get('vary'), 'Authorization'); assert.equal(response.headers.get('access-control-allow-origin'), null);
  const value = await response.json(); assert.equal(value.profile.id, A); assert.equal(value.account.email, 'a@example.test'); assert.equal(value.services[0].title, 'Portage'); assert.equal(value.privacy_notice_version, PRIVACY_VERSION);
  assert.equal(value.scope.photo_files, false); assert.equal(value.scope.family_data, false);
  for (const text of [token, env.SUPABASE_PUBLISHABLE_KEY, 'unrequested_secret', 'customer_email', 'private-family', 'raw_app_meta_data']) assert(!JSON.stringify(value).includes(text));
  assert.equal(calls.filter(call => call.url.pathname.endsWith('/naitea_access_state')).length, 2);
  assert.equal(value.billing_profile.siren, '732829320'); assert.equal(calls.length, 9);
});

test('pagination includes all rows and never silently truncates at provider page size', async () => {
  const { handler, calls } = fixture({ rows: url => url.pathname.endsWith('/naitea_services') ? Array.from({ length: Number(url.searchParams.get('offset')) === 0 ? 100 : 1 }, (_, index) => ({ id: '00000000-0000-4000-8000-' + String(index + Number(url.searchParams.get('offset'))).padStart(12, '0'), professional_id: A, title: 'Séance ' + index })) : [] });
  const response = await handler(req(), env); assert.equal(response.status, 200); assert.equal((await response.json()).services.length, 101);
  assert.deepEqual(calls.filter(call => call.url.pathname.endsWith('/naitea_services')).map(call => call.url.searchParams.get('offset')), ['0', '100']);
});

test('another owner in a malformed provider response aborts export without leaking any configuration', async () => {
  for (const settings of [{ rows: () => [{ id: A, professional_id: B, title: 'Other professional private data' }] }, { profiles: [{ id: B, full_name: 'Other owner private' }] }]) {
    const { handler } = fixture(settings); const response = await handler(req(), env); assert([403, 503].includes(response.status)); const text = await response.text(); assert(!text.includes('Other')); assert(!text.includes('services'));
  }
});

test('pending, uninvited and revoked accounts cannot export, including revocation during reading', async () => {
  for (const states of [['not_invited'], ['invited'], ['suspended'], ['active', 'suspended']]) { const { handler, calls } = fixture({ states }); const response = await handler(req(), env); assert.equal(response.status, 403); assert(!await response.text().then(text => text.includes('Camille'))); if (states.length === 0 && calls.length === 2) assert.equal(calls.length, 2); }
});

test('query selectors, cross-origin requests, unsupported methods and invalid credentials stop before provider access', async () => {
  for (const [options, suffix, status] of [[{}, '?owner=' + B, 400], [{}, '?', 400], [{ method: 'POST' }, '', 405], [{ headers: { Origin: 'https://other.example.test' } }, '', 403], [{ headers: { 'Sec-Fetch-Site': 'cross-site' } }, '', 403], [{ headers: { Authorization: '' } }, '', 401], [{ headers: { Authorization: 'Bearer sb_secret_fixture' } }, '', 401]]) {
    const { handler, calls } = fixture(); assert.equal((await handler(req(options, suffix), env)).status, status); assert.equal(calls.length, 0);
  }
});

test('all configuration gates are required and no privileged key is accepted as browser configuration', async () => {
  for (const field of ['NAITEA_AUTH_ENABLED', 'NAITEA_PROFILE_ENABLED', 'NAITEA_COHORT_ACCESS_ENABLED', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']) { const { handler, calls } = fixture(); assert.equal((await handler(req(), { ...env, [field]: '' })).status, 423); assert.equal(calls.length, 0); }
  const { handler, calls } = fixture(); assert.equal((await handler(req(), { ...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_' + 's'.repeat(30) })).status, 423); assert.equal(calls.length, 0);
});

test('oversized collections and provider errors return a failure document rather than a partial export', async () => {
  const large = fixture({ rows: () => Array.from({ length: 100 }, (_, index) => ({ id: '00000000-0000-4000-8000-' + String(index).padStart(12, '0'), professional_id: A })) });
  let response = await large.handler(req(), env); assert.equal(response.status, 413); assert(!await response.text().then(text => text.includes('"services"')));
  const unavailable = fixture({ providerFailure: '/naitea_services' }); response = await unavailable.handler(req(), env); assert.equal(response.status, 503); assert(!await response.text().then(text => /provider-private-response|Camille/.test(text)));
});

test('HEAD validates identity and active access without collecting configuration rows', async () => { const { handler, calls } = fixture(); const response = await handler(req({ method: 'HEAD' }), env); assert.equal(response.status, 200); assert.equal(await response.text(), ''); assert.equal(calls.length, 2); });

test('privacy and business pages are public, script-free, branded and describe the actual restricted beta', async () => {
  for (const path of ['/confidentialite', '/informations-legales']) {
    const response = legalResponse(new Request('https://naitea.fr' + path)); assert.equal(response.status, 200); const html = await response.text(); assert.match(html, /94366622200014/); assert.match(html, /31 rue Verte, 59710 Ennevelin/); assert.match(html, /contact@naitea.fr/); assert(!html.includes('<script')); assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  }
  const content = privacyPage(); assert.match(content, /hors de l’Espace économique européen/); assert.match(content, /restent à finaliser/); assert.match(content, /180 jours/); assert.match(content, /supprimer|suppression|effacement/); assert.match(content, /CNIL/); assert.match(content, /mailto:/); assert(!/100 % conforme|certifié RGPD/i.test(content));
  assert.equal(legalResponse(new Request('https://naitea.fr/confidentialite', { method: 'POST' })).status, 405);
  assert.equal(await legalResponse(new Request('https://naitea.fr/confidentialite', { method: 'HEAD' })).text(), '');
});
