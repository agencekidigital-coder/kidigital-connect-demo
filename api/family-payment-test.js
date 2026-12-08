// Preview adapter: configuration and production-data isolation remain enforced by the handler.
module.exports=async function(req,res){
 const {createFamilyPaymentTestHandler}=await import('../server/family-payment-test.mjs');
 const method=req.method||'GET',request=new Request('https://'+req.headers.host+req.url,{method,headers:req.headers,...(!['GET','HEAD'].includes(method)?{body:JSON.stringify(req.body),duplex:'half'}:{})});
 const response=await createFamilyPaymentTestHandler()(request,process.env);for(const [k,v]of response.headers)res.setHeader(k,v);res.status(response.status).end(await response.text());
};
module.exports.config={api:{bodyParser:{sizeLimit:'4kb'}}};
