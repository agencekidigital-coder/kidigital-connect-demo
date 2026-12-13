module.exports=async function(req,res){
 const {createFamilyCheckoutOwnerHandler}=await import('../server/family-checkout.mjs');
 const url=new URL('https://'+req.headers.host+req.url),live=url.searchParams.get('live_route')==='connect'&&url.searchParams.getAll('live_route').length===1;
 if(live){url.pathname='/api/live-payment-connect';url.searchParams.delete('live_route');}
 const request=new Request(url,{method:req.method||'GET',headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:JSON.stringify(req.body),duplex:'half'}:{})});
 const handler=live?(await import('../server/live-payment-connect.mjs')).createLivePaymentConnectHandler():createFamilyCheckoutOwnerHandler();
 const response=await handler(request,process.env);for(const [k,v]of response.headers)res.setHeader(k,v);res.status(response.status).end(Buffer.from(await response.arrayBuffer()));
};
module.exports.config={api:{bodyParser:{sizeLimit:'32kb'}}};
