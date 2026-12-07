import { editorialSearchPages } from './blog.mjs';
import publicConfig from './public-config.cjs';

const origin = 'https://naitea.fr';
const campaigns = new Set(['accueil','instagram','facebook','linkedin','kidigital','partenariat','campagne']);
const editorialPaths = new Set(editorialSearchPages.map(page => page.path).filter(path =>
  /^\/(?:blog\/|logiciel-|ressources(?:\/|$))/.test(path) && !path.startsWith('/blog/auteurs/') && !path.startsWith('/blog/categorie/')));
export const acquisitionEnabled = env => env.NAITEA_ACQUISITION_ENABLED === 'true';
export function acquisitionSource(value) {
  return typeof value === 'string' && (campaigns.has(value) || editorialPaths.has(value)) ? value : 'inconnue';
}
export const waitlistAttributionLink = path => '/?origine=' + encodeURIComponent(acquisitionSource(path)) + '#liste-attente';

export async function countAcquisition(env, source, offer, fetchImpl = fetch) {
  const config = publicConfig.readPublicConfig(env);
  const key = env.NAITEA_BOOKING_SUPABASE_SECRET;
  if (!config || !/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(key ?? '')) {
    console.warn('[naitea-acquisition] configuration_invalid');
    return;
  }
  try {
    const response = await fetchImpl(config.url + '/rest/v1/rpc/naitea_acquisition_increment', {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(4000),
      headers:{apikey:key,'Content-Type':'application/json'},
      body:JSON.stringify({p_source:acquisitionSource(source),p_offer:offer || 'non-renseignee'}),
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
  return html.replace('<!-- waitlist-acquisition -->', `<input type="hidden" name="origine" value="${source}"><p class="waitlist-note"><label><input type="checkbox" name="mesure_acquisition" value="oui"> J’accepte que la source de mon inscription soit comptée dans les statistiques Naïtéa.</label> Facultatif. <a href="/confidentialite">Confidentialité</a></p>`);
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
