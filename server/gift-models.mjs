import publicConfig from './public-config.cjs';
import publication from '../assets/gift-publication.js';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const messages={GIFT_DISABLED:'Le partage en ligne sera disponible après activation sur Naïtea.',GIFT_UNAVAILABLE:'Le partage est momentanément indisponible. Actualise avant de réessayer.',GIFT_INVALID:'Vérifie le modèle et les images à partager.',GIFT_CHANGED:'Le modèle partagé a changé. Actualise avant de réessayer.',GIFT_RATE_LIMIT:'Patiente quelques secondes avant de mettre à jour le lien.',AUTH_REQUIRED:'Connecte-toi pour partager ton modèle.',BETA_ACCESS_REQUIRED:'Le partage est réservé aux professionnelles autorisées.',GIFT_NOT_FOUND:'Ce modèle partagé est indisponible.',INVALID_REQUEST:'Requête invalide.'};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const giftModelsConfigured=env=>env.NAITEA_GIFT_MODELS_ENABLED==='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&env.NAITEA_BETA_SETUP_ONLY!=='true'&&!!publicConfig.readPublicConfig(env);
async function jsonBytes(response,max){
 if(!response.body)throw Error('Missing body');const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('Body too large');chunks.push(value);}}
 catch(e){reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
function safeModel(value){
 if(value===null)return null;
 if(!exact(value,['slug','revision','published','updatedAt','document'])||!UUID.test(value.revision)||typeof value.published!=='boolean'||typeof value.updatedAt!=='string'||!Number.isFinite(Date.parse(value.updatedAt)))throw Error('Invalid model');
 if(value.published?(!UUID.test(value.slug)||!publication.valid(value.document)):(value.slug!==null||value.document!==null))throw Error('Invalid model');
 return value;
}
export function createGiftModelsHandler({fetchImpl=globalThis.fetch}={}){
 return async(request,env={})=>{
  const respond=(status,value)=>new Response(request.method==='HEAD'?null:JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
  const fail=(status,code)=>respond(status,{code,error:messages[code]||messages.GIFT_UNAVAILABLE});
  const url=new URL(request.url),authorization=request.headers.get('authorization')||'',slug=request.headers.get('x-naitea-gift-model');
  if(url.search||!['GET','POST'].includes(request.method)||request.headers.get('sec-fetch-site')==='cross-site')return fail(400,'INVALID_REQUEST');
  if(!giftModelsConfigured(env))return request.method==='GET'&&!authorization&&!slug?respond(200,{available:false}):fail(423,'GIFT_DISABLED');
  if(request.method==='GET'&&!authorization&&!slug)return respond(200,{available:true});
  const config=publicConfig.readPublicConfig(env),headers={apikey:config.publishableKey,Accept:'application/json','Content-Type':'application/json'};
  const rpc=async(name,args,bearer)=>{
   const response=await fetchImpl(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{...headers,...(bearer?{Authorization:'Bearer '+bearer}:{})},body:JSON.stringify(args),redirect:'manual',signal:AbortSignal.timeout(15000)});
   const value=await jsonBytes(response,publication.MAX_BYTES+16384);
   if(!response.ok){const code=Object.hasOwn(messages,value?.message)?value.message:'GIFT_UNAVAILABLE';throw Object.assign(Error(code),{code,status:code==='GIFT_CHANGED'?409:code==='GIFT_RATE_LIMIT'?429:code==='GIFT_INVALID'?400:code==='AUTH_REQUIRED'?401:code==='BETA_ACCESS_REQUIRED'?403:503});}
   return value;
  };
  try{
   if(slug!==null){
    if(request.method!=='GET'||authorization||!UUID.test(slug))return fail(400,'INVALID_REQUEST');
    const document=await rpc('naitea_public_gift_model',{p_slug:slug},null);
    if(document===null)return fail(404,'GIFT_NOT_FOUND');
    if(!publication.valid(document))throw Error('Invalid public document');
    return respond(200,{document});
   }
   const bearer=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization);
   if(!bearer||bearer[1].length>8192)return fail(401,'AUTH_REQUIRED');
   let command={action:'get',document:null,revision:null};
   if(request.method==='POST'){
    if(request.headers.get('origin')!==url.origin||(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/json')return fail(403,'INVALID_REQUEST');
    try{command=await jsonBytes(request,publication.MAX_BYTES+2048);}catch{return fail(400,'GIFT_INVALID');}
    if(!exact(command,['action','document','revision'])||!['publish','unpublish'].includes(command.action)||(command.revision!==null&&!UUID.test(command.revision))||(command.action==='publish'?!publication.valid(command.document):command.document!==null))return fail(400,'GIFT_INVALID');
   }
   const auth=await fetchImpl(config.url+'/auth/v1/user',{method:'GET',headers:{apikey:config.publishableKey,Authorization:'Bearer '+bearer[1],Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!auth.ok){auth.body?.cancel().catch(()=>{});return fail(auth.status===401||auth.status===403?401:503,auth.status===401||auth.status===403?'AUTH_REQUIRED':'GIFT_UNAVAILABLE');}
   const user=await jsonBytes(auth,65536);if(!UUID.test(user?.id)||user.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
   const result=await rpc('naitea_gift_model_command',{p_action:command.action,p_document:command.document,p_revision:command.revision},bearer[1]);
   if(!exact(result,['owner','model'])||result.owner!==user.id)throw Error('Wrong model owner');
   return respond(200,{model:safeModel(result.model)});
  }catch(e){return fail(e.status||503,e.code||'GIFT_UNAVAILABLE');}
 };
}
