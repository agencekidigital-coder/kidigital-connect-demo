const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { PGlite } = require('@electric-sql/pglite');

(async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema naitea_private; create schema naitea_access_private;
      grant usage on schema naitea_access_private to authenticated;
      create function naitea_access_private.require_founder(need_mfa boolean) returns uuid language plpgsql as $$
      begin
        if current_setting('naitea.test_founder',true) is distinct from 'aal2' or not need_mfa then
          raise exception 'ADMIN_FORBIDDEN' using errcode='42501';
        end if;
        return '00000000-0000-4000-8000-000000000001';
      end$$;
      create table naitea_private.indexnow_state(singleton boolean primary key default true, observed_at timestamptz not null);
      create table naitea_private.indexnow_urls(
        path text primary key,fingerprint text,pending boolean not null default false,verified boolean not null default false,
        notify boolean not null default false,revision uuid not null default gen_random_uuid(),attempts integer not null default 0,
        next_attempt timestamptz not null default now(),lease_until timestamptz,last_result text);
    `);
    await db.exec(await fs.readFile(new URL('../supabase/migrations/20261207201703_acquisition_indexnow_review.sql','file://'+__filename),'utf8'));
    await db.exec("set role authenticated");
    await assert.rejects(db.exec("select public.naitea_acquisition_overview(current_date,current_date,'jour',null)"),/ADMIN_FORBIDDEN/);
    await assert.rejects(db.exec("select public.naitea_acquisition_increment('instagram','pro')"),/permission denied/);
    await db.exec("reset role; set role service_role; select public.naitea_acquisition_increment('instagram','pro'); select public.naitea_acquisition_increment('inconnue','fiche'); reset role");
    await db.exec("set role authenticated; set naitea.test_founder='aal2'");
    const {rows:[{data}]}=await db.query("select public.naitea_acquisition_overview(current_date-1,current_date+1,'semaine',null) as data");
    assert.deepEqual(data.sources,['inconnue','instagram']);
    assert.equal(data.rows.map(row=>row.count).reduce((a,b)=>a+b),2);
    await db.exec("reset role");
    await db.exec(await fs.readFile(new URL('../supabase/migrations/20261207215553_acquisition_consent_proof.sql','file://'+__filename),'utf8'));
    await db.exec("set role service_role");
    const payload = ['instagram','pro','a'.repeat(64),'2026-12-07-v1'];
    await db.query("select public.naitea_acquisition_record_consent($1,$2,$3,$4)",payload);
    await db.query("select public.naitea_acquisition_record_consent($1,$2,$3,$4)",payload);
    await assert.rejects(db.exec("select * from naitea_private.acquisition_consent_proofs"),/permission denied/);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from naitea_private.acquisition_consent_proofs")).rows[0].n,1);
    assert.equal((await db.query("select total::int as n from naitea_private.acquisition_daily where source='instagram'")).rows[0].n,2);
    await db.exec("update naitea_private.acquisition_consent_proofs set accepted_at=now()-interval '401 days'; set role service_role; select public.naitea_acquisition_retention(); reset role");
    assert.equal((await db.query("select count(*)::int as n from naitea_private.acquisition_consent_proofs")).rows[0].n,0);
    console.log('SQL isolé : fondatrice, MFA, preuve privée, déduplication et purge vérifiés.');
  } finally { await db.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
