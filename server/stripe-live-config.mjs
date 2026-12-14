import publicConfig from './public-config.cjs';
import {bytes} from './public-workshop.mjs';
import {stripeConnectionError} from './stripe-connection-diagnostic.mjs';
export const STRIPE_LIVE_VERSION='2026-11-18.endive';
export const STRIPE_LIVE_PLATFORM='acct_1Ugf7k6zY9AAE4g0';
export const ACCOUNT=/^acct_[A-Za-z0-9]+$/;
export function stripeLiveKeyStatus(env={}){
 const value=typeof env.NAITEA_STRIPE_LIVE_SECRET_KEY==='string'?env.NAITEA_STRIPE_LIVE_SECRET_KEY.trim():'';
 if(!value)return 'missing';
 if(/^(?:sk|rk)_test_/.test(value))return 'test_key';
 if(/^pk_/.test(value))return 'publishable_key';
 if(/^whsec_/.test(value))return 'webhook_secret';
 return /^(?:sk|rk)_live_[A-Za-z0-9]{16,250}$/.test(value)?'configured':'invalid_format';
}
export function stripeLiveConfig(env={}){
 if(env.NAITEA_STRIPE_LIVE_CONNECT_ENABLED!=='true'||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_COHORT_ACCESS_ENABLED!=='true'||env.NAITEA_BETA_SETUP_ONLY==='true'||env.NAITEA_BOOKING_ORIGIN!=='https://naitea.fr')return null;
 const c=publicConfig.readPublicConfig(env),service=env.NAITEA_BOOKING_SUPABASE_SECRET;
 if(!c||!/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(service||''))return null;
 const keyStatus=stripeLiveKeyStatus(env),key=keyStatus==='configured'?env.NAITEA_STRIPE_LIVE_SECRET_KEY.trim():null;
 const secret=value=>typeof value==='string'&&/^whsec_[A-Za-z0-9]{16,250}$/.test(value.trim())?value.trim():null;
 const testSecret=secret(env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET);
 const connectSecret=secret(env.NAITEA_STRIPE_CONNECT_LIVE_WEBHOOK_SECRET);
 const connectWebhook=connectSecret===testSecret?null:connectSecret;
 const paymentSecret=secret(env.NAITEA_STRIPE_LIVE_WEBHOOK_SECRET);
 const webhook=paymentSecret===connectWebhook||paymentSecret===testSecret?null:paymentSecret;
 return{...c,service,key,keyStatus,origin:'https://naitea.fr',platform:STRIPE_LIVE_PLATFORM,live:true,webhook,connectWebhook,brevo:env.NAITEA_BOOKING_BREVO_KEY,sender:env.NAITEA_BOOKING_SENDER};
}
export async function stripeLive(c,fetchImpl,path,{account,json,params,idempotency}={}){
 if(!c?.key||!/^\/(?:v1|v2)\/[A-Za-z0-9_/?=&%.[\]-]+$/.test(path)||account!==undefined&&!ACCOUNT.test(account))throw Error('Live Stripe configuration unavailable');
 const r=await fetchImpl('https://api.stripe.com'+path,{method:json||params?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+c.key,'Stripe-Version':STRIPE_LIVE_VERSION,Accept:'application/json',...(account?{'Stripe-Account':account}:{}),...(json||params?{'Content-Type':json?'application/json':'application/x-www-form-urlencoded'}:{}),...(idempotency?{'Idempotency-Key':idempotency}:{})},...(json||params?{body:json?JSON.stringify(json):params}:{})});
 if(!r.ok){const error=Error('Stripe live request failed');error.status=r.status;const reference=r.headers.get('request-id');if(/^req_[A-Za-z0-9]{1,100}$/.test(reference||''))error.reference=reference;try{const d=stripeConnectionError(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,16384))),[c.key,c.service,c.webhook,c.connectWebhook,c.brevo]);error.safeCode=d.code;error.safeReason=d.reason;error.safeMessage=d.message;error.safeParameter=d.parameter;}catch{}r.body?.cancel().catch(()=>{});throw error;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,262144)));
}
export async function readLivePlatform(c,fetchImpl){
 // Platform activation is separate from the merchant capabilities checked in v2.
 // Direct charges do not require the platform itself to accept cards or payouts.
 const account=await stripeLive(c,fetchImpl,'/v1/account');if(account?.id!==c.platform)throw Error('Wrong live platform');
 return{id:account.id,activationRequired:account.details_submitted===false};
}
export async function verifyLivePlatform(c,fetchImpl){return(await readLivePlatform(c,fetchImpl)).id;}
export function liveAccountState(account,expected){
 if(!ACCOUNT.test(expected||'')||expected===STRIPE_LIVE_PLATFORM||account?.id!==expected||account.livemode!==true||account.closed===true||account.dashboard!=='full'||account.defaults?.responsibilities?.fees_collector!=='stripe'||account.defaults?.responsibilities?.losses_collector!=='stripe'||!account.configuration?.merchant)throw Error('Invalid live merchant');
 const raw=account.configuration.merchant.capabilities?.card_payments?.status,payouts=account.configuration.merchant.capabilities?.stripe_balance?.payouts?.status;
 return{cardStatus:['active','pending','inactive'].includes(raw)?raw:'restricted',payoutStatus:['active','pending','inactive'].includes(payouts)?payouts:'restricted',requirementsDue:raw!=='active'||['currently_due','past_due'].includes(account.requirements?.summary?.minimum_deadline?.status)};
}
