import publicConfig from './public-config.cjs';
export const STRIPE_SANDBOX_VERSION='2026-11-18.endive';
export function stripeSandboxConfig(env={}){
 if(env.NAITEA_FAMILY_STRIPE_TEST_ENABLED!=='true'||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_COHORT_ACCESS_ENABLED!=='true'||env.NAITEA_BETA_SETUP_ONLY==='true')return null;
 const config=publicConfig.readPublicConfig(env),service=env.NAITEA_BOOKING_SUPABASE_SECRET,key=env.NAITEA_STRIPE_TEST_SECRET_KEY,origin=env.NAITEA_BOOKING_ORIGIN;
 if(!config||!/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(service||'')||!/^(?:sk|rk)_test_[A-Za-z0-9]{16,250}$/.test(key||'')||!/^https:\/\/[a-z0-9.-]+$/.test(origin||''))return null;
 return{...config,service,key,origin,webhook:/^whsec_[A-Za-z0-9]{16,250}$/.test(env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET||'')?env.NAITEA_STRIPE_TEST_WEBHOOK_SECRET:null,brevo:env.NAITEA_BOOKING_BREVO_KEY,sender:env.NAITEA_BOOKING_SENDER};
}
