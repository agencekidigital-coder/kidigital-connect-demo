// Real local Worker/pages/API handlers, synthetic provider data only.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { build, OUTPUT } = require('../scripts/build-cloudflare.cjs');
const OUT = '/workspace/artifacts/naitea-account-data';
const A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const sdk = `const callbacks=new Set();window.__switchAccount=id=>{window.__fixtureOwner=id;for(const fn of callbacks)fn('SIGNED_OUT',null)};export function createClient(){return{auth:{getSession:async()=>({data:{session:window.__fixtureOwner?{user:{id:window.__fixtureOwner,email:'pro@example.test'},access_token:window.__fixtureOwner==='${A}'?'a.a.a':'b.b.b'}:null}}),getUser:async()=>({data:{user:window.__fixtureOwner?{id:window.__fixtureOwner,email:'pro@example.test'}:null}}),onAuthStateChange:fn=>{callbacks.add(fn);return{data:{subscription:{unsubscribe(){callbacks.delete(fn)}}}}},signOut:async()=>{window.__switchAccount(null);return{error:null}}}}}`;
(async () => {
  build(); fs.mkdirSync(OUT, { recursive: true });
  const worker = (await import('../cloudflare/worker.mjs')).default;
  const { createAccountExportHandler } = await import('../server/account-export.mjs');
  const { createAccountHandler } = await import('../server/account-profile.mjs');
  const { createTestInvoicesHandler } = await import('../server/test-invoices.mjs');
  const { emptyBillingProfile } = await import('../server/test-invoice-model.mjs');
  const env = { NAITEA_BETA_SETUP_ONLY: 'true', NAITEA_AUTH_ENABLED: 'true', NAITEA_PROFILE_ENABLED: 'true', NAITEA_COHORT_ACCESS_ENABLED: 'true', NAITEA_WORKSHOPS_ENABLED: 'true', NAITEA_PUBLICATION_ENABLED: 'true', SUPABASE_URL: 'https://fixtureproject.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30) };
  let hold = false, release, held;
  const calls = [], billingProfiles = new Map();
  const provider = async (target, options) => {
    const url = new URL(target), owner = options.headers.Authorization === 'Bearer a.a.a' ? A : B; calls.push(url.pathname);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: owner, email: owner === A ? 'a@example.test' : 'b@example.test' });
    if (url.pathname.endsWith('/naitea_access_state')) return Response.json({ ownerId: owner, status: 'active' });
    if (url.pathname.endsWith('/naitea_billing_profiles')) { assert.equal(url.searchParams.get('professional_id'), 'eq.' + owner); return Response.json(billingProfiles.has(owner) ? [{ professional_id: owner, ...billingProfiles.get(owner) }] : []); }
    if (url.pathname.endsWith('/naitea_save_billing_profile')) { const input = JSON.parse(options.body), previous = billingProfiles.get(owner); if (input.p_expected_version !== (previous?.version || null)) return Response.json({ message: 'BILLING_PROFILE_CHANGED' }, { status: 400 }); const version = require('node:crypto').randomUUID(); billingProfiles.set(owner, { details: input.p_details, version }); return Response.json({ code: 'SAVED', version }); }
    if (url.pathname.endsWith('/naitea_profiles')) return Response.json([{ id: owner, full_name: owner === A ? 'Camille Exemple' : 'Lou Exemple', business_name: owner === A ? 'Activité A' : 'Activité B', profile_details: { job: 'Accompagnante' } }]);
    assert.equal(url.searchParams.get('professional_id'), 'eq.' + owner);
    if (url.pathname.endsWith('/naitea_services')) { if (hold) { hold = false; held?.(); await new Promise(resolve => release = resolve); } return Response.json([{ id: owner, professional_id: owner, title: owner === A ? 'Accompagnement A' : 'Accompagnement B' }]); }
    return Response.json([]);
  };
  const exporter = createAccountExportHandler({ fetchImpl: provider }), account = createAccountHandler({ fetchImpl: provider }), billing = createTestInvoicesHandler({ fetchImpl: provider });
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
  env.ASSETS = { fetch: async request => { const name = path.resolve(OUTPUT, '.' + new URL(request.url).pathname); if (!name.startsWith(OUTPUT + '/') || !fs.existsSync(name) || !fs.statSync(name).isFile()) return new Response(null, { status: 404 }); return new Response(fs.readFileSync(name), { headers: { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' } }); } };
  const server = http.createServer(async (req, res) => {
    try { const chunks = []; for await (const part of req) chunks.push(part); const body = Buffer.concat(chunks); if (body.length > 20000) throw Error('Fixture body exceeded limit'); const url = 'http://127.0.0.1:' + server.address().port + req.url, request = new Request(url, { method: req.method, headers: req.headers, ...(body.length ? { body } : {}) }), pathname = new URL(url).pathname;
      let response;
      if (pathname === '/api/account/export') response = await exporter(request, env);
      else if (pathname === '/api/account') response = await account(request, env);
      else if (pathname === '/api/billing-profile') response = await billing(request, env);
      else if (pathname === '/api/access') { const owner = req.headers.authorization === 'Bearer a.a.a' ? A : B; response = Response.json({ ownerId: owner, status: 'active', enforced: true, isFounder: false, mfaRequired: false }); }
      else response = await worker.fetch(request, env, {});
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) { res.writeHead(500); res.end(); console.error(error.message); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const errors = [], external = [], reports = [];
  try {
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }, { width: 320, height: 812 }]) {
      const context = await browser.newContext({ viewport, locale: 'fr-FR', acceptDownloads: true });
      await context.addInitScript(A => { window.__fixtureOwner = location.pathname === '/connexion.html' ? null : A; localStorage.setItem('kidigital-connect-v1', 'UNTOUCHED'); }, A);
      await context.route('**/*', route => { const url = new URL(route.request().url()); if (url.hostname === '127.0.0.1') return route.continue(); if (url.hostname === 'cdn.jsdelivr.net') return route.fulfill({ contentType: 'text/javascript', body: sdk }); external.push(url.origin); return route.abort(); });
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      for (const legal of ['/confidentialite', '/informations-legales']) { const response = await page.goto(base + legal); assert.equal(response.status(), 200); await page.getByText('94366622200014', { exact: false }).waitFor(); assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)); await page.screenshot({ path: OUT + '/' + legal.slice(1) + '-' + viewport.width + '.png', fullPage: true }); }
      await page.goto(base + '/connexion.html?mode=signup'); await page.getByRole('link', { name: 'Comment tes données sont utilisées et quels sont tes droits' }).waitFor();
      await page.goto(base + '/compte#mes-donnees'); await page.getByRole('button', { name: 'Exporter ma configuration', exact: true }).waitFor();
      const downloadPromise = page.waitForEvent('download'); await page.getByRole('button', { name: 'Exporter ma configuration', exact: true }).click(); const download = await downloadPromise;
      const content = JSON.parse(fs.readFileSync(await download.path(), 'utf8')); assert.equal(content.profile.id, A); assert.equal(content.services[0].title, 'Accompagnement A'); assert.equal(content.scope.photo_files, false);
      await page.getByText('Ton export est prêt.', { exact: false }).waitFor(); assert.equal(await page.evaluate(() => localStorage.getItem('kidigital-connect-v1')), 'UNTOUCHED'); assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
      await page.screenshot({ path: OUT + '/mes-donnees-' + viewport.width + '.png', fullPage: true });
      if (viewport.width === 1440) {
        let downloads = 0; page.on('download', () => downloads++); hold = true; const pending = new Promise(resolve => held = resolve);
        await page.getByRole('button', { name: 'Exporter ma configuration', exact: true }).click(); await pending;
        await page.evaluate(B => window.__switchAccount(B), B); await page.locator('#accountBusinessName').waitFor(); await page.waitForFunction(() => document.getElementById('accountBusinessName').value === 'Activité B'); release();
        await page.waitForTimeout(150); assert.equal(downloads, 0, 'response from previous account never downloads');
        const nextDownload = page.waitForEvent('download'); await page.getByRole('button', { name: 'Exporter ma configuration', exact: true }).click(); const second = await nextDownload;
        assert.equal(JSON.parse(fs.readFileSync(await second.path(), 'utf8')).profile.id, B);
        await page.evaluate(() => window.__switchAccount(null)); await page.locator('#accountDataPanel').waitFor({ state: 'hidden' });
      }
      await page.goto(base + '/parametres-facturation'); await page.locator('#billingSetupForm').waitFor({ state: 'visible' });
      await page.locator('[name=name]').fill('Camille Facturation ' + viewport.width); await page.locator('[name=entity]').selectOption('ei'); await page.locator('[name=siren]').fill('732829320'); await page.locator('[name=street]').fill('1 rue de l’Exemple'); await page.locator('[name=postalCode]').fill('59000'); await page.locator('[name=city]').fill('Lille'); await page.locator('[name=email]').fill('camille@example.test'); await page.locator('[name=taxRegime]').selectOption('franchise');
      assert.match(await page.locator('[name=exemption]').inputValue(), /293 B/); await page.getByRole('button', { name: 'Enregistrer mes informations', exact: true }).click(); await page.getByText('Informations de facturation enregistrées.', { exact: false }).waitFor();
      await page.reload(); await page.locator('#billingSetupForm').waitFor({ state: 'visible' }); assert.equal(await page.locator('[name=name]').inputValue(), 'Camille Facturation ' + viewport.width); assert.equal(await page.locator('[name=taxRegime]').inputValue(), 'franchise');
      assert(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)); await page.screenshot({ path: OUT + '/preparation-facturation-' + viewport.width + '.png', fullPage: true });
      if (viewport.width === 1440) { await page.evaluate(B => window.__switchAccount(B), B); await page.waitForFunction(() => document.querySelector('[name=name]').value === '' && !document.getElementById('billingSetupForm').hidden); assert.equal(await page.locator('[name=siren]').inputValue(), ''); }
      reports.push({ viewport, legal_pages: true, signup_privacy_link: true, export_download: true, billing_saved_and_reloaded: true, no_horizontal_overflow: true }); await context.close();
    }
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    assert(!calls.some(path => /create_test_invoice|checkout|stripe|smtp/.test(path)));
    const result = { status: 'passed', source: 'local Worker and real account/export/billing handlers with synthetic provider data', reports, account_switch_protected: true, real_provider_writes: 0, real_emails: 0, real_payments: 0 };
    fs.writeFileSync(OUT + '/report.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
  } catch (error) { for (const context of browser.contexts()) for (const page of context.pages()) { console.error({ url: page.url(), body: (await page.locator('body').innerText()).slice(-1800) }); await page.screenshot({ path: OUT + '/failure.png', fullPage: true }).catch(() => {}); } throw error; }
  finally { release?.(); await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
