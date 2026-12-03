// Existing schema/RPCs with current cohort guards, synthetic people in PGlite.
const { setup } = require('./helpers/access-database.cjs');
const { randomUUID } = require('node:crypto'), assert = require('node:assert/strict'), fs = require('node:fs');
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
(async () => {
  const db = await setup(), { emptyBillingProfile } = await import('../server/test-invoice-model.mjs'), q = async (sql, args = []) => (await db.query(sql, args)).rows;
  const sessions = new Map([[A, randomUUID()], [B, randomUUID()]]), checks = [];
  async function login(owner) { await db.exec('reset role'); await q("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: owner, session_id: sessions.get(owner), role: 'authenticated', aal: 'aal1', is_anonymous: false })]); await db.exec('set role authenticated'); }
  async function save(details, version = null) { return (await q('select public.naitea_save_billing_profile($1,$2) r', [details, version]))[0].r; }
  try {
    for (const owner of [A, B]) { await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [owner, owner === A ? 'a@example.test' : 'b@example.test']); await q('insert into auth.sessions(id,user_id) values($1,$2)', [sessions.get(owner), owner]); await q("insert into public.naitea_profiles(id,full_name,business_name) values($1,'Professionnelle Exemple','Activité Exemple')", [owner]); await q("insert into naitea_access_private.members(professional_id,status) values($1,'active')", [owner]); }
    await db.exec('update naitea_access_private.settings set enforced=true');
    await login(A); const details = { ...emptyBillingProfile(), name: 'Camille Exemple', entity: 'ei' }, first = await save(details); assert.equal(first.code, 'SAVED'); assert.equal((await save(details)).code, 'ALREADY_SAVED');
    assert.equal((await q('select details from public.naitea_billing_profiles'))[0].details.name, 'Camille Exemple'); checks.push('partial-profile-and-uncertain-retry-retained');
    const next = await save({ ...details, tradeName: 'Ateliers Exemple' }, first.version); assert.notEqual(next.version, first.version); await assert.rejects(() => save({ ...details, city: 'Lille' }, first.version), /BILLING_PROFILE_CHANGED/); checks.push('concurrent-edit-cannot-overwrite');
    await login(B); assert.equal((await q('select details from public.naitea_billing_profiles where professional_id=$1', [A])).length, 0); await save({ ...emptyBillingProfile(), name: 'Alex Exemple' }); checks.push('second-professional-cannot-read-first-profile');
    await db.exec('reset role'); assert.equal((await q('select count(*)::int n from public.naitea_test_invoices'))[0].n, 0); assert.equal((await q('select count(*)::int n from naitea_invoice_private.counters'))[0].n, 0); checks.push('no-document-number-reserved-and-no-invoice-created');
    await q("update naitea_access_private.members set status='suspended' where professional_id=$1", [A]); await login(A); await assert.rejects(() => save(details, next.version), /BETA_ACCESS_REQUIRED/); assert.equal((await q('select details from public.naitea_billing_profiles')).length, 0); checks.push('revocation-invalidates-existing-token-for-read-and-save');
    await db.exec('reset role;set role anon'); await assert.rejects(() => save(details), /permission denied/); checks.push('anonymous-profile-save-denied');
    const report = { status: 'passed', checks, real_accounts_created: 0, real_provider_writes: 0, real_documents: 0 }; fs.mkdirSync('/workspace/artifacts/naitea-account-data', { recursive: true }); fs.writeFileSync('/workspace/artifacts/naitea-account-data/billing-database-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { await db.close(); }
})().catch(error => { console.error(error.message, error.where); process.exitCode = 1; });
