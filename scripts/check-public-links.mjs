const root = new URL(process.argv[2] || 'https://naitea.fr');
const budget = 10000;
const urlFor = path => new URL(path, root).href;
const sitemapFiles = ['/sitemap.xml'];
const visitedSitemaps = new Set();
const listed = new Set();
const links = new Map();
const inbound = new Map();

async function read(path) {
  const response = await fetch(urlFor(path), { redirect: 'manual', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error(path + ' répond HTTP ' + response.status);
  return response.text();
}

function localPath(value, from = root) {
  try {
    const url = new URL(value, from);
    return url.origin === root.origin && !url.search && !url.hash ? url.pathname : null;
  } catch {
    return null;
  }
}

while (sitemapFiles.length) {
  const file = sitemapFiles.pop();
  if (visitedSitemaps.has(file)) continue;
  if (visitedSitemaps.size >= budget) throw Error('Trop de fichiers sitemap');
  visitedSitemaps.add(file);
  const xml = await read(file);
  for (const [, href] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const path = localPath(href);
    if (!path) throw Error('URL non canonique dans le sitemap');
    if (/<sitemapindex\b/.test(xml)) sitemapFiles.push(path);
    else listed.add(path);
    if (listed.size > budget) throw Error('Trop d’URL pour un contrôle complet');
  }
}
if (!listed.has('/')) throw Error('Accueil absent du sitemap');

const discovered = new Set(listed);
const bridge = /^(?:\/professionnelles\/page\/[1-9]\d{0,3}|\/blog\/categorie\/[a-z0-9-]+)$/;
for (const path of discovered) {
  // Published category pages and directory pagination can bridge to indexable pages.
  const source = await read(path);
  const destinations = new Set();
  for (const [, double, single] of source.matchAll(/<a\b[^>]*\bhref=(?:"([^"]+)"|'([^']+)')/gi)) {
    const dest = localPath(double ?? single, urlFor(path));
    if (!dest || dest === path) continue;
    if (listed.has(dest) || bridge.test(dest)) destinations.add(dest);
    if (listed.has(dest)) {
      if (!inbound.has(dest)) inbound.set(dest, new Set());
      inbound.get(dest).add(path);
    }
  }
  links.set(path, destinations);
  for (const dest of destinations) {
    discovered.add(dest);
    if (discovered.size > budget) throw Error('Trop d’URL pour un contrôle complet');
  }
}

const reachable = new Set(['/']);
for (const path of reachable) for (const dest of links.get(path) ?? []) reachable.add(dest);
const unreachable = [...listed].filter(path => !reachable.has(path)).sort();
const orphans = [...listed].filter(path => path !== '/' && !inbound.has(path)).sort();
console.log(JSON.stringify({ indexable: listed.size, checked: links.size, orphans, unreachable }, null, 2));
process.exitCode = unreachable.length || orphans.length ? 1 : 0;
