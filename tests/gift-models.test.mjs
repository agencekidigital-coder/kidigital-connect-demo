import test from 'node:test';
import assert from 'node:assert/strict';
import {createGiftModelsHandler} from '../server/gift-models.mjs';
import G from '../assets/gift-publication.js';
import T from '../assets/gift-template.js';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const token='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmb3JnZW4ifQ.fixture';
const key='sb_publishable_'+'fixture-public-'.repeat(3),env={NAITEA_AUTH_ENABLED:'true',NAITEA_COHORT_ACCESS_ENABLED:'true',NAITEA_GIFT_MODELS_ENABLED:'true',SUPABASE_URL:'https://gift-fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:key};
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
const document=()=>G.snapshot({brand:{name:'La professionnelle'},auth:{token:'PRIVATE'},families:[{email:'PRIVATE'}],offers:[{id:'one',title:'Un moment à offrir',price:90}],berceau:{gifts:[{code:'PRIVATE'}],giftDesign:{template:'imported',imported:{image,width:100,height:100,fields:[]}}}});
const model=()=>({slug:A,revision:B,published:true,updatedAt:'2026-12-07T12:00:00Z',document:document()});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function fixture(results){const calls=[];return{calls,handler:createGiftModelsHandler({fetchImpl:async(url,options)=>{calls.push({url,...options});const r=results.shift();if(!r)throw Error('Unexpected request');return r;}})};}
function request({method='GET',auth='',slug,body,headers={},search=''}={}){return new Request('https://naitea.example/api/gift-models'+search,{method,headers:{...(auth?{Authorization:auth}:{}),...(slug?{'X-Naitea-Gift-Model':slug}:{}),...(method==='POST'?{'Content-Type':'application/json',Origin:'https://naitea.example'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
test('hosted gift snapshots retain imported image bytes and layout, with no family, account or issued voucher fields',()=>{
 const d=document();assert(G.valid(d));assert.equal(d.design.imported.image,image);assert.deepEqual(d.design.imported.fields,[]);assert(!JSON.stringify(d).includes('PRIVATE'));
 assert(!G.valid({...d,families:[]}));assert(!G.valid({...d,design:{...d.design,owner:A}}));assert(!G.valid({...d,design:{...d.design,imported:{...d.design.imported,image:'data:image/png;base64,PHNjcmlwdD4='}}}));
 assert(!G.image('https://tracker.test/a.png'));assert(!G.image('/assets/private.png'));assert(!G.image('data:image/svg+xml;base64,PHN2Zz4='));
});
test('gift model feature stays closed before authentication or provider access in production preparation and previews',async()=>{
 for(const changes of [{NAITEA_GIFT_MODELS_ENABLED:'false'},{NAITEA_BETA_SETUP_ONLY:'true'},{SUPABASE_URL:'https://eedbpqawsrkopoonqpbx.supabase.co',VERCEL_ENV:'preview'}, {SUPABASE_PUBLISHABLE_KEY:'sb_secret_not_public'}]){
  const f=fixture([]);assert.deepEqual(await(await f.handler(request(),{...env,...changes})).json(),{available:false});assert.equal((await f.handler(request({auth:'Bearer '+token}),{...env,...changes})).status,423);assert.equal(f.calls.length,0);
 }
});
test('only the remotely verified current user bearer reaches the owner-scoped publication RPC',async()=>{
 const f=fixture([json({id:A}),json({owner:A,model:model()})]),body={action:'publish',document:document(),revision:null};
 const response=await f.handler(request({method:'POST',auth:'Bearer '+token,body}),env);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.deepEqual(await response.json(),{model:model()});
 assert.equal(f.calls[0].url,env.SUPABASE_URL+'/auth/v1/user');assert.equal(f.calls[1].url,env.SUPABASE_URL+'/rest/v1/rpc/naitea_gift_model_command');assert.equal(f.calls[1].headers.Authorization,'Bearer '+token);assert.deepEqual(JSON.parse(f.calls[1].body),{p_action:'publish',p_document:body.document,p_revision:null});
});
test('public model resolution has a fixed RPC and projects no owner or credentials',async()=>{
 const f=fixture([json(document())]),response=await f.handler(request({slug:A}),env);assert.equal(response.status,200);const out=await response.json();assert.deepEqual(out,{document:document()});assert(!/PRIVATE|sb_publishable|11111111/.test(JSON.stringify(out)));assert.equal(f.calls.length,1);assert(!f.calls[0].headers.Authorization);assert.deepEqual(JSON.parse(f.calls[0].body),{p_slug:A});
});
test('unknown fields, forged ownership, unsafe images, cross-origin submissions and query tokens never reach providers',async()=>{
 const body={action:'publish',document:document(),revision:null};
 for(const req of [request({method:'POST',auth:'Bearer '+token,body:{...body,owner:A}}),request({method:'POST',auth:'Bearer '+token,body:{...body,document:{...document(),family:{email:'private'}}}}),request({method:'POST',auth:'Bearer '+token,body,headers:{Origin:'https://foreign.test'}}),request({method:'POST',auth:'Bearer '+token,body,headers:{'Content-Type':'text/plain'}}),request({slug:'bad'}),request({slug:A,auth:'Bearer '+token}),request({auth:'Bearer '+token,search:'?owner='+B}),request({method:'POST',body}),request({auth:'Bearer '+token,headers:{'Sec-Fetch-Site':'cross-site'}})]){
  const f=fixture([]);assert((await f.handler(req,env)).status>=400);assert.equal(f.calls.length,0);
 }
});
test('revoked identities, foreign owner responses and provider errors cannot expose a model or claim publication',async()=>{
 for(const results of [[json({error:'provider-private'},401)],[json({id:A,is_anonymous:true})],[json({id:A}),json({owner:B,model:model()})],[json({id:A}),json({message:'GIFT_CHANGED'},400)],[json({id:A}),json({message:'provider-private'},500)],[json({id:A}),json({owner:A,model:{...model(),document:{...document(),private:'provider-private'}}})]]){
  const f=fixture(results),response=await f.handler(request({auth:'Bearer '+token}),env);assert(response.status>=400);const value=await response.text();assert(!/provider-private|sb_publishable|PRIVATE|22222222/.test(value));
 }
});
test('streamed request and provider limits count delivered bytes even with false Content-Length',async()=>{
 const large=' '.repeat(G.MAX_BYTES+4096),stream=()=>new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(large));c.close();}});
 let f=fixture([]),req=new Request('https://naitea.example/api/gift-models',{method:'POST',duplex:'half',headers:{Authorization:'Bearer '+token,Origin:'https://naitea.example','Content-Type':'application/json','Content-Length':'2'},body:stream()});assert.equal((await f.handler(req,env)).status,400);assert.equal(f.calls.length,0);
 f=fixture([new Response(stream(),{headers:{'Content-Length':'2'}})]);assert.equal((await f.handler(request({slug:A}),env)).status,503);
});
