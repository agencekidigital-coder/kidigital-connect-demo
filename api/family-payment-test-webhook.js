module.exports=async function(req,res){
 const {createFamilyPaymentTestWebhook}=await import('../server/family-payment-test.mjs');
 const chunks=[];let n=0;for await(const chunk of req){n+=chunk.length;if(n>262144){res.status(413).end();return;}chunks.push(chunk);}
 const url=new URL('https://'+req.headers.host+req.url),route=url.searchParams.get('live_route'),live=['connect','snapshot'].includes(route)&&url.searchParams.getAll('live_route').length===1;
 if(live){url.pathname=route==='connect'?'/api/stripe-connect-events':'/api/family-payment-webhook';url.searchParams.delete('live_route');}
 const request=new Request(url,{method:req.method||'POST',headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks),duplex:'half'}:{})});
 const handler=live?(await import('../server/stripe-live-webhooks.mjs')).createStripeLiveWebhook({kind:route}):createFamilyPaymentTestWebhook();
 const response=await handler(request,process.env);for(const [k,v]of response.headers)res.setHeader(k,v);res.status(response.status).end(await response.text());
};
module.exports.config={api:{bodyParser:false}};
