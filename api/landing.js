const commercialReference = require('../server/commercial-reference.cjs');
// Public marketing page. No account, contact, payment or database operation.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { render: renderMetadata } = require('../server/public-metadata.cjs');
const { homeGraph, serialize } = require('../server/structured-data.cjs');
const templatePath = path.join(__dirname, '..', 'marketing', 'landing.html');
function originFor(req, env) {
  if (env.NAITEA_PUBLIC_ORIGIN && env.VERCEL_ENV === 'production') {
    const url = new URL(env.NAITEA_PUBLIC_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('Invalid public origin');
    return url.origin;
  }
  const host = String(req.headers?.host || '');
  if (!/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host)) throw Error('Invalid host');
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  return new URL((local ? 'http://' : 'https://') + host).origin;
}
function createHandler({ env = process.env, readTemplate = () => fs.readFileSync(templatePath, 'utf8') } = {}) {
  return function handler(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
    let origin;
    try { origin = originFor(req, env); } catch { return res.status(400).end('Adresse de page invalide.'); }
    const isProduction = env.VERCEL_ENV === 'production', canonical = origin + '/decouvrir';
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const format = req.query?.format;
    if (format === 'robots' || format === 'sitemap') {
      const content = format === 'robots'
        ? 'User-agent: *\nDisallow: /\n'
        : '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n';
      res.setHeader('Content-Type', format === 'robots' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8');
      return res.status(200).end(req.method === 'HEAD' ? undefined : content);
    }
    const summaryItems = ['Ateliers, rendez-vous et réservations en ligne.', 'Un CRM pour suivre vos familles.', 'Communication, bons cadeaux et facturation.'];
    const summary = 'Naïtéa, logiciel tout en 1 pour les pros de la périnatalité, de la parentalité et de la petite enfance. ' + summaryItems.join(' ') + ' Cet aperçu utilise des données fictives, sans paiement ni email réel.';
    const schema = homeGraph(canonical, origin, summary);
    const seo = renderMetadata({
      canonical, title: 'Logiciel de gestion périnatalité et parentalité',
      description: 'Logiciel pour les professionnels de la périnatalité et de la parentalité. Gérez ateliers, réservations en ligne et suivi des familles. Liste d’attente ouverte.',
    });
    const values = { FEATURE_STATUS: commercialReference.featureCopy(['directory','booking','payments']), FINANCE_STATUS: commercialReference.featureCopy(['demonstration','payments','e-invoicing']), PRICE_FICHE: commercialReference.offerPrice('fiche'), PRICE_PRO: commercialReference.offerPrice('pro'), PRICE_PRO_PLUS: commercialReference.offerPrice('pro-plus'), SEO: seo, ORIGIN: origin, CANONICAL: canonical, ROBOTS: 'noindex, nofollow', YEAR: new Intl.DateTimeFormat('fr-FR', { year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date()), SUMMARY_ITEMS: summaryItems.map(text => '<li>' + text + '</li>').join(''), SCHEMA: serialize(schema) };
    let template = readTemplate();
    // Layout examples requested for review only. Never publish them as customer evidence.
    if (isProduction) template = template.replace(/<!-- preview-testimonials:start -->[\s\S]*?<!-- preview-testimonials:end -->/g, '');
    const html = template.replace(/\{\{(ORIGIN|CANONICAL|ROBOTS|YEAR|SUMMARY_ITEMS|SCHEMA|SEO|PRICE_FICHE|PRICE_PRO|PRICE_PRO_PLUS|FEATURE_STATUS|FINANCE_STATUS)\}\}/g, (_, key) => values[key]);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('ETag', '"' + crypto.createHash('sha256').update(html).digest('hex') + '"');
    res.status(200); return res.end(req.method === 'HEAD' ? undefined : html);
  };
}
module.exports = createHandler(); module.exports.createHandler = createHandler; module.exports.originFor = originFor;
