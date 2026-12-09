module.exports=async function(req,res){
 const {createFamilyCheckoutReturnHandler}=await import('../server/family-checkout.mjs');
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>256){res.status(413).end();return;}chunks.push(chunk);}
 const url=new URL(req.url,'https://'+req.headers.host);url.pathname='/reservation/paiement-famille';
 const request=new Request(url,{method:req.method||'GET',headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks),duplex:'half'}:{})});
 const response=await createFamilyCheckoutReturnHandler()(request,process.env);for(const [k,v]of response.headers)res.setHeader(k,v);res.status(response.status).end(await response.text());
};
module.exports.config={api:{bodyParser:false}};
