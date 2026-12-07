import dates from './publication-dates.cjs';
import { editorialSearchPages } from './blog.mjs';
import { bookingConfig } from './booking-config.mjs';
import { preparationOnly } from './beta-preparation.mjs';
import { publicFamilyProfileConfigured } from './professional-family-page.mjs';
import { bytes } from './public-workshop.mjs';
import publicConfig from './public-config.cjs';

export const ORIGIN = 'https://naitea.fr';
const PAGE_SIZE = 1000;
const CATEGORIES = ['professionnels', 'ateliers', 'accompagnements'];
const SHARD = /^\/sitemap-(pages|professionnels|ateliers|accompagnements)-([1-9][0-9]{0,4})\.xml$/;
const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const UUID = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const PATHS = {
  professionnels: new RegExp('^/professionnelle/(?:' + SLUG + ')(?:/' + SLUG + '/' + SLUG + ')?$'),
  ateliers: new RegExp('^/atelier/' + SLUG + '$'),
  accompagnements: new RegExp('^/(?:accompagnement/' + UUID + '|accompagnement-' + SLUG + ')$'),
};

// Register future static editorial pages only after their canonical routes exist.
export const staticPages = build => [{ path: '/', lastmod: build.landingLastmod, fingerprint: build.landingFingerprint }, ...editorialSearchPages];
export const searchEnabled = (url, env) => url.origin === ORIGIN && !preparationOnly(env);
export const sitemapPath = path => path === '/sitemap.xml' || SHARD.test(path);

export function robotsResponse(enabled) {
  const body = enabled ? 'User-agent: *\nAllow: /\nSitemap: ' + ORIGIN + '/sitemap.xml\n' : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export function searchFlags(env) {
  const booking = bookingConfig(env);
  return { p_workshops: env.NAITEA_PUBLICATION_ENABLED === 'true',
    p_services: booking?.mode === 'family' && booking.origin === ORIGIN };
}

export async function searchRPC(env, name, args, timeout = 8000) {
  const config = publicConfig.readPublicConfig(env);
  const response = await fetch(config.url + '/rest/v1/rpc/' + name, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(timeout),
    headers: { apikey: env.NAITEA_BOOKING_SUPABASE_SECRET, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(args),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error('Projection de recherche indisponible');
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await bytes(response, 4 * 1024 * 1024)));
}

async function dynamicPages(env, kind = null, page = 1, path = null) {
  if (env.NAITEA_DYNAMIC_SITEMAP_ENABLED !== 'true' || !publicFamilyProfileConfigured(env)) return { rows: [], counts: {} };
  const { rows, counts } = await searchRPC(env, 'naitea_search_urls', {
    p_path: path, p_kind: kind, p_page: page, ...searchFlags(env),
  });
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE || !counts || typeof counts !== 'object' ||
      Object.entries(counts).some(([key, n]) => !CATEGORIES.includes(key) || !Number.isSafeInteger(n) || n < 1) ||
      rows.some(row => !row || !safePath(row.path, kind))) throw Error('Projection sitemap invalide');
  return { rows, counts };
}

export function safePath(path, kind) {
  if (typeof path !== 'string' || path.length > 280) return false;
  if (path.startsWith('/professionnelle/') && path.slice('/professionnelle/'.length).length > 260) return false;
  if (path.startsWith('/atelier/') && path.slice('/atelier/'.length).length > 180) return false;
  if (path.startsWith('/accompagnement-') && path.slice(1).length > 180) return false;
  return (kind ? [kind] : CATEGORIES).some(category => PATHS[category].test(path));
}

export async function searchPageEligible(url, env, build, { strict = false } = {}) {
  if (!searchEnabled(url, env) || url.search) return false;
  if (staticPages(build).some(page => page.path === url.pathname)) return true;
  if (!safePath(url.pathname)) return false;
  try {
    const { rows } = await dynamicPages(env, null, 1, url.pathname);
    return rows.some(row => row.path === url.pathname);
  } catch (error) {
    if (strict) throw error;
    return false;
  }
}

function xml(tag, contents) {
  return new Response('<?xml version="1.0" encoding="UTF-8"?><' + tag +
    ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + contents + '</' + tag + '>\n',
  { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function urlset(rows) {
  const entries = new Map(rows.map(row => [row.path, row.lastmod]));
  return xml('urlset', [...entries].map(([path, lastmod]) => {
    const time = typeof lastmod === 'string' ? Date.parse(lastmod) : NaN;
    // Every path is an allowlisted ASCII route. ISO dates and these paths need no XML escaping.
    const now = Date.now();
    const dayOnly = dates.isCalendarDate(lastmod);
    const value = dayOnly && lastmod <= dates.parisCalendarDate(now) ? lastmod
      : !dayOnly && Number.isFinite(time) && time <= now ? new Date(time).toISOString() : '';
    const date = value ? '<lastmod>' + value + '</lastmod>' : '';
    return '<url><loc>' + ORIGIN + path + '</loc>' + date + '</url>';
  }).join(''));
}

export async function sitemapResponse(url, path, env, build) {
  const shard = SHARD.exec(path);
  const missing = () => new Response('Page introuvable.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!searchEnabled(url, env)) return shard ? missing() : urlset([]);
  const pages = staticPages(build);
  if (shard) {
    const [, kind, number] = shard;
    const page = Number(number);
    if (kind === 'pages') {
      if (page !== 1) return missing();
      const { counts } = await dynamicPages(env, 'professionnels');
      return urlset(counts.professionnels ? [...pages, { path: '/professionnelles' }] : pages);
    }
    const { rows } = await dynamicPages(env, kind, page);
    return rows.length ? urlset(rows) : missing();
  }
  const { rows, counts } = await dynamicPages(env);
  if (counts.professionnels) pages.push({ path: '/professionnelles' });
  if (Object.values(counts).reduce((sum, n) => sum + n, pages.length) <= PAGE_SIZE) return urlset([...pages, ...rows]);
  const shards = CATEGORIES.map(kind => [kind, Math.ceil((counts[kind] ?? 0) / PAGE_SIZE)]);
  if (shards.reduce((sum, [, count]) => sum + count, 1) > 50000) throw Error('Trop de sitemaps');
  const parts = ['pages-1'];
  for (const [kind, count] of shards) {
    for (let page = 1; page <= count; page++) parts.push(kind + '-' + page);
  }
  return xml('sitemapindex', parts.map(part => '<sitemap><loc>' + ORIGIN + '/sitemap-' + part + '.xml</loc></sitemap>').join(''));
}

export async function searchRelated(url, env) {
  if (!searchEnabled(url, env) || url.search || !safePath(url.pathname) ||
      env.NAITEA_DYNAMIC_SITEMAP_ENABLED !== 'true' || !publicFamilyProfileConfigured(env)) return [];
  try {
    const rows = await searchRPC(env, 'naitea_search_related', { p_path: url.pathname, ...searchFlags(env) }, 1200);
    return Array.isArray(rows) ? rows.filter(row => row && CATEGORIES.includes(row.kind) &&
      safePath(row.path, row.kind) && new RegExp('^' + UUID + '$').test(row.id)) : [];
  } catch {
    return [];
  }
}
