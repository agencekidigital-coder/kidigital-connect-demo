import publicConfig from './public-config.cjs';
import { bytes } from './public-workshop.mjs';
import { PRIVACY_VERSION } from './privacy-notice.mjs';
import { validBillingProfile } from './test-invoice-model.mjs';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TABLES = [
  ['services', 'naitea_services', 'id,professional_id,title,description,duration_minutes,buffer_minutes,price_cents,modality,location,status,modalities,modality_details,audience,extra,booking_city,booking_slug,booking_instructions,payment_mode,deposit_cents,created_at,updated_at'],
  ['workshops', 'naitea_workshops', 'id,professional_id,title,description,starts_at,timezone_name,duration_label,price_cents,pricing_unit,capacity,status,archived_at,category,modality,venue_name,venue_street,venue_postal_code,venue_city,video_platform,target_audiences,child_age_min,child_age_max,child_age_unit,public_slug,reminder_hours,reminder_instructions,payment_mode,deposit_cents,created_at'],
  ['availability', 'naitea_service_availability', 'id,professional_id,service_id,weekday,start_minute,end_minute,modality,location_label,location_details,options,created_at'],
  ['closed_days', 'naitea_service_closed_days', 'id,professional_id,closed_date,end_date,created_at'],
];
const PROFILE = 'id,full_name,business_name,public_details_enabled,public_email,public_phone,public_website,public_google_url,workshop_catalog_slug,profile_details';
const PAGE = 100, MAX_ROWS = 2000, MAX_TOTAL = 8 * 1024 * 1024;
class ExportError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const enabled = env => env.NAITEA_AUTH_ENABLED === 'true' && env.NAITEA_PROFILE_ENABLED === 'true' && env.NAITEA_COHORT_ACCESS_ENABLED === 'true' && !!publicConfig.readPublicConfig(env);
export const accountExportEnabled = enabled;

export function createAccountExportHandler({ fetchImpl = globalThis.fetch } = {}) {
  return async (request, env = {}) => {
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', Pragma: 'no-cache', Vary: 'Authorization', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
    const fail = (status, code, extra = {}) => new Response(request.method === 'HEAD' ? null : JSON.stringify({ code, error: status === 401 ? 'Reconnecte-toi pour exporter ta configuration.' : status === 403 ? 'Ton accès à la bêta doit être actif.' : status === 413 ? 'Ta configuration dépasse la taille de cet export. Contacte contact@naitea.fr pour une copie complète.' : 'L’export est indisponible. Réessaie ou contacte contact@naitea.fr.' }), { status, headers: { ...headers, ...extra } });
    if (!enabled(env)) return fail(423, 'EXPORT_DISABLED');
    if (!['GET', 'HEAD'].includes(request.method)) return fail(405, 'METHOD_NOT_ALLOWED', { Allow: 'GET, HEAD' });
    const url = new URL(request.url);
    if (url.search || request.url.includes('?')) return fail(400, 'INVALID_REQUEST');
    if (request.headers.get('sec-fetch-site') === 'cross-site' || request.headers.get('origin') && request.headers.get('origin') !== url.origin) return fail(403, 'ORIGIN_FORBIDDEN');
    const bearer = request.headers.get('authorization') || '';
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer) || bearer.length > 8200) return fail(401, 'AUTH_REQUIRED');
    const config = publicConfig.readPublicConfig(env), providerHeaders = { apikey: config.publishableKey, Authorization: bearer, Accept: 'application/json' };
    let remaining = MAX_TOTAL;
    async function read(path, options = {}, max = 1024 * 1024) {
      const response = await fetchImpl(new URL(path, config.url).href, { ...options, headers: { ...providerHeaders, ...options.headers }, redirect: 'manual', signal: AbortSignal.timeout(12000) });
      if (!response.ok) { response.body?.cancel().catch(() => {}); throw new ExportError([401, 403].includes(response.status) ? 401 : 503, 'EXPORT_UNAVAILABLE'); }
      const raw = await bytes(response, Math.min(max, remaining)); remaining -= raw.byteLength;
      if (remaining < 0) throw new ExportError(413, 'EXPORT_TOO_LARGE');
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    }
    try {
      // Supabase verifies the token; never select an owner from its decoded claims.
      const user = await read('/auth/v1/user', {}, 65536);
      if (!UUID.test(user?.id || '') || user.is_anonymous === true || typeof user.email !== 'string' || user.email.length > 254) throw new ExportError(401, 'AUTH_REQUIRED');
      const owner = user.id.toLowerCase();
      async function activeAccess() {
        const access = await read('/rest/v1/rpc/naitea_access_state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }, 65536);
        if (access?.ownerId?.toLowerCase() !== owner || access.status !== 'active') throw new ExportError(403, 'ACCESS_REQUIRED');
      }
      await activeAccess();
      if (request.method === 'HEAD') return new Response(null, { headers });
      const path = new URL('/rest/v1/naitea_profiles', config.url);
      path.searchParams.set('id', 'eq.' + owner); path.searchParams.set('select', PROFILE); path.searchParams.set('limit', '2');
      const profiles = await read(path.href);
      if (!Array.isArray(profiles) || profiles.length !== 1 || profiles[0]?.id?.toLowerCase() !== owner) throw new ExportError(403, 'ACCESS_REQUIRED');
      // Rebuild every row from a column allowlist, even if an upstream response is malformed.
      const pick = (row, fields) => Object.fromEntries(fields.split(',').filter(key => key !== 'professional_id' && Object.hasOwn(row, key)).map(key => [key, row[key]]));
      const data = { format: 'naitea-professional-configuration', version: 1, exported_at: new Date().toISOString(), privacy_notice_version: PRIVACY_VERSION, account: { email: user.email }, profile: pick(profiles[0], PROFILE) };
      const billingQuery = new URL('/rest/v1/naitea_billing_profiles', config.url);
      billingQuery.searchParams.set('professional_id', 'eq.' + owner); billingQuery.searchParams.set('select', 'professional_id,details'); billingQuery.searchParams.set('limit', '2');
      const billing = await read(billingQuery.href, {}, 65536);
      if (!Array.isArray(billing) || billing.length > 1 || billing.some(row => row?.professional_id?.toLowerCase() !== owner || !validBillingProfile(row.details))) throw new ExportError(503, 'EXPORT_UNAVAILABLE');
      data.billing_profile = billing[0]?.details || null;
      for (const [label, table, fields] of TABLES) {
        const items = [];
        for (let offset = 0; ; offset += PAGE) {
          const query = new URL('/rest/v1/' + table, config.url);
          query.searchParams.set('professional_id', 'eq.' + owner); query.searchParams.set('select', fields); query.searchParams.set('order', 'id.asc'); query.searchParams.set('offset', String(offset)); query.searchParams.set('limit', String(PAGE));
          const rows = await read(query.href);
          if (!Array.isArray(rows) || rows.length > PAGE || rows.some(row => !row || !UUID.test(row.id || '') || row.professional_id?.toLowerCase() !== owner)) throw new ExportError(503, 'EXPORT_UNAVAILABLE');
          if (items.length + rows.length > MAX_ROWS) throw new ExportError(413, 'EXPORT_TOO_LARGE');
          items.push(...rows.map(row => pick(row, fields)));
          if (rows.length < PAGE) break;
        }
        data[label] = items;
      }
      // A member revoked during pagination must not receive the collected document.
      await activeAccess();
      data.scope = { family_data: false, payments: false, invoices: false, photo_files: false, local_studio: false, note: 'Export de configuration professionnelle. Pour les photos, une copie plus large ou une demande d’effacement : contact@naitea.fr.' };
      const body = JSON.stringify(data, null, 2);
      if (new TextEncoder().encode(body).byteLength > MAX_TOTAL) throw new ExportError(413, 'EXPORT_TOO_LARGE');
      return new Response(body, { headers: { ...headers, 'Content-Disposition': 'attachment; filename="naitea-ma-configuration-' + new Date().toISOString().slice(0, 10) + '.json"' } });
    } catch (error) { return fail(error instanceof ExportError ? error.status : 503, error instanceof ExportError ? error.code : 'EXPORT_UNAVAILABLE'); }
  };
}
