import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acquisitionQuery, acquisitionSource, acquisitionLanding, acquisitionNoticeVersion, acquisitionSubject } from '../server/acquisition.mjs';
import { launchWaitlist } from '../server/launch-waitlist.mjs';

test('approved origins and bounded filters reject unknown paths, labels and duplicated inputs', () => {
  for (const source of ['instagram', 'accueil', '/logiciel-doula', '/blog/comment-devenir-doula']) assert.equal(acquisitionSource(source),source);
  assert.equal(acquisitionSource('/blog/personne@example.org'),'inconnue');
  assert.equal(acquisitionSource('/ressources/brouillon'),'inconnue');
  const template = '<!-- waitlist-acquisition -->';
  const url = new URL('https://naitea.fr/?origine=linkedin');
  assert.equal(acquisitionLanding(template,url,{}),template);
  assert.match(acquisitionLanding(template,url,{NAITEA_ACQUISITION_ENABLED:'true', NAITEA_ACQUISITION_PROOF_KEY:'c'.repeat(64)}),/name="origine" value="linkedin"/);
  const admin=new URL('https://naitea.fr/api/privacy/admin/acquisition?debut=2026-11-01&fin=2026-12-01&periode=semaine&source=instagram');
  assert.deepEqual(acquisitionQuery(admin),{p_start:'2026-11-01',p_end:'2026-12-01',p_period:'semaine',p_source:'instagram'});
  admin.searchParams.append('source','facebook');
  assert.equal(acquisitionQuery(admin),null);
  admin.searchParams.set('source','instagram');
  admin.searchParams.set('debut','2026-02-31');
  assert.equal(acquisitionQuery(admin),null);
});

test('only a new Brevo creation contributes to aggregates and the contact payload is unchanged', async context => {
  const calls=[];
  let status=201;
  context.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push([url,JSON.parse(options.body)]);
    return new Response(null,{status:url.includes('api.brevo.com')?status:204});
  });
  const env = {
    NAITEA_ACQUISITION_ENABLED:'true', NAITEA_ACQUISITION_PROOF_KEY:'c'.repeat(64), NAITEA_WAITLIST_BREVO_KEY:'test-placeholder', NAITEA_WAITLIST_BREVO_LIST_ID:'1',
    NAITEA_BOOKING_SUPABASE_SECRET:'sb_secret_'+'s'.repeat(30),
    SUPABASE_URL:'https://exampleproject.supabase.co', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'p'.repeat(30),
    LAUNCH_WAITLIST_RATE_LIMITER:{limit:async()=>({success:true})},
  };
  const submit=(measure=true)=>{
    const work=[];
    const request=new Request('https://naitea.fr/api/launch-waitlist',{method:'POST',
      headers:{Origin:'https://naitea.fr','CF-Connecting-IP':'192.0.2.1','Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({email:'test@example.org',offre:'pro',origine:'/logiciel-doula',...(measure?{mesure_acquisition:'oui',notice_acquisition:acquisitionNoticeVersion}:{})})});
    return launchWaitlist(request,env,{waitUntil:promise=>work.push(promise)}).then(async response=>{
      await Promise.all(work);return response.status;
    });
  };
  assert.equal(await submit(),200);
  assert.deepEqual(calls[0][1],{email:'test@example.org',listIds:[1],updateEnabled:true,attributes:{NAITEA_OFFRE:'pro'}});
  assert.deepEqual(calls[1][1],{p_source:'/logiciel-doula',p_offer:'pro',p_subject:await acquisitionSubject('test@example.org','c'.repeat(64)),p_notice:acquisitionNoticeVersion});
  assert.equal(await submit(false),200);
  assert.equal(calls.length,3);
  status=204;
  assert.equal(await submit(),200);
  assert.equal(calls.length,4);
  assert(calls[3][0].includes('api.brevo.com'));
  status=429;
  assert.equal(await submit(),503);
  assert.equal(calls.length,5);
});
