const test=require('node:test'),assert=require('node:assert/strict'),adapter=require('../api/gift-models.js');
test('one preview gift function keeps payment routes gated and rejects arbitrary rewrite selectors',async()=>{
 const old=process.env.NAITEA_FAMILY_STRIPE_TEST_ENABLED;process.env.NAITEA_FAMILY_STRIPE_TEST_ENABLED='false';
 async function request(url,query={}){let status=200,body,headers={};const res={setHeader(k,v){headers[k]=v;},status(v){status=v;return this;},end(v){body=JSON.parse(v);},json(v){body=v;return this;}};await adapter({method:'GET',url,query,headers:{host:'gift-preview.example.test'}},res);return{status,body,headers};}
 try{
  for(const [url,query]of [['/api/gift-models?gift_route=payment',{}],['/api/gift-payments',{gift_route:'payment'}],['/api/gift-models?gift_route=owner',{}],['/api/gift-booking-payments',{gift_route:'owner'}]]){const r=await request(url,query);assert.equal(r.status,423);assert.equal(r.body.code,'DISABLED');assert.match(r.headers['cache-control'],/no-store/);}
  assert.equal((await request('/api/gift-models?gift_route=unknown')).status,400);assert.equal((await request('/api/gift-models',{gift_route:['owner','payment']})).status,400);
 }finally{if(old===undefined)delete process.env.NAITEA_FAMILY_STRIPE_TEST_ENABLED;else process.env.NAITEA_FAMILY_STRIPE_TEST_ENABLED=old;}
});
