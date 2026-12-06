import {createPrivacyHandler} from './privacy-rights.mjs';
import {esc} from './public-workshop.mjs';
const paths={'cgu-pro':'cgu_pro','cgu-famille':'cgu_famille','cgv-pro':'cgv_pro',dpa:'dpa',confidentialite:'privacy','informations-legales':'mentions_legales','mentions-legales':'mentions_legales',cookies:'cookies',marketing:'marketing'};
export function createPrivacyDocumentHandler(options={}){const api=createPrivacyHandler(options);return async(request,env)=>{
 const u=new URL(request.url),kind=paths[u.pathname.split('/').pop()];const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
 if(!kind||u.search)return new Response('Document indisponible.',{status:404,headers});
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 const upstream=new URL('/api/privacy/public-document/'+kind,u.origin),r=await api(new Request(upstream,{headers:request.headers}),env);
 if(!r.ok)return new Response('Ce document n’est pas encore publié. Contact : contact@naitea.fr.',{status:r.status,headers});const d=await r.json();
 const text=d.body.split('\n').map(line=>line.startsWith('## ')?'<h2>'+esc(line.slice(3))+'</h2>':line.startsWith('# ')?'':'<p>'+esc(line)+'</p>').join('');
 const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+esc(d.title)+' | Naïtea</title><link rel="stylesheet" href="/assets/tester-onboarding.css"><link rel="stylesheet" href="/assets/privacy.css"></head><body class="privacy-page"><header class="tester-header"><a href="/">Naïtea</a><a href="/mes-donnees">Mes données personnelles</a></header><main class="privacy-main"><h1>'+esc(d.title)+'</h1><p>Version '+esc(d.version)+' · publiée le '+esc(d.publishedAt)+'</p>'+text+'</main></body></html>';
 return new Response(request.method==='HEAD'?null:html,{headers});
};}
