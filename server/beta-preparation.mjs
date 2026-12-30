// A configuration-only beta: authenticated business setup remains available,
// while all family entrypoints and financial operations stop before any fetch.
export const preparationOnly = (env = {}) => env.NAITEA_BETA_SETUP_ONLY === 'true';
const SETUP_APIS = new Set(['/api/account', '/api/professional-profile', '/api/account/export', '/api/billing-profile', '/api/family-booking-settings', '/api/family-booking-check', '/api/family-booking-email-test', '/api/access', '/api/admin', '/api/admin/support', '/api/workshops', '/api/deployment', '/api/public-config', '/api/font', '/api/family-preview']);
// These routes are the browser-only prototype, not canonical professional pages
// or the server-backed reservation forms. Keep them closed in the family beta.
export const legacyFamilyEntryBlocked=(pathname,searchParams)=>['/familles','/familles/'].includes(pathname)||['vue','atelier','embed','boutique-cadeaux','gift-preview'].some(key=>searchParams.has(key));
export function preparationBlocked(pathname, searchParams) {
  if (pathname === '/api' || pathname.startsWith('/api/')) return !SETUP_APIS.has(pathname);
  if (/^\/(?:reservation|atelier|ateliers|accompagnement|rendez-vous)(?:\/|$)/.test(pathname) || /^\/accompagnement-/.test(pathname)) return true;
  return legacyFamilyEntryBlocked(pathname,searchParams);
}
export function preparationResponse(pathname) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (pathname === '/api' || pathname.startsWith('/api/')) return Response.json({ code: 'BETA_PREPARATION_ONLY', error: 'Cette fonction ouvrira après la phase de configuration.' }, { status: 423, headers });
  return new Response('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Réservations bientôt ouvertes | Naïtea</title><link rel="stylesheet" href="/assets/public-workshop-base.css"><link rel="stylesheet" href="/assets/naitea.css"><link rel="stylesheet" href="/assets/public-workshop.css"></head><body class="naitea-public-workshop"><header class="naitea-public-header"><a href="/decouvrir"><img src="/assets/berceau/transparent/naitea-logo.png" alt="Naïtea"></a></header><main class="main naitea-public-main"><section class="card"><h1>Les réservations ouvrent bientôt.</h1><p>Les professionnelles préparent leurs offres. La prise de rendez-vous et les inscriptions seront ouvertes à la prochaine étape.</p><a class="btn" href="/decouvrir">Découvrir Naïtea</a></section></main></body></html>', { status: 423, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
}
