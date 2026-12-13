const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build, OUTPUT } = require('../scripts/build-cloudflare.cjs');
const { legacyDestination } = require('../assets/cloudflare-links.js');
let worker, manifest;
before(async () => { manifest = build(); worker = (await import('../cloudflare/worker.mjs')).default; });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp4': 'video/mp4', '.vtt': 'text/vtt' };
function environment(extra = {}) {
  return { ASSETS: { async fetch(request) {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    const file = path.resolve(OUTPUT, '.' + pathname);
    if (!file.startsWith(OUTPUT + '/') || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Missing', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : fs.readFileSync(file), { headers: { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', ETag: '"fixture"' } });
  } }, ...extra };
}
const request = (p, env, method = 'GET') => worker.fetch(new Request('https://naitea-beta.example' + p, { method }), environment(env), { waitUntil() {} });

test('gift payment receipts are private and cannot be framed; public templates keep their iframe and test APIs stay closed by default',async()=>{
 const get=p=>worker.fetch(new Request('https://naitea.fr'+p),environment(),{});
 const ordinary=await get('/bon-cadeau.html');assert.equal(ordinary.status,200);assert.match(ordinary.headers.get('Content-Security-Policy'),/frame-ancestors https:/);assert.equal(ordinary.headers.get('X-Frame-Options'),null);
 const receipt=await get('/bon-cadeau.html?suivi='+'a'.repeat(64));assert.equal(receipt.status,200);assert.match(receipt.headers.get('Cache-Control'),/no-store/);assert.match(receipt.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);assert.match(receipt.headers.get('Content-Security-Policy'),/script-src 'self' https:\/\/challenges.cloudflare.com/);assert.equal(receipt.headers.get('X-Frame-Options'),'DENY');assert.equal(receipt.headers.get('Referrer-Policy'),'no-referrer');assert.doesNotMatch(await receipt.text(),/googletagmanager|clarity\.ms|supabase-js/);
 const use=await get('/bon-cadeau.html?suivi='+'a'.repeat(64)+'&parcours=utiliser');assert.equal(use.status,200);assert.equal(use.headers.get('X-Frame-Options'),'DENY');assert.match(use.headers.get('Cache-Control'),/no-store/);
 for(const path of ['/bon-cadeau.html?suivi=forged','/bon-cadeau.html?suivi='+'a'.repeat(64)+'&embed=1','/bon-cadeau.html?suivi='+'a'.repeat(64)+'&offre=forged','/bon-cadeau.html?suivi='+'a'.repeat(64)+'&parcours=forged','/bon-cadeau.html?suivi='+'a'.repeat(64)+'&suivi='+'a'.repeat(64)])assert.equal((await get(path)).status,400);
 for(const path of ['/api/gift-payments','/api/gift-booking-payments']){const r=await get(path);assert.equal(r.status,423);assert.equal((await r.json()).code,'DISABLED');const blocked=await worker.fetch(new Request('https://naitea.fr'+path),environment({NAITEA_BETA_SETUP_ONLY:'true'}),{});assert.equal(blocked.status,423);assert.equal((await blocked.json()).code,'BETA_PREPARATION_ONLY');}
});

test('only the production marketing landing receives the tracking switch; shared, account and preview pages never do', async () => {
 const env=environment({NAITEA_ENVIRONMENT:'production',NAITEA_LANDING_TRACKING_ENABLED:'true'}),ctx={waitUntil(){}};
 for(const p of ['/','/decouvrir']){const r=await worker.fetch(new Request('https://naitea.fr'+p),env,ctx);assert.equal(r.status,200);assert.match(await r.text(),/name="naitea-landing-tracking" content="enabled"/);assert.match(r.headers.get('Content-Security-Policy'),/connect-src[^;]*clarity/);assert.equal(r.headers.get('Referrer-Policy'),'no-referrer');}
 for(const url of ['https://naitea-beta.example/','https://naitea.fr/pro','https://naitea.fr/familles','https://naitea.fr/?vue=parents','https://naitea.fr/connexion.html']){const r=await worker.fetch(new Request(url),env,ctx);assert.doesNotMatch(await r.text(),/name="naitea-landing-tracking" content="enabled"/);}
 const disabled=await worker.fetch(new Request('https://naitea.fr/'),environment({NAITEA_ENVIRONMENT:'production'}),ctx);assert.doesNotMatch(await disabled.text(),/name="naitea-landing-tracking" content="enabled"/);
 const legal=await worker.fetch(new Request('https://naitea.fr/confidentialite-landing'),env,ctx);assert.equal(legal.status,200);assert.match(legal.headers.get('Content-Security-Policy'),/default-src 'none'/);assert.doesNotMatch(await legal.text(),/<script/);
});

test('configuration beta closes family and financial routes before handlers even with pilot flags present',async()=>{
  const env={NAITEA_BETA_SETUP_ONLY:'true',NAITEA_AUTH_ENABLED:'true',NAITEA_PROFILE_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',NAITEA_BOOKINGS_ENABLED:'true',NAITEA_STRIPE_TEST_ENABLED:'true',NAITEA_WORKSHOP_CHECKOUT_TEST_ENABLED:'true',SUPABASE_URL:'https://exampleproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)};
  const flags=await(await request('/api/deployment',env)).json();
  for(const key of ['professionalSetup','servicePersistence','publicProfilePersistence','workshopPersistence','accountProfile','professionalDataExport','billingProfileSetup'])assert.equal(flags[key],true,key);
  for(const key of ['realBookings','workshopPublication','workshopCheckoutConfigured','testInvoicesAvailable','testInvoicesConfigured','manualReceiptsConfigured'])assert.equal(flags[key],false,key);
  for(const path of ['/api/stripe-test-connect','/api/stripe-test-webhook','/api/workshop-payment-sync','/api/appointment-payment-sync','/api/test-invoices','/api/manual-bookings','/api/billing-address','/api/invoice-automation','/api/cancellations']){
    for(const method of ['GET','POST']){const result=await request(path,env,method);assert.equal(result.status,423,path);assert.equal((await result.json()).code,'BETA_PREPARATION_ONLY',path);}
  }
  for(const path of ['/atelier/massage-bebe','/atelier/massage-bebe/reserver','/ateliers/mon-catalogue','/accompagnement/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','/accompagnement-sommeil-lille','/reservation/confirmer','/familles','/?atelier=e1','/pro?embed=e1']){
    const result=await request(path,env);assert.equal(result.status,423,path);assert.match(await result.text(),/Les réservations ouvrent bientôt/);assert.match(result.headers.get('Cache-Control'),/no-store/);
  }
  assert.equal((await request('/pro',env)).status,200);assert.equal((await request('/bienvenue.html',env)).status,200);assert.equal((await request('/api/workshops',env)).status,401);assert.equal((await request('/api/account',env)).status,401);
  for(const path of ['/api/billing-profile','/api/account/export'])assert.equal((await request(path,env)).status,401,path);
  for(const path of ['/confidentialite','/informations-legales','/parametres-facturation'])assert.equal((await request(path,env)).status,200,path);
});

test('legacy fragment links retain their workshop without creating an open redirect or carrying private query fields', () => {
  const location = { origin: 'https://naitea-beta.example', pathname: '/', hash: '#atelier=abc_12', search: '?access_token=private&event=public-payload' };
  assert.equal(legacyDestination(location), 'https://naitea-beta.example/familles?atelier=abc_12&event=public-payload');
  for (const hash of ['#atelier=', '#atelier=%ZZ', '#atelier=//evil.test', '#atelier=a%22%3E%3Cimg', '#atelier=' + 'x'.repeat(81)]) assert.equal(legacyDestination({ ...location, hash }), '');
  assert.equal(legacyDestination({ ...location, pathname: '/familles' }), '');
});

test('synced family pages unlock read-only presentation while all booking and financial endpoints remain closed',async()=>{
 const env={NAITEA_BETA_SETUP_ONLY:'true',NAITEA_FAMILY_PROFILE_ENABLED:'true',NAITEA_AUTH_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',NAITEA_PUBLICATION_ENABLED:'true',SUPABASE_URL:'https://exampleproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)};
 const flags=await(await request('/api/deployment',env)).json();assert.equal(flags.familyProfile,true);assert.equal(flags.familyProfileReadOnly,true);assert.equal(flags.workshopPublication,true);assert.equal(flags.realBookings,false);assert.equal(flags.payments,false);
 const preview=await request('/apercu-familles',env);assert.equal(preview.status,200);assert.match(preview.headers.get('Content-Security-Policy'),/img-src 'self' blob:/);assert.match(preview.headers.get('Cache-Control'),/no-store/);
 assert.equal((await request('/api/family-preview',env)).status,401);
 for(const path of ['/api/manual-bookings','/api/stripe-test-connect','/reservation/confirmer','/atelier/exemple/reserver','/accompagnement-sommeil-lille'])assert.equal((await request(path,env)).status,423,path);
});

test('the official domain requires all runtime connections before enabling voluntary family reservations',async()=>{
 const config=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../wrangler.jsonc'))),env=environment({...config.vars,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)});
 const get=p=>worker.fetch(new Request('https://naitea.fr'+p),env,{});
 for(const p of ['/','/pro','/connexion.html','/apercu-familles','/bienvenue.html'])assert.equal((await get(p)).status,200,p);
 const landing=await(await get('/')).text();assert(landing.includes('rel="canonical" href="https://naitea.fr/"'));assert(!landing.includes('naitea-render.invalid'));
 const flags=await(await get('/api/deployment')).json();assert.equal(flags.preparationOnly,false);assert.equal(flags.professionalSetup,false);assert.equal(flags.familyProfile,true);assert.equal(flags.cohortAccess,true);assert.equal(flags.familyBookingSetup,true);assert.equal(flags.familyBeta,false);assert.equal(flags.realBookings,false);assert.equal(flags.payments,false);assert.equal(flags.invoices,false);
 assert.equal(flags.publicFamilyProfileConfigured,false);assert(!JSON.stringify(flags).includes('sb_secret_'));
 const serverKey='sb_secret_'+'s'.repeat(30);const configured=await(await worker.fetch(new Request('https://naitea.fr/api/deployment'),{...env,NAITEA_BOOKING_SUPABASE_SECRET:serverKey},{})).json();assert.equal(configured.publicFamilyProfileConfigured,true);assert.equal(configured.realBookings,false);assert(!JSON.stringify(configured).includes(serverKey));
 const complete={...env,NAITEA_BOOKING_SUPABASE_SECRET:serverKey,NAITEA_TURNSTILE_SECRET_KEY:'synthetic-turnstile-secret',NAITEA_BOOKING_BREVO_KEY:'synthetic-brevo-key'};
 const family=await(await worker.fetch(new Request('https://naitea.fr/api/deployment'),complete,{})).json();assert.equal(family.familyBeta,true);assert.equal(family.realBookings,true);assert.equal(family.familyProfileReadOnly,false);assert.equal(family.familyBookingSetup,true);
 for(const key of ['payments','invoices','testInvoicesAvailable','testInvoicesConfigured','manualReceiptsConfigured','workshopCheckoutConfigured'])assert.equal(family[key],false,key);
 for(const secret of [serverKey,complete.NAITEA_TURNSTILE_SECRET_KEY,complete.NAITEA_BOOKING_BREVO_KEY])assert(!JSON.stringify(family).includes(secret));
 for(const [p,method] of [['/api/stripe-test-connect','GET'],['/api/stripe-test-webhook','POST'],['/api/manual-bookings','POST'],['/api/manual-receipts','POST'],['/api/test-invoices','POST'],['/api/workshop-payment-sync','POST'],['/api/appointment-payment-sync','POST']])assert.equal((await worker.fetch(new Request('https://naitea.fr'+p,{method}),complete,{})).status,423,p);
 for(const p of ['/familles','/familles/','/?vue=parents','/?atelier=demo','/pro?embed=demo','/pro.html?boutique-cadeaux=1','/index.html?gift-preview=demo']){const legacy=await worker.fetch(new Request('https://naitea.fr'+p),complete,{});assert.equal(legacy.status,423,p);assert.match(legacy.headers.get('Cache-Control'),/no-store/);}
 const wrongOrigin=await(await worker.fetch(new Request('https://naitea-beta.example/api/deployment'),complete,{})).json();assert.equal(wrongOrigin.familyBeta,false);assert.equal(wrongOrigin.realBookings,false);
 for(const change of [{NAITEA_FAMILY_TERMS_VERSION:'outdated'},{NAITEA_FAMILY_BOOKING_SETTINGS_ENABLED:'false'},{NAITEA_COHORT_ACCESS_ENABLED:'false'},{NAITEA_BETA_SETUP_ONLY:'true'},{NAITEA_BOOKING_BREVO_KEY:''}])assert.equal((await(await worker.fetch(new Request('https://naitea.fr/api/deployment'),{...complete,...change},{})).json()).realBookings,false);
 assert.equal(config.previews.vars.NAITEA_BETA_SETUP_ONLY,'true','the branch preview remains in configuration mode');
 for(const p of ['/api/stripe-test-connect','/api/manual-bookings','/reservation/confirmer'])assert.equal((await get(p)).status,423,p);
});

test('www and HTTP redirect before rendering, retain the exact auth path and never replay submitted forms',async()=>{
 const env={ASSETS:{fetch(){throw Error('No assets/provider calls are allowed before canonical redirect');}}};
 for(const origin of ['https://www.naitea.fr','http://naitea.fr','http://www.naitea.fr']){
  const r=await worker.fetch(new Request(origin+'/connexion.html?mode=login'),env,{});assert.equal(r.status,308);assert.equal(r.headers.get('Location'),'https://naitea.fr/connexion.html?mode=login');assert.equal(r.headers.get('Referrer-Policy'),'no-referrer');
 }
 const submitted=await worker.fetch(new Request('https://www.naitea.fr/api/account',{method:'PATCH',body:'private'}),env,{});assert.equal(submitted.status,421);assert.equal(submitted.headers.get('Location'),null);
 const malformed=await worker.fetch(new Request('https://www.naitea.fr/%00'),env,{});assert.equal(malformed.status,400);assert.equal(malformed.headers.get('Location'),null);
});

test('the Cloudflare build publishes only selected pages and resources, never repository internals', () => {
  for (const file of ['parametres-paiements.html','paiements-test.html','bon-cadeau.html','confidentialite-rgpd.html','mes-donnees.html','index.html', 'pro.html', 'connexion.html', 'bienvenue.html', 'compte.html', 'mes-ateliers.html', 'assets/pro-workspace.css', 'assets/landing/favicon-transparent.png', 'assets/landing/demo-pro.mp4', 'assets/berceau/transparent/naitea-logo.png']) assert(manifest.files.includes(file));
  assert(manifest.files.every(f => f.startsWith('assets/') || ['parametres-paiements.html','paiements-test.html','bon-cadeau.html','confidentialite-rgpd.html','mes-donnees.html','index.html', 'pro.html', 'connexion.html', 'bienvenue.html', 'compte.html', 'parametres-facturation.html', 'parametres-reservations.html', 'parametres-agenda.html', 'mes-ateliers.html', 'invitation.html', 'administration.html', 'apercu-familles.html'].includes(f)));
  assert(!manifest.files.some(f => /(^|\/)(\.git|server|supabase|api|tests|docs|node_modules|\.env|\.dev.vars)(\/|$)/.test(f) || f.endsWith('.zip')));
  assert(!manifest.files.some(f => f.endsWith('.md') || f.startsWith('assets/landing/narration/')));
  assert(!manifest.files.includes('build-info.json'));
  const html = fs.readFileSync(path.join(OUTPUT, 'index.html'), 'utf8');
  assert(!html.includes('{{') && !html.includes('data-preview-testimonials'));
  assert(html.includes('name="robots" content="noindex, nofollow"'));
  assert(fs.readFileSync(path.join(OUTPUT, 'pro.html'), 'utf8').includes('/assets/beta-preview.js'));
  assert(fs.readFileSync(path.join(OUTPUT, 'pro.html'), 'utf8').includes('/assets/pro-notifications.js'));
  assert(fs.readFileSync(path.join(OUTPUT, 'pro.html'), 'utf8').includes('/assets/pro-finance.js'));
  assert(fs.readFileSync(path.join(OUTPUT, 'pro.html'), 'utf8').includes('/assets/pro-manual-receipts.js'));
  assert(fs.readFileSync(path.join(OUTPUT, 'pro.html'), 'utf8').includes('/assets/pro-invoices.js'));
  assert(!html.includes('/assets/pro-notifications.js'));
  assert(!html.includes('/assets/pro-finance.js'));
  assert(!fs.readFileSync(path.join(OUTPUT, 'connexion.html'), 'utf8').includes('/assets/beta-preview.js'));
});

test('payment notifications stay behind their server feature gate and are never public assets', async () => {
  const response = await request('/api/payment-notifications');
  assert.equal(response.status, 423);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert(!manifest.files.includes('server/payment-notifications.mjs'));
});

test('the financial API stays behind its server gate and its implementation is not a public asset',async()=>{
  const response=await request('/api/financial-summary?month=2026-11');
  assert.equal(response.status,423);assert.match(response.headers.get('Cache-Control'),/no-store/);
  assert(!manifest.files.includes('server/financial-summary.mjs'));
});
test('manual declarations are disabled at the server unless explicitly configured',async()=>{
  for(const path of ['/api/manual-receipts','/api/manual-receipts/correct'])assert.equal((await request(path,{},'POST')).status,423);
  assert(!manifest.files.includes('server/manual-receipts.mjs'));
});
test('test invoices and legal identity stay disabled without their explicit preview gate',async()=>{
  for(const path of ['/api/billing-profile','/api/test-invoices','/api/test-invoices/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/pdf'])assert.equal((await request(path)).status,423);
  assert(!manifest.files.includes('server/test-invoices.mjs'));assert(!manifest.files.includes('docs/sql/test_invoices.sql'));
  assert.equal((await request('/api/billing-address')).status,423);assert(!manifest.files.includes('server/billing-address.mjs'));
});

test('landing and app routes remain distinct and every preview is excluded from search indexing', async () => {
  for (const route of ['/', '/decouvrir', '/decouvrir/']) {
    const response = await request(route);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    const html = await response.text();
    assert(html.includes('https://naitea-beta.example/'));
    assert(html.includes('class="hero-summary"'));
    assert(!html.includes('naitea-render.invalid') && !html.includes('data-preview-testimonials'));
    assert(html.includes('rel="canonical" href="https://naitea-beta.example/"'));
  }
  for (const route of ['/pro', '/pro/', '/index.html', '/familles', '/familles/', '/?atelier=e1', '/?embed=e1', '/?boutique-cadeaux=1']) {
    const response = await request(route); assert.equal(response.status, 200);
    assert((await response.text()).includes('/assets/beta-preview.js'));
  }
  assert.equal(await (await request('/robots.txt')).text(), 'User-agent: *\nDisallow: /\n');
  assert(!(await (await request('/sitemap.xml')).text()).includes('<loc>'));
});

test('the blog is reachable from the landing and previews stay out of search', async () => {
  assert.match(await (await request('/')).text(), /href="\/blog">Blog<\/a>/);
  const blog = await request('/blog');
  assert.equal(blog.status, 200);
  assert.equal(blog.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.match(await blog.text(), /<h1>Des conseils pour faire grandir ton activité<\/h1>/);
  const redirect = await request('/blog/');
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('Location'), '/blog');
  const articlePath = '/blog/logiciel-gestion-perinatalite-definition';
  const article = await request(articlePath);
  assert.equal(article.status, 200);
  assert.equal(article.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const articleHtml = await article.text();
  assert.match(articleHtml, /<h1>Logiciel de gestion périnatalité : la définition claire<\/h1>/);
  assert.match(articleHtml, /<title>Logiciel de gestion périnatalité : définition \| Naïtéa<\/title>/);
  assert.match(articleHtml, /name="description" content="Logiciel de gestion périnatalité : définition, fonctionnement et usage pour sages-femmes, doulas et accompagnants parentaux\."/);
  assert.match(articleHtml, /<a href="https:\/\/vokko\.fr\/">Vokko<\/a>/);
  const live = path => worker.fetch(new Request('https://naitea.fr' + path), environment(), {});
  assert.equal((await live('/blog')).headers.get('X-Robots-Tag'), null);
  assert.equal((await live(articlePath)).headers.get('X-Robots-Tag'), null);
  assert.match(await (await live('/sitemap.xml')).text(), /<loc>https:\/\/naitea\.fr\/blog\/logiciel-gestion-perinatalite-definition<\/loc>/);
  assert.equal((await request('/blog/article-inexistant')).status, 404);
  assert.equal((await request('/blog', {}, 'HEAD')).body, null);
  assert.equal((await request('/assets/blog.css')).status, 200);
  assert.equal((await request('/marketing/blog-articles.json')).status, 404);
});

test('a populated blog category stays out of indexing until editorial approval', async () => {
  const live = (path, method = 'GET') => worker.fetch(new Request('https://naitea.fr' + path, { method }), environment(), {});
  const categoryPath = '/blog/categorie/s-organiser';
  const articlePath = '/blog/logiciel-gestion-perinatalite-definition';
  const category = await live(categoryPath);
  assert.equal(category.status, 200);
  assert.equal(category.headers.get('X-Robots-Tag'), 'noindex, follow');
  assert.equal((await request(categoryPath)).headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal((await live(categoryPath, 'HEAD')).body, null);
  const slash = await live(categoryPath + '/');
  assert.equal(slash.status, 308);
  assert.equal(slash.headers.get('Location'), categoryPath);
  const categoryHtml = await category.text();
  assert.ok(categoryHtml.includes('rel="canonical" href="https://naitea.fr' + categoryPath + '"'));
  assert.ok(categoryHtml.includes('href="' + articlePath + '"'));
  const article = await (await live(articlePath)).text();
  assert.ok(article.includes('href="' + categoryPath + '"'));
  assert.ok(article.includes('href="/#liste-attente"'));
  const contents = article.match(/<nav class="blog-toc"[\s\S]*?<\/nav>/)?.[0];
  const anchors = [...(contents ?? '').matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
  assert.ok(anchors.length >= 4);
  assert.equal(new Set(anchors).size, anchors.length);
  for (const id of anchors) assert.ok(article.includes('<h2 id="' + id + '" tabindex="-1">'));
  assert.doesNotMatch(await (await live('/sitemap.xml')).text(), /blog\/categorie/);
  for (const path of ['/blog/categorie/se-faire-connaitre',
      '/blog/categorie/cote-familles', '/metiers/doula',
      '/fonctionnalites/agenda', '/ressources/checklist', '/professionnelles/doulas',
      '/marketing/editorial-pages.json', '/marketing/blog-categories.json']) {
    assert.equal((await live(path)).status, 404, path);
  }
});

test('the doula guide and landing are linked, canonical and indexable', async () => {
  const origin = 'https://naitea.fr';
  const live = path => worker.fetch(new Request(origin + path), environment(), {});
  const guide = '/blog/comment-devenir-doula';
  const commercial = '/logiciel-doula';
  const existing = '/blog/logiciel-gestion-perinatalite-definition';
  for (const [path, type] of [[guide, 'BlogPosting'], [commercial, 'WebPage']]) {
    const response = await live(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Robots-Tag'), null);
    const html = await response.text();
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
    assert.equal((html.match(/<h1(?:\s|>)/g) ?? []).length, 1);
    assert.ok(html.includes('"@type":"' + type + '"'));
    assert.ok(html.includes('href="/#liste-attente"'));
    assert.ok(html.includes(path === guide ? commercial : guide));
  }
  assert.match(await (await live(guide)).text(), /<a href="https:\/\/kidigital\.fr\/">Créer un site internet<\/a>/);
  assert.match(await (await live('/')).text(), /href="\/logiciel-doula"/);
  const old = await (await live(existing)).text();
  assert.ok(old.includes('href="' + guide + '"'));
  assert.ok(old.includes('href="' + commercial + '"'));
  assert.equal((await live('/blog/categorie/entreprendre')).headers.get('X-Robots-Tag'), 'noindex, follow');
  const xml = await (await live('/sitemap.xml')).text();
  for (const path of [guide, commercial]) assert.ok(xml.includes('<loc>' + origin + path + '</loc>'));
});

test('auth is frame protected and HEAD never returns a body', async () => {
  for (const route of ['/', '/pro', '/connexion.html', '/bienvenue', '/bienvenue.html', '/compte', '/compte.html']) {
    const response = await request(route, {}, 'HEAD');
    assert.equal(response.status, 200); assert.equal(await response.text(), '');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  }
  const auth = await request('/connexion.html?embed=test');
  assert.equal(auth.headers.get('X-Frame-Options'), 'DENY');
  assert.equal((await request('/connexion%2ehtml?embed=test')).headers.get('X-Frame-Options'), 'DENY');
  assert((await request('/connexion%2ehtml?embed=test')).headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));
  assert((await request('/connexion.html')).headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));
  assert(!(await request('/?embed=e1')).headers.get('Content-Security-Policy').includes('frame-ancestors'));
  assert.equal((await request('/?embed=e1')).headers.get('X-Frame-Options'), null);
  const account = await request('/compte?embed=1');
  assert.equal(account.headers.get('X-Frame-Options'), 'DENY');
  assert(account.headers.get('Content-Security-Policy').includes("default-src 'none'"));
  assert.equal((await request('/compt%65.html')).headers.get('X-Frame-Options'), 'DENY');
});

test('public configuration is closed by default and privileged keys cannot be exposed by an accidental environment change', async () => {
  const valid = { SUPABASE_URL: 'https://exampleproject.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30) };
  assert.equal((await request('/api/public-config', valid)).status, 503);
  const enabled = await request('/api/public-config', { ...valid, NAITEA_AUTH_ENABLED: 'true' });
  assert.equal(enabled.status, 200); assert.deepEqual(await enabled.json(), { url: valid.SUPABASE_URL, publishableKey: valid.SUPABASE_PUBLISHABLE_KEY });
  const secret = 'sb_secret_' + 'do-not-expose-this'.repeat(3);
  const denied = await request('/api/public-config', { ...valid, NAITEA_AUTH_ENABLED: 'true', SUPABASE_PUBLISHABLE_KEY: secret });
  assert.equal(denied.status, 503); assert(!(await denied.text()).includes(secret));
  assert.equal(denied.headers.get('Cache-Control'), 'no-store');
});

test('account routes remain inactive until both flags and public credentials are valid', async () => {
  for (const method of ['GET', 'HEAD', 'PATCH']) {
    const response = await request('/api/account', {}, method);
    assert.equal(response.status, 423);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    if (method === 'HEAD') assert.equal(await response.text(), '');
  }
  const valid = { SUPABASE_URL: 'https://exampleproject.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30) };
  for (const flags of [{}, { NAITEA_AUTH_ENABLED: 'true' }, { NAITEA_PROFILE_ENABLED: 'true' }]) {
    assert.equal((await (await request('/api/deployment', { ...valid, ...flags })).json()).accountProfile, false);
    assert.equal((await request('/api/account', { ...valid, ...flags })).status, 423);
  }
  const enabled = { ...valid, NAITEA_AUTH_ENABLED: 'true', NAITEA_PROFILE_ENABLED: 'true' };
  assert.equal((await (await request('/api/deployment', enabled)).json()).accountProfile, true);
  assert.equal((await request('/api/account', enabled)).status, 401);
  assert.equal((await (await request('/api/deployment', { ...enabled, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_private' })).json()).accountProfile, false);
});

test('unconnected Google, AI and legacy payment routes stay blocked independently of environment values', async () => {
  for (const route of ['/api/google?action=connect', '/api/google-reviews', '/api/review-reply', '/api/stripe', '/api/bookings']) {
    const response = await request(route, { GOOGLE_PLACES_API_KEY: 'fixture-only', AI_GATEWAY_API_KEY: 'fixture-only' });
    assert.equal(response.status, 423);
    assert.equal((await response.json()).code, 'FEATURE_UNAVAILABLE');
    assert.equal((await request(route, {}, 'POST')).status, 405);
  }
  for(const method of ['GET','POST'])assert.equal((await request('/api/workshop-description',{AI_GATEWAY_API_KEY:'fixture-only'},method)).status,423);
  const policy = await (await request('/api/deployment')).json();
  assert(policy.commit===null||/^[a-f0-9]{40}$/.test(policy.commit));
  for (const flag of ['realBookings', 'payments', 'admin', 'sms', 'remoteAI', 'google', 'meta']) assert.equal(policy[flag], false);
});

test('private files, path traversal, unknown pages and arbitrary image URLs are never served', async () => {
  for (const route of ['/server/public-config.cjs', '/api/landing.js', '/supabase/02-auth-profile-trigger.sql', '/docs/NAITEA-MEMOIRE-PROJET.md', '/tests/cloudflare.test.cjs', '/.git/config', '/.env', '/package.json', '/wrangler.jsonc', '/Kidigital-Connect-V8-deploiement.zip', '/unknown', '/admin']) {
    const response = await request(route); assert([404, 423].includes(response.status), route + ' was exposed');
  }
  for (const route of ['/assets/%2e%2e%2fserver/secret', '/assets/%252e%252e/secret', '/assets/%00.png', '/assets/%5csecret', '/assets/%ZZ']) assert.equal((await request(route)).status, 400, route);
  for (const source of ['https://outside.example/photo.png', '//outside.example/photo.png', '/assets/landing/../../server/key.png', '/assets/font-catalog.json', '/assets/landing/demo-pro.mp4']) {
    assert.equal((await request('/_vercel/image?url=' + encodeURIComponent(source))).status, 400);
  }
  const image = await request('/_vercel/image?url=%2Fassets%2Flanding%2Ffavicon-transparent.png&w=64&q=80');
  assert.equal(image.status, 200); assert.equal(image.headers.get('Content-Type'), 'image/png');
  assert.equal((await request('/api/font?family=NotARealFont')).status, 400);
  const font = await request('/api/font?family=DM%20Sans&weight=400');
  assert.equal(font.status, 200); assert((await font.arrayBuffer()).byteLength > 1000);
  assert.equal((await request('/api/font?family=DM%20Sans&weight=9999')).status, 400);
  assert.equal((await request('/api/font?family=Source%20Sans%203&weight=400&license=1')).status, 200);
  assert.equal((await request('/pro', {}, 'POST')).status, 405);
});

test('video range requests support seeking and reject out-of-bounds or malformed ranges', async () => {
  const url = 'https://naitea-beta.example/assets/landing/demo-pro.mp4';
  const bytes = fs.readFileSync(path.join(OUTPUT, 'assets/landing/demo-pro.mp4'));
  const load = (range, other = {}) => worker.fetch(new Request(url, { headers: { Range: range, ...other } }), environment(), {});
  const first = await load('bytes=0-1023');
  assert.equal(first.status, 206); assert.equal(first.headers.get('Content-Length'), '1024');
  assert.deepEqual(Buffer.from(await first.arrayBuffer()), bytes.subarray(0, 1024));
  const tail = await load('bytes=-20'); assert.equal(tail.status, 206);
  assert.deepEqual(Buffer.from(await tail.arrayBuffer()), bytes.subarray(-20));
  for (const range of ['bytes=', 'bytes=20-10', 'bytes=999999999-', 'bytes=0-1,5-10']) {
    const denied = await load(range); assert.equal(denied.status, 416);
    assert.equal(denied.headers.get('Content-Range'), 'bytes */' + bytes.length);
  }
  assert.equal((await load('bytes=0-10', { 'If-Range': '"older-file"' })).status, 200);
});


test('workshop preview page is frame protected and API is closed by default', async () => {
  const page = await request('/mes-ateliers');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('X-Frame-Options'), 'DENY');
  assert((await page.text()).includes('/assets/workshops-beta.js'));
  assert.equal((await request('/api/workshops')).status, 423);
  assert.equal((await (await request('/api/deployment')).json()).workshopPersistence, false);
});

test('private dashboard bridge is injected into pro without modifying the source demo state',()=>{
  const html=fs.readFileSync(path.join(OUTPUT,'pro.html'),'utf8');
  assert(html.includes('/assets/pro-workshops.js'));
  assert(html.includes("['ateliers','dashboard','personnaliser','profil'].includes(page)"));
  assert(html.includes('calendarState: () => ({date:v8CalDate,view:v8CalView})'));
  assert(manifest.files.includes('assets/pro-workshops.js'));
});

test('real workshop links are closed by default, distinct from fictional packed links',async()=>{
  const route='/atelier/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  for(const suffix of ['', '/photo'])assert.equal((await request(route+suffix)).status,404);
  assert.equal((await (await request('/api/deployment')).json()).workshopPublication,false);
  assert(manifest.files.includes('assets/public-workshop-base.css'));
});

test('invoice automation GET and POST reach the private gate before static method filtering',async()=>{for(const method of ['GET','POST'])assert.equal((await request('/api/invoice-automation',{},method)).status,423);assert(!manifest.files.includes('server/invoice-delivery.mjs'));assert(!manifest.files.includes('docs/sql/invoice_automation.sql'));const html=fs.readFileSync(path.join(OUTPUT,'pro.html'),'utf8');assert(html.includes('/assets/invoice-automation.js'));assert(html.indexOf('/assets/invoice-automation.js')<html.indexOf('/assets/pro-invoices.js'));});

test('beta welcome reflects connected storage and guide sections are actual local pro links',async()=>{const welcome=await request('/bienvenue.html');const html=await welcome.text();assert(html.includes('/pro?section=disponibilites'));assert(html.includes('Bienvenue dans la bêta de configuration'));assert(html.includes('/pro?section=personnaliser'));assert(html.includes('Les créations restent sur cet appareil'));assert(!html.includes('les paiements et emails de réservation sont simulés'));for(const name of ['assets/beta-guide.js','assets/beta-guide.css'])assert(manifest.files.includes(name));const pro=fs.readFileSync(path.join(OUTPUT,'pro.html'),'utf8');assert(pro.indexOf('/assets/beta-guide.js')<pro.indexOf('/assets/pro-workshops.js'));assert(pro.includes("guideSection==='disponibilites'"));assert.equal((await request('/pro?section=offers')).status,200);});


test('cohort and founder routes have independent gates and frame-protected pages',async()=>{for(const route of ['/api/access','/api/admin','/api/admin/support']){const r=await request(route);assert.equal(r.status,423);assert.equal((await r.json()).code,'ACCESS_DISABLED');}for(const route of ['/invitation','/administration']){const r=await request(route);assert.equal(r.status,200);assert.equal(r.headers.get('X-Frame-Options'),'DENY');assert.equal(r.headers.get('Referrer-Policy'),'no-referrer');assert(r.headers.get('Content-Security-Policy').includes("default-src 'none'"));}for(const f of ['administration.html','invitation.html','assets/cohort-access.js','assets/cohort-access.css'])assert(manifest.files.includes(f));const flags=await(await request('/api/deployment')).json();assert.equal(flags.cohortAccess,false);});

test('the canonical production sitemap and HTML share eligibility with the server projection', async t => {
  const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../wrangler.jsonc')));
  const env = environment({ ...config.vars, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'p'.repeat(30),
    NAITEA_BOOKING_SUPABASE_SECRET: 'sb_secret_' + 's'.repeat(30),
    NAITEA_TURNSTILE_SECRET_KEY: 'synthetic-turnstile-secret', NAITEA_BOOKING_BREVO_KEY: 'synthetic-brevo-key' });
  const get = (p, method = 'GET', origin = 'https://naitea.fr') =>
    worker.fetch(new Request(origin + p, { method }), env, { waitUntil() {} });
  const workshop = '/atelier/massage-bebe';
  const profile = '/professionnelle/cabinet-public';
  const { policy: fixturePolicy } = await import('./helpers/family-booking-fixture.mjs');
  const graphs = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(match => JSON.parse(match[1])['@graph']);
  let listed = true;
  let seats = 4;
  let offline = false;
  let large = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const name = new URL(url).pathname.split('/').at(-1);
    if (name === 'naitea_search_urls') {
      assert.equal(init.headers.apikey, env.NAITEA_BOOKING_SUPABASE_SECRET);
      assert.equal(init.redirect, 'manual');
      const { p_path, p_kind, p_page, p_workshops, p_services } = JSON.parse(init.body);
      assert.equal(p_services, true);
      assert.equal(p_workshops, true);
      if (offline) return new Response(null, { status: 503 });
      if (large && p_kind === null) return Response.json({ rows: [], counts: { ateliers: 1001 } });
      if (listed && (!p_path || p_path === workshop) && p_page === 1) return Response.json({
        rows: [{ path: workshop, lastmod: '2026-01-02T03:04:05Z' }], counts: { ateliers: 1 },
      });
      return Response.json({ rows: [], counts: {} });
    }
    if (name === 'naitea_public_directory') return Response.json([
      { path: profile, name: 'Cabinet <Public>', job: 'Doula', city: 'Lille' },
    ]);
    if (name === 'naitea_search_related') return Response.json(listed ? [
      { path: profile, kind: 'professionnels', id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
    ] : []);
    if (name === 'naitea_public_workshop_slug') return Response.json({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', slug: 'massage-bebe', title: 'Massage bébé', business_name: 'Cabinet Public',
      starts_at: '2099-12-10T10:00:00Z', duration_label: '1 h 30', capacity: 6, price_cents: 0,
      modality: 'venue', venue_name: 'Maison des familles', venue_street: '1 rue Fictive',
      venue_city: 'Lille', venue_postal_code: '59000', payment_mode: 'free',
    });
    if (name === 'naitea_family_booking_context') return Response.json({
      kind: 'workshop', offer_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', policy: fixturePolicy,
    });
    if (name === 'naitea_available_workshop_seats') return Response.json(seats);
    throw Error('Unexpected mocked call: ' + name);
  });
  const directory = await get('/professionnelles');
  assert.equal(directory.status, 200);
  assert.equal(directory.headers.get('X-Robots-Tag'), null);
  const directoryHTML = await directory.text();
  assert(directoryHTML.includes('href="' + profile + '">Cabinet &lt;Public&gt;'));
  assert.match(directoryHTML, /rel="canonical" href="https:\/\/naitea.fr\/professionnelles"/);
  assert.equal((await get('/professionnelles?embed=1')).status, 423);
  assert.equal((await get('/professionnelles', 'GET', 'https://preview.workers.dev')).status, 404);
  const key = env.NAITEA_INDEXNOW_KEY;
  const verification = await get('/' + key + '.txt');
  assert.equal(verification.status, 200);
  assert.equal(await verification.text(), key);
  const robots = await get('/robots.txt');
  assert.match(await robots.text(), /Sitemap: https:\/\/naitea.fr\/sitemap.xml/);
  const sitemap = await get('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.equal(sitemap.headers.get('Content-Type'), 'application/xml; charset=utf-8');
  assert.equal(sitemap.headers.get('X-Robots-Tag'), null);
  const xml = await sitemap.text();
  assert.match(xml, /<loc>https:\/\/naitea.fr\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/naitea.fr\/atelier\/massage-bebe<\/loc><lastmod>2026-01-02T03:04:05.000Z<\/lastmod>/);
  assert.equal((await get('/sitemap.xml', 'HEAD')).body, null);
  for (const p of ['/', workshop]) {
    const page = await get(p);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('X-Robots-Tag'), null);
    const html = await page.text();
    assert.match(html, /name="robots" content="index, follow"/);
    assert(html.includes('rel="canonical" href="https://naitea.fr' + p + '"'));
    assert.match(html, /<h1(?:\s|>)/);
    const [nodes, ...duplicateGraphs] = graphs(html);
    assert.deepEqual(duplicateGraphs, []);
    assert.equal(new Set(nodes.map(node => node['@id'])).size, nodes.length);
    if (p === '/') {
      assert(html.includes('href="/professionnelles"'));
      assert(html.includes('href="/blog/logiciel-gestion-perinatalite-definition"'));
      assert.equal(nodes.find(node => node['@type'] === 'Person').name, 'Laureen Deman');
      assert.deepEqual(nodes.map(node => node['@type']), ['Organization', 'Person', 'WebSite', 'WebPage', 'WebApplication', 'VideoObject', 'VideoObject']);
    } else {
      assert(html.includes('href="' + profile + '"'));
      assert.equal(nodes[0]['@type'], 'Event');
      assert.equal(nodes[0].endDate, '2099-12-10T11:30:00.000Z');
      assert.equal(nodes[0].offers.availability, 'https://schema.org/InStock');
    }
  }
  seats = 0;
  assert.equal(graphs(await (await get(workshop)).text())[0][0].offers.availability, 'https://schema.org/SoldOut');
  const blog = await get('/blog/logiciel-gestion-perinatalite-definition');
  assert.deepEqual(graphs(await blog.text())[0].map(node => node['@type']), ['BlogPosting', 'BreadcrumbList']);
  assert.deepEqual(graphs(await (await get('/', 'GET', 'https://preview.workers.dev')).text()), []);
  for (const p of ['/connexion.html', '/compte', '/decouvrir', '/annuaire', '/blog?embed=1', '/?embed=1', workshop + '?embed=1']) {
    assert.equal((await get(p)).headers.get('X-Robots-Tag'), 'noindex, nofollow', p);
  }
  assert.equal((await get('/api/account')).status, 401);
  assert.equal((await get('/api/workshops')).status, 401);
  assert.match(await (await get('/robots.txt', 'GET', 'https://preview.workers.dev')).text(), /Disallow: \//);
  assert.doesNotMatch(await (await get('/sitemap.xml', 'GET', 'https://preview.workers.dev')).text(), /<loc>/);

  listed = false;
  assert.doesNotMatch(await (await get('/sitemap.xml')).text(), /massage-bebe/);
  const unlisted = await get(workshop);
  assert.equal(unlisted.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.deepEqual(graphs(await unlisted.text()), []);

  listed = true;
  large = true;
  const index = await (await get('/sitemap.xml')).text();
  assert.match(index, /<sitemapindex /);
  assert.match(index, /sitemap-pages-1.xml/);
  assert.match(index, /sitemap-ateliers-2.xml/);
  assert.match(await (await get('/sitemap-ateliers-1.xml')).text(), /massage-bebe/);
  assert.equal((await get('/sitemap-ateliers-3.xml')).status, 404);

  offline = true;
  assert.equal((await get('/sitemap.xml')).status, 503);
  assert.equal((await get('/')).headers.get('X-Robots-Tag'), null);
});

test('landing asset variants are public, immutable and do not alter HTML or private caching', async () => {
  const page = await request('/');
  const html = await page.text();
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
  assert.equal((html.match(/fetchpriority="high"/g) || []).length, 1);
  assert.match(html, /data-full-src="\/assets\/landing\/outil-ateliers\.png"/);
  assert.equal((html.match(/<video loading="lazy"[^>]+preload="none"/g) || []).length, 2);
  assert.doesNotMatch(html, /\/_vercel\/image\?/);
  const variants = new Set(html.match(/\/assets\/landing\/optimized\/[a-zA-Z0-9-]+\.[a-f0-9]{12}\.(?:webp|png|woff2)/g));
  assert(variants.size >= 45);
  for (const asset of variants) assert(manifest.files.includes(asset.slice(1)), asset);
  const asset = [...variants][0];
  const response = await request(asset);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.equal((await request('/api/account')).headers.get('Cache-Control'), 'private, no-store');
});

test('sensitive paths return a generic miss without reaching the public asset binding', async () => {
  const paths = ['.env.local', '.env.production.local', '.git/config', '.git/HEAD',
    '.netrc', '.docker/config.json', 'config.json', 'config.yml'];
  for (const file of paths) {
    const response = await request('/' + file, {
      ASSETS: { fetch() { assert.fail('Unexpected asset lookup'); } },
    });
    assert.equal(response.status, 404, file);
    assert.equal(await response.text(), 'Page introuvable.');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert(!manifest.files.some(asset => asset === file || asset.endsWith('/' + file)));
  }
});

test('public browser payloads lack known privileged credential formats', () => {
  const patterns = [
    /\bsb_secret_[a-z\d_-]{20,}/i,
    /\b(?:sk|rk)_(?:live|test)_[a-z\d]{16,}/i,
    /\bwhsec_[a-z\d]{16,}/i,
    /\b(?:sk-proj-|xkeysib-)[a-z\d_-]{20,}/i,
    /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  ];
  for (const file of manifest.files.filter(file => /\.(?:html|js|json)$/.test(file))) {
    const source = fs.readFileSync(path.join(OUTPUT, file), 'utf8');
    assert(!patterns.some(pattern => pattern.test(source)), 'Format de clé privée trouvé dans ' + file);
    for (const [jwt] of source.matchAll(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g)) {
      let role;
      try { role = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).role; } catch {}
      assert.notEqual(role, 'service_role', 'JWT privilégié trouvé dans ' + file);
    }
  }
});

test('landing images have an alt and the enlarged capture inherits explanatory text at runtime', () => {
  const html = fs.readFileSync(path.join(OUTPUT, 'index.html'), 'utf8');
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map(match => match[0]);
  assert(images.length > 0);
  assert(images.every(image => /\s+alt\s*=/.test(image)));
  for (const [, markup] of html.matchAll(/(<button[^>]+data-capture="[^"]+"[^>]*>\s*<img[^>]+>)/g)) {
    assert.match(markup, /\salt="[^"]+"/);
  }
  assert.match(fs.readFileSync(path.join(OUTPUT, 'assets/landing/landing.js'), 'utf8'), /enlarged\.alt\s*=\s*preview\.alt/);
});

test('gift model links use a dedicated script-only local page that is embeddable without opening private routes',async()=>{
 const result=await request('/bon-cadeau.html?embed=1');assert.equal(result.status,200);const html=await result.text();assert.match(html,/giftShareCard/);assert.match(html,/gift-share\.js/);assert.doesNotMatch(html,/supabase|landing\/tracking|googletagmanager|clarity\.ms/);
 assert.equal(result.headers.get('Referrer-Policy'),'no-referrer');assert.match(result.headers.get('Content-Security-Policy'),/frame-ancestors https:/);assert.equal(result.headers.get('X-Frame-Options'),null);assert.match(result.headers.get('X-Robots-Tag'),/noindex/);assert.match(result.headers.get('Cache-Control'),/no-store/);
 const head=await request('/bon-cadeau.html',{},'HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');assert.equal((await request('/bon-cadeau.html',{},'POST')).status,405);
 const pro=await request('/pro');assert.match(pro.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
});

// The production Worker must dispatch writes to the authenticated handler, not its static GET/HEAD guard.
test('gift model publication POST reaches authentication and payload guards while setup and static writes stay closed',async()=>{
 const env={NAITEA_AUTH_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_GIFT_MODELS_ENABLED:'true',SUPABASE_URL:'https://exampleproject.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)};
 assert.deepEqual(await(await request('/api/gift-models',{})).json(),{available:false});
 assert.equal((await request('/api/gift-models',{},'POST')).status,423);
 assert.deepEqual(await(await request('/api/gift-models',env)).json(),{available:true});
 const anonymous=await request('/api/gift-models',env,'POST');assert.equal(anonymous.status,401);assert.equal((await anonymous.json()).code,'AUTH_REQUIRED');
 const send=(origin,body)=>worker.fetch(new Request('https://naitea-beta.example/api/gift-models',{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify(body)}),environment(env),{waitUntil(){}});
 const foreign=await send('https://other.example',{});assert.equal(foreign.status,403);assert.equal((await foreign.json()).code,'INVALID_REQUEST');
 const malformed=await send('https://naitea-beta.example',{action:'publish',document:{},revision:null});assert.equal(malformed.status,400);assert.equal((await malformed.json()).code,'GIFT_INVALID');
 const setup=await request('/api/gift-models',{...env,NAITEA_BETA_SETUP_ONLY:'true'},'POST');assert.equal(setup.status,423);assert.equal((await setup.json()).code,'BETA_PREPARATION_ONLY');
 assert.equal((await request('/pro',env,'POST')).status,405);
});


test('dedicated gift embeds remain reachable in family production without reopening legacy application embeds',async()=>{
 const config=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../wrangler.jsonc'))),env=environment({...config.vars,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)});
 for(const path of ['/bon-cadeau.html','/bon-cadeau.html?embed=1','/bon-cadeau.html?offre=one&embed=1','/bon-cadeau.html?parcours=utiliser']){
  const r=await worker.fetch(new Request('https://naitea.fr'+path),env,{});assert.equal(r.status,200,path);assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors https:/);assert.equal(r.headers.get('X-Frame-Options'),null);assert.match(await r.text(),/giftShareUse/);
 }
 for(const path of ['/pro?embed=1','/familles?embed=1','/?boutique-cadeaux=1'])assert.equal((await worker.fetch(new Request('https://naitea.fr'+path),env,{})).status,423);
 for(const path of ['/bon-cadeau.html?embed=0','/bon-cadeau.html?embed=1&embed=1','/bon-cadeau.html?owner=someone'])assert.equal((await worker.fetch(new Request('https://naitea.fr'+path),env,{})).status,400);
 assert.equal((await worker.fetch(new Request('https://naitea.fr/bon-cadeau.html?embed=1',{method:'POST'}),env,{})).status,405);
});

test('professional Stripe trials have a frame-protected page, independent closed gates, and no effect on existing family checkout routes',async()=>{
 const cfg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../wrangler.jsonc'))),env=environment({...cfg.vars,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30)});
 for(const path of ['/paiements-test','/paiements-test.html']){const r=await worker.fetch(new Request('https://naitea.fr'+path),env,{});assert.equal(r.status,200);assert.equal(r.headers.get('X-Frame-Options'),'DENY');assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);assert.match(r.headers.get('Cache-Control'),/no-store/);assert.match(await r.text(),/paymentTestForm/);}
 assert.equal((await(await worker.fetch(new Request('https://naitea.fr/api/family-payment-test'),env,{})).json()).available,false);
 const start=await worker.fetch(new Request('https://naitea.fr/api/family-payment-test',{method:'POST',headers:{Origin:'https://naitea.fr','Content-Type':'application/json'},body:'{"action":"connect"}'}),env,{});assert.equal(start.status,423);
 assert.equal((await worker.fetch(new Request('https://naitea.fr/api/family-payment-test-webhook',{method:'POST',body:'{}'}),env,{})).status,423);
 for(const p of ['/api/stripe-test-connect','/reservation/rendez-vous-paiement','/api/appointment-payment-sync'])assert.equal((await worker.fetch(new Request('https://naitea.fr'+p),env,{})).status,423);
 const prep={...env,NAITEA_FAMILY_STRIPE_TEST_ENABLED:'true',NAITEA_BETA_SETUP_ONLY:'true'};assert.equal((await worker.fetch(new Request('https://naitea.fr/api/family-payment-test'),prep,{})).status,423);
});
