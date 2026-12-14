import { familyRPC, UUID } from './family-booking-tools.mjs';
import { bytes } from './public-workshop.mjs';
import { stripeLiveConfig, STRIPE_LIVE_VERSION, ACCOUNT } from './stripe-live-config.mjs';
import { stripeSandboxConfig, STRIPE_SANDBOX_VERSION } from './stripe-sandbox-config.mjs';

// GET the platform itself in each environment. No Stripe-Account header,
// connected-account lookup, payment object, logged body or persisted account id.
async function identify(config, version, fetchImpl) {
  try {
    const response = await fetchImpl('https://api.stripe.com/v1/account', {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(6000),
      headers: { Authorization: 'Bearer ' + config.key, 'Stripe-Version': version, Accept: 'application/json' }
    });
    if (!response.ok) {
      response.body?.cancel().catch(() => {});
      return { error: [401,403].includes(response.status) ? 'access_denied' : 'unavailable' };
    }
    const account = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await bytes(response,262144)));
    if (account?.object === 'account' && typeof account.id === 'string' && ACCOUNT.test(account.id)) {
      return { id: account.id };
    }
  } catch { /* Do not forward provider data or credentials to a diagnostic. */ }
  return { error: 'unavailable' };
}

// The existing production timer can collect an operator-requested comparison
// only in the first few minutes of a deployment. No ongoing Stripe polling.
export async function checkStripeEnvironment(env, build, scheduledTime, fetchImpl = globalThis.fetch) {
  if (env?.NAITEA_ENVIRONMENT !== 'production' || env.NAITEA_FAMILY_PAYMENTS_LIVE_ENABLED !== 'false' ||
      !Number.isSafeInteger(build?.builtAt) || !Number.isSafeInteger(scheduledTime) ||
      scheduledTime < build.builtAt || scheduledTime - build.builtAt > 15 * 60_000 ||
      Math.floor(scheduledTime / 60_000) % 3 !== 0) return;
  const live = stripeLiveConfig(env);
  const test = stripeSandboxConfig(env);
  if (!live?.key || !live.webhook || !test?.webhook || test.origin !== live.origin || test.url !== live.url) return;
  const rpc = familyRPC(live, fetchImpl);
  const check = (request,verdict) => rpc('naitea_stripe_environment_check',{p_request:request,p_verdict:verdict});
  try {
    const claim = await check(null,null);
    if (!UUID.test(claim?.request || '')) return;
    const platform = await identify(live,STRIPE_LIVE_VERSION,fetchImpl);
    let verdict;
    if (platform.error) verdict = 'live_' + platform.error;
    else if (platform.id !== live.platform) verdict = 'unexpected_live_platform';
    else {
      const sandbox = await identify(test,STRIPE_SANDBOX_VERSION,fetchImpl);
      verdict = sandbox.error ? 'test_' + sandbox.error :
        sandbox.id === platform.id ? 'same_platform' : 'separate_platforms';
    }
    await check(claim.request,verdict);
  } catch { /* A lost response is recoverable while the request is current. */ }
}
