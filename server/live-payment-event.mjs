import { UUID } from './family-booking-tools.mjs';
import { stripeLive } from './stripe-live-config.mjs';
import { paymentOutcome } from './workshop-checkout.mjs';

export const LIVE_ORDER_KIND = 'naitea_live_family_v1';
export const LIVE_SESSION = /^cs_live_[A-Za-z0-9_]{1,240}$/;
const INTENT = /^pi_[A-Za-z0-9]{1,200}$/;
const CHARGE = /^ch_[A-Za-z0-9]{1,200}$/;
const REFUND = /^re_[A-Za-z0-9]{1,200}$/;

function matchesOrder(metadata, id) {
  return metadata?.naitea_kind === LIVE_ORDER_KIND && metadata.naitea_order_id === id;
}

function check(condition) {
  if (!condition) throw Error('Inconsistent Stripe payment');
}

const objectId = value => typeof value === 'string' ? value : value?.id ?? null;
const ignored = { received: true, ignored: true };

// The account can also receive payments outside Naïtea. Look up a stored
// order before recording anything, including an independently initiated refund.
async function findOrder(event, db, get) {
  const item = event.data?.object;
  check(item && typeof item.id === 'string');
  const checkout = event.type.startsWith('checkout.session.');
  const dispute = event.type.startsWith('charge.dispute.');
  const refund = event.type.startsWith('refund.');
  if (checkout) check(item.object === 'checkout.session' && LIVE_SESSION.test(item.id) && item.livemode === true);
  else if (refund) check(item.object === 'refund' && REFUND.test(item.id));
  else if (dispute) check(item.object === 'dispute' && /^dp_[A-Za-z0-9]+$/.test(item.id) && item.livemode === true);
  else check(item.object === 'charge' && CHARGE.test(item.id) && item.livemode === true);

  const intent = objectId(item.payment_intent);
  const reference = item.metadata?.naitea_kind === LIVE_ORDER_KIND ? item.metadata.naitea_order_id : null;
  if (intent !== null) check(INTENT.test(intent));
  if (reference !== null) check(UUID.test(reference));
  if (!checkout && !intent) return null;
  const query = {
    p_account: event.account, p_order: null, p_session: checkout ? item.id : null,
    p_intent: intent, p_update: null
  };
  const lookup = () => db('naitea_live_payment_event', query);
  let order = await lookup();
  if (!order) {
    // Stripe can send the webhook before we store the Checkout session ID.
    // The intent carries the same reference for refund-first delivery.
    let id = reference;
    if (!checkout && !id) {
      const current = await get('/v1/payment_intents/' + intent);
      check(current.id === intent && current.livemode === true);
      if (current.metadata?.naitea_kind !== LIVE_ORDER_KIND) return null;
      id = current.metadata.naitea_order_id;
    }
    if (!id) return null;
    check(UUID.test(id));
    query.p_order = id;
    order = await lookup();
    check(order?.id === id);
  }
  check(UUID.test(order.id) && (!reference || order.id === reference));
  if (order.intent && intent) check(order.intent === intent);
  if (checkout) check(matchesOrder(item.metadata, order.id) && (!order.session || item.id === order.session));
  return order;
}

async function currentRefunds(get, charge) {
  let total = 0;
  let pending = false;
  const seen = new Set();
  const params = new URLSearchParams({ charge: charge.id, limit: '50' });
  for (let page = 0; page < 20; page++) {
    const list = await get('/v1/refunds?' + params);
    check(Array.isArray(list.data) && list.data.length <= 50 && typeof list.has_more === 'boolean');
    for (const refund of list.data) {
      check(REFUND.test(refund.id) && !seen.has(refund.id) && refund.currency === 'eur' &&
        refund.charge === charge.id && refund.payment_intent === charge.payment_intent &&
        Number.isSafeInteger(refund.amount) && refund.amount > 0);
      seen.add(refund.id);
      if (refund.status === 'succeeded') total += refund.amount;
      else if (['pending', 'requires_action'].includes(refund.status)) pending = true;
      else check(['failed', 'canceled'].includes(refund.status));
    }
    if (!list.has_more) {
      check(total <= charge.amount && (pending ? total <= charge.amount_refunded : total === charge.amount_refunded));
      return { total, pending };
    }
    check(list.data.length > 0);
    params.set('starting_after', list.data.at(-1).id);
  }
  throw Error('Incomplete refund list');
}

export async function reconcilePayment(event, mapped, config, db, fetchImpl) {
  const get = path => stripeLive(config, fetchImpl, path, { account: event.account });
  const order = await findOrder(event, db, get);
  if (!order) return ignored;
  check(order.owner === mapped.professional_id && Number.isSafeInteger(order.amount) && order.amount >= 50);
  const isCheckout = event.type.startsWith('checkout.session.');
  // Metadata helps route a retry. The server must already have saved the
  // same Checkout id from its own create response before accepting funds.
  const sessionId = order.session;
  check(LIVE_SESSION.test(sessionId));
  const session = await get('/v1/checkout/sessions/' + sessionId + '?expand[]=payment_intent.latest_charge');
  check(session.id === sessionId && session.object === 'checkout.session' && session.livemode === true && session.mode === 'payment' &&
    session.currency === 'eur' && session.amount_total === order.amount &&
    session.client_reference_id === order.id && matchesOrder(session.metadata, order.id));
  const intent = session.payment_intent;
  const intentId = objectId(intent);
  const originalIntent = objectId(event.data.object.payment_intent);
  if (originalIntent) check(originalIntent === intentId);
  if (order.intent) check(order.intent === intentId);
  if (intentId) {
    check(INTENT.test(intentId) && intent.id === intentId && intent.livemode === true &&
      intent.amount === order.amount && intent.currency === 'eur' && matchesOrder(intent.metadata, order.id));
  }
  let state = paymentOutcome(event.type, session);
  let refunded = 0;
  let refundPending = false;
  let review = false;
  if (state === 'paid') {
    const charge = intent?.latest_charge;
    check(intent?.status === 'succeeded' && intent.amount_received === order.amount &&
      CHARGE.test(charge?.id) && charge.livemode === true && charge.payment_intent === intentId &&
      charge.paid === true && charge.captured === true && charge.currency === 'eur' &&
      charge.amount === order.amount && charge.amount_captured === order.amount &&
      Number.isSafeInteger(charge.amount_refunded) && charge.amount_refunded >= 0 &&
      charge.amount_refunded <= order.amount && typeof charge.disputed === 'boolean');
    if (!isCheckout) {
      const item = event.data.object;
      check((item.object === 'charge' ? item.id : objectId(item.charge)) === charge.id);
    }
    if (charge.amount_refunded > 0 || event.type.startsWith('refund.') || event.type === 'charge.refunded') {
      const refunds = await currentRefunds(get, charge);
      refunded = refunds.total;
      refundPending = refunds.pending;
    }
    review = charge.disputed || event.type.startsWith('charge.dispute.');
  } else {
    check(isCheckout && session.payment_status === 'unpaid');
    if (state === 'failed' || state === 'expired') {
      check(!intent || ['requires_payment_method', 'canceled'].includes(intent.status));
    } else {
      check(session.status === 'complete' && event.type === 'checkout.session.completed');
      state = 'processing';
    }
  }
  const result = await db('naitea_live_payment_event', {
    p_account: event.account, p_order: order.id, p_session: sessionId, p_intent: intentId,
    p_update: { event: event.id, type: event.type, amount: session.amount_total, revision: order.revision,
      currency: session.currency, state, refunded, refundPending, review }
  });
  check(result?.id === order.id && ['recorded', 'duplicate', 'stale', 'review'].includes(result.status));
  return { received: true };
}
