/* Tester navigation. Stored offer is a UI preference, never an auth session. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.NaiteaTester = api;
    if (typeof document !== 'undefined' && document.body?.dataset.page === 'tester-welcome') api.start(document, root);
  }
})(globalThis, function () {
  'use strict';
  const key = 'naitea-tester-offer-v1', maxAge = 7 * 24 * 60 * 60 * 1000;
  function offer(value) { return ['fiche', 'complet'].includes(value) ? value : ''; }
  function origin(value) {
    const url = new URL(value);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw Error('Invalid app origin');
    return url.origin;
  }
  function confirmationURL(value) { return origin(value) + '/connexion.html'; }
  function destination(value, selection, page = '/bienvenue.html') {
    if (!['/bienvenue.html', '/connexion.html'].includes(page)) throw Error('Unknown tester destination');
    const url = new URL(page, origin(value));
    const selected = offer(selection); if (selected) url.searchParams.set('offre', selected);
    if (page === '/connexion.html') url.searchParams.set('mode', 'login');
    return url.href;
  }
  function remember(storage, value, now = Date.now()) {
    const selected = offer(value); if (!selected) return;
    try { storage.setItem(key, JSON.stringify({ offer: selected, savedAt: now })); } catch {}
  }
  function recall(storage, now = Date.now()) {
    try {
      const data = JSON.parse(storage.getItem(key));
      if (!data || !offer(data.offer) || !Number.isFinite(data.savedAt) || data.savedAt > now || now - data.savedAt > maxAge) { storage.removeItem(key); return ''; }
      return data.offer;
    } catch { return ''; }
  }
  async function start(doc, browser) {
    const $ = id => doc.getElementById(id), uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    let storage; try { storage = browser.localStorage; } catch {}
    const selection = offer(new URLSearchParams(browser.location.search).get('offre')) || recall(storage);
    if (selection) remember(storage, selection);
    $('welcomeLogin').href = destination(browser.location.origin, selection, '/connexion.html');
    let client = null, owner = null, serial = 0, active = true, subscription = null, timer = null;
    const pause = () => { const video = $('testerTutorial'); if (video && !video.paused) video.pause(); };
    function clearIdentity() {
      if (owner) doc.dispatchEvent(new browser.CustomEvent('naitea:account-cleared'));
      owner = null; $('welcomeEmail').textContent = ''; $('welcomeOffer').textContent = ''; $('welcomeTitle').textContent = 'Bienvenue sur Naïtea !'; pause();
      $('welcomeLogout').disabled = false; $('welcomeStatus').textContent = '';
    }
    function guest(message) {
      clearIdentity(); $('onboardingContent').hidden = true; $('onboardingLoading').hidden = true; $('onboardingGuest').hidden = false;
      $('guestMessage').textContent = message;
    }
    async function verify() {
      if (!active || !client) return;
      const version = ++serial; $('onboardingContent').hidden = true; $('onboardingGuest').hidden = true; $('onboardingLoading').hidden = false; pause();
      try {
        const { data, error } = await client.auth.getUser();
        if (!active || version !== serial) return;
        if (error || !uuid.test(data?.user?.id || '') || data.user.is_anonymous) return guest('Connecte-toi pour retrouver ton guide et ton espace professionnel.');
        if (owner && owner !== data.user.id) clearIdentity();
        owner = data.user.id;
        const name = String(data.user.user_metadata?.full_name || '').trim().split(/\s+/)[0].slice(0, 60);
        $('welcomeTitle').textContent = name ? 'Bienvenue ' + name + ' !' : 'Bienvenue sur Naïtea !';
        $('welcomeEmail').textContent = data.user.email || 'Compte connecté';
        $('welcomeOffer').textContent = selection === 'fiche' ? 'Tu as choisi Ma fiche gratuite. Ce guide présente les outils et les limites de la bêta.' : selection === 'complet' ? 'Tu découvres Naïtea Complet. Aucun abonnement ni prélèvement n’est activé dans cette bêta.' : 'Ton compte est connecté. Prépare ton activité et découvre le parcours de test.';
        $('onboardingLoading').hidden = true; $('onboardingGuest').hidden = true; $('onboardingContent').hidden = false;
      } catch { if (active && version === serial) guest('Impossible de vérifier ta connexion. Réessaie depuis la page de connexion.'); }
    }
    function observe() {
      subscription?.unsubscribe();
      const result = client.auth.onAuthStateChange((event, session) => {
        if (!active || event === 'INITIAL_SESSION') return;
        if (event === 'SIGNED_OUT') { serial++; browser.clearTimeout(timer); return guest('Ta session est terminée. Reconnecte-toi pour accéder à ton espace.'); }
        if (owner && session?.user?.id === owner && ['SIGNED_IN', 'TOKEN_REFRESHED'].includes(event)) return;
        serial++; if (owner && session?.user?.id !== owner) guest('Vérification du compte…');
        browser.clearTimeout(timer); timer = browser.setTimeout(verify, 0);
      });
      subscription = result.data.subscription;
    }
    $('welcomeLogout').addEventListener('click', async () => {
      if (!client) return; $('welcomeLogout').disabled = true;
      try { const result = await client.auth.signOut(); if (result.error) throw Error('Logout'); browser.location.replace(destination(browser.location.origin, selection, '/connexion.html')); }
      catch { $('welcomeStatus').textContent = 'La déconnexion n’a pas abouti. Réessaie.'; $('welcomeLogout').disabled = false; }
    });
    browser.addEventListener('pagehide', () => { active = false; serial++; browser.clearTimeout(timer); subscription?.unsubscribe(); subscription = null; clearIdentity(); $('onboardingContent').hidden = true; });
    browser.addEventListener('pageshow', event => { if (event.persisted) { if (client) { active = true; observe(); verify(); } else browser.location.reload(); } });
    try {
      const response = await browser.fetch('/api/public-config', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(15000) });
      if (!active) return;
      if (!response.ok) return guest('Le service de connexion est momentanément indisponible. Réessaie depuis la page de connexion.');
      const config = await response.json();
      if (!config.url || !config.publishableKey) return guest('Le service de connexion est momentanément indisponible.');
      const sdk = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
      if (!active) return;
      client = sdk.createClient(config.url, config.publishableKey); observe(); await verify();
    } catch { if (active) guest('Le service de connexion est momentanément indisponible. Réessaie depuis la page de connexion.'); }
  }
  return { offer, origin, confirmationURL, destination, remember, recall, start };
});
