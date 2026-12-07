/* Landing only. Vendors are never requested before their own explicit opt-in. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root.document) api.init(root.document);
})(globalThis, function () {
  'use strict';
  const GTM = 'GTM-W6W9FDNS', GA = 'G-SQR4PKSBR8', CLARITY = 'zov01du57y';
  const DENIED = { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
  function eligible(href, referrer = '') {
    try {
      const u = new URL(href);
      if (u.origin !== 'https://naitea.fr' || !['/', '/decouvrir', '/decouvrir/'].includes(u.pathname)) return false;
      for (const [k, v] of u.searchParams) if (!/^utm_(source|medium|campaign|term|content)$/.test(k) || !/^[a-zA-Z0-9_-]{1,80}$/.test(v)) return false;
      if (u.hash && !/^#(?:fonctionnalites|tarifs|creatrice|liste-attente|outil-[a-z-]+|faq|temoignages|demonstration)$/.test(u.hash)) return false;
      if (referrer) { const r = new URL(referrer); if (r.search || r.hash || r.origin === u.origin && !['/', '/decouvrir', '/decouvrir/'].includes(r.pathname) && !/^\/blog(?:\/[a-z0-9-]+)*\/?$/.test(r.pathname)) return false; }
      return true;
    } catch { return false; }
  }
  function init(document) {
    const window = document.defaultView, consent = window.NaiteaConsent;
    if (!consent || window.NaiteaLandingTracking) return;
    let analytics = false, clarity = false, restarting = false, expiryTimer;
    const allowed = () => consent.available.analytics && window.top === window && eligible(window.location.href, document.referrer);
    function cookiesOff() {
      for (const pair of document.cookie.split(';')) {
        const key = pair.split('=')[0].trim(); if (!/^(?:_ga(?:_.+)?|_gid|_gat(?:_.+)?|_clck|_clsk)$/.test(key)) continue;
        for (const domain of ['', '; Domain=naitea.fr', '; Domain=.naitea.fr']) document.cookie = key + '=; Max-Age=0; Path=/; SameSite=Lax; Secure' + domain;
      }
    }
    function script(id, src) {
      if (document.getElementById(id)) return;
      const tag = document.createElement('script'); tag.id = id; tag.async = true; tag.src = src; tag.referrerPolicy = 'no-referrer'; document.head.append(tag);
    }
    function gtag() { window.dataLayer.push(arguments); }
    function google(choice) {
      window['ga-disable-' + GA] = !choice;
      if (!window.dataLayer) window.dataLayer = [];
      if (!analytics) {
        gtag('consent', 'default', DENIED);
        gtag('set', { allow_google_signals: false, allow_ad_personalization_signals: false, allow_enhanced_conversions: false, ads_data_redaction: true, url_passthrough: false, cookie_expires: 15552000, cookie_update: false, page_location: window.location.origin + window.location.pathname + window.location.search, page_referrer: document.referrer ? new URL(document.referrer).origin + '/' : '', user_data: {} });
      }
      gtag('consent', 'update', { ...DENIED, analytics_storage: choice ? 'granted' : 'denied' });
      if (choice && !analytics) {
        analytics = true; window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
        script('naitea-google-tag', 'https://www.googletagmanager.com/gtm.js?id=' + GTM);
      }
    }
    function microsoft(choice) {
      window.clarity ||= function () { (window.clarity.q ||= []).push(arguments); };
      window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: choice ? 'granted' : 'denied' });
      if (choice && !clarity) { clarity = true; script('naitea-clarity-tag', 'https://www.clarity.ms/tag/' + CLARITY); }
    }
    function apply() {
      if (restarting) return;
      const choice = consent.get(), allow = allowed(), nextGoogle = allow && choice?.analytics === true, nextClarity = allow && choice?.clarity === true;
      window.clearTimeout(expiryTimer);
      // Reload removes vendor listeners and timers; removing script nodes alone does not stop them.
      if (analytics && !nextGoogle || clarity && !nextClarity) {
        restarting = true; if (analytics) google(false); if (clarity) microsoft(false); cookiesOff(); window.location.reload(); return;
      }
      if (!nextGoogle && !nextClarity) cookiesOff();
      if (nextGoogle) google(true);
      if (nextClarity) microsoft(true);
      if (choice && allow) expiryTimer = window.setTimeout(apply, Math.min(2147483647, Math.max(0, choice.expiresAt - Date.now())));
    }
    // The entire waitlist area is masked, including validation and success messages.
    for (const node of document.querySelectorAll('form, #waitlist-status')) node.setAttribute('data-clarity-mask', 'True');
    window.addEventListener('naitea:consent', apply);
    window.addEventListener('pageshow', apply);
    window.addEventListener('hashchange', apply);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
    window.NaiteaLandingTracking = Object.freeze({ active: () => ({ analytics, clarity }) }); apply();
  }
  return { GTM, GA, CLARITY, eligible, init };
});
