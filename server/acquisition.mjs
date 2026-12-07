import { editorialSearchPages } from './blog.mjs';
import publicConfig from './public-config.cjs';

const origin = 'https://naitea.fr';
const campaigns = new Set(['accueil','instagram','facebook','linkedin','kidigital','partenariat','campagne']);
const editorialPaths = new Set(editorialSearchPages.map(page => page.path).filter(path =>
  /^\/(?:blog\/|logiciel-|ressources(?:\/|$))/.test(path) && !path.startsWith('/blog/auteurs/') && !path.startsWith('/blog/categorie/')));
export const acquisitionNoticeVersion = '2026-12-07-v1';
export const acquisitionEnabled = env => env.NAITEA_ACQUISITION_ENABLED === 'true' &&
  /^[a-f0-9]{64}$/.test(env.NAITEA_ACQUISITION_PROOF_KEY ?? '');

export async function acquisitionSubject(email, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode('naitea-acquisition:' + email));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function acquisitionSource(value) {
  return typeof value === 'string' && (campaigns.has(value) || editorialPaths.has(value)) ? value : 'inconnue';
}
export const waitlistAttributionLink = path => '/?origine=' + encodeURIComponent(acquisitionSource(path)) + '#liste-attente';

export async function countAcquisition(env, source, offer, email, fetchImpl = fetch) {
  const config = publicConfig.readPublicConfig(env);
  const key = env.NAITEA_BOOKING_SUPABASE_SECRET;
  if (!config || !/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(key ?? '')) {
    console.warn('[naitea-acquisition] configuration_invalid');
    return;
  }
  try {
    const response = await fetchImpl(config.url + '/rest/v1/rpc/naitea_acquisition_record_consent', {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(4000),
      headers:{apikey:key,'Content-Type':'application/json'},
      body:JSON.stringify({p_source:acquisitionSource(source),p_offer:offer || 'non-renseignee',p_subject:await acquisitionSubject(email,env.NAITEA_ACQUISITION_PROOF_KEY),p_notice:acquisitionNoticeVersion}),
    });
    if (!response.ok) console.warn('[naitea-acquisition] aggregate_unavailable', response.status);
    await response.body?.cancel();
  } catch {
    console.warn('[naitea-acquisition] aggregate_unavailable');
  }
}

export function acquisitionLanding(html, url, env) {
  if (!acquisitionEnabled(env) || url.origin !== origin) return html;
  const source = acquisitionSource(url.searchParams.get('origine') ?? (url.pathname === '/' && !url.search ? 'accueil' : null));
  return html.replace('<!-- waitlist-acquisition -->', `<input type="hidden" name="origine" value="${source}"><input type="hidden" name="notice_acquisition" value="${acquisitionNoticeVersion}"><p class="waitlist-note"><label><input type="checkbox" name="mesure_acquisition" value="oui"> J’accepte que la source de mon inscription soit comptée dans les statistiques Naïtéa.</label> Facultatif. <a href="/confidentialite-mesure">Notice de confidentialité</a></p>`);
}

export function acquisitionQuery(url) {
  if ([...url.searchParams.keys()].some(key => !['debut','fin','periode','source'].includes(key) || url.searchParams.getAll(key).length !== 1)) return null;
  const start = url.searchParams.get('debut');
  const end = url.searchParams.get('fin');
  const period = url.searchParams.get('periode') ?? 'jour';
  const source = url.searchParams.get('source') ?? '';
  const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10) === value;
  if (!day(start) || !day(end) || start > end || Date.parse(end)-Date.parse(start)>366*86400000 ||
      !['jour','semaine','mois'].includes(period) ||
      !/^([a-z0-9-]{0,40}|\/(?:blog\/|logiciel-|ressources\/?)[a-z0-9/-]{0,150})$/.test(source)) return null;
  return {p_start:start,p_end:end,p_period:period,p_source:source || null};
}

export function acquisitionNotice(request) {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mesure de l’origine des inscriptions | Naïtéa</title></head><body><main><h1>Mesure de l’origine des inscriptions</h1>
<p>Version ${acquisitionNoticeVersion}. Naïtéa utilise ton consentement pour mesurer l’origine des nouveaux contacts confirmés sur sa liste d’attente. La case est facultative et décochée par défaut. Ton choix ne change pas ton inscription.</p>
<p>Les statistiques contiennent la date, une catégorie d’origine et l’offre le cas échéant. Les agrégats sont conservés 400 jours pour permettre une comparaison annuelle. Aucun cookie de mesure, identifiant de navigation, référent brut, adresse IP ou montant du simulateur n’alimente ces statistiques.</p>
<p>Pour démontrer ton choix, Naïtéa conserve séparément une empreinte pseudonymisée de ton adresse e-mail, la date de ton accord et la version de cette notice. Cette preuve est accessible aux personnes chargées du respect de la confidentialité et est conservée au maximum 400 jours.</p>
<p>Tu peux retirer ton consentement ou exercer tes droits d’accès, de rectification, d’effacement et de limitation à <a href="mailto:contact@naitea.fr">contact@naitea.fr</a>. Le retrait ne change pas ton inscription. Les chiffres déjà agrégés ne permettent pas de retrouver ton inscription. Tu peux aussi déposer une réclamation auprès de la CNIL.</p>
<p><a href="/confidentialite">Politique de confidentialité de Naïtéa</a></p></main></body></html>`;
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}
