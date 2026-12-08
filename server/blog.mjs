import { renderDoulaTarifs } from './doula-tarifs.mjs';
import { renderDoulaRevenue } from './doula-revenue.mjs';
import { regulatory, frenchNumber } from '../assets/resources/doula-revenue-model.js';
import { renderCommercialPage } from './commercial-page.mjs';
import metadata from './public-metadata.cjs';
import structuredData from './structured-data.cjs';
import dates from './publication-dates.cjs';
import authorRecords from '../marketing/blog-authors.json' with { type: 'json' };
import articles from '../marketing/blog-articles.json' with { type: 'json' };

import categoryRecords from '../marketing/blog-categories.json' with { type: 'json' };
import editorialRecords from '../marketing/editorial-pages.json' with { type: 'json' };

const origin = 'https://naitea.fr';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publishedArticles = articles.filter(article => article.published !== false);
const orderedArticles = [...publishedArticles].sort((a, b) => (Date.parse(b.publishedAt ?? b.date) || 0) - (Date.parse(a.publishedAt ?? a.date) || 0));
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
    if (url.origin === origin && isCatalogPath(url.pathname) && !publicLinkTitles.has(url.pathname)) {
      return escapeHtml(part.anchor);
    }
    return `<a href="${escapeHtml(url.href)}">${escapeHtml(part.anchor)}</a>`;
  }).join('');
}

function renderBlock(block, currentPath) {
  if (Array.isArray(block)) return `<p>${renderParagraph(block)}</p>`;
  if (block.type === 'image') return renderEditorialImage(block.image);
  if (block.type === 'faq') {
    return `<dl class="blog-faq">${block.entries.map(({ question, answer }) =>
      `<dt>${escapeHtml(question)}</dt><dd>${renderParagraph(answer)}</dd>`).join('')}</dl>`;
  }
  if (block.type === 'cta') {
    return block.destination ? renderCTA(block.destination, block.label) :
      resolveLinks([block.path], currentPath).map(([path, title]) =>
        `<div class="blog-cta${path==='/ressources/calculateur-tarifs-doula'?' tariff-callout':''}">${path==='/ressources/calculateur-tarifs-doula'?'<img src="/assets/resources/apercu-tarifs-doula-900.webp" srcset="/assets/resources/apercu-tarifs-doula-450.webp 450w, /assets/resources/apercu-tarifs-doula-900.webp 900w, /assets/resources/apercu-tarifs-doula.webp 1440w" sizes="(max-width: 700px) calc(100vw - 72px), 540px" width="900" height="600" alt="Aperçu du calculateur de tarifs" loading="lazy">':''}<a class="button" href="${path}">${escapeHtml(block.label ?? title)}</a></div>`).join('');
  }
  if (block.items) {
    const tag = block.ordered ? 'ol' : 'ul';
    return `${block.label ? `<p><strong>${escapeHtml(block.label)}</strong></p>` : ''}
      <${tag}>${block.items.map(item => `<li>${block.type === 'checklist' ? '<span aria-hidden="true">☐ </span>' : ''}${renderParagraph(Array.isArray(item) ? item : [item])}</li>`).join('')}</${tag}>`;
  }
  return `<div class="blog-table" role="region" aria-label="${escapeHtml(block.label ?? 'Comparatif des méthodes de gestion')}" tabindex="0">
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

function renderEditorialImage(image, cover = false) {
  const size = image.width ? ` width="${image.width}" height="${image.height}"` : '';
  const variants = image.variants?.length
    ? ` srcset="${[...image.variants, { path: image.path, width: image.width }].sort((a, b) => a.width - b.width)
        .map(item => `${escapeHtml(item.path)} ${item.width}w`).join(', ')}" sizes="(max-width: 800px) calc(100vw - 40px), 760px"` : '';
  const credit = image.credit ? `<a href="${escapeHtml(image.credit.source)}">${escapeHtml(image.credit.name)}</a>` : '';
  return `<figure class="blog-image${cover ? ' blog-image-cover' : ''}">
    <img src="${escapeHtml(image.path)}" alt="${escapeHtml(image.alt)}"${size}${variants}
      ${cover ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>
    ${image.caption || credit ? `<figcaption>${image.caption ? `<span>${escapeHtml(image.caption)}</span>` : ''}${credit ? `<small>Photo · ${credit}</small>` : ''}</figcaption>` : ''}
  </figure>`;
}

function renderCover(cover) {
  return cover ? renderEditorialImage(cover, true) : '';
}

function renderDate(value) {
  return `<time datetime="${value}">${dateFormat.format(new Date(value))}</time>`;
}

function renderArticle(article) {
  const category = article.category;
  const headings = article.sections.filter(section => section.heading);
  const sources = article.sources ?? [];
  const related = resolveLinks(article.relatedArticles?.map(slug => '/blog/' + slug), articlePath(article));
  return `<article class="blog-article">
    <nav class="blog-trail" aria-label="Fil d’Ariane">
      <a href="/blog">Tous les articles</a>
      ${category ? `<a href="${category.path}">${escapeHtml(category.title)}</a>` : ''}
      <span class="blog-current" aria-current="page">${escapeHtml(article.title)}</span>
    </nav>
    <h1>${escapeHtml(article.title)}</h1>
    ${renderCover(article.cover)}
    ${article.date ? renderDate(article.publishedAt ?? article.date) : ''}
    ${article.modifiedAt ? `<p class="blog-updated">Mis à jour le ${renderDate(article.modifiedAt)}</p>` : ''}
        ${headings.length >= 4 ? `<nav class="blog-toc" aria-labelledby="sommaire"><h2 id="sommaire">Sommaire</h2>
      <ol>${renderContents(headings)}</ol>
    </nav>` : ''}
    ${renderSections(article.sections, articlePath(article))}
    ${article.author ? renderAuthor(article.author) : ''}
    ${(article.credits ?? []).map(credit => {
      const person = authors.get(credit.authorId);
      const role = credit.role === 'reviewer' ? 'Relecture experte' : 'Contribution';
      const name = escapeHtml(person.name);
      const href = person.pagePath || person.url;
      return `<p class="blog-credit">${role} · ${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}</p>`;
    }).join('')}
    ${sources.length ? `<section><h2>Sources</h2><ul>${sources.map(source =>
      `<li><a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a></li>`).join('')}</ul></section>` : ''}
    ${article.sections.some(section => section.blocks.some(block => block.type === 'cta' && block.destination === category?.audience)) ? '' : renderCTA(category?.audience)}
    ${renderLinks('Articles associés', related)}
    ${renderLinks('À découvrir aussi', resolveLinks(article.relatedPages, articlePath(article)))}
  </article>`;
}

function renderContents(headings) {
  const groups = [];
  for (const section of headings) {
    if (section.level === 3) groups.at(-1).children.push(section);
    else groups.push({ ...section, children: [] });
  }
  const link = section => `<a href="#${section.id}">${escapeHtml(section.heading.replace(/^\d+\.\s+/, ''))}</a>`;
  return groups.map(group => `<li>${link(group)}${group.children.length
    ? `<ol>${group.children.map(section => `<li>${link(section)}</li>`).join('')}</ol>` : ''}</li>`).join('');
}

function renderSections(sections, currentPath) {
  return sections.map(({ heading, id, level, blocks }) => {
    const tag = level === 3 ? 'h3' : 'h2';
    return `<section>
      ${heading ? `<${tag} id="${id}" tabindex="-1">${escapeHtml(heading)}</${tag}>` : ''}
      ${blocks.map(block => renderBlock(block, currentPath)).join('')}
    </section>`;
  }).join('');
}

function renderCTA(audience, label) {
  if (!audience) return '';
  const families = audience === 'families';
  const path = families ? '/professionnelles' : '/#liste-attente';
  const text = label ?? (families ? 'Consulter l’annuaire' : 'Rejoindre la liste d’attente');
  return `<div class="blog-cta${path==='/ressources/calculateur-tarifs-doula'?' tariff-callout':''}">${path==='/ressources/calculateur-tarifs-doula'?'<img src="/assets/resources/apercu-tarifs-doula-900.webp" srcset="/assets/resources/apercu-tarifs-doula-450.webp 450w, /assets/resources/apercu-tarifs-doula-900.webp 900w, /assets/resources/apercu-tarifs-doula.webp 1440w" sizes="(max-width: 700px) calc(100vw - 72px), 540px" width="900" height="600" alt="Aperçu du calculateur de tarifs" loading="lazy">':''}<a class="button" href="${path}">${escapeHtml(text)}</a></div>`;
}

function renderRevenueReferences(showSources = true) {
  const checked = dateFormat.format(new Date(regulatory.checkedOn));
  return `<section aria-labelledby="reperes-doula">
    <h2 id="reperes-doula">Repères réglementaires${showSources ? ' et sources officielles' : ''}</h2>
    <p>Vérifiés le ${checked}. Les taux de 2026 peuvent changer en 2027.</p>
    <ul>
      <li>Micro-entreprise libérale non réglementée, régime de droit commun : ${frenchNumber.format(regulatory.contributions)} % de cotisations et ${frenchNumber.format(regulatory.training)} % de CFP.</li>
      <li>Plafond micro pour les prestations de services en 2026–2028 : ${frenchNumber.format(regulatory.micro)} €.</li>
      <li>Franchise de TVA : ${frenchNumber.format(regulatory.vatBase)} € au seuil de base et ${frenchNumber.format(regulatory.vatUpper)} € au seuil majoré.</li>
    </ul>
    ${showSources ? `<ul>${regulatory.sources.map(([label, url]) => `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></li>`).join('')}</ul>` : ''}
  </section>`;
}

function renderLinks(title, links) {
  if (!links.length) return '';
  return `<section class="mag-related"><h2>${title}</h2><ul class="mag-grid">${links.map(([href,label]) => {
    const article = publishedArticles.find(item => articlePath(item) === href);
    const page = editorialPages.find(item => item.path === href);
    if (article) return articleCard(article, false, 3);
    if (page?.card) return resourceCard(page, false, undefined, 3);
    const image = page?.kind === 'logiciel' ? {
      path: '/assets/landing/optimized/maman-et-bebe-640.2a47a8b160ed.webp',
      width: 640, height: 640, alt: 'Une mère tient son bébé',
      variants: [{path:'/assets/landing/optimized/maman-et-bebe-320.a4fb72ceb252.webp',width:320}],
    } : undefined;
    return renderMagCard({href,title:label,image,level:3,description:page?.description,
      type:page?.kind === 'logiciel' ? 'Logiciel Naïtéa' : undefined,cta:'Découvrir'});
  }).join('')}</ul></section>`;
}

const blogIntro = "Entreprendre, s'organiser, communiquer et accompagner les familles… Découvre nos conseils, guides pratiques et ressources pour développer ton activité dans la périnatalité et la parentalité, à ton rythme.";
const resourceIntro = "Parce qu'entreprendre dans la périnatalité et la parentalité, c'est aussi apprendre à gérer, organiser et développer son activité, Naïtéa met à ta disposition des outils gratuits pensés pour simplifier ton quotidien.";
const resourceCategories = new Map([
  ['entreprendre','Entreprendre'], ['gestion-finances','Gestion & finances'],
  ['organisation','Organisation'], ['communication-visibilite','Communication & visibilité'],
]);
function cardPicture(image, href, eager) {
  if (!image) return '';
  const variants = [...(image.variants ?? []),{path:image.path,width:image.width}];
  return `<a class="mag-picture" href="${href}"><img src="${image.path}" alt="${escapeHtml(image.alt)}"
    width="${image.width}" height="${image.height}" srcset="${variants.map(v=>v.path+' '+v.width+'w').join(', ')}"
    sizes="(max-width: 599px) calc(100vw - 32px), (max-width: 899px) 46vw, 350px" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></a>`;
}
function resourceImage(page) {
  const path = page.card?.image;
  if (!path) return undefined;
  return {path,width:1440,height:960,alt:'Aperçu de '+page.title,variants:[
    {path:path.replace('.webp','-450.webp'),width:450},
    {path:path.replace('.webp','-900.webp'),width:900},
  ]};
}

function renderMagCard({href,title,image,badge,date,type,description,cta,eager=false,level=3}) {
  return `<li class="mag-card">${image || badge ? `<div class="mag-media">${cardPicture(image,href,eager)}
    ${badge ? `<a class="mag-pill" href="${badge.path}">${escapeHtml(badge.title)}</a>` : ''}</div>` : ''}
    <div class="mag-card-body">${date ? renderDate(date) : ''}${type ? `<p class="mag-type">${escapeHtml(type)}</p>` : ''}
    <h${level}><a href="${href}">${escapeHtml(title)}</a></h${level}>
    ${description ? `<p>${escapeHtml(description)}</p>` : ''}
    <a class="mag-link" aria-label="${escapeHtml(cta+ ' : '+title)}" href="${href}">${escapeHtml(cta)} <span aria-hidden="true">→</span></a>
    </div></li>`;
}

function articleCard(article,eager,level=2) {
  return renderMagCard({href:articlePath(article),title:article.title,image:article.cover,badge:categories.get(article.category),
    date:article.publishedAt ?? article.date,description:article.description,cta:'Lire l’article',eager,level});
}

function resourceCard(page,eager,badge,level=3) {
  return renderMagCard({href:page.path,title:page.title,image:resourceImage(page),badge,type:page.card?.type,
    description:page.card?.description ?? page.description,cta:page.card?.cta ?? 'Découvrir la ressource',eager,level});
}
function renderListing(path, title, intro, listing, pager = '') {
  const page = path === '/blog' || path.startsWith('/blog/page/');
  const navigation = [...categories.values()].filter(category => category.articles.length);
  const items = [['/blog', 'Tous les articles'], ...navigation.map(category => [category.path, category.title])];
  return `<header class="mag-header">${page ? '<p class="mag-eyebrow">LE MAG’ NAÏTÉA</p>' : ''}
    <h1>${escapeHtml(title)}</h1>${intro ? `<p>${escapeHtml(intro)}</p>` : ''}</header>
    <nav aria-label="Rubriques du blog"><ul class="blog-categories mag-nav">
      ${items.map(([href,label])=>`<li><a href="${href}"${path===href || (page && href==='/blog')?' aria-current="page"':''}>${escapeHtml(label)}</a></li>`).join('')}
    </ul></nav>
    <ul class="mag-grid">${listing.map((article,index)=>articleCard(article,index===0)).join('')}</ul>${pager}`;
}
function renderResources(entries) {
  const active = [...resourceCategories].filter(([key])=>entries.some(entry=>entry.card?.category===key));
  return `<header class="mag-header"><p class="mag-eyebrow">LA BOÎTE À OUTILS NAÏTÉA</p>
    <h1>Des petits outils pour de grands projets.</h1><p>${escapeHtml(resourceIntro)}</p>
    <p>Des ressources pratiques, accessibles sans inscription, pour faire grandir ton activité à ton rythme.</p></header>
    <nav aria-label="Catégories de ressources"><ul class="blog-categories mag-nav"><li><a href="#toutes-les-ressources">Toutes les ressources</a></li>
    ${active.map(([id,label])=>`<li><a href="#${id}">${escapeHtml(label)}</a></li>`).join('')}</ul></nav>
    <div id="toutes-les-ressources">${[...active,[null,'Autres ressources']].map(([id,label])=>{
      const group=entries.filter(entry=>id?entry.card?.category===id:!resourceCategories.has(entry.card?.category));
      if(!group.length)return '';
      return `<section class="mag-group"${id?` id="${id}"`:''}><h2>${escapeHtml(label)}</h2><ul class="mag-grid">${group.map((page,index)=>
        resourceCard(page,index===0 && id===active[0]?.[0],id ? {path:'#'+id,title:label} : undefined)
      ).join('')}</ul></section>`;
    }).join('')}</div>`;
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const articlePath = article => '/blog/' + article.slug;
const editorialTitle = article => article.seoTitle ?? article.title;
const editorialDescription = article => article.seoDescription ?? article.description;
const publicAuthorURL = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};
const validImage = image => image && nonempty(image.alt) &&
  (image.width === undefined && image.height === undefined ||
    [image.width, image.height].every(value => Number.isSafeInteger(value) && value > 0)) &&
  typeof image.path === 'string' && /^\/assets\/(?:[\w-]+\/)*[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(image.path);
const webpPath = value => typeof value === 'string' && /^\/assets\/blog\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(value);
function validEditorialImage(image, cover = false) {
  if (!image || !webpPath(image.path) || ![image.width, image.height].every(n => Number.isSafeInteger(n) && n > 0) ||
      (cover && (image.width !== 1200 || image.height !== 675 || image.decorative)) ||
      (image.decorative === true ? image.alt !== '' : !nonempty(image.alt)) ||
      (image.caption !== undefined && !nonempty(image.caption)) ||
      !nonempty(image.credit?.name) || !publicAuthorURL(image.credit?.source) || !publicAuthorURL(image.credit?.license) ||
      !Array.isArray(image.variants) || !image.variants.length) return false;
  const widths = new Set([image.width]);
  const paths = new Set([image.path]);
  return image.variants.every(variant => {
    if (!variant || !webpPath(variant.path) || !Number.isSafeInteger(variant.width) ||
        variant.width <= 0 || variant.width >= image.width || widths.has(variant.width) || paths.has(variant.path)) return false;
    widths.add(variant.width);
    paths.add(variant.path);
    return true;
  });
}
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

const categories = new Map(Object.entries(categoryRecords).map(([slug, record]) => {
  const listing = orderedArticles.filter(article => article.category === slug);
  if (!slugPattern.test(slug) || !nonempty(record.title) || !['families', 'professionals'].includes(record.audience) ||
      (record.indexable === true && ![record.intro, record.seoTitle, record.seoDescription].every(nonempty))) {
    throw new Error('Rubrique invalide : ' + slug);
  }
  return [slug, { ...record, path: '/blog/categorie/' + slug, articles: listing }];
}));

const editorialPaths = {
  logiciel: /^\/logiciel-[a-z0-9]+(?:-[a-z0-9]+)*$/,
  metier: /^\/metiers\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
  fonctionnalite: /^\/fonctionnalites\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
  ressource: /^\/ressources\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
  annuaire: /^\/professionnelles\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
};
const localPath = /^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const validList = (value, check) => value === undefined || Array.isArray(value) && value.every(check);
const textList = values => Array.isArray(values) && values.length > 0 && values.every(nonempty);
const validPart = part => nonempty(part) || (part && nonempty(part.anchor) && nonempty(part.url));
const validParagraph = parts => Array.isArray(parts) &&
  parts.every(part => typeof part === 'string' || validPart(part)) && parts.some(validPart);
function validBlock(block) {
  if (Array.isArray(block)) return validParagraph(block);
  if (!block) return false;
  if (block.type === 'image') return validEditorialImage(block.image);
  if (block.type === 'faq') return Array.isArray(block.entries) && block.entries.length > 0 &&
    block.entries.every(entry => entry && nonempty(entry.question) && validParagraph(entry.answer));
  if (block.type === 'cta') return block.destination !== undefined
    ? ['professionals', 'families'].includes(block.destination) && block.path === undefined && (block.label === undefined || nonempty(block.label))
    : typeof block.path === 'string' && localPath.test(block.path) && (block.label === undefined || nonempty(block.label));
  if (block.items) return (block.type === undefined || block.type === 'checklist') &&
    !(block.type === 'checklist' && block.ordered) && Array.isArray(block.items) && block.items.length > 0 &&
    block.items.every(item => nonempty(item) || validParagraph(item));
  return block.type === undefined && textList(block.columns) && Array.isArray(block.rows) &&
    block.rows.length > 0 && block.rows.every(row => textList(row) && row.length === block.columns.length);
}
function validSections(sections) {
  if (!Array.isArray(sections) || sections.length === 0) return false;
  let hasParent = false;
  for (const section of sections) {
    if (!section || !(section.heading === null || nonempty(section.heading)) ||
        (section.level !== undefined && (!section.heading || ![2, 3].includes(section.level))) ||
        (section.level === 3 && !hasParent) ||
        (section.id !== undefined && (!section.heading || !slugPattern.test(section.id))) ||
        !Array.isArray(section.blocks) || !section.blocks.length || !section.blocks.every(validBlock)) return false;
    if (section.heading && section.level !== 3) hasParent = true;
  }
  return true;
}
const hasBlocks = values => Array.isArray(values) && values.length > 0 && values.every(validBlock);
const commercialModes = new Set(['problems', 'pillars', 'agenda', 'ateliers', 'familles', 'studio',
  'fiche', 'timeline', 'text', 'growth', 'pricing', 'faq', 'closing']);
function validCommercialPage(page) {
  return page.kind === 'logiciel' && [page.cta, page.ctaNote].every(nonempty) && textList(page.summary) &&
    hasBlocks(page.hero) && Array.isArray(page.sections) && page.sections.length > 0 && page.sections.every(section => {
      if (!section || !commercialModes.has(section.mode) || !nonempty(section.heading)) return false;
      if (section.mode === 'faq') {
        return section.blocks?.length === 1 && section.blocks[0].type === 'faq' &&
          Array.isArray(section.blocks[0].entries) && section.blocks[0].entries.length > 0 &&
          section.blocks[0].entries.every(entry => nonempty(entry.question) && hasBlocks(entry.answer));
      }
      if (!hasBlocks(section.blocks)) return false;
      if (section.mode === 'pillars' || section.mode === 'pricing') {
        return Array.isArray(section.cards) && section.cards.length === (section.mode === 'pillars' ? 4 : 3) &&
          section.cards.every(card => nonempty(card.title) && hasBlocks(card.body)) &&
          (section.mode !== 'pricing' || hasBlocks(section.after) &&
            section.cards.every(card => nonempty(card.price) && (card.period === undefined || nonempty(card.period))));
      }
      if (section.mode === 'closing') return nonempty(section.cta) && nonempty(section.note);
      return section.cta === undefined || nonempty(section.cta);
    });
}
const editorialPages = editorialRecords.filter(page => page.published === true);
const pagePaths = new Set();
for (const page of editorialPages) {
  if (!Object.hasOwn(editorialPaths, page.kind) || !editorialPaths[page.kind].test(page.path) || pagePaths.has(page.path) ||
      ![page.title, page.description, page.seoTitle, editorialDescription(page)].every(nonempty) ||
      !(page.layout === 'commercial' ? validCommercialPage(page) : validSections(page.sections)) ||
      (page.cover !== undefined && !validImage(page.cover)) ||
      (page.introduction !== undefined && !hasBlocks(page.introduction)) ||
      (page.sectionLabel !== undefined && !nonempty(page.sectionLabel)) ||
      (page.toolScript !== undefined && (page.kind !== 'ressource' || !/^\/assets\/resources\/[a-z0-9-]+\.js$/.test(page.toolScript))) ||
      !validList(page.relatedPages, path => localPath.test(path)) ||
      (page.audience !== undefined && !['families', 'professionals'].includes(page.audience)) ||
      (page.modifiedAt !== undefined && !dates.isZonedTimestamp(page.modifiedAt))) {
    throw new Error('Page éditoriale invalide : ' + page.path);
  }
  pagePaths.add(page.path);
}

const collections = [
  { path: '/fonctionnalites', kind: 'fonctionnalite', title: 'Fonctionnalités', description: 'Les fonctionnalités du logiciel Naïtéa.' },
  { path: '/ressources', kind: 'ressource', title: 'Boîte à outils gratuite pour la périnatalité | Naïtéa', description: 'Calcule tes revenus et tes tarifs avec les outils gratuits de Naïtéa pour les professionnelles de la périnatalité et de la parentalité.' },
].map(collection => ({ ...collection, entries: editorialPages.filter(page => page.kind === collection.kind) }));
const activeCollections = collections.filter(collection => collection.entries.length);
export const hasPublicResources = activeCollections.some(collection => collection.path === '/ressources');
const isCatalogPath = path => Object.values(editorialPaths).some(pattern => pattern.test(path)) ||
  collections.some(collection => collection.path === path);

const publicLinkTitles = new Map([
  ['/blog', 'Le blog Naïtéa'], ['/professionnelles', 'Annuaire des professionnelles'],
  ...orderedArticles.map(article => [articlePath(article), article.title]),
  ...[...categories.values()].filter(category => category.articles.length).map(category => [category.path, category.title]),
  ...editorialPages.map(page => [page.path, page.title]),
  ...activeCollections.map(page => [page.path, page.title]),
]);
function resolveLinks(paths = [], currentPath) {
  return [...new Set(paths)].filter(path => path !== currentPath && publicLinkTitles.has(path))
    .slice(0, 3).map(path => [path, publicLinkTitles.get(path)]);
}

function articleSections(sections) {
  const used = new Set(['sommaire', 'contenu']);
  for (const section of sections) {
    if (!section.id) continue;
    if (used.has(section.id)) throw new Error('Ancre d’article dupliquée : ' + section.id);
    used.add(section.id);
  }
  return sections.map(section => {
    if (!section.heading || section.id) return section;
    const base = section.heading.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
    let id = base;
    for (let suffix = 2; used.has(id); suffix++) id = base + '-' + suffix;
    used.add(id);
    return { ...section, id };
  });
}

for (const article of articles) {
  if (!slugPattern.test(article.slug) || !dates.isCalendarDate(article.date) ||
      (article.publishedAt !== undefined && (!dates.isZonedTimestamp(article.publishedAt) || dates.parisCalendarDate(article.publishedAt) !== article.date)) ||
      (article.modifiedAt !== undefined && (!dates.isZonedTimestamp(article.modifiedAt) || (article.publishedAt ? Date.parse(article.modifiedAt) < Date.parse(article.publishedAt) : dates.parisCalendarDate(article.modifiedAt) < article.date)))) {
    throw new Error('Adresse ou date d’article invalide.');
  }
  if (![article.title, article.description, editorialTitle(article), editorialDescription(article)].every(nonempty) ||
    (article.authorId !== undefined && (!authors.has(article.authorId) || article.author !== undefined)) ||
    (article.author !== undefined && !validAuthor(article.author)) || (article.authorBio !== undefined && !nonempty(article.authorBio)) ||
    (article.cover !== undefined && !validEditorialImage(article.cover, true)) || !validSections(article.sections) ||
    !categories.has(article.category) || (article.authorId === undefined && article.author === undefined) ||
    !validList(article.credits, credit => credit && authors.has(credit.authorId) && ['contributor', 'reviewer'].includes(credit.role)) ||
    !validList(article.sources, source => source && nonempty(source.title) && publicAuthorURL(source.url) && new URL(source.url).origin !== origin) ||
    !validList(article.relatedArticles, slug => slugPattern.test(slug)) ||
    !validList(article.relatedPages, path => localPath.test(path))) {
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
  ...Array.from({length:Math.max(1,Math.ceil(orderedArticles.length/12))},(_,index)=>{
    const path=index ? '/blog/page/'+(index+1) : '/blog';
    const title='Des conseils pour faire grandir ton activité';
    const pager = Math.ceil(orderedArticles.length/12)>1 ? `<nav aria-label="Pages d’articles" class="mag-pagination">${index>0?`<a href="${index===1?'/blog':'/blog/page/'+index}">← Page précédente</a>`:''} ${index+1<Math.ceil(orderedArticles.length/12)?`<a href="/blog/page/${index+2}">Page suivante →</a>`:''}</nav>` : '';
    return [path,{title,collection:true,seoTitle:'Blog périnatalité et parentalité : conseils pour les pros | Naïtéa'+(index?' – page '+(index+1):''),description:'Conseils, guides pratiques et ressources pour entreprendre, organiser et développer ton activité dans la périnatalité et la parentalité avec Naïtéa.',body:renderListing(path,title,blogIntro,orderedArticles.slice(index*12,(index+1)*12),pager)}];
  }),
  ...publishedArticles.map(article => {
    const author = authors.get(article.authorId) ?? article.author;
    const model = { ...article, author: article.authorBio ? { ...author, bio: article.authorBio } : author,
      sections: articleSections(article.sections), category: categories.get(article.category),
      contributors: article.credits?.filter(credit => credit.role === 'contributor').map(credit => authors.get(credit.authorId)) };
    return ['/blog/' + article.slug, { ...model, body: renderArticle(model) }];
  }),
  ...[...categories.values()].filter(category => category.articles.length).map(category => [category.path, {
    ...category, body: renderListing(category.path, category.title, category.intro, category.articles),
  }]),
  ...editorialPages.map(page => [page.path, { ...page, body: page.layout === 'commercial'
    ? renderCommercialPage(page, { escapeHtml, renderBlock, renderLinks, resolveLinks })
    : `<article class="blog-article">
    ${page.toolScript === '/assets/resources/doula-tarifs.js' ? '<nav class="blog-trail" aria-label="Fil d’Ariane"><a href="/ressources">Ressources gratuites</a><span aria-current="page">Calculateur de tarifs</span></nav>' : ''}
    <h1>${escapeHtml(page.title)}</h1>
    ${page.sectionLabel ? `<p class="blog-category">${escapeHtml(page.sectionLabel)}</p>` : ''}
    ${page.introduction ? `<div class="blog-intro">${page.introduction.map(block => renderBlock(block,page.path)).join('')}</div>` : `<p class="blog-intro">${escapeHtml(page.description)}</p>`}
    ${renderCover(page.cover)}
    ${page.toolScript === '/assets/resources/doula-revenue.js' ? renderDoulaRevenue() : page.toolScript === '/assets/resources/doula-tarifs.js' ? renderDoulaTarifs() : page.toolScript ? '<div id="outil"></div>' : ''}
    ${renderSections(articleSections(page.sections), page.path)}
    ${page.toolScript === '/assets/resources/doula-revenue.js' ? renderRevenueReferences(!page.introduction) : ''}
    ${page.sections.some(section => section.blocks.some(block => block.type === 'cta' && block.destination === page.audience)) ? '' : renderCTA(page.kind === 'metier' || page.kind === 'annuaire' ? 'families' :
      page.kind === 'logiciel' || page.kind === 'fonctionnalite' ? 'professionals' : page.audience)}
    ${renderLinks('À découvrir aussi', resolveLinks(page.relatedPages, page.path))}
  </article>` }]),
  ...activeCollections.map(collection => [collection.path, { ...collection, collection: true, body: collection.path === '/ressources' ? renderResources(collection.entries) :
    `<div class="resources-hero"><h1>${escapeHtml(collection.title)}</h1><p class="blog-intro">${escapeHtml(collection.description)}</p></div>
    <ul class="resources-cards">${collection.entries.map(page => `<li><h2>${escapeHtml(page.title)}</h2>
      <p>${escapeHtml(page.description)}</p><a class="button" href="${page.path}">Ouvrir ${escapeHtml(page.title.toLowerCase())}</a></li>`).join('')}</ul>` }]),
  ...authoredPages.map(author => [author.pagePath, {
    authorProfile: author, title: author.name, description: author.bio || 'Découvrez les articles de ' + author.name + ' sur le blog Naïtéa.',
    cover: author.photo, body: `<a class="blog-back" href="/blog">Tous les articles</a>
      <h1>${escapeHtml(author.name)}</h1>
      ${renderAuthor({ ...author, pagePath: undefined, url: undefined })}
      <h2>Articles</h2><ul class="blog-list">${orderedArticles.filter(article => article.authorId === author.slug)
        .map(article => `<li><a href="/blog/${article.slug}">${escapeHtml(article.title)}</a></li>`).join('')}</ul>`,
  }]),
]);

// A generated listing is useful for discovery, but cannot supply the editorial link.
const targets = new Set(editorialPages.filter(page => ['logiciel', 'fonctionnalite', 'ressource'].includes(page.kind))
  .map(page => page.path));
for (const [source, page] of pages) {
  if (!page.slug && !page.kind) continue;
  for (const [, href] of page.body.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    const target = new URL(href, origin);
    if (target.origin === origin && !target.search && target.pathname !== source) targets.delete(target.pathname);
  }
}
if (targets.size) throw new Error('Lien entrant contextuel manquant : ' + [...targets].join(', '));

function collectionNavigation(path) {
  return activeCollections.length ? `<nav aria-label="Explorer Naïtéa"><ul class="blog-categories">
    ${activeCollections.map(collection => `<li><a href="${collection.path}"${collection.path === path ? ' aria-current="page"' : ''}>
      ${escapeHtml(collection.path === '/ressources' ? 'Ressources gratuites' : collection.title)}</a></li>`).join('')}
  </ul></nav>` : '';
}

export const editorialSearchPages = [...pages].flatMap(([path, page]) => {
  if ((page.articles && page.indexable !== true) || (path === '/blog' && !orderedArticles.length)) return [];
  const lastmod = page.modifiedAt ?? page.publishedAt ?? page.date;
  return [{ path, lastmod,
    fingerprint: JSON.stringify([editorialTitle(page), editorialDescription(page), page.cover, page.toolScript, lastmod,
      collectionNavigation(path), page.body]) }];
});

export const isPublicUnindexedCategory = path => {
  const page = pages.get(path);
  return Boolean(page?.articles && page.indexable !== true);
};

export function editorialResponse(request, pathname, setSchema) {
  const canonicalPath = pathname.replace(/\/$/, '');
  const page = pages.get(canonicalPath);
  if (!page) return null;
  if (pathname !== canonicalPath || new URL(request.url).pathname !== canonicalPath) {
    return new Response(null, { status: 308, headers: { Location: canonicalPath } });
  }
  const canonical = origin + canonicalPath;
  const seo = metadata.render({ canonical, title: editorialTitle(page), description: editorialDescription(page),
    image: page.cover?.path ?? page.card?.image, imageAlt: page.cover?.alt ?? (page.card?.image ? 'Aperçu de '+page.title : undefined), imageWidth: page.cover?.width ?? (page.card?.image ? 1440 : undefined), imageHeight: page.cover?.height ?? (page.card?.image ? 960 : undefined), type: page.slug ? 'article' : page.authorProfile ? 'profile' : 'website' });
  if (request.method === 'GET' && page.slug) setSchema?.(() => structuredData.articleNodes(canonical, page));
  if (request.method === 'GET' && (page.kind || page.articles || page.collection)) {
    setSchema?.(() => structuredData.editorialPageNodes(canonical, page));
  }
  if (request.method === 'GET' && page.authorProfile) setSchema?.(() => structuredData.authorPageNodes(canonical, page.authorProfile));
  return new Response(request.method === 'HEAD' ? null : `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${seo}
  <link rel="icon" type="image/png" sizes="64x64" href="/assets/landing/optimized/favicon-transparent-64.5140cc647e86.png">
  ${page.collection || page.articles ? '<link rel="preload" href="/assets/landing/optimized/SourceSans3-Variable-latin.28d048489901.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/assets/landing/optimized/NaiteaTitres-Semibold-latin.cae47e0310a1.woff2" as="font" type="font/woff2" crossorigin>' : ''}
  <link rel="stylesheet" href="/assets/landing/landing.css">
  <link rel="stylesheet" href="${page.layout === 'commercial' ? '/assets/landing/commercial.css' : '/assets/blog.css'}">
  ${page.kind === 'ressource' || canonicalPath === '/ressources' ? '<link rel="stylesheet" href="/assets/resources/doula-revenue.css">' : ''}
  ${page.toolScript ? `<script type="module" src="${page.toolScript}"></script>` : ''}
</head>
<body>
  <a class="skip-link" href="#contenu">Aller au contenu</a>
  <header class="site-header"><div class="header-inner wrap">
    <a class="brand" href="/" aria-label="Naïtea, accueil">
      <img src="/assets/berceau/transparent/naitea-logo.png" alt="Naïtea" width="160" height="53">
    </a>
    <a class="${page.layout === 'commercial' ? 'text-link' : 'blog-home'}" href="/">Découvrir Naïtea</a>
  </div></header>
  <main id="contenu" class="${page.layout === 'commercial' ? 'commercial-main' : page.collection || page.articles ? 'blog-main mag-main wrap' : 'blog-main article-main wrap'}" tabindex="-1">${page.body}${page.layout === 'commercial' ? '' : collectionNavigation(canonicalPath)}</main>
</body>
</html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
