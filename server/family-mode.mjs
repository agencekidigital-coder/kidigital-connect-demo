export const FAMILY_TERMS_VERSION = 'family-beta-2026-12-03';
export const FAMILY_PRIVACY_VERSION = 'family-privacy-2026-12-03';
export const familyModeRequested = (env = {}) => env.NAITEA_FAMILY_BOOKINGS_ENABLED === 'true';
export const familyModeVersionValid = (env = {}) => familyModeRequested(env) && env.NAITEA_FAMILY_TERMS_VERSION === FAMILY_TERMS_VERSION;
