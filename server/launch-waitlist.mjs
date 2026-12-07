import { acquisitionEnabled, acquisitionNoticeVersion, countAcquisition } from './acquisition.mjs';
import { bytes } from './public-workshop.mjs';

const offers = new Set(['', 'fiche', 'pro', 'pro-plus']);

function reply(request, status, message) {
  const wantsJson = request.headers.get('Accept') === 'application/json';
  const content = wantsJson
    ? JSON.stringify({ message })
    : `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Liste d’attente Naïtea</title><p>${message}</p><a href="/#liste-attente">Revenir à Naïtea</a></html>`;
  return new Response(content, {
    status,
    headers: {
      'Content-Type': (wantsJson ? 'application/json' : 'text/html') + '; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function launchWaitlist(request, env, ctx) {
  const respond = (status, message) => reply(request, status, message);
  if (request.method !== 'POST') return respond(405, 'Méthode non autorisée.');
  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin) return respond(403, 'Origine non autorisée.');
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return respond(415, 'Format de formulaire invalide.');
  }

  let form;
  try {
    form = new URLSearchParams(new TextDecoder('utf-8', { fatal: true }).decode(await bytes(request, 2048)));
  } catch {
    return respond(400, 'Le formulaire est invalide.');
  }
  const email = (form.get('email') || '').trim().toLowerCase();
  const offer = form.get('offre') || '';
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || !offers.has(offer)) {
    return respond(400, 'Vérifiez votre adresse e-mail et l’offre sélectionnée.');
  }

  const unavailable = 'L’inscription est momentanément indisponible. Réessayez dans un instant.';
  const listId = Number(env.NAITEA_WAITLIST_BREVO_LIST_ID);
  if (!env.NAITEA_WAITLIST_BREVO_KEY || !Number.isSafeInteger(listId) || listId < 1) {
    console.warn('[naitea-waitlist] configuration_invalid', { hasApiKey: Boolean(env.NAITEA_WAITLIST_BREVO_KEY), validListId: Number.isSafeInteger(listId) && listId > 0 });
    return respond(503, unavailable);
  }

  let stage = 'rate_limit';
  try {
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip) {
      console.warn('[naitea-waitlist] missing_client_ip');
      return respond(503, unavailable);
    }
    if (typeof env.LAUNCH_WAITLIST_RATE_LIMITER?.limit !== 'function') {
      console.warn('[naitea-waitlist] missing_rate_limiter');
      return respond(503, unavailable);
    }
    const { success } = await env.LAUNCH_WAITLIST_RATE_LIMITER.limit({ key: ip });
    if (!success) return respond(429, 'Trop de tentatives. Réessayez dans un instant.');

    const contact = { email, listIds: [listId], updateEnabled: true };
    if (offer) contact.attributes = { NAITEA_OFFRE: offer };
    stage = 'brevo_request';
    const response = await fetch('https://api.brevo.com/v3/contacts', {
      method: 'POST',
      headers: { 'api-key': env.NAITEA_WAITLIST_BREVO_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(contact),
      // Workers with older compatibility dates reject redirect: 'error'.
      // Never follow redirects with the Brevo API key; non-2xx is rejected below.
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) console.warn('[naitea-waitlist] brevo_rejected', { status: response.status });
    stage = 'brevo_response';
    await response.body?.cancel();
    if (response.status === 201 && form.getAll('mesure_acquisition').length === 1 && form.get('mesure_acquisition') === 'oui' &&
      form.getAll('notice_acquisition').length === 1 && form.get('notice_acquisition') === acquisitionNoticeVersion && acquisitionEnabled(env) && url.origin === 'https://naitea.fr' && ctx?.waitUntil) {
      ctx.waitUntil(countAcquisition(env, form.get('origine'), offer, email));
    }
    if (!response.ok) return respond(503, unavailable);
  } catch {
    console.warn('[naitea-waitlist] request_failed', { stage });
    return respond(503, unavailable);
  }

  return respond(200, 'Votre inscription à la liste d’attente est enregistrée.');
}
