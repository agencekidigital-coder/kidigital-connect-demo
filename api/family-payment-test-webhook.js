module.exports=async function(req,res){
 const {createFamilyPaymentTestWebhook}=await import('../server/family-payment-test.mjs');
 const chunks=[];let n=0;for await(const chunk of req){n+=chunk.length;if(n>262144){res.status(413).end();return;}chunks.push(chunk);}
 const request=new Request('https://'+req.headers.host+req.url,{method:req.method||'POST',headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks),duplex:'half'}:{})});
 const response=await createFamilyPaymentTestWebhook()(request,process.env);for(const [k,v]of response.headers)res.setHeader(k,v);res.status(response.status).end(await response.text());
};
module.exports.config={api:{bodyParser:false}};
