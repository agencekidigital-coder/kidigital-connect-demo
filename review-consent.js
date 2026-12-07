/* Simulation only: tracker scripts are never included on the review page. */
/* First-party, purpose-specific choices. Optional services remain unavailable in previews. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root.document) api.init(root.document);
})(globalThis, function () {
  'use strict';
  const KEY = 'naitea-review-consent-v2', LEGACY_KEY = 'naitea-review-consent-v1', VERSION = 2, PURPOSES = 'review-only-no-tracking', LIFETIME = 180 * 24 * 60 * 60 * 1000;
  const decisions = new Set(['accepted', 'refused', 'customized']);
  function createChoice(decision, now = Date.now(), choices = {}) {
    if (!decisions.has(decision) || !Number.isFinite(now)) throw new TypeError('Invalid privacy choice');
    return { version: VERSION, purposes: PURPOSES, decision, necessary: true, analytics: decision !== 'refused' && choices.analytics === true, clarity: decision !== 'refused' && choices.clarity === true, advertising: false, savedAt: now, expiresAt: now + LIFETIME };
  }
  function parseChoice(value, now = Date.now()) {
    try {
      if (typeof value === 'string' && value.length > 2048) return null;
      const choice = typeof value === 'string' ? JSON.parse(value) : value;
      if (!choice || choice.version !== VERSION || choice.purposes !== PURPOSES || !decisions.has(choice.decision) || choice.necessary !== true || typeof choice.analytics !== 'boolean' || typeof choice.clarity !== 'boolean' || choice.advertising !== false || choice.decision === 'refused' && (choice.analytics || choice.clarity)) return null;
      if (!Number.isFinite(choice.savedAt) || !Number.isFinite(choice.expiresAt) || choice.savedAt > now + 60_000 || choice.expiresAt <= now || choice.expiresAt > choice.savedAt + LIFETIME || choice.expiresAt <= choice.savedAt) return null;
      // Rebuild a bounded record; never retain injected identifiers or fields.
      return { ...createChoice(choice.decision, choice.savedAt, choice), expiresAt: choice.expiresAt };
    } catch { return null; }
  }
  function init(document) {
    const window = document.defaultView;
    if (window.NaiteaConsent || document.getElementById('naitea-consent-banner')) return window.NaiteaConsent;
    const enabled = document.querySelector('meta[name="naitea-landing-tracking"]')?.content === 'enabled' && (/\.vercel\.app$/.test(window.location.hostname) || ['127.0.0.1','localhost'].includes(window.location.hostname)) && ['/cookies-preview.html'].includes(window.location.pathname) && window.top === window;
    const available = Object.freeze({ analytics: enabled, clarity: enabled });
    let memory = null;
    try { memory = parseChoice(window.localStorage.getItem(KEY)); } catch {}
    // A previous "accept" covered no optional services. It never grants these new purposes.
    if (!memory) try { const old = JSON.parse(window.localStorage.getItem(LEGACY_KEY)); if (old?.version === 1 && old.decision === 'refused' && old.necessary === true && old.analytics === false && old.advertising === false) memory = parseChoice({ ...createChoice('refused', old.savedAt), expiresAt: old.expiresAt }); } catch {}
    const host = document.createElement('div'); host.className = 'naitea-consent-root';
    host.innerHTML = `<section id="naitea-consent-banner" class="naitea-consent-banner" aria-labelledby="naitea-consent-title" role="region" hidden>
      <div class="naitea-consent-overview"><img class="naitea-consent-icon" src="/assets/landing/optimized/cookie-3d-152.bc813a73de47.webp" alt="" width="76" height="76" decoding="async"><div><h2 id="naitea-consent-title">Vos choix de confidentialité</h2><p>${enabled ? 'Avec votre accord, Google Analytics mesure les visites et Microsoft Clarity analyse les interactions sur cette page, avec des enregistrements masqués. Vous pouvez choisir chaque outil séparément.' : 'Aucun traceur publicitaire ou de mesure d’audience. Photos, polices et vidéos hébergées sur Naïtea.'}</p></div></div>
      <p class="naitea-consent-note">Votre choix sera mémorisé dans ce navigateur pendant six mois.</p>
      <div class="naitea-consent-actions"><button type="button" class="naitea-consent-choice" data-consent-choice="refused">Tout refuser</button><button type="button" class="naitea-consent-choice" data-consent-choice="accepted">Tout accepter</button><button type="button" class="naitea-consent-choice" data-consent-settings>Personnaliser</button></div>
    </section>
    <dialog id="naitea-consent-preferences" class="naitea-consent-dialog" aria-labelledby="naitea-consent-preferences-title" aria-describedby="naitea-consent-intro">
      <div class="naitea-consent-heading"><h2 id="naitea-consent-preferences-title">Préférences de confidentialité</h2><button type="button" class="naitea-consent-close" aria-label="Fermer les préférences">×</button></div>
      <p id="naitea-consent-intro">${enabled ? 'Ces deux outils facultatifs restent bloqués sans votre accord. Ils concernent uniquement cette page de présentation, pas les comptes ni les réservations. Aucun ciblage publicitaire n’est activé.' : 'Cet aperçu utilise uniquement le stockage nécessaire. Aucun cookie facultatif ne sera activé, quel que soit votre choix.'}</p>
      <div class="naitea-consent-categories">
        <section><div class="naitea-consent-category-heading"><h3>Nécessaires</h3><span>Toujours actifs</span><input type="checkbox" checked disabled aria-label="Stockage nécessaire, toujours actif"></div><p>Mémorisent vos préférences et permettent les fonctions que vous demandez. Ils ne servent pas à établir un profil publicitaire.</p></section>
        <section><div class="naitea-consent-category-heading"><h3>Statistiques de visite</h3><span>${enabled ? 'Google Analytics' : 'Non utilisées'}</span><input type="checkbox" data-consent-purpose="analytics" ${enabled ? '' : 'disabled'} aria-label="Autoriser Google Analytics"></div><p>${enabled ? 'Comptabilise les visites et les interactions pour comprendre l’utilisation de la page. Google Tag Manager charge cet outil après votre accord.' : 'Aucun service d’analyse n’est activé dans cet aperçu.'}</p></section>
        <section><div class="naitea-consent-category-heading"><h3>Analyse des interactions</h3><span>${enabled ? 'Microsoft Clarity' : 'Non utilisée'}</span><input type="checkbox" data-consent-purpose="clarity" ${enabled ? '' : 'disabled'} aria-label="Autoriser Microsoft Clarity"></div><p>${enabled ? 'Cartes de clics et de défilement, et enregistrements de navigation. Les formulaires sont masqués. Les données saisies ne sont pas envoyées par Naïtea à ces outils.' : 'Aucun enregistrement de navigation dans cet aperçu.'}</p></section>
        <section><div class="naitea-consent-category-heading"><h3>Publicité</h3><span>Non utilisée</span><input type="checkbox" disabled aria-label="Cookies publicitaires non utilisés dans cet aperçu"></div><p>Aucun cookie publicitaire ni outil de ciblage n’est installé.</p></section>
      </div>
      <p class="naitea-consent-note">Vous pourrez retirer votre accord depuis le pied de page. Votre choix est conservé six mois, sans identifiant personnel. ${enabled ? '<a href="/confidentialite-landing">Données, cookies et prestataires</a>.' : ''}</p>
      <div class="naitea-consent-actions naitea-consent-preference-actions"><button type="button" class="naitea-consent-choice" data-consent-choice="refused">Tout refuser</button><button type="button" class="naitea-consent-choice" data-consent-choice="accepted">Tout accepter</button><button type="button" class="naitea-consent-choice" data-consent-choice="customized">Enregistrer mes choix</button></div>
    </dialog>`;
    document.body.append(host);
    const banner = document.getElementById('naitea-consent-banner'), dialog = document.getElementById('naitea-consent-preferences');
    const icon = banner.querySelector('img');
    icon.addEventListener('error', () => { icon.hidden = true; banner.classList.add('naitea-consent-no-icon'); });
    function hideBanner() { banner.hidden = true; document.body.classList.remove('naitea-consent-visible'); }
    function showBanner(focus = false) {
      banner.hidden = false; document.body.classList.add('naitea-consent-visible');
      if (focus) banner.querySelector('button').focus();
    }
    function get() {
      const choice = parseChoice(memory);
      return choice ? Object.freeze({ ...choice }) : null;
    }
    function save(decision) {
      const choices = {};
      for (const purpose of ['analytics', 'clarity']) choices[purpose] = available[purpose] && (decision === 'accepted' || decision === 'customized' && dialog.querySelector('[data-consent-purpose="' + purpose + '"]').checked);
      memory = createChoice(decision, Date.now(), choices);
      try { window.localStorage.setItem(KEY, JSON.stringify(memory)); } catch {}
      if (dialog.open) dialog.close();
      document.body.classList.remove('naitea-consent-dialog-open'); hideBanner();
      window.dispatchEvent(new window.CustomEvent('naitea:consent', { detail: get() }));
      return get();
    }
    function openPreferences() {
      if (dialog.open) return;
      for (const purpose of ['analytics', 'clarity']) dialog.querySelector('[data-consent-purpose="' + purpose + '"]').checked = available[purpose] && get()?.[purpose] === true;
      dialog.showModal(); document.body.classList.add('naitea-consent-dialog-open');
    }
    host.addEventListener('click', event => {
      const choice = event.target.closest('[data-consent-choice]');
      if (choice) { save(choice.dataset.consentChoice); return; }
      if (event.target.closest('[data-consent-settings]')) openPreferences();
    });
    dialog.querySelector('.naitea-consent-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => document.body.classList.remove('naitea-consent-dialog-open'));
    dialog.addEventListener('click', event => {
      const r = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
    });
    document.addEventListener('click', event => {
      if (event.target.closest('[data-open-consent]')) { event.preventDefault(); openPreferences(); }
    });
    window.addEventListener('storage', event => { if (event.key !== KEY && event.key !== null) return; try { memory = parseChoice(window.localStorage.getItem(KEY)); } catch { memory = null; } if (!memory) showBanner(); else hideBanner(); window.dispatchEvent(new window.CustomEvent('naitea:consent', { detail: get() })); });
    const controller = Object.freeze({ open: openPreferences, get, available, refuse: () => save('refused'), accept: () => save('accepted') });
    window.NaiteaConsent = controller;
    if (!memory) showBanner();
    return controller;
  }
  return { KEY, LEGACY_KEY, VERSION, PURPOSES, LIFETIME, createChoice, parseChoice, init };
});
