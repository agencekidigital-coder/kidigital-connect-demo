module.exports=async function(req,res){
 const {createFamilyCheckoutOwnerHandler}=await import('../server/family-checkout.mjs');
 const request=new Request('https://'+req.headers.host+req.url,{method:req.method||'GET',headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:JSON.stringify(req.body),duplex:'half'}:{})});
 const response=await createFamilyCheckoutOwnerHandler()(request,process.env);for(const [k,v]of response.headers)res.setHeader(k,v);res.status(response.status).end(await response.text());
};
module.exports.config={api:{bodyParser:{sizeLimit:'4kb'}}};
