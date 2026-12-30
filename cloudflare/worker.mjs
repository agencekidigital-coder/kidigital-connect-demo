import {createLivePaymentConnectHandler} from '../server/live-payment-connect.mjs';
import {checkStripeEnvironment} from '../server/stripe-environment-check.mjs';
import {checkStripeDelivery} from '../server/stripe-delivery-check.mjs';
import {stripeLiveConfig} from '../server/stripe-live-config.mjs';
import {createStripeLiveWebhook} from '../server/stripe-live-webhooks.mjs';
import {createFamilyPaymentTestHandler,createFamilyPaymentTestWebhook} from '../server/family-payment-test.mjs';
import {createFamilyCheckoutReturnHandler,createFamilyCheckoutOwnerHandler,familyCheckoutEnabled} from '../server/family-checkout.mjs';
import {stripeSandboxConfig} from '../server/stripe-sandbox-config.mjs';
import {createGiftModelsHandler,giftModelsConfigured} from '../server/gift-models.mjs';
import {createGiftCheckoutHandler,createGiftCheckoutOwnerHandler,giftCheckoutEnabled,giftRedemptionEnabled} from '../server/gift-checkout.mjs';
import {createPrivacyDocumentHandler} from '../server/privacy-documents.mjs';
import {createPrivacyHandler,privacyEnabled,privacyAdminPreparationEnabled,privacyProfessionalPreparationEnabled,scheduledPrivacy} from '../server/privacy-rights.mjs';
import { directoryPath, directoryResponse } from '../server/public-directory.mjs';
import { indexNowKeyResponse, runIndexNow } from '../server/indexnow.mjs';
import structuredData from '../server/structured-data.cjs';
import { hasPublicResources, editorialResponse, isPublicUnindexedCategory } from '../server/blog.mjs';
import {createGoogleCalendarHandler,calendarConfigured,scheduledCalendarSync,calendarAfterMutation} from '../server/google-calendar.mjs';
import {createWhatsAppHandler} from '../server/whatsapp.mjs';
import {createInvoiceAutomationHandler} from '../server/invoice-automation.mjs';
import publicConfig from '../server/public-config.cjs';
import { createWorkshopsHandler } from '../server/workshops.mjs';
import { createPublicWorkshopHandler } from '../server/public-workshop.mjs';
import { createPublicCatalogHandler } from '../server/public-catalog.mjs';
import {createBookingHandler} from '../server/bookings.mjs';
import {createWorkshopPaymentHandler,checkoutEnabled} from '../server/workshop-checkout.mjs';
import {createAppointmentPaymentHandler,appointmentWebhook} from '../server/appointment-checkout.mjs';
import {createPaymentNotificationsHandler} from '../server/payment-notifications.mjs';
import {createFinancialSummaryHandler} from '../server/financial-summary.mjs';
import {createManualReceiptsHandler,manualReceiptsEnabled} from '../server/manual-receipts.mjs';
import {createTestInvoicesHandler,testInvoicesEnabled,billingSetupEnabled} from '../server/test-invoices.mjs';
import {createBillingAddressHandler} from '../server/billing-address.mjs';
import {createPublicAppointmentHandler} from '../server/public-appointments.mjs';
import {createManualBookingHandler} from '../server/manual-bookings.mjs';
import {launchWaitlist} from '../server/launch-waitlist.mjs';
import {createWaitlistHandler} from '../server/waitlist.mjs';
import {createCancellationHandler} from '../server/cancellations.mjs';
import {bookingConfig} from '../server/booking-config.mjs';
import {createStripeTestHandler} from '../server/stripe-test-connect.mjs';
import { createAccountHandler } from '../server/account-profile.mjs';
import {createProfessionalProfileHandler} from '../server/professional-profile.mjs';
import { createAccessHandler, accessEnabled } from '../server/cohort-access.mjs';
import { preparationOnly, preparationBlocked, preparationResponse,legacyFamilyEntryBlocked } from '../server/beta-preparation.mjs';
import {familyModeRequested} from '../server/family-mode.mjs';
import {createProfessionalFamilyHandler,familyProfileEnabled,publicFamilyProfileConfigured} from '../server/professional-family-page.mjs';
import {domainRedirect} from '../server/domain-routing.mjs';
import {legalResponse,PRIVACY_VERSION} from '../server/privacy-notice.mjs';
import {createAccountExportHandler,accountExportEnabled} from '../server/account-export.mjs';
import {createFamilyBookingSettingsHandler,familyBookingSetupEnabled} from '../server/family-booking-settings.mjs';
import {createBookingConnectionCheckHandler} from '../server/booking-connection-check.mjs';
import {createBookingEmailTestHandler} from '../server/booking-email-test.mjs';
import {createFamilyNoticeHandler} from '../server/family-notice.mjs';
import {recoverLiveCheckout,checkLiveCheckoutLink,liveRequested,liveForKind} from '../server/live-checkout.mjs';
import {scheduledLiveGifts} from '../server/live-payment-documents.mjs';
import {scheduledFamilyMail,dispatchFamilyMail} from '../server/family-mail.mjs';
import fontHandler from '../api/font.js';
import {createWorkshopDescriptionHandler,workshopAIConfigured,serviceAIConfigured} from '../server/workshop-description.mjs';
import videoSizes from '../dist/video-sizes.json' with { type: 'json' };
import { robotsResponse, searchEnabled, searchPageEligible, sitemapPath, sitemapResponse } from '../server/search-index.mjs';
import buildInfo from '../dist/build-info.json' with { type: 'json' };
import { landingTrackingEnabled, landingPrivacyResponse } from '../server/landing-tracking.mjs';

export const capabilities = Object.freeze({
  mode: 'preview', businessData: 'fictional-browser-only',
  realBookings: false, payments: false, invoices: false, admin: false,
  sms: false, remoteAI: false, google: false, meta: false,
});
const PLACEHOLDER = 'https://naitea-render.invalid';
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
const unavailable = () => json({ error: 'Bientôt disponible. Cette fonction est désactivée dans cet aperçu.', code: 'FEATURE_UNAVAILABLE' }, 423);
const giftModelsHandler=createGiftModelsHandler();
const giftCheckoutHandler=createGiftCheckoutHandler();
const giftCheckoutOwnerHandler=createGiftCheckoutOwnerHandler();
const privacyDocumentHandler=createPrivacyDocumentHandler();
const privacyHandler=createPrivacyHandler();
const invoiceAutomationHandler=createInvoiceAutomationHandler();
const googleCalendarHandler=createGoogleCalendarHandler();
const whatsappHandler=createWhatsAppHandler();
const accountHandler = createAccountHandler();
const professionalProfileHandler=createProfessionalProfileHandler();
const workshopDescriptionHandler=createWorkshopDescriptionHandler();
const serviceDescriptionHandler=createWorkshopDescriptionHandler({task:'service'});
const accountExportHandler = createAccountExportHandler();
const familyBookingSettingsHandler=createFamilyBookingSettingsHandler();
const bookingConnectionCheckHandler=createBookingConnectionCheckHandler();
const bookingEmailTestHandler=createBookingEmailTestHandler();
const familyNoticeHandler=createFamilyNoticeHandler();
const professionalFamilyHandler=createProfessionalFamilyHandler();
const accessHandler = createAccessHandler();
const workshopsHandler = createWorkshopsHandler();
const publicWorkshopHandler = createPublicWorkshopHandler({ fetchImpl: (...args) => fetch(...args) });
const publicCatalogHandler = createPublicCatalogHandler();
const bookingHandler = createBookingHandler();
const workshopPaymentHandler=createWorkshopPaymentHandler({appointmentWebhook});
const appointmentPaymentHandler=createAppointmentPaymentHandler();
const paymentNotificationsHandler=createPaymentNotificationsHandler();
const financialSummaryHandler=createFinancialSummaryHandler();
const manualReceiptsHandler=createManualReceiptsHandler();
const testInvoicesHandler=createTestInvoicesHandler();
const billingAddressHandler=createBillingAddressHandler();
const publicAppointmentHandler = createPublicAppointmentHandler();
const manualBookingHandler = createManualBookingHandler();
const waitlistHandler = createWaitlistHandler();
const cancellationHandler = createCancellationHandler();
const stripeTestHandler = createStripeTestHandler();
const livePaymentConnectHandler=createLivePaymentConnectHandler();
const liveConnectWebhook=createStripeLiveWebhook();
const livePaymentWebhook=createStripeLiveWebhook({kind:'snapshot'});
const familyPaymentTestHandler=createFamilyPaymentTestHandler();
const familyPaymentTestWebhook=createFamilyPaymentTestWebhook();
const familyCheckoutReturnHandler=createFamilyCheckoutReturnHandler();
const familyCheckoutOwnerHandler=createFamilyCheckoutOwnerHandler();

function guard(response, request, { embed = false, auth = false, account = false, indexable = false, followOnly = false } = {}) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  if(!headers.has('Referrer-Policy'))headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (indexable) headers.delete('X-Robots-Tag');
  else headers.set('X-Robots-Tag', followOnly ? 'noindex, follow' : 'noindex, nofollow');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // Compatible with the existing inline editor. This is not a complete XSS policy.
  headers.set('Content-Security-Policy', "base-uri 'self'; object-src 'none'" + (embed ? '' : "; frame-ancestors " + (auth ? "'none'" : "'self'")));
  if (headers.get('X-Naitea-Landing') === '1') {
    headers.delete('X-Naitea-Landing'); headers.set('Referrer-Policy', 'no-referrer');
    headers.set('Content-Security-Policy', "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; script-src 'self' https://www.googletagmanager.com https://*.clarity.ms; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://*.google-analytics.com https://*.clarity.ms; connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.clarity.ms; frame-src 'none'");
  }
  if(new URL(request.url).pathname==='/bon-cadeau.html'){
    const receipt=new URL(request.url).searchParams.has('suivi');
    headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors "+(receipt?"'none'":"https:"));
    if(receipt){headers.set('X-Frame-Options','DENY');headers.set('Cache-Control','private, no-store');}else headers.delete('X-Frame-Options');headers.set('Referrer-Policy','no-referrer');
  }
  if (account) headers.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' https://*.supabase.co");
  if(['/parametres-reservations','/parametres-reservations.html'].includes(new URL(request.url).pathname))headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://cdn.jsdelivr.net https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com");
  if (/^\/(?:confidentialite(?:-landing)?|informations-legales|conditions-beta-familles)(?:\/|\.html)?$/.test(new URL(request.url).pathname)) headers.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'self'; font-src 'self'; img-src 'self'");
  if(['/apercu-familles','/apercu-familles.html'].includes(new URL(request.url).pathname))headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self'; font-src 'self'; img-src 'self' blob:; connect-src 'self' https://*.supabase.co");
  if(/^\/(?:professionnelle|rendez-vous)\//.test(new URL(request.url).pathname)){headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'self'; font-src 'self'; img-src 'self'");headers.set('Referrer-Policy','no-referrer');}
  if (/^\/ateliers?\//.test(new URL(request.url).pathname)) {
    const u=new URL(request.url);
    const publicEmbed=u.searchParams.get('embed')==='1'&&/^\/ateliers?\/[a-zA-Z0-9-]{1,180}$/.test(u.pathname);
    headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors "+(publicEmbed?'https:':"'none'")+"; form-action 'none'; style-src 'self'; font-src 'self'; img-src 'self' data:");
    headers.set('Referrer-Policy','no-referrer');
  }
  const appointmentURL=new URL(request.url),appointmentPath=/^(?:\/accompagnement\/[a-f0-9-]{36}|\/accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*)(?:\/photo)?$/.test(appointmentURL.pathname),appointmentEmbed=['GET','HEAD'].includes(request.method)&&appointmentPath&&!appointmentURL.pathname.endsWith('/photo')&&appointmentURL.searchParams.get('embed')==='1';
  if(appointmentEmbed){
    headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors https:; form-action 'none'; style-src 'self'; font-src 'self'; img-src 'self' data:");
    headers.delete('X-Frame-Options');headers.set('Referrer-Policy','no-referrer');
  }
  if((!appointmentEmbed&&appointmentPath)||new URL(request.url).pathname==='/reservation/confirmer'||/^\/atelier\/[a-z0-9-]{1,180}\/reserver$/.test(new URL(request.url).pathname)){
    headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com");
    // HTML form POSTs need a non-null Origin for the strict same-origin check.
    // Only the origin, never the page path or confirmation fragment, is disclosed.
    if(appointmentPath||/^\/atelier\/[a-z0-9-]{1,180}\/reserver$/.test(new URL(request.url).pathname))headers.set('Content-Security-Policy',headers.get('Content-Security-Policy').replace("form-action 'self'","form-action 'self' https://checkout.stripe.com"));
    headers.set('X-Frame-Options','DENY');headers.set('Referrer-Policy','strict-origin');
  }
  if(['/reservation/paiement','/reservation/rendez-vous-paiement','/reservation/paiement-famille'].includes(new URL(request.url).pathname)){headers.set('Referrer-Policy','strict-origin');headers.set('X-Frame-Options','DENY');headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com; style-src 'self'; font-src 'self'; img-src 'self'");}
  if (['/administration','/administration.html','/invitation','/invitation.html'].includes(new URL(request.url).pathname)) {headers.set('Referrer-Policy','no-referrer');headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self' https://*.supabase.co");}
  if(['/confidentialite-rgpd','/mes-donnees'].includes(new URL(request.url).pathname)){headers.set('Referrer-Policy','no-referrer');headers.set('X-Frame-Options','DENY');headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://cdn.jsdelivr.net https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com");}
  if(new URL(request.url).pathname.startsWith('/documents/'))headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'self'; font-src 'self'; img-src 'self'");
  if (auth) headers.set('X-Frame-Options', 'DENY');
  if (headers.get('Content-Type')?.includes('text/html')) headers.set('Cache-Control', 'no-store');
  return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, statusText: response.statusText, headers });
}

function validPath(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (/[\\\u0000-\u001f\u007f%]/.test(decoded) || decoded.split('/').some(part => part === '.' || part === '..') || decoded.includes('//')) return null;
  return decoded;
}

async function asset(env, request, pathname) {
  if (!env.ASSETS?.fetch) return json({ error: 'Ressources indisponibles.' }, 503);
  const url = new URL(request.url); url.pathname = pathname; url.search = '';
  const response = await env.ASSETS.fetch(new Request(url, { method: request.method, headers: request.headers }));
  if (response.ok && /^(?:\/assets\/landing\/optimized\/[A-Za-z0-9-]+\.[a-f0-9]{12}\.(?:webp|png|woff2))$/.test(pathname)) {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new Response(response.body, { status: response.status, headers });
  }
  if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('video/')) return response;
  const size = Number(response.headers.get('Content-Length') || videoSizes[pathname]);
  if (!Number.isSafeInteger(size) || size <= 0) return response;
  const headers = new Headers(response.headers); headers.set('Accept-Ranges', 'bytes'); headers.set('Content-Length', String(size));
  const range = request.headers.get('Range'), ifRange = request.headers.get('If-Range');
  const modified = Date.parse(response.headers.get('Last-Modified') || ''), since = Date.parse(ifRange || '');
  const rangeAllowed = !ifRange || ifRange === response.headers.get('ETag') && !ifRange.startsWith('W/') || Number.isFinite(modified) && Number.isFinite(since) && since >= modified;
  if (!range || !rangeAllowed) return new Response(response.body, { status: response.status, headers });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  let start = 0, end = size - 1;
  if (match && (match[1] || match[2])) {
    if (match[1]) { start = Number(match[1]); if (match[2]) end = Math.min(Number(match[2]), end); }
    else start = Math.max(0, size - Number(match[2]));
  }
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) {
    if (response.body) await response.body.cancel();
    headers.delete('Content-Length'); headers.set('Content-Range', 'bytes */' + size);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  headers.set('Content-Length', String(end - start + 1));
  if (!response.body || request.method === 'HEAD') return new Response(null, { status: 206, headers });
  // Slice a stream rather than buffering complete videos in a Worker isolate.
  const reader = response.body.getReader(); let position = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) { controller.close(); return; }
          const offset = position; position += value.byteLength;
          if (position <= start) continue;
          const part = value.subarray(Math.max(0, start - offset), Math.min(value.byteLength, end + 1 - offset));
          if (part.byteLength) controller.enqueue(part);
          if (position > end) { await reader.cancel(); controller.close(); }
          return;
        }
      } catch (error) { controller.error(error); }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  return new Response(stream, { status: 206, headers });
}

async function landing(env, request) {
  const source = await asset(env, new Request(request.url), '/index.html');
  if (!source.ok) return json({ error: 'Page indisponible.' }, 503);
  const origin = new URL(request.url).origin;
  let html = (await source.text()).replaceAll(PLACEHOLDER + '/decouvrir', origin + '/').replaceAll(PLACEHOLDER, origin);
  if (hasPublicResources) {
    html = html.replaceAll('<!-- resources-link -->', '<a href="/ressources">Ressources gratuites</a>');
  }
  if (landingTrackingEnabled(new URL(request.url), env)) html = html.replace('</head>', '<meta name="naitea-landing-tracking" content="enabled"></head>');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Naitea-Landing': '1' } });
}

async function font(request, env, ctx) {
  const url = new URL(request.url);
  const family = url.searchParams.get('family'), weight = Number(url.searchParams.get('weight') || 400);
  const localFonts = new Map([
    ['DM Sans', { weights: [400, 500, 600, 700], file: '/assets/dm-sans-' + weight + '.ttf', license: '/assets/dmsans-LICENSE.txt' }],
    ['Lora', { weights: [700], file: '/assets/lora-700.ttf', license: '/assets/lora-LICENSE.txt' }],
    ['Source Sans 3', { weights: [200, 300, 400, 500, 600, 700, 800, 900], file: '/assets/berceau/typographie/SourceSans3-Variable.ttf', license: '/assets/berceau/typographie/SourceSans3-OFL.txt' }],
  ]);
  const local = localFonts.get(family);
  if (local?.weights.includes(weight)) {
    const response = await asset(env, request, url.searchParams.get('license') === '1' ? local.license : local.file);
    if (!response.ok) return response;
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'public, max-age=86400');
    headers.set('Link', '</api/font?family=' + encodeURIComponent(family) + '&weight=' + weight + '&license=1>; rel="license"');
    return new Response(response.body, { status: response.status, headers });
  }
  // The existing handler validates every family, weight, license path and upstream host.
  const clean = new URL('/api/font', url.origin);
  for (const key of ['family', 'weight', 'license']) if (url.searchParams.has(key)) clean.searchParams.set(key, url.searchParams.get(key));
  const key = new Request(clean);
  const cache = globalThis.caches?.default;
  const cached = cache ? await cache.match(key) : null;
  if (cached) return cached;
  let status = 200, content = null;
  const headers = new Headers();
  await fontHandler({ method: 'GET', query: Object.fromEntries(clean.searchParams) }, {
    setHeader(name, value) { headers.set(name, String(value)); },
    status(value) { status = value; return this; },
    end(value) { content = value; return this; },
    json(value) { headers.set('Content-Type', 'application/json; charset=utf-8'); content = JSON.stringify(value); return this; },
  });
  const response = new Response(content, { status, headers });
  if (response.ok && cache && ctx?.waitUntil) ctx.waitUntil(cache.put(key, response.clone()));
  return response;
}

async function route(request, env, ctx, pathname, setSchema) {
  const url = new URL(request.url);
  if (!pathname) return json({ error: 'Adresse invalide.' }, 400);
  if (env.SUPABASE_URL==='https://eedbpqawsrkopoonqpbx.supabase.co' && !['naitea.fr','www.naitea.fr','naitea-beta.agence-kidigital.workers.dev'].includes(url.hostname) && (pathname.startsWith('/api/')&&!['/api/font','/api/deployment'].includes(pathname)||/^\/(professionnelle|accompagnement|atelier|reservation|rendez-vous)(?:[/-]|$)/.test(pathname))) return json({code:'PREVIEW_DATA_ISOLATED',error:'Cet aperçu ne peut pas accéder aux données réelles.'},423);
  if(pathname==='/api/privacy-config')return privacyEnabled(env)&&/^[A-Za-z0-9_-]{10,100}$/.test(env.NAITEA_TURNSTILE_SITE_KEY||'')?json({siteKey:env.NAITEA_TURNSTILE_SITE_KEY}):unavailable();
  if(env.NAITEA_PRIVACY_ENABLED==='true'&&['/confidentialite','/informations-legales'].includes(pathname))return privacyDocumentHandler(request,env);
  if(pathname.startsWith('/documents/'))return privacyDocumentHandler(request,env);
  if (pathname.startsWith('/api/privacy'))return privacyHandler(request,env);
  if (['/confidentialite-rgpd','/mes-donnees'].includes(pathname))return asset(env,request,pathname==='/mes-donnees'?'/mes-donnees.html':'/confidentialite-rgpd.html');
  if (pathname === '/api/launch-waitlist') return launchWaitlist(request, env);
  if (pathname === '/connexion.html' && url.searchParams.get('mode') === 'signup'
      && (url.searchParams.get('from') === 'landing' || url.searchParams.get('essai') === '30')) {
    return new Response(null, { status: 302, headers: { Location: '/#liste-attente', 'Cache-Control': 'no-store' } });
  }
  if (preparationOnly(env) && preparationBlocked(pathname, url.searchParams)) return preparationResponse(pathname);
  const familyQuery=new URLSearchParams(url.searchParams);
  if(['GET','HEAD'].includes(request.method)&&familyQuery.get('embed')==='1'&&/^(?:\/accompagnement\/[a-f0-9-]{36}|\/accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*|\/ateliers?\/[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(pathname))familyQuery.delete('embed');
  if(familyModeRequested(env)&&pathname!=='/bon-cadeau.html'&&legacyFamilyEntryBlocked(pathname,familyQuery))return preparationResponse(pathname);
  if (/^\/(?:confidentialite|informations-legales)(?:\/|\.html)?$/.test(pathname)) return legalResponse(request,{familyOpen:bookingConfig(env)?.mode==='family',landingTracking:landingTrackingEnabled(new URL('/',request.url),env)});
  if(pathname==='/conditions-beta-familles'||/^\/professionnelle\/[a-z0-9-]+\/confidentialite$/.test(pathname))return familyNoticeHandler(request,env);
  if(pathname==='/api/family-booking-settings')return familyBookingSettingsHandler(request,env);
  if(pathname==='/api/family-booking-check')return bookingConnectionCheckHandler(request,env);
  if(pathname==='/api/family-booking-email-test')return bookingEmailTestHandler(request,env);
  // Family beta never exposes the old test-only manual/waitlist workflows.
  if(bookingConfig(env)?.mode==='family'&&['/api/manual-bookings','/api/waitlist'].includes(pathname))return unavailable();
  if (pathname === '/api/account') return accountHandler(request, env);
  if(pathname==='/api/professional-profile')return professionalProfileHandler(request,env);
  if (pathname === '/api/account/export') return accountExportHandler(request, env);
  if(pathname==='/api/family-preview'||/^\/(?:professionnelle|rendez-vous)\//.test(pathname))return professionalFamilyHandler(request,env,setSchema);
  if (['/api/access','/api/admin','/api/admin/support'].includes(pathname)) return accessHandler(request,env);
  if(pathname==='/api/family-payment-test')return familyPaymentTestHandler(request,env);
  if(pathname==='/api/family-booking-payments')return familyCheckoutOwnerHandler(request,env);
  if(pathname==='/reservation/paiement-famille')return familyCheckoutReturnHandler(request,env);
  if(pathname==='/api/family-payment-test-webhook'||pathname==='/api/stripe-test-webhook'&&stripeSandboxConfig(env))return familyPaymentTestWebhook(request,env);
  if(pathname==='/api/live-payment-connect')return livePaymentConnectHandler(request,env);
  if(pathname==='/api/stripe-connect-events')return liveConnectWebhook(request,env);
  if(pathname==='/api/family-payment-webhook')return livePaymentWebhook(request,env);
  if (pathname === '/api/stripe-test-connect') return stripeTestHandler(request,env);
  if(['/api/google-calendar','/api/google-calendar/callback'].includes(pathname))return googleCalendarHandler(request,env);
  if(pathname==='/api/whatsapp'){
    const r=await whatsappHandler(request,env);
    if(r.ok&&request.method==='POST'){
      const saved=await r.clone().json();
      ctx.waitUntil((async()=>{await calendarAfterMutation(request,env);await dispatchFamilyMail({config:bookingConfig(env),owner:saved.ownerId,limit:3});})());
    }
    return r;
  }
  if(pathname==='/api/gift-models')return giftModelsHandler(request,env);
  if(pathname==='/api/gift-payments')return giftCheckoutHandler(request,env);
  if(pathname==='/api/gift-booking-payments')return giftCheckoutOwnerHandler(request,env);
  if (pathname === '/api/workshops') return workshopsHandler(request, env);
  if (pathname === '/api/workshop-description') return workshopDescriptionHandler(request, env);
  if (pathname === '/api/service-description') return serviceDescriptionHandler(request,env);
  if (pathname === '/api/payment-notifications') return paymentNotificationsHandler(request, env);
  if (pathname === '/api/financial-summary') return financialSummaryHandler(request, env);
  if (pathname === '/api/manual-receipts'||pathname==='/api/manual-receipts/correct') return manualReceiptsHandler(request,env);
  if (pathname === '/api/billing-profile'||pathname==='/api/test-invoices'||/^\/api\/test-invoices\/[a-f0-9-]{36}(?:\/pdf)?$/i.test(pathname)) return testInvoicesHandler(request,env);
  if(pathname==='/api/invoice-automation')return invoiceAutomationHandler(request,env);
  if (pathname === '/api/billing-address') return billingAddressHandler(request,env);
  if (pathname === '/api/manual-bookings') return manualBookingHandler(request, env);
  if (pathname === '/api/waitlist') return waitlistHandler(request, env);
  if (pathname === '/api/cancellations') return cancellationHandler(request, env);
  if(pathname==='/reservation/rendez-vous-paiement'||pathname==='/api/appointment-payment-sync')return appointmentPaymentHandler(request,env,pathname);
  if(pathname==='/api/stripe-test-webhook'||pathname==='/reservation/paiement'||pathname==='/api/workshop-payment-sync')return workshopPaymentHandler(request,env,pathname);
  if(pathname==='/reservation/confirmer')return bookingHandler(request,env);
  const appointmentMatch=/^\/(?:accompagnement\/([a-f0-9-]{36})|(accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*))(?:\/(photo))?$/.exec(pathname);
  if(appointmentMatch)return publicAppointmentHandler(request,env,appointmentMatch[1]||appointmentMatch[2],appointmentMatch[3]==='photo',setSchema);
  const bookingMatch=/^\/atelier\/([a-z0-9-]{1,180})\/reserver$/.exec(pathname);
  if(bookingMatch)return bookingHandler(request,env,bookingMatch[1]);
  const publicMatch=/^\/atelier\/([a-zA-Z0-9-]{1,180})(?:\/(photo|portrait))?$/.exec(pathname);
  if(publicMatch)return publicWorkshopHandler(request,env,publicMatch[1],publicMatch[2]==='photo',publicMatch[2]==='portrait',setSchema);
  const catalogMatch=/^\/ateliers\/([a-z0-9-]{1,180})$/.exec(pathname);
  if(catalogMatch)return publicCatalogHandler(request,env,catalogMatch[1]);
  if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'Méthode non autorisée.' }, 405, { Allow: 'GET, HEAD' });
  if (pathname === '/api/deployment') {
    const persistence = env.NAITEA_AUTH_ENABLED === 'true' && env.NAITEA_WORKSHOPS_ENABLED === 'true' && !!publicConfig.readPublicConfig(env);
    const familyBeta=bookingConfig(env)?.mode==='family'&&url.origin===bookingConfig(env).origin;
    const liveWorkshopCheckout=liveForKind(env,'workshop',env.NAITEA_FAMILY_LIVE_WORKSHOP_ID);
    return json({ ...capabilities, stripeLiveConnect:!!stripeLiveConfig(env)?.key,stripeLiveKeyStatus:stripeLiveConfig(env)?.keyStatus||'disabled',livePaymentSetup:!!stripeLiveConfig(env),familyStripeTest:!!stripeSandboxConfig(env),liveFamilyCheckout:liveRequested(env),liveWorkshopCheckout,liveWorkshopPilotId:liveWorkshopCheckout?env.NAITEA_FAMILY_LIVE_WORKSHOP_ID??null:null,familyCheckoutTest:familyCheckoutEnabled(env),giftModelPublication:giftModelsConfigured(env),giftCheckoutTest:giftCheckoutEnabled(env),giftRedemptionTest:giftRedemptionEnabled(env), privacyWorkspace:privacyEnabled(env), privacyProfessionalPreparation:!privacyEnabled(env)&&privacyProfessionalPreparationEnabled(env), privacyAdministration:privacyEnabled(env)||privacyAdminPreparationEnabled(env), remoteAI:workshopAIConfigured(env)||serviceAIConfigured(env),workshopDescriptionAI:workshopAIConfigured(env),serviceDescriptionAI:serviceAIConfigured(env),googleCalendarConfigured:calendarConfigured(env),commit:buildInfo.commit, businessData:persistence?'account-business-data':'fictional-browser-only', preparationOnly: preparationOnly(env), professionalSetup: preparationOnly(env) && persistence && accessEnabled(env), servicePersistence: persistence, publicProfilePersistence: persistence, familyProfile:familyProfileEnabled(env), familyProfileReadOnly:familyProfileEnabled(env)&&!familyBeta, familyBookingSetup:familyBookingSetupEnabled(env),familyBeta, publicFamilyProfileConfigured:publicFamilyProfileConfigured(env), professionalDataExport:accountExportEnabled(env), privacyNoticeVersion:PRIVACY_VERSION, billingProfileSetup:billingSetupEnabled(env),
      cohortAccess:accessEnabled(env), testInvoicesAvailable:checkoutEnabled(env)&&url.origin===bookingConfig(env)?.origin, testInvoicesConfigured:testInvoicesEnabled(env)&&url.origin===bookingConfig(env)?.origin, manualReceiptsConfigured:manualReceiptsEnabled(env)&&url.origin===bookingConfig(env)?.origin, workshopCheckoutConfigured:checkoutEnabled(env)&&url.origin===bookingConfig(env)?.origin, realBookings: !!bookingConfig(env) && url.origin===bookingConfig(env).origin, workshopPublication: (!preparationOnly(env)||familyProfileEnabled(env)) && env.NAITEA_PUBLICATION_ENABLED === 'true' && persistence, workshopPersistence: persistence, accountProfile: env.NAITEA_AUTH_ENABLED === 'true' && env.NAITEA_PROFILE_ENABLED === 'true' && !!publicConfig.readPublicConfig(env) });
  }
  if (pathname === '/api/public-config') {
    const config = env.NAITEA_AUTH_ENABLED === 'true' ? publicConfig.readPublicConfig(env) : null;
    return config ? json(config) : json({ error: 'La connexion sera ouverte après validation de sa configuration.' }, 503);
  }
  if (pathname === '/api/font') return font(request, env, ctx);
  if (pathname === '/confidentialite-landing') return landingPrivacyResponse(request);
  // Deny at the server even if a provider key is added accidentally.
  if (pathname === '/api' || pathname.startsWith('/api/')) return unavailable();
  const indexNowKey = indexNowKeyResponse(request, env);
  if (indexNowKey) return indexNowKey;
  if (pathname === '/robots.txt') return robotsResponse(searchEnabled(url, env));
  if (sitemapPath(pathname)) return sitemapResponse(url, pathname, env, buildInfo);
  if (directoryPath.test(pathname)) return directoryResponse(request, env);
  const editorial = editorialResponse(request, pathname, setSchema);
  if (editorial) return editorial;
  if (pathname === '/marketing/landing.html') return new Response(null, { status: 307, headers: { Location: '/' } });
  if (pathname === '/_vercel/image') {
    const source = url.searchParams.get('url') || '';
    if (!/^\/assets\/(berceau\/transparent|landing(?:\/brand-additions)?|photos)\/[\w.-]+\.(png|jpg|jpeg|webp)$/.test(source) || source.split('/').some(p => p === '..')) return json({ error: 'Image non autorisée.' }, 400);
    const response = await asset(env, request, source);
    if (response.ok && !response.headers.get('Content-Type')?.startsWith('image/')) return json({ error: 'Image non autorisée.' }, 400);
    return response;
  }
  if(pathname==='/bon-cadeau.html'){
    const keys=[...url.searchParams.keys()];
    if(new Set(keys).size!==keys.length||keys.some(k=>!['embed','offre','parcours','suivi'].includes(k))||url.searchParams.has('embed')&&url.searchParams.get('embed')!=='1'||url.searchParams.has('suivi')&&(!/^[a-f0-9]{64}$/.test(url.searchParams.get('suivi'))||keys.some(k=>!['suivi','parcours'].includes(k)))||url.searchParams.has('parcours')&&url.searchParams.get('parcours')!=='utiliser'||url.searchParams.has('offre')&&!/^[A-Za-z0-9_-]{1,80}$/.test(url.searchParams.get('offre')))return json({error:'Lien de bon cadeau invalide.'},400);
    return asset(env,request,'/bon-cadeau.html');
  }
  const shared = ['vue', 'atelier', 'embed', 'boutique-cadeaux', 'gift-preview'].some(k => url.searchParams.has(k));
  if ((pathname === '/' || pathname === '/decouvrir' || pathname === '/decouvrir/') && !(pathname === '/' && shared)) return landing(env, request);
  if (['/pro', '/pro/', '/index.html', '/familles', '/familles/', '/pro.html'].includes(pathname) || pathname === '/' && shared) return asset(env, request, '/pro.html');
  if (pathname === '/connexion.html') return asset(env, request, '/connexion.html');
  if(['/apercu-familles','/apercu-familles.html'].includes(pathname))return asset(env,request,'/apercu-familles.html');
  if (['/bienvenue', '/bienvenue.html'].includes(pathname)) return asset(env, request, '/bienvenue.html');
  if (['/invitation', '/invitation.html'].includes(pathname)) return asset(env,request,'/invitation.html');
  if (['/administration', '/administration.html'].includes(pathname)) return asset(env,request,'/administration.html');
  if (['/mes-ateliers', '/mes-ateliers.html'].includes(pathname)) return asset(env, request, '/mes-ateliers.html');
  if(['/paiements-test','/paiements-test.html'].includes(pathname))return asset(env,request,'/paiements-test.html');
  if (['/compte', '/compte.html'].includes(pathname)) return asset(env, request, '/compte.html');
  if(['/parametres-paiements','/parametres-paiements.html'].includes(pathname))return asset(env,request,'/parametres-paiements.html');
  if (['/parametres-facturation', '/parametres-facturation.html'].includes(pathname)) return asset(env, request, '/parametres-facturation.html');
  if(['/parametres-agenda','/parametres-agenda.html'].includes(pathname))return asset(env,request,'/parametres-agenda.html');
  if (['/parametres-reservations', '/parametres-reservations.html'].includes(pathname)) return asset(env, request, '/parametres-reservations.html');
  if (pathname === '/favicon.ico') return asset(env, request, '/assets/landing/optimized/favicon-transparent-64.5140cc647e86.png');
  if (pathname.startsWith('/assets/')) return asset(env, request, pathname);
  return new Response('Page introuvable.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env, ctx) {
    let response, getSchema;
    const setSchema = builder => { getSchema = builder; };
    const url = new URL(request.url);
    const pathname = validPath(url.pathname);
    try { response = pathname?domainRedirect(request):null;response??=await route(request, env, ctx, pathname, setSchema); }
    catch { response = json({ error: 'Le service est temporairement indisponible.' }, 503); }
    if(response.ok&&['POST','PATCH'].includes(request.method)&&(['/api/workshops','/api/cancellations'].includes(pathname)||/^\/(?:accompagnement[/-]|atelier\/)/.test(pathname)))ctx.waitUntil(calendarAfterMutation(request,env));
    const indexable = response.status === 200 && (
      (pathname === '/robots.txt' || sitemapPath(pathname) || directoryPath.test(pathname)) && searchEnabled(url, env) ||
      ['GET', 'HEAD'].includes(request.method) && response.headers.get('Content-Type')?.startsWith('text/html') &&
        await searchPageEligible(url, env, buildInfo)
    );
    const landingPath = ['/', '/decouvrir', '/decouvrir/'].includes(pathname);
    if ((indexable || landingPath) && request.method === 'GET' && response.headers.get('Content-Type')?.startsWith('text/html')) {
      let html = await response.text();
      if (indexable) {
        html = html.replaceAll('href="/decouvrir"', 'href="/"');
        html = html.replace(/(<meta name="robots" content=")noindex,\s*nofollow(">)/i, '$1index, follow$2');
        if (getSchema) html = html.replace('</head>', () => structuredData.script(getSchema()) + '</head>');
      } else {
        html = html.replace(/<!-- directory-link:start -->[\s\S]*?<!-- directory-link:end -->/, '');
        html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
      }
      response = new Response(html, { status: response.status, headers: response.headers });
    }
    return guard(response, request, {
      indexable,
      followOnly: response.status === 200 && !url.search && searchEnabled(url, env) && isPublicUnindexedCategory(pathname),
      auth: ['/parametres-paiements','/parametres-paiements.html','/paiements-test','/paiements-test.html','/parametres-agenda','/parametres-agenda.html','/connexion.html', '/bienvenue', '/bienvenue.html', '/compte', '/compte.html', '/parametres-facturation', '/parametres-facturation.html', '/parametres-reservations', '/parametres-reservations.html', '/mes-ateliers', '/mes-ateliers.html', '/administration', '/administration.html', '/invitation', '/invitation.html'].includes(pathname),
      account: ['/parametres-paiements','/parametres-paiements.html','/paiements-test','/paiements-test.html','/parametres-agenda','/parametres-agenda.html','/compte', '/compte.html', '/parametres-facturation', '/parametres-facturation.html', '/parametres-reservations', '/parametres-reservations.html', '/mes-ateliers', '/mes-ateliers.html', '/administration', '/administration.html', '/invitation', '/invitation.html'].includes(pathname),
      embed: ['/', '/pro', '/pro/', '/familles', '/familles/', '/index.html', '/pro.html'].includes(pathname) && (url.searchParams.has('embed') || url.searchParams.get('boutique-cadeaux') === '1'),
    });
  },
  async scheduled(_event,env,ctx){ctx.waitUntil(scheduledFamilyMail(env));ctx.waitUntil(scheduledCalendarSync(env));ctx.waitUntil(scheduledPrivacy(env));
    if(liveRequested(env)){
      ctx.waitUntil(checkLiveCheckoutLink(env,buildInfo,_event?.scheduledTime).catch(()=>console.error('Checkout link check unavailable')));
      ctx.waitUntil(recoverLiveCheckout(env).catch(()=>console.error('Live checkout reconciliation unavailable')));
      ctx.waitUntil(scheduledLiveGifts(env).catch(()=>console.error('Live gift mail unavailable')));
    }
    ctx.waitUntil(checkStripeEnvironment(env,buildInfo,_event?.scheduledTime));
    ctx.waitUntil(checkStripeDelivery(env,buildInfo,_event?.scheduledTime));
    ctx.waitUntil(runIndexNow(env, buildInfo).then(result => {
      if (result?.verified || result?.deferred) console.info('IndexNow', result);
    }).catch(() => console.error('IndexNow : exécution indisponible')));
  },
};
