import { searchRelated } from './search-index.mjs';
import metadata from './public-metadata.cjs';
import structuredData from './structured-data.cjs';
import publicConfig from './public-config.cjs';
import description from '../assets/offer-description.js';
import {familyContext} from './family-booking-tools.mjs';
import {bookingConfig} from './booking-config.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const safeURL=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const styles=['public-workshop-base.css','naitea.css','workspace.css','refinements.css','interface.css','workspace-v10.css','workspace-v11.css','editor-refinements.css','professional-profile.css','berceau.css','berceau-features.css','social-statistics.css','site-import.css','public-workshop.css','offer-description.css'];
const page=(title,body,embed=false,seo)=>'< !doctype html>'.replace(' ','')+'<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">'+(seo ? metadata.render(seo) : '<title>'+esc(title)+' | Naïtéa</title>')+styles.map(s=>'<link rel="stylesheet" href="/assets/'+s+'">').join('')+'</head><body class="v8-shared naitea-public-workshop'+(embed?' naitea-public-embedded':'')+'"><header class="naitea-public-header"><a href="/decouvrir" aria-label="Découvrir Naïtéa"><img src="/assets/berceau/transparent/naitea-logo.png" alt="Naïtéa"></a></header><main class="main naitea-public-main">'+body+'</main><footer class="naitea-public-footer"><a href="/decouvrir">Naïtéa · Grandir, bien entourés.</a></footer></body></html>';
const html=(status,title,body,embed=false,seo)=>new Response(page(title,body,embed,seo),{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
const absent=(photo=false,status=404)=>photo?new Response(null,{status,headers}):html(status,'Atelier indisponible','<div class="card empty"><h1>Atelier indisponible</h1><p>Ce lien ne correspond pas à un atelier actuellement publié.</p><a href="/decouvrir" class="btn">Découvrir Naïtéa</a></div>');
async function bytes(response,max){
 if(!response.body)throw Error('Missing body');const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max)throw Error('Too large');chunks.push(value);}}
 catch(error){reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const out=new Uint8Array(total);let i=0;for(const chunk of chunks){out.set(chunk,i);i+=chunk.byteLength;}return out;
}
function valid(w,id){
 return w&&(UUID.test(id)?w.id===id:w.slug===id)&&UUID.test(w.id)&&typeof w.title==='string'&&w.title.length<=160&&Number.isFinite(Date.parse(w.starts_at))&&Number.isInteger(w.capacity)&&w.capacity>0&&Number.isInteger(w.price_cents)&&w.price_cents>=0&&['venue','video'].includes(w.modality);
}
export function pricingLabel(w){return w.pricing_unit==='duo'?' / duo parent-enfant':' / personne';}
function format(w){
 const timeZone=w.timezone_name||'Europe/Paris';
 let date;
 try{date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeStyle:'short',timeZone}).format(new Date(w.starts_at));}
 catch{date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(w.starts_at));}
 const location=w.modality==='video'?'À distance · '+(w.video_platform||'Visioconférence'):[w.venue_name,w.venue_street,[w.venue_postal_code,w.venue_city].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
 const age=w.child_age_unit&&w.child_age_min!=null&&w.child_age_max!=null?'De '+w.child_age_min+' à '+w.child_age_max+' '+(w.child_age_unit==='years'?'ans':'mois'):'';
 const price=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(w.price_cents/100);
 return {date,location,age,price};
}
export function renderManualGoogleReviews(data){
 const url=safeURL(data.public_google_url);
 if(!url)return '';
 const icon='<img class="naitea-google-icon" src="/assets/google-g.svg" alt="" width="18" height="18">';
 const link='<a class="naitea-google-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Consulter les avis Google</a>';
 const score=Number(data.google_rating),count=data.google_review_count;
 if(data.google_rating==null||!Number.isFinite(score)||score<1||score>5||!Number.isInteger(count)||count<1)return '<span class="naitea-google-link-only">'+icon+link+'</span>';
 const value=score.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1}),total=count.toLocaleString('fr-FR');
 const date=Date.parse(data.google_reviews_updated_at||'');
 const stamp=Number.isFinite(date)?' Mise à jour le '+new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris'}).format(date)+'.':'';
 const full=Math.floor(score),partial=Math.round((score-full)*100);
 const stars=Array.from({length:5},(_,i)=>'<span class="naitea-review-star '+(i<full?'full':i===full&&partial>=50?'half':'empty')+'">★</span>').join('');
 return '<div class="naitea-manual-reviews"><div class="naitea-review-score">'+icon+'<span class="naitea-review-stars" aria-hidden="true">'+stars+'</span> <strong>'+esc(value)+'/5</strong> · '+esc(total)+' avis Google</div>'+link+'<small class="naitea-review-note">Note déclarée par la professionnelle, non vérifiée par Naïtéa.'+esc(stamp)+'</small></div>';
}
export {esc,headers,html,bytes,format,safeURL,SLUG};
export function createPublicWorkshopHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env,id,photo=false,portrait=false,setSchema)=>{
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
  if(env.NAITEA_PUBLICATION_ENABLED!=='true'||env.NAITEA_WORKSHOPS_ENABLED!=='true'||env.NAITEA_AUTH_ENABLED!=='true'||!(UUID.test(id)||id.length<=180&&SLUG.test(id)))return absent(photo||portrait);
  const config=publicConfig.readPublicConfig(env);if(!config)return absent(photo||portrait,503);
  id=id.toLowerCase();
  const providerHeaders={apikey:config.publishableKey,...(config.publishableKey.startsWith('eyJ')?{Authorization:'Bearer '+config.publishableKey}:{})};
  const fetchProvider=(path,opts={})=>fetchImpl(config.url+path,{redirect:'manual',signal:AbortSignal.timeout(10000),...opts});
  try{
   const uuid=UUID.test(id), response=await fetchProvider('/rest/v1/rpc/'+(uuid?'naitea_public_workshop':'naitea_public_workshop_slug'),{method:'POST',headers:{...providerHeaders,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(uuid?{p_id:id}:{p_slug:id})});
   if(!response.ok){response.body?.cancel().catch(()=>{});return absent(photo||portrait,503);}
   const w=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,65536)));
   if(!valid(w,id))return absent(photo||portrait);
   const cover=typeof w.cover_path==='string'&&w.cover_path.split('/').length===2&&UUID.test(w.cover_path.split('/')[0])&&w.cover_path.split('/')[1]===w.id+'.jpg';
   const portraitAvailable=typeof w.portrait_path==='string'&&w.portrait_path.split('/').length===2&&UUID.test(w.portrait_path.split('/')[0])&&w.portrait_path.split('/')[1]==='profile.jpg';
   if(photo||portrait){
    if(portrait?!portraitAvailable:!cover)return absent(true);
    const r=await fetchProvider('/storage/v1/object/authenticated/'+(portrait?'naitea-professional-portraits/'+w.portrait_path:'naitea-workshop-covers/'+w.cover_path),{headers:providerHeaders});
    if(!r.ok){r.body?.cancel().catch(()=>{});return absent(true);}
    if(r.headers.get('content-type')?.split(';')[0]!=='image/jpeg'){r.body?.cancel().catch(()=>{});return absent(true);}
    const b=await bytes(r,2097152);
    if(b.length<4||b[0]!==255||b[1]!==216||b[2]!==255)return absent(true);
    return new Response(request.method==='HEAD'?null:b,{headers:{...headers,'Content-Type':'image/jpeg'}});
   }
   const {date,location,age,price}=format(w);
   const slug=typeof w.slug==='string'&&w.slug.length<=180&&SLUG.test(w.slug)?w.slug:w.id;
   const canonical='/atelier/'+slug, embed=new URL(request.url).searchParams.get('embed')==='1';
   if(uuid&&slug!==id)return new Response(null,{status:302,headers:{...headers,Location:canonical+(embed?'?embed=1':'')}});
   const photoPath=canonical+'/photo';
   const seo = metadata.offer(new URL(canonical, request.url).href, w, {
    city: w.modality === 'venue' ? w.venue_city : undefined, modality: w.modality,
    kind: 'Atelier', image: cover ? photoPath : undefined,
    imageAlt: cover ? 'Photo de couverture de ' + w.title : undefined, plain: description.plain,
   });
   const audiences=Array.isArray(w.target_audiences)?w.target_audiences:[], ageText=age?age.charAt(0).toLowerCase()+age.slice(1):'';
   const publicAudiences=audiences.map(a=>esc(a)+(ageText&&a==='Bébés'?' <em>'+esc(ageText)+'</em>':'')).join(', ')+(ageText&&!audiences.includes('Bébés')?' · <em>'+esc(ageText)+'</em>':'');
   const website=safeURL(w.public_website),google=safeURL(w.public_google_url);
   const email=typeof w.public_email==='string'&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(w.public_email)?w.public_email:'';
   const phone=typeof w.public_phone==='string'&&/^[+0-9 ().-]+$/.test(w.public_phone)?w.public_phone:'';
   const link=(url,label)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
   const related = request.method === 'GET' && !embed ? await searchRelated(new URL(request.url), env) : [];
   const profile = related.find(row => row.kind === 'professionnels')?.path;
   const provider = profile ? '<a href="'+esc(profile)+'">'+esc(w.business_name)+'</a>' : esc(w.business_name);
   const pro=w.business_name?'<section class="naitea-public-pro">'+(portraitAvailable?'<img src="'+canonical+'/portrait" alt="Photo professionnelle">':'')+'<div><p class="naitea-public-provider">Proposé par <strong>'+provider+'</strong></p><div class="naitea-public-contacts">'+(email?link('mailto:'+email,email):'')+(phone?link('tel:'+phone.replace(/[^+0-9]/g,''),phone):'')+(website?link(website,'Site internet'):'')+'</div>'+renderManualGoogleReviews(w)+'</div></section>':'';
   let seats;
   let booking='<button type="button" class="btn" disabled>Réservation bientôt disponible</button><p class="fine">Les réservations en ligne ne sont pas encore ouvertes sur Naïtéa.</p>';
   const bookingReady=bookingConfig(env);
   const familyReady=bookingReady?.mode==='family'?await familyContext(bookingReady,fetchImpl,'workshop',slug):null;
   const paymentReady=familyReady?.offer_id===w.id&&['online','choice','deposit'].includes(w.payment_mode)?await(await import('./family-checkout.mjs')).familyCheckoutContext(env,fetchImpl,'workshop',slug):null;
   if(bookingReady&&new URL(request.url).origin===bookingReady.origin&&(bookingReady.mode!=='family'||familyReady?.offer_id===w.id&&(['onsite','free'].includes(w.payment_mode)||paymentReady?.offer===w.id))){
    const a=await fetchProvider('/rest/v1/rpc/naitea_available_workshop_seats',{method:'POST',headers:{...providerHeaders,'Content-Type':'application/json'},body:JSON.stringify({p_id:w.id})});
    if(a.ok){const count=JSON.parse(new TextDecoder().decode(await bytes(a,1024)));if(bookingReady.mode==='family')seats=count;booking=Date.parse(w.starts_at)<=Date.now()?'<button class="btn" disabled>Atelier terminé</button>':Number.isInteger(count)&&count>0?'<p class="naitea-public-price">'+count+' place(s) disponible(s)</p><a class="btn" href="'+canonical+'/reserver"'+(embed?' target="_blank" rel="noopener"':'')+'>Réserver une place</a>':Number.isInteger(count)&&count===0&&bookingReady.mode==='family'?'<p>Atelier complet. Contactez la professionnelle pour connaître les prochaines dates.</p>':Number.isInteger(count)&&count===0?'<p class="naitea-public-price">Atelier complet</p><a class="btn" href="'+canonical+'/reserver"'+(embed?' target="_blank" rel="noopener"':'')+'>Rejoindre la liste d’attente</a>':'<button class="btn" disabled>Réservation indisponible</button>';}
   }
   const body='<div class="v8-public-event">'+(cover?'<img class="naitea-public-cover" src="'+photoPath+'" alt="Photo de couverture de '+esc(w.title)+'">':'')+'<div class="card"><span class="tag">'+esc(w.category)+'</span><h1>'+esc(w.title)+'</h1>'+pro+'<p class="naitea-public-date">'+esc(date)+(w.duration_label?' · '+esc(w.duration_label):'')+'</p><div class="naitea-public-description naitea-formatted-description">'+description.render(w.description)+'</div><p>'+esc(location)+'</p>'+(publicAudiences?'<p><strong>Pour qui ?</strong> '+publicAudiences+'</p>':'')+'<p class="naitea-public-price"><strong>'+esc(price)+pricingLabel(w)+'</strong> · ' +esc(w.capacity)+' places au total</p>'+(bookingReady?.mode==='family'&&['online','choice','deposit'].includes(w.payment_mode)&&!paymentReady?'<p>Réservation avec paiement en ligne bientôt disponible. Contactez la professionnelle.</p>':w.payment_mode==='online'?'<p>Paiement intégral en ligne sécurisé'+(paymentReady?.live?'':' · Mode test')+'</p>':w.payment_mode==='choice'?'<p>Paiement en ligne ou sur place, à votre choix'+(paymentReady?.live?'':' · Mode test')+'</p>':w.payment_mode==='deposit'?'<p>Acompte de '+esc(new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(w.deposit_cents/100))+pricingLabel(w)+' · Solde sur place'+(paymentReady?.live?'':' · Mode test')+'</p>':'')+booking+'</div></div>';
   if (request.method === 'GET' && !embed) setSchema?.(() => structuredData.workshopNodes(new URL(canonical, request.url).href, w, {
    seats, image: cover ? new URL(photoPath, request.url).href : undefined,
    organizerSlug: familyReady?.policy?.profile_path?.split('/').at(-1), plain: description.plain,
   }));
   return html(200,w.title,body,embed,seo);
  }catch{return absent(photo||portrait,503);}
 };
}
