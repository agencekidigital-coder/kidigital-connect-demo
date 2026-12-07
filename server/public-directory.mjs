import metadata from './public-metadata.cjs';
import { ORIGIN, safePath, searchEnabled, searchRPC } from './search-index.mjs';
import { publicFamilyProfileConfigured } from './professional-family-page.mjs';

export const directoryPath = /^\/professionnelles(?:\/page\/([1-9]\d{0,3}))?$/;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const pathFor = page => page === 1 ? '/professionnelles' : '/professionnelles/page/' + page;

export async function directoryResponse(request, env) {
  const url = new URL(request.url);
  const match = directoryPath.exec(url.pathname);
  const page = Number(match?.[1] ?? 1);
  const missing = () => new Response('Page introuvable.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!match || url.search || !['GET', 'HEAD'].includes(request.method) || !searchEnabled(url, env) ||
      env.NAITEA_DYNAMIC_SITEMAP_ENABLED !== 'true' || !publicFamilyProfileConfigured(env)) return missing();
  if (pathFor(page) !== url.pathname) return new Response(null, { status: 308, headers: { Location: pathFor(page) } });
  const rows = await searchRPC(env, 'naitea_public_directory', { p_page: page });
  if (!Array.isArray(rows) || rows.length > 25 || rows.some(row => !safePath(row.path, 'professionnels'))) {
    throw Error('Annuaire indisponible');
  }
  if (!rows.length) return missing();
  const title = 'Découvrir les professionnelles | Naïtéa';
  const description = 'Découvrez les professionnelles de la périnatalité et de la parentalité et consultez leur fiche.';
  const cards = rows.slice(0, 24).map(row => '<li class="family-section"><h2><a href="' +
    escape(row.path) + '">' + escape(row.name) + '</a></h2>' +
    (row.job ? '<p class="family-profession">' + escape(row.job) + '</p>' : '') +
    (row.city ? '<p class="family-location">' + escape(row.city) + '</p>' : '') + '</li>').join('');
  const pagination = (page > 1 ? '<a href="' + pathFor(page - 1) + '">Page précédente</a>' : '') +
    (rows.length === 25 && page < 9999 ? '<a href="' + pathFor(page + 1) + '">Page suivante</a>' : '');
  const seo = metadata.render({ canonical: ORIGIN + pathFor(page), title: page === 1 ? title : 'Professionnelles – page ' + page + ' | Naïtéa', description });
  const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    seo + '<link rel="stylesheet" href="/assets/professional-page.css"><link rel="stylesheet" href="/assets/public-directory.css"></head>' +
    '<body><header class="family-header"><a href="/">Naïtéa</a></header><main class="family-main"><h1>Découvrir les professionnelles</h1><p>' + description +
    '</p><ul class="directory-cards">' + cards + '</ul>' +
    (pagination ? '<nav class="family-section-nav" aria-label="Pagination">' + pagination + '</nav>' : '') + '</main></body></html>';
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
