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
    await db.exec("reset role; insert into naitea_private.indexnow_state values(true,now()-interval '1 minute',null)");
    const path='/blog/comment-devenir-doula';
    const original='a'.repeat(64),next='b'.repeat(64);
    await db.query("select public.naitea_indexnow_reconcile(clock_timestamp(),$1::jsonb)",[JSON.stringify({[path]:original})]);
    const lease=(await db.query("select * from public.naitea_indexnow_claim()")).rows[0];
    assert.equal(lease.path,path);
    assert.deepEqual((await db.query("select * from public.naitea_indexnow_claim()")).rows,[]);
    const result={path,revision:lease.revision,content_revision:original,submitted_at:new Date().toISOString(),
      http_status:429,result:'http_429',delay_seconds:3600,verified:true};
    await db.query("select public.naitea_indexnow_finish($1::jsonb)",[JSON.stringify([result])]);
    await db.query("select public.naitea_indexnow_finish($1::jsonb)",[JSON.stringify([result])]);
    await db.query("select public.naitea_indexnow_reconcile(clock_timestamp(),$1::jsonb)",[JSON.stringify({[path]:next})]);
    const [{ attempts, pending, delayed }]= (await db.query("select attempts,pending,next_attempt>now() as delayed from naitea_private.indexnow_urls")).rows;
    assert.equal(attempts,1);
    assert(pending&&delayed);
    assert.deepEqual((await db.query("select * from public.naitea_indexnow_claim()")).rows,[]);
    assert.equal((await db.query("select count(*)::int as n from naitea_private.indexnow_attempts")).rows[0].n,1);
    // Simulate history after the cooldown. A changed content revision supersedes an active claim.
    await db.exec("update naitea_private.indexnow_state set retry_not_before=null; update naitea_private.indexnow_urls set next_attempt=now()");
    const old=(await db.query("select * from public.naitea_indexnow_claim()")).rows[0];
    await db.query("select public.naitea_indexnow_reconcile(clock_timestamp(),$1::jsonb)",[JSON.stringify({[path]:original})]);
    assert.deepEqual((await db.query("select * from public.naitea_indexnow_claim()")).rows,[]);
    const successful={...result,revision:old.revision,content_revision:next,http_status:200,result:'http_200',delay_seconds:null};
    await db.query("select public.naitea_indexnow_finish($1::jsonb)",[JSON.stringify([successful])]);
    assert.equal((await db.query("select pending from naitea_private.indexnow_urls")).rows[0].pending,true);
    await db.exec("update naitea_private.indexnow_urls set lease_until=now()-interval '1 second'");
    const expired=(await db.query("select * from public.naitea_indexnow_claim()")).rows[0];
    await db.exec("update naitea_private.indexnow_urls set lease_until=now()-interval '1 second'");
    const fresh=(await db.query("select * from public.naitea_indexnow_claim()")).rows[0];
    assert.notEqual(fresh.revision,expired.revision);
    await db.query("select public.naitea_indexnow_finish($1::jsonb)",[JSON.stringify([{...successful,revision:expired.revision,content_revision:original}])]);
    assert.equal((await db.query("select pending from naitea_private.indexnow_urls")).rows[0].pending,true);
    await db.query("select public.naitea_indexnow_finish($1::jsonb)",[JSON.stringify([{...successful,revision:fresh.revision,content_revision:original}])]);
    assert.equal((await db.query("select pending from naitea_private.indexnow_urls")).rows[0].pending,false);
    await db.exec("update naitea_private.indexnow_attempts set submitted_at=now()-interval '91 days'; select public.naitea_indexnow_retention()");
    assert.equal((await db.query("select count(*)::int as n from naitea_private.indexnow_attempts")).rows[0].n,0);
    console.log('SQL isolé : droits fondateur/MFA, écriture service, statistiques, lease, 429, déduplication et rétention vérifiés.');
  } finally { await db.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
