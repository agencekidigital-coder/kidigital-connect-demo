import metadata from './public-metadata.cjs';
import structuredData from './structured-data.cjs';
import dates from './publication-dates.cjs';
import authorRecords from '../marketing/blog-authors.json' with { type: 'json' };
import articles from '../marketing/blog-articles.json' with { type: 'json' };

const origin = 'https://naitea.fr';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publishedArticles = articles.filter(article => article.published !== false);
const orderedArticles = [...publishedArticles].sort((a, b) => Date.parse(b.publishedAt ?? b.date) - Date.parse(a.publishedAt ?? a.date));
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' });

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

function renderAuthor(author) {
  const name = escapeHtml(author.name);
  const href = author.pagePath || author.url;
  return `<aside class="blog-author" aria-label="À propos de l’auteur">
    ${author.photo ? `<img class="blog-author-photo" src="${escapeHtml(author.photo.path)}" alt="${escapeHtml(author.photo.alt)}" width="72" height="72" loading="lazy">` : ''}
    <div><p class="blog-author-name">Par ${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}</p>
    ${author.bio ? `<p>${escapeHtml(author.bio)}</p>` : ''}</div>
  </aside>`;
}

function renderArticle(article) {
  return `<article class="blog-article">
    <a class="blog-back" href="/blog">Tous les articles</a>
    <h1>${escapeHtml(article.title)}</h1>
    <time datetime="${article.publishedAt ?? article.date}">${dateFormat.format(new Date(article.date))}</time>
    ${article.cover ? `<img src="${escapeHtml(article.cover.path)}" alt="${escapeHtml(article.cover.alt)}" class="blog-cover">` : ''}
    ${article.sections.map(({ heading, blocks }) => `
      <section>
        ${heading ? `<h2>${escapeHtml(heading)}</h2>` : ''}
        ${blocks.map(renderBlock).join('')}
      </section>`).join('')}
    ${article.author ? renderAuthor(article.author) : ''}
  </article>`;
}

function renderIndex() {
  return `<h1>Le blog Naïtea</h1>
  <p class="blog-intro">Des conseils pour développer et organiser son activité dans la périnatalité et la parentalité.</p>
  ${orderedArticles.length ? `<ul class="blog-list">${orderedArticles.map(article => `
    <li><h2><a href="/blog/${article.slug}">${escapeHtml(article.title)}</a></h2>
      <p>${escapeHtml(article.description)}</p>
      <time datetime="${article.publishedAt ?? article.date}">${dateFormat.format(new Date(article.date))}</time></li>`).join('')}</ul>`
    : '<p class="blog-empty">Les premiers articles seront bientôt disponibles.</p>'}`;
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const editorialTitle = article => article.seoTitle ?? article.title;
const editorialDescription = article => article.seoDescription ?? article.description;
const publicAuthorURL = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};
const validImage = image => image && nonempty(image.alt) &&
  typeof image.path === 'string' && /^\/assets\/(?:[\w-]+\/)*[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(image.path);
const validAuthor = author => author && nonempty(author.name) &&
  (!author.type || ['Person', 'Organization'].includes(author.type)) &&
  (author.bio === undefined || nonempty(author.bio)) &&
  (author.url === undefined || publicAuthorURL(author.url)) &&
  (author.photo === undefined || validImage(author.photo));
const authors = new Map(Object.entries(authorRecords).map(([slug, record]) => {
  if (!slugPattern.test(slug) || !validAuthor(record) || (record.publishPage !== undefined && typeof record.publishPage !== 'boolean')) {
    throw new Error('Données d’auteur invalides : ' + slug);
  }
  const hasPublishedArticle = publishedArticles.some(article => article.authorId === slug);
  return [slug, { ...record, slug, pagePath: record.publishPage === true && hasPublishedArticle ? '/blog/auteurs/' + slug : undefined }];
}));

for (const article of articles) {
  if (!slugPattern.test(article.slug) || !dates.isCalendarDate(article.date) ||
      (article.publishedAt !== undefined && (!dates.isZonedTimestamp(article.publishedAt) || dates.parisCalendarDate(article.publishedAt) !== article.date)) ||
      (article.modifiedAt !== undefined && (!dates.isZonedTimestamp(article.modifiedAt) || (article.publishedAt ? Date.parse(article.modifiedAt) < Date.parse(article.publishedAt) : dates.parisCalendarDate(article.modifiedAt) < article.date)))) {
    throw new Error('Adresse ou date d’article invalide.');
  }
  if (![article.title, article.description, editorialTitle(article), editorialDescription(article)].every(nonempty) ||
    (article.authorId !== undefined && (!authors.has(article.authorId) || article.author !== undefined)) ||
    (article.author !== undefined && !validAuthor(article.author)) ||
    (article.cover !== undefined && !validImage(article.cover))) {
    throw new Error('Métadonnées d’article invalides pour ' + article.slug);
  }
}
if (new Set(articles.map(article => article.slug)).size !== articles.length) throw new Error('Deux articles ont la même adresse.');
for (const field of [editorialTitle, editorialDescription]) {
  const values = orderedArticles.map(article => field(article).trim().replace(/\s+/gu, ' ').toLowerCase());
  if (new Set(values).size !== values.length) throw new Error('Métadonnées dupliquées dans les articles.');
}

const authoredPages = [...authors.values()].filter(author => author.pagePath);
const pages = new Map([
  ['/blog', { title: 'Le blog Naïtéa', description: 'Conseils pour les pros de la périnatalité et de la parentalité.', body: renderIndex() }],
  ...publishedArticles.map(article => {
    const model = { ...article, author: authors.get(article.authorId) ?? article.author };
    return ['/blog/' + article.slug, { ...model, body: renderArticle(model) }];
  }),
  ...authoredPages.map(author => [author.pagePath, {
    authorProfile: author, title: author.name, description: author.bio || 'Découvrez les articles de ' + author.name + ' sur le blog Naïtéa.',
    cover: author.photo, body: `<a class="blog-back" href="/blog">Tous les articles</a>
      <h1>${escapeHtml(author.name)}</h1>
      ${renderAuthor({ ...author, pagePath: undefined, url: undefined })}
      <h2>Articles</h2><ul class="blog-list">${orderedArticles.filter(article => article.authorId === author.slug)
        .map(article => `<li><a href="/blog/${article.slug}">${escapeHtml(article.title)}</a></li>`).join('')}</ul>`,
  }]),
]);

export const blogSearchPages = orderedArticles.length ? [
  { path: '/blog', fingerprint: JSON.stringify(orderedArticles.map(({ slug, title, description, cover }) => ({ slug, title, description, cover }))) },
  ...orderedArticles.map(article => ({ path: '/blog/' + article.slug,
    lastmod: article.modifiedAt ?? article.publishedAt ?? article.date, fingerprint: JSON.stringify(pages.get('/blog/' + article.slug)) })),
  ...authoredPages.map(author => ({ path: author.pagePath, fingerprint: JSON.stringify(pages.get(author.pagePath)) })),
] : [];

export function blogResponse(request, pathname, setSchema) {
  const canonicalPath = pathname.replace(/\/$/, '');
  const page = pages.get(canonicalPath);
  if (!page) return null;
  if (pathname !== canonicalPath || new URL(request.url).pathname !== canonicalPath) {
    return new Response(null, { status: 308, headers: { Location: canonicalPath } });
  }
  const canonical = origin + canonicalPath;
  const seo = metadata.render({ canonical, title: canonicalPath === '/blog' ? 'Blog périnatalité et parentalité' : editorialTitle(page), description: editorialDescription(page),
    image: page.cover?.path, imageAlt: page.cover?.alt, type: page.slug ? 'article' : page.authorProfile ? 'profile' : 'website' });
  if (request.method === 'GET' && page.slug) setSchema?.(() => structuredData.articleNodes(canonical, page));
  if (request.method === 'GET' && page.authorProfile) setSchema?.(() => structuredData.authorPageNodes(canonical, page.authorProfile));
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
