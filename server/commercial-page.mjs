import commercialReference from './commercial-reference.cjs';
import captures from '../marketing/commercial-captures.json' with { type: 'json' };

const iconAssets = [
  'atelier-collectif-96.455acb460bfd.webp',
  'suivi-des-familles-96.3cf07efea228.webp',
  'ressources-96.626afdecdd5d.webp',
  'profil-public-96.3146c868007b.webp',
];

const problemIcons = [iconAssets[0], 'messagerie-96.7724574c8f9a.webp', iconAssets[1],
  iconAssets[2], 'rappels-96.9cc2f71dec99.webp', iconAssets[3]];

export function renderCommercialPage(page, { escapeHtml, renderBlock, renderLinks, resolveLinks }) {
  const block = value => renderBlock(value, page.path);
  const blocks = values => values.map(block).join('');
  const button = (label, variant = '') => `<a class="button${variant}" href="/#liste-attente">${escapeHtml(label)}</a>`;
  const screenshot = (key, hero = false) => {
    const { src, srcset, width, height, alt } = captures[key];
    return `<img class="commercial-capture" src="${src}" srcset="${srcset}"
      sizes="(max-width: 760px) calc(100vw - 40px), (max-width: 1000px) 57vw, 600px"
      width="${width}" height="${height}" alt="${escapeHtml(alt)}"
      ${hero ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>`;
  };
  const sections = page.sections.map((section, index) => {
    const id = 'section-' + (index + 1);
    const heading = `<h2 id="${id}">${escapeHtml(section.heading)}</h2>`;
    if (Object.hasOwn(captures, section.mode)) {
      return `<section class="section commercial-feature" aria-labelledby="${id}"><div class="wrap commercial-feature-grid">
        <div class="commercial-copy">${heading}${blocks(section.blocks)}
          ${section.mode === 'fiche' ? '<p><a class="text-link" href="/professionnelles">Découvrir l’annuaire Naïtéa</a></p>' : ''}
          ${section.cta ? button(section.cta) : ''}
        </div><figure>${screenshot(section.mode)}</figure>
      </div></section>`;
    }
    if (section.mode === 'closing') {
      return `<section class="closing section wrap" aria-labelledby="${id}"><div class="closing-panel">
        <div>${heading}${blocks(section.blocks)}${button(section.cta, ' button-light')}<p>${escapeHtml(section.note)}</p></div>
        <img src="/assets/landing/optimized/profil-public-192.8888baa460be.webp" width="192" height="192" alt="" loading="lazy">
      </div></section>`;
    }
    let body;
    if (section.mode === 'pillars') {
      body = `<ul class="commercial-cards">${section.cards.map(({ title, body }, i) => `<li>
        <img src="/assets/landing/optimized/${iconAssets[i]}" width="52" height="52" alt="" loading="lazy">
        <h3>${escapeHtml(title)}</h3>${blocks(body)}</li>`).join('')}</ul>${blocks(section.blocks)}`;
    } else if (section.mode === 'pricing') {
      body = `<div class="commercial-pricing-intro">${blocks(section.blocks)}</div>
        <div class="commercial-pricing-grid">${section.cards.map((plan, i) => `<article class="price-card${i === 1 ? ' price-complete' : ''}">
          <h3>${escapeHtml(plan.title)}</h3><p class="price">${escapeHtml(plan.offer ? commercialReference.offerPrice(plan.offer) : plan.price)}${plan.period ? ` <span>${escapeHtml(plan.period)}</span>` : ''}</p>
          ${blocks(plan.body)}
          <a class="button${i === 1 ? '' : ' button-outline'}" href="/#liste-attente" aria-label="Rejoindre la liste d’attente pour ${escapeHtml(plan.title)}">Je rejoins l’aventure</a>
        </article>`).join('')}</div>
        <div class="commercial-pricing-note">${blocks(section.after)}</div>`;
    } else if (section.mode === 'faq') {
      body = `<div class="commercial-faq-list">${section.blocks[0].entries.map(({ question, answer }) =>
        `<article><h3>${escapeHtml(question)}</h3><div>${blocks(answer)}</div></article>`).join('')}</div>`;
    } else if (section.mode === 'growth') {
      body = `<div class="commercial-growth-grid"><div class="commercial-copy">${blocks(section.blocks)}</div>
        <figure class="commercial-parents">
          <img src="/assets/landing/optimized/maman-et-bebe-640.2a47a8b160ed.webp"
            srcset="/assets/landing/optimized/maman-et-bebe-320.a4fb72ceb252.webp 320w, /assets/landing/optimized/maman-et-bebe-640.2a47a8b160ed.webp 640w"
            sizes="(max-width: 760px) 42vw, 22vw" width="320" height="360" alt="Une mère porte son bébé" loading="lazy" decoding="async">
          <img src="/assets/landing/optimized/pere-et-bebe-640.db5a68b68087.webp"
            srcset="/assets/landing/optimized/pere-et-bebe-320.58d4767c7afd.webp 320w, /assets/landing/optimized/pere-et-bebe-640.db5a68b68087.webp 640w"
            sizes="(max-width: 760px) 42vw, 22vw" width="320" height="360" alt="Un père tient son bébé" loading="lazy" decoding="async">
        </figure></div>`;
    } else if (section.mode === 'problems') {
      body = `<ul class="commercial-cards">${section.blocks.slice(0, problemIcons.length).map((value, i) => `<li>
        <img src="/assets/landing/optimized/${problemIcons[i]}" alt="" width="58" height="58" loading="lazy">${block(value)}</li>`).join('')}</ul>
        <div class="commercial-callout">${blocks(section.blocks.slice(problemIcons.length))}</div>`;
    } else if (section.mode === 'timeline') {
      const moments = ['9 h', 'Dans la matinée', 'À midi', 'En fin de journée'];
      body = `<ol class="commercial-day" role="list">${section.blocks.map((value, i) => `<li>
        <span class="commercial-day-time">${escapeHtml(moments[i] ?? '')}</span><div>${block(value)}</div>
      </li>`).join('')}</ol>`;
    } else body = blocks(section.blocks);
    return `<section class="section commercial-${section.mode}"${section.mode === 'pricing' ? ' id="tarifs"' : ''} aria-labelledby="${id}"><div class="wrap">
      <div class="section-intro">${heading}</div>${body}
      ${section.cta ? `<div class="commercial-section-cta">${button(section.cta)}</div>` : ''}
    </div></section>`;
  });
  return `<section class="hero wrap commercial-hero" aria-labelledby="titre-commercial">
    <div class="hero-copy">
      <h1 id="titre-commercial">${escapeHtml(page.title)}</h1>
      <div class="commercial-copy">${blocks(page.hero)}</div>
      <ul class="hero-summary" aria-label="Naïtéa en bref">${page.summary.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      <div class="hero-actions">${button(page.cta)} <a class="button button-outline" href="#tarifs">Voir les tarifs</a></div>
      <p class="signup-note">${escapeHtml(page.ctaNote)}</p>
    </div><figure>${screenshot('agenda', true)}<figcaption>Aperçu de l’espace professionnel Naïtéa. Données de démonstration.</figcaption></figure>
  </section>${sections.join('')}
  <footer class="site-footer wrap"><nav aria-label="Ressources Naïtéa">
    ${renderLinks('À lire aussi', resolveLinks(page.relatedPages, page.path))}
    <ul class="commercial-footer-links"><li><a href="/">Accueil Naïtéa</a></li><li><a href="/blog">Blog</a></li>
    <li><a href="/confidentialite">Confidentialité</a></li></ul></nav>
    <div class="footer-bottom"><p>Naïtéa. Grandir, bien entourés.</p></div>
  </footer>`;
}
