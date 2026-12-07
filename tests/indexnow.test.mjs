import test from 'node:test';
import assert from 'node:assert/strict';
import { indexNowKeyResponse, runIndexNow, verifyIndexNowPage } from '../server/indexnow.mjs';

const origin = 'https://naitea.fr';
const home = origin + '/';
const key = 'example-key-1234567';
const env = {
  NAITEA_INDEXNOW_MODE: 'simulate', NAITEA_INDEXNOW_KEY: key, NAITEA_BOOKING_ORIGIN: origin,
  NAITEA_DYNAMIC_SITEMAP_ENABLED: 'true', NAITEA_FAMILY_PROFILE_ENABLED: 'true',
  NAITEA_AUTH_ENABLED: 'true', NAITEA_WORKSHOPS_ENABLED: 'true',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30),
  NAITEA_BOOKING_SUPABASE_SECRET: 'sb_secret_' + 's'.repeat(30),
};
const page = (url, opts = {}) => new Response('<head><link href="' + url + '" rel="canonical"></head>',
  { headers: { 'Content-Type': 'text/html', ...opts } });

test('public key is scoped to the production origin and clean URL', async () => {
  const path = '/' + key + '.txt';
  assert.equal(await indexNowKeyResponse(new Request(origin + path), env).text(), key);
  assert.equal(indexNowKeyResponse(new Request(origin + path, { method: 'HEAD' }), env).body, null);
  assert.equal(indexNowKeyResponse(new Request(origin + path + '?x=1'), env), null);
  assert.equal(indexNowKeyResponse(new Request('https://preview.workers.dev' + path), env), null);
});

test('URL checks require canonical indexable HTML and confirmed removals', async () => {
  assert.equal(await verifyIndexNowPage(page(home), home, false), true);
  assert.equal(await verifyIndexNowPage(page(origin + '/blog'), home, false), false);
  assert.equal(await verifyIndexNowPage(page(home, { 'X-Robots-Tag': 'noindex' }), home, false), false);
  assert.equal(await verifyIndexNowPage(page(home, { 'X-Robots-Tag': 'noindex' }), home, true), true);
  assert.equal(await verifyIndexNowPage(new Response('down', { status: 503 }), home, true), false);
  assert.equal(await verifyIndexNowPage(new Response('gone', { status: 404 }), home, true), true);
  assert.equal(await verifyIndexNowPage(new Response(null, { status: 308, headers: { Location: '/blog' } }), home, true), true);
  assert.equal(await verifyIndexNowPage(new Response(null, { status: 308, headers: { Location: '/blog?contact=private' } }), home, true), false);
});

test('simulation never submits, and live transport retries 429 without sending excluded paths', async () => {
  const calls = [];
  const paths = ['/', '/atelier/test-demo', '/atelier/contact-06-00-00-00-00', '/atelier/portage'];
  let attempts = 0;
  const rpc = async (_env, name, args) => {
    calls.push({ name, args });
    if (name.endsWith('snapshot')) return { observed_at: '2026-12-06T15:00:00Z', total: 3,
      rows: paths.slice(1).map(path => ({ path, fingerprint: 'a'.repeat(32) })) };
    if (name.endsWith('reconcile')) return true;
    if (name.endsWith('claim')) return paths.map((path, i) => ({ path, revision: String(i), removed: false, notify: true, attempts }));
  };
  const fetchPage = async url => page(url);
  const simulated = await runIndexNow(env, {}, { rpc, fetchPage, send() { assert.fail('simulation submitted'); } });
  assert.equal(simulated.mode, 'simulate');
  assert.equal(simulated.verified, 2);
  assert.equal(simulated.requests, 0);
  assert.equal(simulated.submitted, 0);
  assert(calls.at(-1).args.p_results.every(row => !row.submitted_at));
  assert(!calls.find(call => call.name.endsWith('reconcile')).args.p_rows['/atelier/test-demo']);
  const submissions = [];
  const live = await runIndexNow({ ...env, NAITEA_INDEXNOW_MODE: 'live' }, {}, { rpc, fetchPage,
    send(url, options) {
      submissions.push([url, JSON.parse(options.body)]);
      assert.equal(options.redirect, 'manual');
      return new Response(null, { status: 429, headers: { 'Retry-After': '7200' } });
    },
  });
  assert.equal(live.status, 429);
  assert.deepEqual(submissions[0][1].urlList, [home, origin + '/atelier/portage']);
  assert.equal(live.requests, 1);
  assert.equal(live.submitted, 2);
  const recorded = calls.at(-1).args.p_results.find(row => row.path === '/');
  assert(recorded.delay_seconds >= 7200);
  assert.equal(recorded.http_status, 429);
  assert(Number.isFinite(Date.parse(recorded.submitted_at)));
  attempts = 1;
  const retried = await runIndexNow({ ...env, NAITEA_INDEXNOW_MODE: 'live' }, {}, { rpc, fetchPage,
    send(url) {
      assert.equal(url, 'https://api.indexnow.org/indexnow');
      return new Response(null, { status: 202 });
    },
  });
  assert.equal(retried.status, 202);
  assert(calls.at(-1).args.p_results.some(row => row.result === 'http_202' && row.delay_seconds === null));
});

test('live pause keeps projecting URLs without claiming leases or contacting the provider', async () => {
  const calls = [];
  const result = await runIndexNow({ ...env, NAITEA_INDEXNOW_MODE: 'live', NAITEA_INDEXNOW_SUBMISSIONS_PAUSED: 'true' }, {}, {
    async rpc(_env, name, args) {
      calls.push(name);
      if (name.endsWith('snapshot')) return { observed_at: '2026-12-07T21:00:00Z', total: 0, rows: [] };
      assert.equal(name, 'naitea_indexnow_reconcile');
      assert('/' in args.p_rows);
      return true;
    },
    fetchPage() { assert.fail('Paused run verified a page'); },
    send() { assert.fail('Paused run called the provider'); },
  });
  assert.deepEqual(calls, ['naitea_indexnow_snapshot', 'naitea_indexnow_reconcile']);
  assert.equal(result.paused, true);
  assert.equal(result.requests, 0);
});
