import { searchRelated } from './search-index.mjs';
import metadata from './public-metadata.cjs';
import structuredData from './structured-data.cjs';
import description from '../assets/offer-description.js';
import publicConfig from './public-config.cjs';
import page from '../assets/professional-page.js';
import {bookingConfig} from './booking-config.mjs';
import {liveForKind} from './live-checkout.mjs';
import {familyRPC,validFamilyPolicy} from './family-booking-tools.mjs';
import {giftModelsConfigured} from './gift-models.mjs';
import {bytes} from './public-workshop.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROFILE='business_name,public_details_enabled,public_email,public_phone,public_website,public_google_url,google_reviews_visible,google_rating,google_review_count,google_reviews_updated_at,workshop_catalog_slug,profile_details,profile_revision,public_profile_path';
const SERVICE='id,title,description,duration_minutes,price_cents,status,modalities,modality,audience,location,booking_city';
const WORKSHOP='id,title,description,starts_at,price_cents,pricing_unit,status,category,duration_label,timezone_name,modality,venue_name,venue_street,venue_postal_code,venue_city,video_platform,target_audiences';
const buckets={portrait:'naitea-professional-portraits',services:'naitea-service-covers',workshops:'naitea-workshop-covers'};
export const familyProfileEnabled=env=>env.NAITEA_FAMILY_PROFILE_ENABLED==='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_WORKSHOPS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
export const publicFamilyProfileConfigured=env=>familyProfileEnabled(env)&&typeof env.NAITEA_BOOKING_SUPABASE_SECRET==='string'&&/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(env.NAITEA_BOOKING_SUPABASE_SECRET);
export function createProfessionalFamilyHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={}, setSchema)=>{
 const url=new URL(request.url),own=url.pathname==='/api/family-preview';
 const appointments=url.pathname.startsWith('/rendez-vous/');
 const headers={'Cache-Control':own?'private, no-store':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',...(own?{Vary:'Authorization'}:{})};
 const json=(status,value)=>new Response(request.method==='HEAD'?null:JSON.stringify(value),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
 const fail=(status)=>own?json(status,{error:status===401?'Reconnecte-toi pour ouvrir ton aperçu.':status===403?'Ton accès à la bêta doit être actif.':'Cette fiche n’est pas disponible pour le moment.'}):new Response(request.method==='HEAD'?null:appointments?'Cette page de rendez-vous n’est pas disponible pour le moment.':'Cette fiche n’est pas disponible pour le moment.',{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
 if(!familyProfileEnabled(env))return fail(423);
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 if(request.headers.get('sec-fetch-site')==='cross-site'&&own||request.headers.get('origin')&&request.headers.get('origin')!==url.origin&&own)return fail(403);
 const config=publicConfig.readPublicConfig(env);
 const call=(path,options={})=>fetchImpl(new URL(path,config.url).href,{redirect:'manual',signal:AbortSignal.timeout(10000),...options});
 async function read(path,h,max=2*1024*1024,options={}){
  const response=await call(path,{...options,headers:{...h,...options.headers}});
  if(!response.ok){response.body?.cancel().catch(()=>{});throw Error('Provider unavailable');}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,max)));
 }
 function rows(value,owner){if(!Array.isArray(value)||value.some(x=>x.professional_id!==owner||!UUID.test(x.id)))throw Error('Invalid projection');return value;}
 let model,providerHeaders,photoKind,photoId;
 try{
  if(own){
   const keys=[...url.searchParams.keys()];photoKind=url.searchParams.get('photo');photoId=url.searchParams.get('id');
   if(keys.length&&(keys.length!==(photoKind==='portrait'?1:2)||keys.some(k=>!['photo','id'].includes(k))||!Object.hasOwn(buckets,photoKind)||photoKind!=='portrait'&&!UUID.test(photoId)))return fail(400);
   const token=request.headers.get('authorization')||'';
   if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)||token.length>8200)return fail(401);
   providerHeaders={apikey:config.publishableKey,Authorization:token,Accept:'application/json'};
   const response=await call('/auth/v1/user',{headers:providerHeaders});
   if(!response.ok){response.body?.cancel().catch(()=>{});return fail([401,403].includes(response.status)?401:503);}
   const user=JSON.parse(new TextDecoder().decode(await bytes(response,65536)));
   if(!UUID.test(user?.id)||user.is_anonymous===true)return fail(401);
   const owner=user.id.toLowerCase(),profileRows=await read('/rest/v1/naitea_profiles?id=eq.'+owner+'&select=id,'+PROFILE+'&limit=1',providerHeaders,65536);
   if(!Array.isArray(profileRows)||profileRows.length!==1||profileRows[0].id!==owner)return fail(403);
   if(photoKind&&photoKind!=='portrait'){
    const table=photoKind==='services'?'naitea_services':'naitea_workshops';
    const found=rows(await read('/rest/v1/'+table+'?professional_id=eq.'+owner+'&id=eq.'+photoId+'&select=id,professional_id&limit=1',providerHeaders,4096),owner);
    if(found.length!==1)return fail(404);
   }
   model={owner_id:owner,profile:Object.fromEntries(PROFILE.split(',').map(k=>[k,profileRows[0][k]]))};
   if(!photoKind){
    const [services,workshops,portraits,servicePhotos,workshopPhotos]=await Promise.all([
     read('/rest/v1/naitea_services?professional_id=eq.'+owner+'&select=professional_id,'+SERVICE+'&order=created_at.asc,id.asc&limit=101',providerHeaders),
     read('/rest/v1/naitea_workshops?professional_id=eq.'+owner+'&select=professional_id,'+WORKSHOP+'&order=created_at.asc,id.asc&limit=101',providerHeaders),
     ...Object.values(buckets).map(bucket=>read('/storage/v1/object/list/'+bucket,providerHeaders,128000,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:owner+'/',limit:1000,offset:0,sortBy:{column:'name',order:'asc'}})}))
    ]);
    const names=value=>{if(!Array.isArray(value))throw Error('Invalid images');return new Set(value.map(x=>x.name));};
    const portraitNames=names(portraits),serviceNames=names(servicePhotos),workshopNames=names(workshopPhotos);
    model.has_portrait=portraitNames.has('profile.jpg');
    model.services=rows(services,owner).slice(0,100).map(s=>({...Object.fromEntries(SERVICE.split(',').map(k=>[k,s[k]])),has_cover:serviceNames.has(s.id+'.jpg')}));
    model.workshops=rows(workshops,owner).slice(0,100).map(w=>({...Object.fromEntries(WORKSHOP.split(',').map(k=>[k,w[k]])),has_cover:workshopNames.has(w.id+'.jpg')}));
    model.truncated=services.length>100||workshops.length>100;
   }
  }else{
   const match=/^\/(?:professionnelle|rendez-vous)\/([a-z0-9-]{1,260}(?:\/[a-z0-9-]{1,80}\/[a-z0-9-]{1,80})??)(?:\/photo\/(portrait|services|workshops)(?:\/([a-f0-9-]{36}))?)?$/.exec(url.pathname);
   if(!match||match[1].length>260||match[1].split('/').some(s=>!SLUG.test(s))||url.search||match[2]&&(appointments||(match[2]==='portrait')===!!match[3])||match[3]&&!UUID.test(match[3]))return fail(404);
   const service=env.NAITEA_BOOKING_SUPABASE_SECRET;
   if(!publicFamilyProfileConfigured(env))return fail(503);
   providerHeaders={apikey:service,Accept:'application/json'};
   model=await read('/rest/v1/rpc/naitea_professional_family_page',providerHeaders,2*1024*1024,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_slug:match[1]})});
   if(!model||!UUID.test(model.owner_id)||model.profile?.public_details_enabled!==true||!SLUG.test(model.profile.workshop_catalog_slug||'')||!Array.isArray(model.services)||!Array.isArray(model.workshops)||model.services.some(s=>!UUID.test(s.id)||s.status!=='active')||model.workshops.some(w=>!UUID.test(w.id)||w.status!=='published'))return fail(404);
   if(!match[1].includes('/')&&model.profile.workshop_catalog_slug!==match[1]&&model.resolved_route!==match[1])return fail(404);
   const canonical=model.profile.public_profile_path||'/professionnelle/'+model.profile.workshop_catalog_slug;
   if(!/^\/professionnelle\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(canonical)||canonical.length>280)return fail(404);
   const suffix=match[2]?'/photo/'+match[2]+(match[3]?'/'+match[3]:''):'';
   const destination=(appointments?canonical.replace('/professionnelle/','/rendez-vous/'):canonical)+suffix;
   if(url.pathname!==destination)return new Response(null,{status:308,headers:{...headers,Location:destination}});
   photoKind=match[2];photoId=match[3];
   if(photoKind&&(photoKind==='portrait'?!model.has_portrait:!model[photoKind]?.some(x=>x.id===photoId&&x.has_cover)))return fail(404);
   const base=canonical+'/photo/';
   if(!photoKind){
    model.portrait_url=model.has_portrait?base+'portrait':'';
    if(!appointments)for(const kind of ['services','workshops'])model[kind]=model[kind].map(x=>({...x,photo_url:x.has_cover?base+kind+'/'+x.id:''}));
   }
  }
  if(photoKind){
   const response=await call('/storage/v1/object/authenticated/'+buckets[photoKind]+'/'+model.owner_id+'/'+(photoKind==='portrait'?'profile':photoId)+'.jpg',{headers:providerHeaders});
   if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='image/jpeg'){response.body?.cancel().catch(()=>{});return fail(404);}
   const content=await bytes(response,2*1024*1024);
   if(content.length<3||content[0]!==255||content[1]!==216||content[2]!==255)return fail(404);
   return new Response(request.method==='HEAD'?null:content,{headers:{...headers,'Content-Type':'image/jpeg'}});
  }
  delete model.gift_path;
  if(own){
   if(giftModelsConfigured(env)){
    const result=await read('/rest/v1/rpc/naitea_gift_model_command',providerHeaders,5*1024*1024,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_action:'get'})});
    if(result?.owner!==model.owner_id)throw Error('Wrong gift owner');
    if(result.model?.published===true&&result.model.document?.config?.enabled!==false&&UUID.test(result.model.slug))model.gift_model_slug=result.model.slug;
   }
   if(giftModelsConfigured(env)&&UUID.test(model.gift_model_slug||''))model.gift_path='/bon-cadeau.html#modele='+model.gift_model_slug;
   delete model.owner_id;delete model.gift_model_slug;return json(200,model);
  }
  if(!appointments&&giftModelsConfigured(env)&&UUID.test(model.gift_model_slug||''))model.gift_path='/bon-cadeau.html#modele='+model.gift_model_slug;
  delete model.gift_model_slug;
  const booking=bookingConfig(env);
  if(booking?.mode==='family'&&booking.origin===url.origin){
   const links=await familyRPC(booking,fetchImpl)('naitea_family_booking_links',{p_slug:model.profile.workshop_catalog_slug});
   if(links&&validFamilyPolicy(links.policy)&&links.policy.profile_path==='/professionnelle/'+model.profile.workshop_catalog_slug&&Array.isArray(links.services)&&Array.isArray(links.workshops)){
    const allowed=(kind,item)=>links[kind].find(x=>x.id===item.id&&(!x.test_payment||(liveForKind(env,kind==='workshops'?'workshop':'appointment',item.id)?x.live_payment===true:env.NAITEA_FAMILY_CHECKOUT_TEST_ENABLED==='true'))&&typeof x.path==='string'&&(kind==='services'?/^(?:\/accompagnement\/[a-f0-9-]{36}|\/accompagnement-[a-z0-9]+(?:-[a-z0-9]+)*)$/:/^\/atelier\/[a-z0-9]+(?:-[a-z0-9]+)*\/reserver$/).test(x.path));
    model.booking_open=true;model.booking_notice_path=links.policy.notice_path;
    if(appointments)model.booking_page_content=links.booking_page_content;
    for(const kind of ['services','workshops'])model[kind]=model[kind].map(item=>({...item,booking_path:allowed(kind,item)?.path||''}));
   }
  }

  if(appointments){
   const title=page.esc(model.profile.business_name||'Naïtea');
   const html=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Prendre rendez-vous · ${title}</title><link rel="icon" href="/assets/landing/favicon-transparent.png"><link rel="stylesheet" href="/assets/professional-page.css"></head><body><main class="appointment-directory">${page.renderAppointmentDirectory(model)}</main><footer class="appointment-directory-footer"><img src="/assets/berceau/transparent/naitea-logo.png" alt="Naïtea" width="100" height="34"></footer></body></html>`;
   return new Response(request.method==='HEAD'?null:html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
  }

  if (request.method === 'GET') {
   const related = await searchRelated(url, env);
   for (const [collection, kind] of [['services', 'accompagnements'], ['workshops', 'ateliers']]) {
    const paths = new Map(related.filter(row => row.kind === kind).map(row => [row.id, row.path]));
    model[collection] = model[collection].map(item => ({ ...item, detail_path: paths.get(item.id) }));
   }
  }
  const canonicalURL=new URL(model.profile.public_profile_path||'/professionnelle/'+model.profile.workshop_catalog_slug,env.NAITEA_BOOKING_ORIGIN||url.origin).href;
  if (request.method === 'GET') setSchema?.(() => structuredData.profileNodes(canonicalURL, model, description.plain));
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">'+metadata.render(metadata.professional(canonicalURL, model))+'<link rel="icon" href="/assets/landing/favicon-transparent.png"><link rel="stylesheet" href="/assets/professional-page.css"><link rel="stylesheet" href="/assets/offer-description.css"></head><body><header class="family-header"><a href="/decouvrir"><img src="/assets/berceau/transparent/naitea-logo.png" alt="Naïtea" width="150" height="50"></a></header><main class="family-main">'+page.render(model)+'</main><footer class="family-footer">Fiche mise à jour par la professionnelle sur Naïtea.</footer></body></html>';
  return new Response(request.method==='HEAD'?null:html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 }catch{return fail(503);}
};}
