import { familyRPC, UUID } from './family-booking-tools.mjs';
import { LIVE_SESSION } from './live-payment-event.mjs';
import { stripeLiveConfig, verifyLivePlatform, stripeLive, ACCOUNT } from './stripe-live-config.mjs';

const kind = 'naitea_delivery_check_v1';
const rpcName = 'naitea_stripe_delivery_check';
const sessions = '/v1/checkout/sessions';

async function sessionHash(id) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function matches(session, request, status) {
  return UUID.test(request || '') && session?.object === 'checkout.session' &&
    LIVE_SESSION.test(session.id) && session.livemode === true && session.mode === 'setup' &&
    session.status === status && session.client_reference_id === request &&
    session.metadata?.naitea_kind === kind && !session.customer && !session.payment_intent &&
    (session.amount_total == null || session.amount_total === 0);
}

// Called only after the normal signed snapshot, account and delivery checks.
// A successful /expire response alone is not proof of webhook delivery.
export async function recordDeliveryCheck(db, event) {
  if (event.livemode !== true || event.type !== 'checkout.session.expired') return;
  const session = event.data?.object;
  const request = session?.client_reference_id;
  if (!matches(session, request, 'expired')) return;
  await db(rpcName, {p_action: 'receipt', p_input: {
    request, hash: await sessionHash(session.id), account: event.account, event: event.id
  }});
}

// Only an operator can insert the unique, short-lived request. No HTTP entry
// point, customer, amount, order, card, or published Checkout link.
export async function checkStripeDelivery(env, build, scheduledTime, fetchImpl = globalThis.fetch) {
  if (env?.NAITEA_ENVIRONMENT !== 'production' || env.NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED !== 'false' ||
      !Number.isSafeInteger(build?.builtAt) || !Number.isSafeInteger(scheduledTime) ||
      scheduledTime < build.builtAt || scheduledTime - build.builtAt > 20 * 60_000 ||
      Math.floor(scheduledTime / 60_000) % 2 !== 0) return;
  const c = stripeLiveConfig(env);
  if (!c?.key || !c.webhook || !c.connectWebhook) return;
  const db = familyRPC(c, fetchImpl);
  const check = (p_action, p_input) => db(rpcName, {p_action, p_input});
  const claim = await check('claim', {}).catch(() => null);
  if (!UUID.test(claim?.request || '')) return;
  const {request, account, expires} = claim;
  let stage = 'identity';
  try {
    const ttl = expires - Math.floor(Date.now() / 1000);
    if (!ACCOUNT.test(account) || account === c.platform || !Number.isSafeInteger(expires) ||
        ttl < 30 * 60 || ttl > 46 * 60) throw Error('Invalid delivery request');
    await verifyLivePlatform(c, fetchImpl);
    stage = 'create';
    const params = new URLSearchParams({
      mode: 'setup', currency: 'eur', success_url: c.origin + '/parametres-paiements',
      expires_at: String(expires), client_reference_id: request, 'metadata[naitea_kind]': kind,
      integration_identifier: 'naitea-delivery-ckrgtpqm'
    });
    const session = await stripeLive(c, fetchImpl, sessions, {
      account, params, idempotency: 'naitea-delivery-' + request
    });
    stage = 'validate';
    if (!matches(session, request, 'open')) throw Error('Unexpected setup session');
    // Bind before expiring to handle the webhook arriving first. Even a
    // transient storage error must not prevent the immediate expiration.
    stage = 'record';
    const binding = {request, hash: await sessionHash(session.id)};
    const saved = await check('created', binding).catch(() => null);
    stage = 'expire';
    const expired = await stripeLive(c, fetchImpl, sessions + '/' + session.id + '/expire', {
      account, params: new URLSearchParams(), idempotency: 'naitea-expire-check-' + request
    });
    if (expired?.id !== session.id || !matches(expired, request, 'expired')) throw Error('Unexpected expiration');
    stage = 'record';
    if (!saved?.recorded) await check('created', binding);
    if (!(await check('expired', binding))?.recorded) throw Error('No matching request');
  } catch (error) {
    // No automatic repeat after an uncertain response. Stripe also expires
    // the unshared setup session independently at the bounded expires_at.
    const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : null;
    const reference = /^req_[A-Za-z0-9]{1,100}$/.test(error?.reference || '') ? error.reference : null;
    await check('failed', {request, stage, status, reference}).catch(() => {});
  }
}
