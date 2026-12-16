// Local browser fixtures only: no real account, payment, email or provider request.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4194';
if (!['127.0.0.1', 'localhost'].includes(new URL(BASE).hostname)) throw Error('This fixture test is local only.');
const OUT = process.env.ARTIFACT_DIR || '/workspace/artifacts/naitea-payment-notifications';
const A = { id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', email: 'a@example.test' };
const B = { id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', email: 'b@example.test' };
const bookingA = 'cccccccc-cccc-4ccc-cccc-cccccccccccc';
const workshopA = 'dddddddd-dddd-4ddd-dddd-dddddddddddd';
const bookingB = 'eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee';
const newBookingA = 'ffffffff-ffff-4fff-ffff-ffffffffffff';
const maliciousTitle = '<img src=x onerror="window.__notificationXss=1"> Massage bébé A';
function notification(kind, bookingId, title, amountCents, balanceDueCents, occurredAt = '2026-11-29T10:30:00Z') {
  return { id: kind + ':' + bookingId, kind, bookingId, title, amountCents, balanceDueCents, occurredAt, startsAt: '2026-12-06T10:00:00Z' };
}
const noticesA = [notification('appointment', bookingA, 'Massage bébé A', 5000, 0), notification('workshop', workshopA, 'Atelier portage A', 1500, 3500, '2026-11-29T09:00:00Z')];
const noticesB = [notification('appointment', bookingB, 'Accompagnement sommeil B', 4000, 0)];
const sdk = `
export function createClient(){
  const f=window.__paymentFixture, callbacks=new Set();
  const session=()=>f.user?{user:f.user,access_token:f.user.id.startsWith('a')?'a.a.a':'b.b.b'}:null;
  window.__paymentAuthChange=(user,event)=>{f.user=user;for(const fn of [...callbacks])fn(event||(user?'SIGNED_IN':'SIGNED_OUT'),session());};
  function query(table){
    let one=false;
    const q=new Proxy({}, {get(_,name){
      if(name==='then')return (resolve,reject)=>Promise.resolve({data:one?(table==='naitea_profiles'?{id:f.user?.id,full_name:f.user?.id.startsWith('a')?'Professionnelle A':'Professionnelle B'}:null):[],count:0,error:null}).then(resolve,reject);
      return (...args)=>{if(name==='maybeSingle'||name==='single')one=true;return q;};
    }});return q;
  }
  return {auth:{
    getSession:async()=>({data:{session:session()},error:null}),
    getUser:async()=>({data:{user:structuredClone(f.user)},error:null}),
    onAuthStateChange:fn=>{callbacks.add(fn);return {data:{subscription:{unsubscribe(){callbacks.delete(fn);}}}};},
    signOut:async()=>{window.__paymentAuthChange(null);return {error:null};}
  },from:table=>query(table),rpc:async name=>({data:name==='naitea_my_agenda'?{appointments:[],availability:[],closed_days:[]}:[],error:null}),
    storage:{from:()=>({list:async()=>({data:[],error:null}),download:async()=>({data:null,error:null})})}};
}`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  const results = [], errors = [], forbidden = [], writes = [], contexts = [];
  const centre = page => page.locator('#naiteaPaymentNotifications');
  const bell = page => page.locator('.v8-bell[data-private-notifications="open"]:visible').first();
  async function fixture(viewport) {
    const context = await browser.newContext({ viewport, locale: 'fr-FR', timezoneId: 'Europe/Paris' }); contexts.push(context);
    await context.addInitScript(user => { window.__paymentFixture = { user }; }, A);
    const records = [];
    let nextStatus = 200, held = false, release, overrideOwner = null;
    const byOwner = { [A.id]: structuredClone(noticesA), [B.id]: structuredClone(noticesB) };
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push({ method: request.method(), path: url.pathname });
      if (url.origin === 'https://cdn.jsdelivr.net') return route.fulfill({ contentType: 'text/javascript', body: sdk });
      if (url.origin !== new URL(BASE).origin) { forbidden.push({ origin: url.origin, path: url.pathname }); return route.abort(); }
      if (url.pathname === '/api/deployment') return route.fulfill({ json: { accountProfile: true, workshopPersistence: true, workshopPublication: true, realBookings: true, workshopCheckoutConfigured: false, familyBeta: true, familyStripeTest: true, familyCheckoutTest: true, giftCheckoutTest: true, liveFamilyCheckout: false } });
      if (url.pathname === '/api/public-config') return route.fulfill({ json: { url: 'https://fixtureproject.supabase.co', publishableKey: 'sb_publishable_' + 'p'.repeat(30) } });
      if (url.pathname === '/api/workshops') return route.fulfill({ json: { workshops: [] } });
      if (url.pathname === '/api/payment-notifications') {
        const token = (request.headers().authorization || '').replace(/^Bearer /, ''), owner = token === 'a.a.a' ? A.id : token === 'b.b.b' ? B.id : null;
        records.push({ method: request.method(), owner });
        const status = nextStatus, body = { ownerId: overrideOwner || owner, mode: 'test', notifications: structuredClone(byOwner[owner] || []), hasMore: false }; overrideOwner = null;
        if (held) { held = false; await new Promise(resolve => { release = resolve; }); }
        try { return await route.fulfill({ status, json: status === 200 ? body : { error: 'FIXTURE_UNAVAILABLE' } }); }
        catch (error) { if (!/closed|handled|cancel|abort|not found|not exist/i.test(error.message)) throw error; return; }
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 423, json: { error: 'FIXTURE_DISABLED' } });
      return route.continue();
    });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    return { page, records, byOwner, setStatus: value => { nextStatus = value; }, holdNext: () => { held = true; release = null; }, isHeld: () => typeof release === 'function', release: () => release?.(), overrideOwner: id => { overrideOwner = id; } };
  }
  try {
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      const f = await fixture(viewport), page = f.page;
      const response = await page.goto(BASE + '/pro', { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      await bell(page).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('.v8-bell[data-private-notifications="open"]')].some(n => n.getAttribute('aria-label')?.includes('2')));
      assert.equal(await page.locator('.v8-bell[data-v8="notifications"]').count(), 0);
      await bell(page).click(); await centre(page).waitFor();
      assert.equal(await centre(page).locator('[data-payment-notification-id]').count(), 2);
      assert.match(await centre(page).innerText(), /test/i);
      assert.match(await centre(page).innerText(), /50(?:,00)?[\s\u00a0\u202f]*€/);
      assert.match(await centre(page).innerText(), /35(?:,00)?[\s\u00a0\u202f]*€/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      const modal = page.locator('#modalHost').getByRole('region', { name: 'Notifications' });
      assert.equal(await modal.evaluate(el => el.scrollWidth > el.clientWidth + 1), false);
      await page.screenshot({ path: path.join(OUT, 'notifications-' + viewport.width + '.png') });
      f.byOwner[A.id][0].title = maliciousTitle;
      await page.locator('[data-private-notifications="refresh"]').click();
      await centre(page).getByText(maliciousTitle, { exact: true }).waitFor();
      assert.equal(await centre(page).locator('img').count(), 0);
      assert.equal(await page.evaluate(() => window.__notificationXss), undefined);
      await page.locator('[data-private-notifications="read-one"][data-id="appointment:' + bookingA + '"]').click();
      await page.waitForFunction(() => [...document.querySelectorAll('.v8-bell[data-private-notifications="open"]')].some(n => n.getAttribute('aria-label')?.includes('1')));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => [...document.querySelectorAll('.v8-bell[data-private-notifications="open"]')].some(n => n.getAttribute('aria-label')?.includes('1')));
      await bell(page).click(); await centre(page).waitFor();
      await page.locator('[data-private-notifications="read-all"]').click();
      await page.waitForFunction(() => [...document.querySelectorAll('.v8-bell[data-private-notifications="open"]')].some(n => n.getAttribute('aria-label')?.includes('0')));
      const newPayment = notification('appointment', newBookingA, 'Nouveau paiement A', 900, 0, '2026-11-29T11:00:00Z');
      f.byOwner[A.id].push(newPayment, structuredClone(newPayment));
      await page.locator('[data-private-notifications="refresh"]').click();
      await page.waitForFunction(() => [...document.querySelectorAll('.v8-bell[data-private-notifications="open"]')].some(n => n.getAttribute('aria-label')?.includes('1')));
      assert.equal(await centre(page).locator('[data-payment-notification-id]').count(), 3);
      await page.locator('#naiteaPaymentNotificationsStatus').getByText(/nouveau paiement/i).waitFor();
      await page.evaluate(user => window.__paymentAuthChange(user), B);
      await centre(page).waitFor({ state: 'hidden' });
      await page.waitForFunction(() => [...document.querySelectorAll('.v8-bell[data-private-notifications="open"]')].some(n => n.getAttribute('aria-label')?.includes('1')));
      await bell(page).click(); await centre(page).waitFor();
      assert.match(await centre(page).innerText(), /Accompagnement sommeil B/);
      assert.doesNotMatch(await centre(page).innerText(), /Massage bébé A|Atelier portage A/);
      // A provider response carrying the wrong owner must never be displayed.
      f.overrideOwner(A.id);
      await page.locator('[data-private-notifications="refresh"]').click();
      await centre(page).getByText(/indisponib|impossible|réess|chargement.*échou|non confirm/i).first().waitFor();
      assert.doesNotMatch(await centre(page).innerText(), /Massage bébé A/);
      f.setStatus(503);
      await page.locator('[data-private-notifications="refresh"]').click();
      await centre(page).getByText(/indisponib|impossible|réess|chargement.*échou|non confirm/i).first().waitFor();
      assert.doesNotMatch(await centre(page).innerText(), /Aucun paiement/);
      f.setStatus(200);
      await page.locator('[data-private-notifications="refresh"]').click();
      await centre(page).getByText('Accompagnement sommeil B', { exact: true }).waitFor();
      f.setStatus(423);
      await page.locator('[data-private-notifications="refresh"]').click();
      await centre(page).getByText(/ne sont pas activées/).waitFor();
      assert.doesNotMatch(await centre(page).innerText(),/Aucun débit|Accompagnement sommeil B|Aucun paiement|Impossible de charger/);
      f.setStatus(200);
      const gift = notification('gift', newBookingA, 'Bon à offrir', 7500, 0);
      gift.startsAt = null;
      const refund = notification('workshop', workshopA, 'Atelier remboursé', 2000, 0);
      refund.id = 'refund:' + refund.id; refund.refunded = true;
      const appointment = {
        id: 'live:booking:appointment:' + bookingA, bookingId: bookingA, kind: 'appointment',
        type: 'booking', isTest: false, title: 'Rendez-vous réglé sur place',
        startsAt: '2026-12-03T10:00:00Z', occurredAt: '2026-11-29T11:00:00Z'
      };
      const workshop = {
        ...appointment, id: 'booking:workshop:' + workshopA, bookingId: workshopA,
        kind: 'workshop', isTest: true, title: 'Inscription à un atelier de test'
      };
      f.byOwner[B.id] = [gift, refund, appointment, workshop];
      await page.locator('[data-private-notifications="refresh"]').click();
      await centre(page).getByText(/Bon cadeau acheté/).waitFor();
      await centre(page).getByText(/Remboursement confirmé/).waitFor();
      await centre(page).getByText('Réservation d’accompagnement confirmée',{exact:true}).waitFor();
      await centre(page).getByText('Réservation d’atelier confirmée (test)',{exact:true}).waitFor();
      assert.equal(await centre(page).locator('a[href="/paiements-test#giftCheckoutSection"]').count(), 1);
      assert.equal(await modal.evaluate(el => el.scrollWidth > el.clientWidth + 1), false);
      // An old account's response may finish after sign-out; it must remain hidden.
      f.holdNext();
      await page.locator('[data-private-notifications="refresh"]').click();
      await page.waitForFunction(() => true);
      for (let attempts = 0; !f.isHeld() && attempts < 30; attempts++) await new Promise(resolve => setTimeout(resolve, 25));
      assert(f.isHeld());
      await page.evaluate(() => window.__paymentAuthChange(null));
      await centre(page).waitFor({ state: 'hidden' });
      f.release();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await bell(page).click(); await centre(page).waitFor();
      assert.doesNotMatch(await centre(page).innerText(), /Accompagnement sommeil B|Massage bébé A|Atelier portage A/);
      const values = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => /notification/i.test(key))));
      assert(!JSON.stringify(values).includes(maliciousTitle));
      assert(!JSON.stringify(values).includes('Accompagnement sommeil B'));
      assert(!JSON.stringify(values).includes('5000'));
      assert(f.records.every(r => r.method === 'GET' && [A.id, B.id].includes(r.owner)));
      results.push({ viewport, route: '/pro', checks: ['private-centre', 'test-label', 'amounts-and-balance', 'xss-safe', 'read-persistence', 'new-payment-announcement', 'disabled-feed', 'gift-and-refund', 'duplicates-deduplicated', 'account-isolation', 'wrong-owner-rejected', 'api-failure-visible', 'late-logout-response-rejected', 'ids-only-local-storage', 'responsive'], requests: f.records.length });
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(forbidden, []);
    assert.deepEqual(writes, []);
    const report = { status: 'passed', integration: 'full /pro page with mocked SDK and notification API', results, errors, forbidden, writes };
    fs.writeFileSync(path.join(OUT, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } finally { for (const context of contexts) await context.close(); await browser.close(); }
})().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
