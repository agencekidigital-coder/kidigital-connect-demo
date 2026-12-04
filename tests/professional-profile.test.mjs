import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfessionalProfileHandler,validProfessionalPatch} from '../server/professional-profile.mjs';
import workspace from '../assets/profile-workspace.js';
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',R='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const env={NAITEA_AUTH_ENABLED:'true',NAITEA_FAMILY_PROFILE_ENABLED:'true',NAITEA_WORKSHOPS_ENABLED:'true',SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_abcdefghijklmnopqrstuvwxyz'};
const origin='https://beta.example',patch={business_name:'Camille',public_details_enabled:true,public_email:'pro@example.test',public_phone:'+33612345678',public_website:null,public_google_url:null,google_reviews_visible:false,google_rating:null,google_review_count:null,profile_details:{job:'Doula',city:'Lille',approach:'Un accompagnement adapté.'}};
const req=(method='GET',body,headers={})=>new Request(origin+'/api/professional-profile',{method,headers:{Authorization:'Bearer a.a.a',Origin:origin,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
function fixture({owner=A,rows=[{id:A,...patch,profile_revision:R}]}={}){const calls=[];return {calls,handler:createProfessionalProfileHandler({fetchImpl:async(u,o)=>{calls.push({u:new URL(u),o});return Response.json(calls.length===1?{id:owner}:rows);}})};}
test('autosave verifies the current owner, uses RLS and requires the expected revision',async()=>{
 const f=fixture(),r=await f.handler(req('PATCH',{revision:R,profile:patch}),env);assert.equal(r.status,200);assert.equal((await r.json()).ownerId,A);
 const call=f.calls[1];assert.equal(call.u.searchParams.get('id'),'eq.'+A);assert.equal(call.u.searchParams.get('profile_revision'),'eq.'+R);assert.equal(call.o.headers.Authorization,'Bearer a.a.a');assert.equal(call.o.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.deepEqual(JSON.parse(call.o.body),patch);assert.equal(call.o.redirect,'manual');
 const conflict=fixture({rows:[]});assert.equal((await conflict.handler(req('PATCH',{revision:R,profile:patch}),env)).status,409);
 const foreign=fixture({rows:[{id:B,...patch,profile_revision:R}]});assert.equal((await foreign.handler(req(),env)).status,503);
});
test('profile writes reject forged ownership, unsafe URLs and invalid public fields before any provider call',async()=>{
 for(const profile of [{...patch,id:B},{...patch,public_website:'https://user:password@example.test'},{...patch,public_email:'<bad@example.test>'},{...patch,google_reviews_visible:true},{...patch,profile_details:{...patch.profile_details,unknown:'forged'}}]){const f=fixture();assert.equal((await f.handler(req('PATCH',{revision:R,profile}),env)).status,400);assert.equal(f.calls.length,0);}
 const f=fixture();assert.equal((await f.handler(req('PATCH',{revision:R,profile:patch},{Origin:'https://foreign.example'}),env)).status,403);assert.equal(f.calls.length,0);assert.equal((await f.handler(req('GET',null,{Authorization:''}),env)).status,401);
 assert.throws(()=>validProfessionalPatch({...patch,google_rating:'3',google_review_count:10}));
});
test('three-way profile merge preserves independent edits and identifies same-field conflicts',()=>{
 const base=structuredClone(patch),local={...base,profile_details:{...base.profile_details,approach:'Mon nouveau texte'}},remote={...base,business_name:'Nouveau cabinet'};
 const merged=workspace.merge(base,local,remote);assert.deepEqual(merged.conflicts,[]);assert.equal(merged.profile.business_name,'Nouveau cabinet');assert.equal(merged.profile.profile_details.approach,'Mon nouveau texte');
 const conflict=workspace.merge(base,local,{...remote,profile_details:{...remote.profile_details,approach:'Texte dans un autre onglet'}});assert.deepEqual(conflict.conflicts,[{key:'detail_approach',local:'Mon nouveau texte',remote:'Texte dans un autre onglet'}]);
 assert.deepEqual(workspace.merge(base,local,local).conflicts,[]);
});
