import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestInvoicesHandler, billingSetupEnabled } from '../server/test-invoices.mjs';
import { emptyBillingProfile } from '../server/test-invoice-model.mjs';
import { preparationBlocked } from '../server/beta-preparation.mjs';
const A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', V = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const env = { NAITEA_BETA_SETUP_ONLY: 'true', NAITEA_AUTH_ENABLED: 'true', NAITEA_PROFILE_ENABLED: 'true', NAITEA_COHORT_ACCESS_ENABLED: 'true', SUPABASE_URL: 'https://billing-setup.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30) };
const req = (body, options = {}, path = '/api/billing-profile') => new Request('https://naitea.fr' + path, { method: body ? 'POST' : 'GET', ...options, headers: { Authorization: 'Bearer a.a.a', Origin: 'https://naitea.fr', ...(body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
function fixture({ state = 'active', rows = [], result = { code: 'SAVED', version: V }, status = 200, user = { id: A }, stateOwner = A } = {}) {
  const calls = [];
  const handler = createTestInvoicesHandler({ fetchImpl: async (target, options) => {
    const url = new URL(target); calls.push({ url, options }); assert.equal(url.origin, env.SUPABASE_URL); assert.equal(options.headers.Authorization, 'Bearer a.a.a'); assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY); assert.equal(options.redirect, 'manual');
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    if (url.pathname.endsWith('/naitea_access_state')) return Response.json({ ownerId: stateOwner, status: state });
    if (url.pathname.endsWith('/naitea_billing_profiles')) { assert.equal(url.searchParams.get('professional_id'), 'eq.' + A); assert.equal(url.searchParams.get('select'), 'professional_id,details,version'); return Response.json(rows); }
    assert.equal(url.pathname, '/rest/v1/rpc/naitea_save_billing_profile'); return Response.json(result, { status });
  } }); return { handler, calls };
}
test('billing setup works with active cohort identity and a browser key, with no booking, Stripe or email secrets', async () => {
  const { handler, calls } = fixture(); const response = await handler(req(), env); assert.equal(response.status, 200); const data = await response.json(); assert.equal(data.mode, 'setup'); assert.equal(data.ownerId, A); assert.equal(data.version, null); assert.equal(data.details.siren, ''); assert.equal(data.details.taxRegime, 'unset'); assert.equal(calls.length, 3); assert.match(response.headers.get('cache-control'), /private, no-store/);
});
test('saving only calls the owner-scoped existing profile RPC and never starts a financial operation', async () => {
  const details = { ...emptyBillingProfile(), name: 'Camille Exemple', entity: 'ei' }, { handler, calls } = fixture();
  const response = await handler(req({ details, expected_version: null }), env); assert.equal(response.status, 200); assert.deepEqual(await response.json(), { code: 'SAVED', version: V, mode: 'setup' });
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { p_details: details, p_expected_version: null }); assert(!calls.some(call => /create_test_invoice|checkout|stripe|smtp|counters/.test(call.url.pathname)));
  assert.equal(preparationBlocked('/api/billing-profile', new URLSearchParams()), false);
  for (const path of ['/api/test-invoices', '/api/invoice-automation', '/api/billing-profile/delete', '/api/workshop-payment-sync', '/api/manual-receipts']) assert.equal(preparationBlocked(path, new URLSearchParams()), true);
});
test('setup cannot enable invoices through the existing handler even with financial flags enabled', async () => {
  for (const path of ['/api/test-invoices', '/api/test-invoices/' + V + '/pdf']) { const { handler, calls } = fixture(); const response = await handler(req(null, {}, path), { ...env, NAITEA_TEST_INVOICES_ENABLED: 'true', NAITEA_STRIPE_TEST_ENABLED: 'true' }); assert.equal(response.status, 423); assert.equal(calls.length, 0); }
});
test('revoked, uninvited, anonymous and mismatched accounts cannot read or save a billing identity', async () => {
  for (const changes of [{ state: 'suspended' }, { state: 'invited' }, { state: 'not_invited' }, { stateOwner: B }]) { const { handler, calls } = fixture(changes); assert.equal((await handler(req(), env)).status, 403); assert.equal(calls.length, 2); }
  const { handler, calls } = fixture({ user: { id: A, is_anonymous: true } }); assert.equal((await handler(req(), env)).status, 401); assert.equal(calls.length, 1);
});
test('cross-account profile rows and malformed saved data abort without exposing another legal identity', async () => {
  for (const rows of [[{ professional_id: B, version: V, details: { ...emptyBillingProfile(), name: 'Other professional' } }], [{ professional_id: A, version: V, details: { ...emptyBillingProfile(), secret_field: 'private' } }]]) { const { handler } = fixture({ rows }); const response = await handler(req(), env); assert.equal(response.status, 503); assert(!await response.text().then(text => /Other professional|secret_field|private/.test(text))); }
});
test('invalid inputs, owner selectors, missing auth and hostile origins never reach the provider', async () => {
  const good = { details: emptyBillingProfile(), expected_version: null };
  for (const [request, status] of [[req({ ...good, professional_id: B }), 400], [req({ ...good, details: { ...good.details, owner: B } }), 400], [req({ ...good, details: { ...good.details, siren: '123456789' } }), 400], [req(good, { headers: { Origin: 'https://other.example.test' } }), 403], [req(good, { headers: { Authorization: '' } }), 401], [req(null, {}, '/api/billing-profile?owner=' + B), 400]]) { const { handler, calls } = fixture(); assert.equal((await handler(request, env)).status, status); assert.equal(calls.length, 0); }
});
test('a concurrent edit reports a version conflict and an identical uncertain retry keeps its result', async () => {
  const input = { details: emptyBillingProfile(), expected_version: V };
  let mock = fixture({ status: 400, result: { message: 'BILLING_PROFILE_CHANGED', details: 'private database response' } }); let response = await mock.handler(req(input), env); assert.equal(response.status, 409); assert.deepEqual(await response.json(), { error: 'BILLING_PROFILE_CHANGED' });
  mock = fixture({ result: { code: 'ALREADY_SAVED', version: V } }); response = await mock.handler(req(input), env); assert.equal(response.status, 200); assert.equal((await response.json()).code, 'ALREADY_SAVED');
});
test('billing preparation is explicitly scoped to the current setup beta', () => { assert(billingSetupEnabled(env)); for (const field of ['NAITEA_BETA_SETUP_ONLY', 'NAITEA_PROFILE_ENABLED', 'NAITEA_COHORT_ACCESS_ENABLED']) assert(!billingSetupEnabled({ ...env, [field]: 'false' })); });
