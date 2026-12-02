// Canonicalise only the two explicitly owned hosts. Never trust a next/Host header.
export function domainRedirect(request){
 const url=new URL(request.url);
 if(!['naitea.fr','www.naitea.fr'].includes(url.hostname))return null;
 if(url.hostname==='naitea.fr'&&url.protocol==='https:')return null;
 const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
 // Do not replay submitted credentials or forms across origins.
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:421,headers});
 const target=new URL('https://naitea.fr');target.pathname=url.pathname;target.search=url.search;
 return new Response(null,{status:308,headers:{...headers,Location:target.href}});
}
