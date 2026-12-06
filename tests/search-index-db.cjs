// Run with the isolated PostgreSQL fixture used by the other database checks.
const { setup } = require('./helpers/access-database.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');

(async () => {
  const db = await setup();
  const q = (sql, args) => db.query(sql, args);
  const a = randomUUID(), b = randomUUID(), workshop = randomUUID(), excluded = randomUUID();
  const service = randomUUID(), booking = randomUUID();
  const paths = async (path = null) =>
    (await q('select public.naitea_search_urls($1,null,1,true,true) result', [path])).rows[0].result.rows;
  try {
    for (const migration of fs.readdirSync('supabase/migrations').sort()) {
      await db.exec(fs.readFileSync('supabase/migrations/' + migration, 'utf8'));
    }
    for (const [id, slug] of [[a, 'cabinet-public'], [b, 'cabinet-test']]) {
      await q('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())', [id, slug + '@example.test']);
      await q(`insert into public.naitea_profiles(id,business_name,workshop_catalog_slug,public_details_enabled,profile_details)
        values ($1,'Activité Exemple',$2,true,'{"cancellation":"48 heures"}')`, [id, slug]);
      await q("insert into naitea_access_private.members(professional_id,status) values($1,'active')", [id]);
    }
    for (const [id, owner, slug] of [[workshop, a, 'massage-bebe'], [excluded, b, 'atelier-test']]) {
      await q(`insert into public.naitea_workshops(id,professional_id,title,description,starts_at,capacity,price_cents,status,public_slug,
        category,timezone_name,target_audiences,modality,venue_name,venue_street,venue_postal_code,venue_city)
        values($1,$2,'Massage bébé','Atelier non médical',now()+interval '10 days',6,2500,'published',$3,
        'Massage bébé','Europe/Paris',array['Jeunes parents'],'venue','Maison de test','1 rue Exemple','59000','Lille')`, [id, owner, slug]);
    }
    await q(`insert into public.naitea_services(id,professional_id,title,duration_minutes,price_cents,status,modality,modalities,booking_link)
      values($1,$2,'Soutien parental',60,4500,'active','home',array['home'],$3)`, [service, a, booking]);
    assert.deepEqual(await paths(), []);
    await q('insert into naitea_private.search_index_professionals values ($1)', [a]);
    const { rows: [event] } = await q('select public_slug from public.naitea_workshops where id=$1', [workshop]);
    const profilePath = '/professionnelle/cabinet-public', workshopPath = '/atelier/' + event.public_slug;
    const original = (await paths(workshopPath))[0];
    assert(original.lastmod);
    assert.deepEqual((await paths()).map(x => x.path), [workshopPath, profilePath]);

    await q(`insert into naitea_family_private.settings(professional_id,enabled,public_name,public_email,contract_version,accepted_at)
      values ($1,true,'Cabinet','public@example.test','family-beta-2026-12-03',now())`, [a]);
    assert((await paths()).some(x => x.path.startsWith('/accompagnement')));
    await q("update public.naitea_services set status='archived' where id=$1", [service]);
    assert(!(await paths()).some(x => x.path.startsWith('/accompagnement')));

    await q("update public.naitea_workshops set reminder_instructions='Interne' where id=$1", [workshop]);
    assert.equal((await paths(workshopPath))[0].lastmod, original.lastmod);
    await q("update public.naitea_workshops set description='Nouvelle description' where id=$1", [workshop]);
    assert(Date.parse((await paths(workshopPath))[0].lastmod) > Date.parse(original.lastmod));
    await q("update public.naitea_workshops set starts_at=now()-interval '1 day' where id=$1", [workshop]);
    assert.deepEqual(await paths(workshopPath), []);
    await q("update public.naitea_workshops set starts_at=now()+interval '1 day', archived_at=now() where id=$1", [workshop]);
    assert.deepEqual(await paths(workshopPath), []);
    await q("update public.naitea_workshops set archived_at=null where id=$1", [workshop]);
    assert.equal((await paths(workshopPath)).length, 1);
    await q('delete from public.naitea_workshops where id=$1', [workshop]);
    assert.deepEqual(await paths(workshopPath), []);
    await q('update public.naitea_profiles set public_details_enabled=false where id=$1', [a]);
    assert.deepEqual(await paths(), []);

    for (const role of ['anon', 'authenticated']) {
      await db.exec('reset role; set role ' + role);
      await assert.rejects(() => paths(), /permission denied/);
    }
    await db.exec('reset role; set role service_role');
    assert.deepEqual(await paths(), []);
    await assert.rejects(() => q('select * from naitea_private.search_index_professionals'), /permission denied/);
    console.log('Sitemap PostgreSQL: publication, test-account exclusion, timestamps, expiry, archive, deletion and role grants verified.');
  } finally {
    await db.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
