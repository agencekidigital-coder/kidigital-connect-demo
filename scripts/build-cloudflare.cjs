/* Build an explicit public directory. Never upload the repository as assets. */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createHandler } = require('../api/landing.js');
const ROOT = path.resolve(__dirname, '..');
const OUTPUT = path.join(ROOT, 'dist', 'public');
const PLACEHOLDER = 'https://naitea-render.invalid';
const PRIVATE_CONFIG_NAME = /^(?:(?:config|credentials|secrets)\.(?:json|ya?ml)|(?:wrangler|package(?:-lock)?)\.jsonc?|.+\.(?:pem|key|p12|pfx))$/i;
const EXTENSIONS = new Set(['.html', '.css', '.js', '.json', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.ttf', '.otf', '.woff', '.woff2', '.mp4', '.vtt', '.txt']);

function copyAssets(source, destination, files) {
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (PRIVATE_CONFIG_NAME.test(entry.name)) throw Error('Configuration ou clé refusée dans les ressources publiques.');
    const from = path.join(source, entry.name), to = path.join(destination, entry.name);
    if (entry.isSymbolicLink()) throw Error('Les liens symboliques ne sont pas des ressources publiques autorisées.');
    // Keep provenance notes and narration working files out of the hosted site.
    if (path.extname(entry.name).toLowerCase() === '.md' || from === path.join(ROOT, 'assets', 'landing', 'narration')) continue;
    if (entry.isDirectory()) { fs.mkdirSync(to, { recursive: true }); copyAssets(from, to, files); continue; }
    if (!entry.isFile() || !(EXTENSIONS.has(path.extname(entry.name).toLowerCase()) || entry.name === 'LICENSE')) throw Error('Extension de ressource publique non autorisée : ' + path.relative(ROOT, from));
    if (fs.statSync(from).size > 25 * 1024 * 1024) throw Error('Une ressource dépasse la limite de 25 MiB.');
    fs.copyFileSync(from, to); files.push(path.relative(OUTPUT, to));
  }
}

function renderLanding() {
  const res = { setHeader() {}, status(n) { if (n !== 200) throw Error('Échec du rendu de la landing.'); return this; }, end(html) { this.html = html; } };
  // Remove every fictional testimonial, including from the public preview.
  createHandler({ env: { VERCEL_ENV: 'production', NAITEA_PUBLIC_ORIGIN: PLACEHOLDER } })({ method: 'GET', headers: {}, query: {} }, res);
  const html = res.html.replace('</head>', '<script src="/assets/cloudflare-links.js" defer></script></head>');
  if (html.includes('{{') || html.includes('data-preview-testimonials')) throw Error('La landing contient encore des données de rendu non publiables.');
  return html;
}

function build() {
  const files = [];
  fs.rmSync(OUTPUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUTPUT, 'assets'), { recursive: true });
  copyAssets(path.join(ROOT, 'assets'), path.join(OUTPUT, 'assets'), files);
  // Pinned SheetJS is served locally, used only in a disposable import Worker.
  const vendor=path.join(OUTPUT,'assets','vendor');fs.mkdirSync(vendor,{recursive:true});
  for(const [src,dest] of [['dist/xlsx.full.min.js','xlsx.full.min.js'],['LICENSE','xlsx-LICENSE.txt']]){
    fs.copyFileSync(path.join(ROOT,'node_modules','xlsx',src),path.join(vendor,dest));files.push('assets/vendor/'+dest);
  }
  const extra = '<link rel="stylesheet" href="/assets/cohort-access.css"><script src="/assets/cohort-access.js" defer></script><link rel="stylesheet" href="/assets/beta-guide.css"><script src="/assets/beta-guide.js"></script><link rel="stylesheet" href="/assets/beta-preview.css"><link rel="stylesheet" href="/assets/pro-workspace.css"><link rel="stylesheet" href="/assets/pro-finance.css"><script src="/assets/beta-setup.js" defer></script><script src="/assets/beta-preview.js" defer></script><link rel="stylesheet" href="/assets/profile-editor.css"><link rel="stylesheet" href="/assets/offer-description.css"><script src="/assets/offer-description.js"></script><script src="/assets/professional-page.js"></script><script src="/assets/profile-editor.js"></script><script src="/assets/profile-workspace.js"></script><script src="/assets/workspace-panels.js"></script><script src="/assets/workshop-drafting.js"></script><script src="/assets/pro-workshops.js"></script><script src="/assets/family-import.js"></script><script src="/assets/family-billing-address.js"></script><script src="/assets/pro-families.js"></script><link rel="stylesheet" href="/assets/whatsapp.css"><script src="/assets/whatsapp.js"></script><script src="/assets/pro-appointments.js"></script><script src="/assets/pro-services.js"></script><script src="/assets/pro-notifications.js"></script><script src="/assets/pro-manual-receipts.js"></script><link rel="stylesheet" href="/assets/pro-invoices.css"><script src="/assets/billing-tax-references.js"></script><script src="/assets/invoice-automation.js"></script><script src="/assets/pro-invoices.js"></script><script src="/assets/finance-period.js"></script><script src="/assets/pro-finance.js"></script>';
  for (const file of ['parametres-paiements.html','paiements-test.html','bon-cadeau.html','confidentialite-rgpd.html','mes-donnees.html','connexion.html', 'bienvenue.html', 'compte.html', 'parametres-facturation.html', 'parametres-reservations.html', 'parametres-agenda.html', 'mes-ateliers.html', 'invitation.html', 'administration.html', 'apercu-familles.html']) {
    let html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if(file==='connexion.html')html=html.replace('</head>','<script src="/assets/beta-setup.js" defer></script></head>');
    if(['bienvenue.html','compte.html','mes-ateliers.html'].includes(file))html=html.replace('</head>','<link rel="stylesheet" href="/assets/cohort-access.css"><script src="/assets/cohort-access.js" defer></script><link rel="stylesheet" href="/assets/beta-preview.css"><script src="/assets/beta-setup.js" defer></script></head>');
    fs.writeFileSync(path.join(OUTPUT, file), html); files.push(file);
  }
  let pro = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace('</head>', extra + '</head>');
  // Reuse the original Codex base stylesheet without its demo application scripts.
  const originalHead=pro.slice(0,pro.indexOf('</head>'));
  const baseStyles=[...originalHead.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(match=>match[1]).join('\n');
  if(!baseStyles.includes('.card'))throw Error('Style original indisponible');
  fs.writeFileSync(path.join(OUTPUT,'assets','public-workshop-base.css'),baseStyles);
  files.push('assets/public-workshop-base.css');
  const anchor = 'naiteaLoadAuth();';
  if(pro.split(anchor).length!==2)throw Error('Point de raccordement ateliers introuvable');
  pro=pro.replace(anchor, `if (typeof NaiteaProWorkshops !== 'undefined' && /^\\/pro\\/?$/.test(location.pathname)) {
  const workspacePanels=NaiteaWorkspacePanels.install({showModal,closeModal});
  if(workspacePanels){showModal=workspacePanels.show;closeModal=workspacePanels.close;}
  const privateWorkshopRender = render;
  const privateBrand=NaiteaBrandWorkspace.create({getState:()=>state,save,resetHistory:()=>{v10BrandHistory=[];},render:()=>dispatchEvent(new CustomEvent('naitea:brand-loaded')),restoreFont:f=>{if(!state.v9.customFonts.some(x=>x.family===f.family))state.v9.customFonts.push({family:f.family,data:f.src});if(!v9Catalog.some(x=>x.family===f.family))v9Catalog.push({family:f.family,weights:[400]});}});
  const privateWorkshops = NaiteaProWorkshops.create({
    tools: NaiteaPlatformTools, getClient: () => berceauAuthClient,
    getState:()=>state,save, brand:privateBrand, brandPage:()=>marque(),importPage:()=>siteImporter.screen(),
    isPage: () => mode === 'pro' && !v8Shared && !platform.giftShopMode() && ['ateliers','dashboard','personnaliser','profil'].includes(page),
    page: () => page, calendarState: () => ({date:v8CalDate,view:v8CalView}),
    render: () => render(), formHtml: e => platform.eventForm(platformEventFormBase(e),e),
    showModal: (...args) => showModal(...args), closeModal,
    escape: esc, goWorkshops: () => navigate('ateliers'), goAppointments: day => privateServices.openAgenda(day),
  });
  const privateFamilies = NaiteaProFamilies.create({getClient: () => berceauAuthClient, isPage: () => mode === 'pro' && !v8Shared && !platform.giftShopMode() && page === 'familles',openBooking: (f,id) => privateWorkshops.openFamilyBooking(f,id)});
  const privateServices = NaiteaProServices.create({getClient: () => berceauAuthClient, isPage: () => mode === 'pro' && !v8Shared && !platform.giftShopMode() && ['offers','rendezvous'].includes(page),page: () => page,go: to => navigate(to),formHtml: offer => v6OfferForm(offer),createWorkshop:()=>privateWorkshops.createWorkshop(),openWorkshop:id=>privateWorkshops.openWorkshop(id)});
  siteImporter.setWriter((offers,ids)=>privateServices.importReviewed(offers,ids));
  const privateNotifications = NaiteaProNotifications.create({
    getClient: () => berceauAuthClient,
    isWorkspace: () => mode === 'pro' && !v8Shared && !platform.giftShopMode(),
    showModal: (...args) => showModal(...args), closeModal,
    goWorkshop: () => navigate('ateliers'),
    goAppointment: startsAt => {
      const date = new Date(startsAt);
      if (!Number.isNaN(date.getTime())) privateServices.openAgenda(NaiteaAppointments.dayOf(date));
    },
  });
  const privateFinance = NaiteaProFinance.create({
    getClient: () => berceauAuthClient,
    isPage: () => mode === 'pro' && !v8Shared && !platform.giftShopMode() && page === 'facturation',
    goWorkshops: () => navigate('ateliers'),
    goAppointment: startsAt => privateServices.openAgenda(NaiteaAppointments.dayOf(startsAt)),
  });
  function privateWorkspaceChrome(){
    document.body.classList.toggle('naitea-professional-ui',mode==='pro'&&!v8Shared&&!platform.giftShopMode());
    const nav=document.querySelector('.sidebar .nav');if(nav&&!nav.querySelector('[data-privacy-link]')){const a=document.createElement('a');a.href='/confidentialite-rgpd';a.dataset.privacyLink='1';a.className='navitem';a.textContent='Confidentialité & RGPD';nav.append(a);}const find=id=>nav?.querySelector('[data-nav="'+id+'"]');
    const workshop=find('ateliers'),offer=find('offers'),family=find('familles');
    if(workshop&&offer)nav.insertBefore(offer,workshop);
    if(workshop&&family)nav.insertBefore(family,workshop.nextSibling);
    const mobile=document.querySelector('#mobilebar [data-nav="communication"]');
    if(mobile){mobile.dataset.nav='rendezvous';mobile.innerHTML=ic('calendar')+'<span>Agenda</span>';mobile.classList.toggle('active',page==='rendezvous');}
  }
  render = function () { privateWorkshopRender(); privateWorkshops.decorate(); privateFamilies.decorate(); privateServices.decorate(); privateNotifications.decorate(); privateFinance.decorate(); privateWorkspaceChrome(); };
  privateWorkspaceChrome();privateNotifications.start(); privateWorkshops.start(); privateFamilies.start(); privateServices.start(); privateFinance.start();
  const guideSection=globalThis.NaiteaBetaGuide?.sectionFromURL(location.href);
  if(guideSection){history.replaceState(null,'',location.pathname);if(guideSection==='disponibilites')privateServices.openAvailability();else navigate(guideSection);}
}
naiteaLoadAuth();`);
  fs.writeFileSync(path.join(OUTPUT, 'pro.html'), pro);
  fs.writeFileSync(path.join(OUTPUT, 'index.html'), renderLanding());
  files.push('pro.html', 'index.html');
  for (const file of ['assets/beta-preview.js', 'assets/beta-preview.css']) if (!files.includes(file)) throw Error('Le verrouillage de l’aperçu est absent.');
  const authors = require('../marketing/blog-authors.json');
  for (const article of require('../marketing/blog-articles.json')) {
    if (article.published === false) continue;
    const author = article.author ?? (Object.hasOwn(authors, article.authorId) ? authors[article.authorId] : undefined);
    const photos = article.sections.flatMap(section => section.blocks)
      .filter(block => block?.type === 'image').map(block => block.image);
    for (const image of [article.cover, ...photos, author?.photo, ...(article.credits ?? []).map(credit =>
      Object.hasOwn(authors, credit.authorId) ? authors[credit.authorId].photo : undefined)]) {
      if (image && [image.path, ...(image.variants ?? []).map(variant => variant.path)]
        .some(asset => !files.includes(asset?.slice(1)))) {
        throw Error('Image de l’article absente des ressources publiques : ' + article.slug);
      }
    }
  }
  for (const page of require('../marketing/editorial-pages.json')) {
    if (page.published !== true) continue;
    for (const asset of [page.cover?.path, page.toolScript]) {
      if (asset && !files.includes(asset.slice(1))) {
        throw Error('Ressource éditoriale absente des fichiers publics : ' + page.path);
      }
    }
  }
  const manifest = { mode: 'preview', businessData: 'fictional-browser-only', files: files.sort(), totalBytes: files.reduce((sum, f) => sum + fs.statSync(path.join(OUTPUT, f)).size, 0) };
  fs.writeFileSync(path.join(ROOT, 'dist', 'public-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  // The asset binding may omit Content-Length; the Worker needs exact lengths for seeking.
  const videos = Object.fromEntries(files.filter(f => f.endsWith('.mp4')).map(f => ['/' + f, fs.statSync(path.join(OUTPUT, f)).size]));
  fs.writeFileSync(path.join(ROOT, 'dist', 'video-sizes.json'), JSON.stringify(videos) + '\n');
  // Public repository revision only. Keep the generated file outside the asset directory.
  let commit=null;
  try{const value=execFileSync('git',['rev-parse','--verify','HEAD'],{cwd:ROOT,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();if(/^[a-f0-9]{40}$/.test(value))commit=value;}catch{}
  // Cloudflare can build from a shallow checkout. Git treats the shallow
  // boundary as a file creation, so a build could otherwise look like an edit.
  const landingSources = ['marketing/landing.html', 'api/landing.js'];
  const contentHash = createHash('sha256');
  for (const file of landingSources) contentHash.update(fs.readFileSync(path.join(ROOT, file)));
  const landingFingerprint = contentHash.digest('hex');
  let landingLastmod = landingFingerprint === '1aaee8778d4eda9449125712c2c0396457f5de7042ef7698c237d8063d38b391'
    ? '2026-12-06T13:41:35Z' : null;
  try {
    const git = args => execFileSync('git', args,
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (!landingLastmod && git(['rev-parse', '--is-shallow-repository']) === 'false' &&
        !git(['status', '--porcelain', '--', ...landingSources])) {
      landingLastmod = git(['log', '-1', '--format=%cI', '--', ...landingSources]) || null;
    }
  } catch {}
  fs.writeFileSync(path.join(ROOT,'dist','build-info.json'),JSON.stringify({commit, landingLastmod, landingFingerprint, builtAt: Date.now()})+'\n');
  return manifest;
}
if (require.main === module) {
  const result = build();
  process.stdout.write(JSON.stringify({ mode: result.mode, publicFiles: result.files.length, totalBytes: result.totalBytes }) + '\n');
}
module.exports = { build, renderLanding, PLACEHOLDER, OUTPUT };
