import { ORIGIN, safePath, searchEnabled, searchFlags, searchPageEligible, searchRPC, staticPages } from './search-index.mjs';
import { publicFamilyProfileConfigured } from './professional-family-page.mjs';

const endpoint = 'https://api.indexnow.org/indexnow';
const keyPattern = /^[a-zA-Z0-9-]{8,128}$/;
const editorialPath = /^\/(?:blog(?:\/[a-z0-9-]+){0,2}|logiciel-[a-z0-9-]+|metiers\/[a-z0-9-]+|(?:fonctionnalites|ressources)(?:\/[a-z0-9-]+)?|professionnelles(?:\/[a-z0-9-]+)?)?$/;
const sensitivePath = /(?:^|[-/])(?:test|demo|preview|staging|brouillon)(?:[-/]|$)|(?:\d[- ]?){8,}/i;

export function indexNowKeyResponse(request, env) {
  const url = new URL(request.url);
  const key = env.NAITEA_INDEXNOW_KEY;
  if (!searchEnabled(url, env) || !['simulate', 'live'].includes(env.NAITEA_INDEXNOW_MODE) ||
      !keyPattern.test(key ?? '') || url.search || url.pathname !== '/' + key + '.txt' ||
      !['GET', 'HEAD'].includes(request.method)) return null;
  return new Response(request.method === 'HEAD' ? null : key, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function acceptedPath(path) {
  // UUIDs used as opaque public route identifiers are allowed, phone-like segments are not.
  return typeof path === 'string' && !sensitivePath.test(path.replace(
    /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/g, ''
  )) && (safePath(path) || editorialPath.test(path));
}

async function hash(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare]));
}

export async function verifyIndexNowPage(response, href, removed) {
  try {
    if (response.headers.get('CF-Mitigated')) return false;
    if (removed && [404, 410].includes(response.status)) return true;
    if (removed && [301, 302, 307, 308].includes(response.status)) {
      const location = response.headers.get('Location');
      if (!location) return false;
      const target = new URL(location, href);
      return target.origin === ORIGIN && target.href !== href && acceptedPath(target.pathname) &&
        !target.search && !target.hash;
    }
    if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('text/html')) return false;
    const source = await response.text();
    const head = source.slice(0, source.toLowerCase().indexOf('</head>'));
    const tags = [...head.matchAll(/<(?:meta|link)\b[^>]*>/gi)].map(match => attributes(match[0]));
    const header = response.headers.get('X-Robots-Tag') ?? '';
    const noindex = /\b(?:noindex|none)\b/i.test(header) || tags.some(tag =>
      /^(?:robots|bingbot)$/i.test(tag.name ?? '') && /\b(?:noindex|none)\b/i.test(tag.content ?? ''));
    return removed ? noindex : !noindex &&
      tags.filter(tag => tag.rel?.toLowerCase() === 'canonical').map(tag => tag.href).join(' ') === href;
  } finally {
    if (!response.bodyUsed) await response.body?.cancel();
  }
}

function retryDelay(attempts, serverDelay = 0) {
  return Math.max(serverDelay, Math.min(21600, 60 * 2 ** Math.min(attempts, 9)) + Math.floor(Math.random() * 30));
}

function retryAfter(response) {
  const value = response.headers.get('Retry-After');
  if (!value) return 0;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.min(2147483647, Math.max(0, seconds)) : 0;
}

export async function runIndexNow(env, build, { rpc = searchRPC, fetchPage = fetch, send = fetch } = {}) {
  const mode = env.NAITEA_INDEXNOW_MODE;
  const key = env.NAITEA_INDEXNOW_KEY;
  if (!['simulate', 'live'].includes(mode) || env.NAITEA_BOOKING_ORIGIN !== ORIGIN ||
      !searchEnabled(new URL(ORIGIN), env) || env.NAITEA_DYNAMIC_SITEMAP_ENABLED !== 'true' ||
      !publicFamilyProfileConfigured(env)) return null;
  if (mode === 'live' && !keyPattern.test(key ?? '')) throw Error('Clé IndexNow absente ou invalide');

  const { observed_at, rows, total } = await rpc(env, 'naitea_indexnow_snapshot', searchFlags(env));
  if (!Number.isFinite(Date.parse(observed_at)) || !Array.isArray(rows) || rows.length !== total ||
      new Set(rows.map(row => row.path)).size !== total || rows.some(row => ((row.path !== '/professionnelles' && !safePath(row.path)) || !/^[a-f0-9]{32}$/.test(row.fingerprint)))) {
    throw Error('Instantané IndexNow incomplet');
  }
  const eligible = new Map(rows.filter(row => acceptedPath(row.path)).map(row => [row.path, row.fingerprint]));
  for (const page of staticPages(build)) {
    if (acceptedPath(page.path)) eligible.set(page.path, await hash(page.fingerprint ?? page.lastmod ?? ''));
  }
  const reconciled = await rpc(env, 'naitea_indexnow_reconcile', {
    p_observed_at: observed_at, p_rows: Object.fromEntries(eligible),
  });
  if (!reconciled) return null;
  if (mode === 'live' && env.NAITEA_INDEXNOW_SUBMISSIONS_PAUSED === 'true') {
    return { mode, eligible: eligible.size, paused: true, checked: 0, verified: 0, deferred: 0, submitted: 0, requests: 0, status: null };
  }
  const claimed = await rpc(env, 'naitea_indexnow_claim', {});
  const paused = entry => ({ path: entry.path, revision: entry.revision, delay_seconds: retryDelay(entry.attempts) });

  const checked = await Promise.all(claimed.map(async entry => {
    if (!acceptedPath(entry.path) || eligible.has(entry.path) === entry.removed) return { entry, ok: false };
    const href = ORIGIN + entry.path;
    try {
      // A provider error must never masquerade as a depublication.
      if (entry.removed && await searchPageEligible(new URL(href), env, build, { strict: true })) return { entry, ok: false };
      const response = await fetchPage(href, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(7000) });
      return { entry, ok: await verifyIndexNowPage(response, href, entry.removed) };
    } catch {
      return { entry, ok: false };
    }
  }));
  const ready = checked.filter(result => result.ok).map(result => result.entry);
  const results = checked.filter(result => !result.ok).map(result => ({
    ...paused(result.entry), result: 'verification_deferred',
  }));
  const notifications = ready.filter(entry => entry.notify);
  let status = null;
  let submittedAt;
  let delay = 0;
  if (notifications.length && mode === 'live') {
    try {
      submittedAt = new Date().toISOString();
      const response = await send(endpoint, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(7000),
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: new URL(ORIGIN).hostname, key, keyLocation: ORIGIN + '/' + key + '.txt',
          urlList: notifications.map(entry => ORIGIN + entry.path) }),
      });
      status = response.status;
      delay = retryAfter(response);
      await response.body?.cancel();
    } catch {
      status = 0;
    }
  }
  const delivered = mode === 'simulate' || [200, 202].includes(status);
  // Protocol/configuration failures suspend these revisions until corrected in the private queue.
  const permanent = status >= 400 && status < 500 && status !== 429;
  for (const entry of ready) {
    const result = mode === 'simulate' ? 'simulated' : !entry.notify ? 'baseline' : status ? 'http_' + status : 'network_error';
    const sent = mode === 'live' && entry.notify && submittedAt;
    const retry = status === 429
      ? Math.max(delay, Math.min(172800, 3600 * 2 ** Math.min(entry.attempts, 6)) + Math.floor(Math.random() * 120))
      : retryDelay(entry.attempts, delay);
    results.push({ ...paused(entry), result, verified: !entry.removed, delay_seconds: delivered || !entry.notify ? null
      : permanent ? 2147483647 : retry,
      ...(sent ? { submitted_at: submittedAt, http_status: status || null,
        content_revision: entry.removed ? 'removed' : eligible.get(entry.path) } : {}) });
  }
  if (results.length) await rpc(env, 'naitea_indexnow_finish', { p_results: results });
  return { mode, eligible: eligible.size, checked: claimed.length, verified: ready.length, deferred: claimed.length - ready.length,
    submitted: submittedAt ? notifications.length : 0, requests: submittedAt ? 1 : 0, status };
}
