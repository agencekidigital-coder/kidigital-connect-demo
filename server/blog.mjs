import articles from '../marketing/blog-articles.json' with { type: 'json' };

const origin = 'https://naitea.fr';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const bySlug = new Map(articles.map(article => [article.slug, article]));
const orderedArticles = [...articles].sort((a, b) => b.date.localeCompare(a.date));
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

for (const article of articles) {
  if (!slugPattern.test(article.slug) || !/^\d{4}-\d{2}-\d{2}$/.test(article.date)
      || new Date(article.date).toISOString().slice(0, 10) !== article.date) {
    throw new Error('Adresse ou date d’article invalide.');
  }
}
if (bySlug.size !== articles.length) throw new Error('Deux articles ont la même adresse.');

const pages = new Map([
  ['/blog', { title: 'Le blog Naïtea', description: 'Conseils pour les pros de la périnatalité et de la parentalité.', body: renderIndex() }],
  ...articles.map(article => [`/blog/${article.slug}`, { ...article, body: renderArticle(article) }]),
]);

function publicBlog(request) {
  return new URL(request.url).origin === origin && articles.length > 0;
}

export function blogIndexable(request) {
  return publicBlog(request) && pages.has(new URL(request.url).pathname);
}

export function blogRobots(request) {
  const robots = 'User-agent: *\nDisallow: /\n';
  if (!publicBlog(request)) return robots;
  const assets = ['/assets/blog.css', '/assets/landing/landing.css', '/assets/landing/SourceSans3-Variable.woff2',
    '/assets/berceau/typographie/NaiteaTitres-Semibold.woff2', '/assets/berceau/transparent/naitea-logo.png'];
  return robots + ['Allow: /blog$', 'Allow: /blog/', ...assets.map(path => `Allow: ${path}$`),
    `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

export function blogSitemap(request) {
  const locations = publicBlog(request) ? [...pages.keys()].map(path => `<url><loc>${origin}${path}</loc></url>`).join('') : '';
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations}</urlset>\n`;
}

export function blogResponse(request, pathname) {
  const canonicalPath = pathname.replace(/\/$/, '');
  const page = pages.get(canonicalPath);
  if (!page) return null;
  if (pathname !== canonicalPath || new URL(request.url).pathname !== canonicalPath) {
    return new Response(null, { status: 308, headers: { Location: canonicalPath } });
  }
  const title = canonicalPath === '/blog' ? page.title : `${page.title} | Naïtea`;
  return new Response(`<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(page.description)}">
  <link rel="canonical" href="${origin}${canonicalPath}">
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
