// Vercel adapter. Production Supabase is intentionally unavailable to preview deployments.
module.exports=async function(req,res){
 const {createGiftModelsHandler}=await import('../server/gift-models.mjs');
 const origin='https://'+req.headers.host,method=req.method||'GET';
 const request=new Request(origin+req.url,{method,headers:req.headers,...(!['GET','HEAD'].includes(method)?{body:JSON.stringify(req.body),duplex:'half'}:{})});
 const response=await createGiftModelsHandler()(request,process.env);
 for(const [key,value]of response.headers)res.setHeader(key,value);
 res.status(response.status).end(await response.text());
};

module.exports.config={api:{bodyParser:{sizeLimit:'4mb'}}};
