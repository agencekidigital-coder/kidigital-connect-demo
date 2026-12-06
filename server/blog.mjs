import metadata from './public-metadata.cjs';
import structuredData from './structured-data.cjs';
import articles from '../marketing/blog-articles.json' with { type: 'json' };

const origin = 'https://naitea.fr';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publishedArticles = articles.filter(article => article.published !== false);
const orderedArticles = [...publishedArticles].sort((a, b) => b.date.localeCompare(a.date));
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function renderParagraph(parts) {
  return parts.map(part => {
    if (typeof part === 'string') return escapeHtml(part);
    const url = new URL(part.url, origin);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
      throw new Error('Lien d’article invalide.');
    }
    return `<a href="${escapeHtml(url.href)}">${escapeHtml(part.anchor)}</a>`;
  }).join('');
}

function renderBlock(block) {
  if (Array.isArray(block)) return `<p>${renderParagraph(block)}</p>`;
  if (block.items) {
    const tag = block.ordered ? 'ol' : 'ul';
    return `${block.label ? `<p><strong>${escapeHtml(block.label)}</strong></p>` : ''}
      <${tag}>${block.items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</${tag}>`;
  }
  return `<div class="blog-table" role="region" aria-label="Comparatif des méthodes de gestion" tabindex="0">
    <table>
      <thead><tr>${block.columns.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead>
      <tbody>${block.rows.map(([heading, ...cells]) => `<tr><th scope="row">${escapeHtml(heading)}</th>
        ${cells.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
  </div>`;
}

function renderArticle(article) {
  return `<article class="blog-article">
    <a class="blog-back" href="/blog">Tous les articles</a>
    <h1>${escapeHtml(article.title)}</h1>
    <time datetime="${article.date}">${dateFormat.format(new Date(article.date))}</time>
    ${article.author ? `<p>Par ${article.author.url ? `<a href="${escapeHtml(article.author.url)}">${escapeHtml(article.author.name)}</a>` : escapeHtml(article.author.name)}</p>` : ''}
    ${article.cover ? `<img src="${escapeHtml(article.cover.path)}" alt="${escapeHtml(article.cover.alt)}" style="max-width:100%;height:auto">` : ''}
    ${article.sections.map(({ heading, blocks }) => `
      <section>
        ${heading ? `<h2>${escapeHtml(heading)}</h2>` : ''}
        ${blocks.map(renderBlock).join('')}
      </section>`).join('')}
  </article>`;
}

function renderIndex() {
  return `<h1>Le blog Naïtea</h1>
  <p class="blog-intro">Des conseils pour développer et organiser son activité dans la périnatalité et la parentalité.</p>
  ${orderedArticles.length ? `<ul class="blog-list">${orderedArticles.map(article => `
    <li><h2><a href="/blog/${article.slug}">${escapeHtml(article.title)}</a></h2>
      <p>${escapeHtml(article.description)}</p>
      <time datetime="${article.date}">${dateFormat.format(new Date(article.date))}</time></li>`).join('')}</ul>`
    : '<p class="blog-empty">Les premiers articles seront bientôt disponibles.</p>'}`;
}

const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
  && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const editorialTitle = article => article.seoTitle ?? article.title;
const editorialDescription = article => article.seoDescription ?? article.description;
const publicAuthorURL = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};
for (const article of articles) {
  if (!slugPattern.test(article.slug) || !validDate(article.date)
      || (article.updatedOn !== undefined && (!validDate(article.updatedOn) || article.updatedOn < article.date))) {
    throw new Error('Adresse ou date d’article invalide.');
  }
  if (![article.title, article.description, editorialTitle(article), editorialDescription(article)].every(nonempty) ||
    (article.author && (!nonempty(article.author.name) ||
      (article.author.type && !['Person', 'Organization'].includes(article.author.type)) ||
      (article.author.url && !publicAuthorURL(article.author.url)))) ||
    (article.cover && (!nonempty(article.cover.alt) ||
      !/^\/assets\/(?:[\w-]+\/)*[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(article.cover.path)))) {
    throw new Error('Métadonnées d’article invalides pour ' + article.slug);
  }
}
if (new Set(articles.map(article => article.slug)).size !== articles.length) throw new Error('Deux articles ont la même adresse.');
for (const field of [editorialTitle, editorialDescription]) {
  const values = orderedArticles.map(article => field(article).trim().replace(/\s+/gu, ' ').toLowerCase());
  if (new Set(values).size !== values.length) throw new Error('Métadonnées dupliquées dans les articles.');
}

const pages = new Map([
  ['/blog', { title: 'Le blog Naïtea', description: 'Conseils pour les pros de la périnatalité et de la parentalité.', body: renderIndex() }],
  ...publishedArticles.map(article => [`/blog/${article.slug}`, { ...article, body: renderArticle(article) }]),
]);

export const blogSearchPages = orderedArticles.length ? [
  { path: '/blog' },
  ...orderedArticles.map(article => ({ path: `/blog/${article.slug}`, lastmod: article.updatedOn })),
] : [];

export function blogResponse(request, pathname, setSchema) {
  const canonicalPath = pathname.replace(/\/$/, '');
  const page = pages.get(canonicalPath);
  if (!page) return null;
  if (pathname !== canonicalPath || new URL(request.url).pathname !== canonicalPath) {
    return new Response(null, { status: 308, headers: { Location: canonicalPath } });
  }
  const canonical = origin + canonicalPath;
  const seo = metadata.render({ canonical, title: page.slug ? editorialTitle(page) : 'Blog périnatalité et parentalité', description: editorialDescription(page),
    image: page.cover?.path, imageAlt: page.cover?.alt, type: page.slug ? 'article' : 'website' });
  if (request.method === 'GET' && page.slug) setSchema?.(() => structuredData.articleNodes(origin + canonicalPath, page));
  return new Response(`<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${seo}
  <link rel="stylesheet" href="/assets/landing/landing.css">
  <link rel="stylesheet" href="/assets/blog.css">
</head>
<body>
  <a class="skip-link" href="#contenu">Aller au contenu</a>
  <header class="site-header"><div class="header-inner wrap">
    <a class="brand" href="/" aria-label="Naïtea, accueil">
      <img src="/assets/berceau/transparent/naitea-logo.png" alt="Naïtea" width="160" height="53">
    </a>
    <a class="blog-home" href="/">Découvrir Naïtea</a>
  </div></header>
  <main id="contenu" class="blog-main wrap" tabindex="-1">${page.body}</main>
</body>
</html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
