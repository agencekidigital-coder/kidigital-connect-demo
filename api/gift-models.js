// Vercel adapter. Production Supabase is intentionally unavailable to preview deployments.
module.exports=async function(req,res){
 const origin='https://'+req.headers.host,method=req.method||'GET';
 const url=new URL(req.url,origin),route=req.query?.gift_route??url.searchParams.get('gift_route');
 const paths={payment:'/api/gift-payments',owner:'/api/gift-booking-payments'};
 if(route!==null&&route!==undefined&&(!Object.hasOwn(paths,route)||typeof route!=='string'))return res.status(400).json({error:'Requête invalide.'});
 // Fixed rewrite selector only; handlers still enforce their own methods,
 // exact origin, payload limits, identity and feature gates.
 if(route){url.pathname=paths[route];url.searchParams.delete('gift_route');}
 const handler=route==='payment'?(await import('../server/gift-checkout.mjs')).createGiftCheckoutHandler():route==='owner'?(await import('../server/gift-checkout.mjs')).createGiftCheckoutOwnerHandler():(await import('../server/gift-models.mjs')).createGiftModelsHandler();
 const request=new Request(url,{method,headers:req.headers,...(!['GET','HEAD'].includes(method)?{body:JSON.stringify(req.body),duplex:'half'}:{})});
 const response=await handler(request,process.env);
 for(const [key,value]of response.headers)res.setHeader(key,value);
 res.status(response.status).end(await response.text());
};

module.exports.config={api:{bodyParser:{sizeLimit:'4mb'}}};
