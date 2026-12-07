import { acquisitionEnabled, acquisitionQuery } from './acquisition.mjs';
import publicConfig from './public-config.cjs';
import {bytes,esc} from './public-workshop.mjs';
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const HEX=/^[a-f0-9]{64}$/,BEARER=/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
export const DOCUMENTS=['cgu_pro','cgu_famille','cgv_pro','dpa','privacy','cookies','mentions_legales','marketing'];
const KINDS=['access','rectification','portability','erasure','restriction','objection','marketing'];
export const privacyEnabled=env=>env.NAITEA_PRIVACY_ENABLED==='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
export const privacyAdminPreparationEnabled=env=>env.NAITEA_PRIVACY_ADMIN_PREPARATION_ENABLED==='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
export const privacyProfessionalPreparationEnabled=env=>env.NAITEA_PRIVACY_PROFESSIONAL_PREPARATION_ENABLED==='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const str=(v,max,min=0)=>typeof v==='string'&&v.length>=min&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const id=x=>typeof x==='string'&&UUID.test(x);
const email=x=>str(x,254,3)&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(x);
const origin=env=>{try{const u=new URL(env.NAITEA_BOOKING_ORIGIN);return u.protocol==='https:'&&u.origin===env.NAITEA_BOOKING_ORIGIN?u.origin:null;}catch{return null;}};
const secret=env=>typeof env.NAITEA_BOOKING_SUPABASE_SECRET==='string'&&/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(env.NAITEA_BOOKING_SUPABASE_SECRET)?env.NAITEA_BOOKING_SUPABASE_SECRET:null;
const hex=arr=>Array.from(arr,b=>b.toString(16).padStart(2,'0')).join('');
export const digest=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export function privacyCommandInput(v){
 if(!exact(v,['action','data','requestId'])||!id(v.requestId)||!obj(v.data))return false;
 const d=v.data;
 if(v.action==='create_request')return exact(d,['kind'])&&KINDS.slice(0,6).includes(d.kind);
 if(v.action==='accept_document')return exact(d,['id','hash'])&&id(d.id)&&HEX.test(d.hash||'');
 if(v.action==='save_settings')return exact(d,['retentionDays','nonmedical','version',...(Object.hasOwn(d,'notice')?['notice']:[])])&&(!Object.hasOwn(d,'notice')||str(d.notice,1500))&&Number.isInteger(d.retentionDays)&&d.retentionDays>=30&&d.retentionDays<=1095&&d.nonmedical===true&&(d.version===null||id(d.version));
 const extra=Object.hasOwn(d,'supportGrant')?['supportGrant']:[];
 if(extra.length&&!id(d.supportGrant))return false;
 if(!id(d.id)||!id(d.version))return false;
 if(['process','withdraw'].includes(v.action))return exact(d,['id','version',...extra]);
 if(v.action==='extend')return exact(d,['id','version','reason',...extra])&&['complexity','multiple_requests'].includes(d.reason);
 if(v.action==='resolve')return exact(d,['id','version','state','reason','decision','responseReference',...extra])&&['completed','refused'].includes(d.state)&&['provided','rectified','restricted','opposition_recorded','legal_obligation','identity_unconfirmed','third_party_rights','request_unfounded'].includes(d.reason)&&str(d.decision,1000,20)&&str(d.responseReference,200,6);
 return false;
}
class PrivacyError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const messages={PRIVACY_DISABLED:'Cet espace sera ouvert après validation. Tu peux exercer tes droits auprès de contact@naitea.fr.',AUTH_REQUIRED:'Reconnecte-toi pour continuer.',MFA_REQUIRED:'Vérifie ta double authentification.',PRIVACY_CHANGED:'Les informations ont changé. Actualise avant de continuer.',PRIVACY_LINK_INVALID:'Ce lien a expiré ou a déjà été utilisé. Demande un nouveau lien.',PRIVACY_SESSION_INVALID:'La session de confidentialité a expiré. Demande un nouveau lien.',PRIVACY_ERASURE_DISABLED:'L’effacement nécessite la validation des règles de sauvegarde. La demande reste ouverte.',PRIVACY_REVIEW_REQUIRED:'Termine la vérification juridique et les informations manquantes avant de publier.',PRIVACY_NONMEDICAL:'Seules les informations d’organisation proposées sont autorisées. Les informations de santé sont exclues.',PRIVACY_EXPORT_LARGE:'Contacte contact@naitea.fr pour organiser un export complet.',PRIVACY_DOCUMENT_CHANGED:'Les documents ont changé. Rouvre le formulaire pour lire la version en vigueur.',PRIVACY_CONTROLLED_NOTES_ONLY:'Choisis uniquement une indication logistique proposée.',PRIVACY_RESTRICTED:'Le traitement de ce dossier est limité. Contacte la professionnelle avant de poursuivre.',PRIVACY_CONTRACTS_REQUIRED:'Lis et confirme les documents applicables avant d’ouvrir les réservations.',PRIVACY_RATE_LIMIT:'Trop de tentatives. Réessaie plus tard.'};
function rpcClient(env,fetchImpl,bearer=null){const c=publicConfig.readPublicConfig(env),key=bearer?c.publishableKey:secret(env);if(!key)throw new PrivacyError(503,'PRIVACY_UNAVAILABLE');return async(name,args,max=1048576)=>{
 const response=await fetchImpl(c.url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{apikey:key,...(bearer?{Authorization:bearer}:{}),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args)});
 const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,max)));
 if(!response.ok){const code=/^(?:PRIVACY_[A-Z_]+|AUTH_REQUIRED|MFA_REQUIRED|ADMIN_FORBIDDEN|BETA_ACCESS_REQUIRED|SUPPORT_EXPIRED|SUPPORT_UNAVAILABLE)$/.test(value?.message||'')?value.message:'PRIVACY_UNAVAILABLE';throw new PrivacyError(code==='AUTH_REQUIRED'?401:code==='PRIVACY_CHANGED'?409:code==='PRIVACY_RATE_LIMIT'?429:response.status===403||response.status===401?403:400,code);}
 return value;
};}
export async function sendPrivacyMail(env,fetchImpl,{email:to,id:jobId,subject,text}){
 if(!email(to)||!id(jobId)||!str(env.NAITEA_BOOKING_BREVO_KEY,1000,10)||!/^[-a-z0-9._+]+@naitea\.fr$/i.test(env.NAITEA_BOOKING_SENDER||''))return 'failed';
 try{const r=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'api-key':env.NAITEA_BOOKING_BREVO_KEY,'Content-Type':'application/json'},body:JSON.stringify({sender:{name:'Naïtea',email:env.NAITEA_BOOKING_SENDER},to:[{email:to}],headers:{idempotencyKey:jobId},subject,textContent:text,htmlContent:'<!doctype html><html lang="fr"><body><div style="font:16px/1.6 Arial,sans-serif;color:#590425;padding:24px;max-width:680px">'+esc(text).replace(/\n/g,'<br>')+'</div></body></html>'})});if(r.ok){r.body?.cancel().catch(()=>{});return 'accepted';}let detail;try{detail=JSON.parse(new TextDecoder().decode(await bytes(r,16384)));}catch{}if(r.status===400&&detail?.code==='duplicate_parameter')return 'accepted';return [400,401,403,404,422].includes(r.status)?'failed':'uncertain';}catch{return 'uncertain';}
}
export function createPrivacyHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const url=new URL(request.url),path=url.pathname;
 const respond=(status,value,extra={})=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Pragma:'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',Vary:'Authorization',...extra}});
 const fail=(status,code)=>respond(status,{code,error:messages[code]||'Cette opération n’a pas abouti. Actualise ou contacte contact@naitea.fr.'});
 const enabled=privacyEnabled(env),adminPreparation=privacyAdminPreparationEnabled(env)&&['/api/privacy/admin','/api/privacy/admin/command'].includes(path);
 const professionalPreparation=privacyProfessionalPreparationEnabled(env)&&(['/api/privacy','/api/privacy/command'].includes(path)||/^\/api\/privacy\/document\/(cgu_pro|cgu_famille|dpa|privacy|cookies|mentions_legales)$/.test(path));
 if(!enabled&&!adminPreparation&&!professionalPreparation&&!(acquisitionEnabled(env)&&path==='/api/privacy/admin/acquisition'))return fail(423,'PRIVACY_DISABLED');
 if(!['GET','POST'].includes(request.method))return fail(405,'METHOD_NOT_ALLOWED');
 if(url.search&&path!=='/api/privacy/admin/acquisition'||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==url.origin||request.method==='POST'&&request.headers.get('origin')!==url.origin)return fail(403,'ORIGIN_FORBIDDEN');
 let input;
 if(request.method==='POST'){if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'PRIVACY_INVALID');try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,72000)));}catch{return fail(400,'PRIVACY_INVALID');}}
 try{
  const publicDoc=/^\/api\/privacy\/public-document\/([a-z_]+)$/.exec(path);
  if(publicDoc&&request.method==='GET'&&DOCUMENTS.includes(publicDoc[1])){const d=await rpcClient(env,fetchImpl)('naitea_privacy_public_document',{p_kind:publicDoc[1]});return d?.published===true?respond(200,d):fail(404,'PRIVACY_NOT_FOUND');}
  if(path==='/api/privacy/family/start'&&request.method==='POST'){
   if(!exact(input,['email','slug','kind','turnstile','requestId'])||!email(input.email)||!str(input.slug,260,1)||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)||!KINDS.includes(input.kind)||!str(input.turnstile,2048,1)||!id(input.requestId))return fail(400,'PRIVACY_INVALID');
   if(!origin(env)||url.origin!==origin(env)||!env.PRIVACY_RATE_LIMITER?.limit||!str(env.NAITEA_TURNSTILE_SECRET_KEY,1000,10))return fail(503,'PRIVACY_UNAVAILABLE');
   const ip=request.headers.get('cf-connecting-ip');if(!ip||!(await env.PRIVACY_RATE_LIMITER.limit({key:await digest('privacy:'+ip)})).success)return fail(429,'PRIVACY_RATE_LIMIT');
   const challenge=await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret:env.NAITEA_TURNSTILE_SECRET_KEY,response:input.turnstile,remoteip:ip,idempotency_key:input.requestId})});
   const proof=JSON.parse(new TextDecoder().decode(await bytes(challenge,16384)));if(!challenge.ok||proof.success!==true||proof.action!=='privacy_request'||proof.hostname!==url.hostname)return fail(400,'PRIVACY_CHALLENGE_FAILED');
   const t=token(),result=await rpcClient(env,fetchImpl)('naitea_privacy_family_gateway',{p_action:'start',p_data:{email:input.email.toLowerCase().trim(),slug:input.slug,kind:input.kind,hash:await digest(t),requestKey:input.requestId}});
   if(result?.send===true&&id(result.id)&&result.recipient===input.email.toLowerCase().trim()){
    const link=origin(env)+'/mes-donnees#id='+result.id+'&token='+t;
    await sendPrivacyMail(env,fetchImpl,{email:result.recipient,id:result.id,subject:'Confirme ta demande de confidentialité Naïtea',text:'Tu as demandé à gérer tes données auprès de '+String(result.controllerName||'ta professionnelle').slice(0,160)+'.\n\nOuvre ce lien personnel valable deux jours, puis confirme ta demande :\n'+link+'\n\nSi tu n’es pas à l’origine de cette demande, ignore ce message. Aucun accès à tes données n’est donné sans vérification. Ne transfère pas ce lien.'});
   }
   return respond(202,{code:'RECEIVED',message:'Si ta demande peut être prise en charge, un lien personnel t’a été envoyé. Vérifie aussi les courriers indésirables. Tu peux contacter contact@naitea.fr.'});
  }
  if(path.startsWith('/api/privacy/family/')&&request.method==='POST'){
   const action=path.split('/').pop();if(!['verify','read','export','consent','withdraw_request'].includes(action))return fail(404,'PRIVACY_NOT_FOUND');
   if(!id(input?.id))return fail(400,'PRIVACY_INVALID');
   let data;
   if(action==='verify'){
    if(!exact(input,['id','token'])||!HEX.test(input.token||''))return fail(400,'PRIVACY_INVALID');
    const t=token();data=await rpcClient(env,fetchImpl)('naitea_privacy_family_gateway',{p_action:'verify',p_data:{id:input.id,hash:await digest(input.token),sessionHash:await digest(t)}});return respond(200,{...data,sessionToken:t});
   }
   const header=request.headers.get('authorization')||'';if(!/^Privacy [a-f0-9]{64}$/.test(header))return fail(401,'PRIVACY_SESSION_INVALID');
   const dataKeys=action==='consent'?['id','granted',...(input.granted===true?['documentId','hash']:[])]:['id'];
   if(!exact(input,dataKeys)||action==='consent'&&(typeof input.granted!=='boolean'||input.granted===true&&(!id(input.documentId)||!HEX.test(input.hash||''))))return fail(400,'PRIVACY_INVALID');
   data=await rpcClient(env,fetchImpl)('naitea_privacy_family_gateway',{p_action:action,p_data:{...input,sessionHash:await digest(header.slice(8))}},8*1024*1024);
   return respond(200,data,action==='export'?{'Content-Disposition':'attachment; filename="naitea-mes-donnees.json"'}:{});
  }
  const bearer=request.headers.get('authorization')||'';if(!BEARER.test(bearer)||bearer.length>8200)return fail(401,'AUTH_REQUIRED');
  const c=publicConfig.readPublicConfig(env),auth=await fetchImpl(c.url+'/auth/v1/user',{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:c.publishableKey,Authorization:bearer}});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return fail(401,'AUTH_REQUIRED');}const user=JSON.parse(new TextDecoder().decode(await bytes(auth,65536)));if(!id(user?.id)||user.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
  const rpc=rpcClient(env,fetchImpl,bearer);let name,args={},download=false;
  if(path==='/api/privacy'&&request.method==='GET')name=enabled?'naitea_privacy_overview':'naitea_privacy_preparation_overview';
  else if(path==='/api/privacy/admin/acquisition'&&request.method==='GET'&&acquisitionEnabled(env)){
   name='naitea_acquisition_overview';args=acquisitionQuery(new URL(request.url));if(!args)return fail(400,'PRIVACY_INVALID');
  }
  else if(path==='/api/privacy/admin'&&request.method==='GET')name='naitea_privacy_admin_overview';
  else if(path==='/api/privacy/export'&&request.method==='GET'){name='naitea_privacy_export';download=true;}
  else if(/^\/api\/privacy\/document\/[a-z_]+$/.test(path)&&request.method==='GET'&&DOCUMENTS.includes(path.split('/').pop())){name=enabled?'naitea_privacy_document':'naitea_privacy_preparation_document';args={p_kind:path.split('/').pop()};}
  else if(path==='/api/privacy/command'&&request.method==='POST'&&privacyCommandInput(input)&&(enabled||['accept_document','save_settings'].includes(input.action))){name=enabled?'naitea_privacy_command':'naitea_privacy_preparation_command';args={p_action:input.action,p_data:input.data,p_key:input.requestId};}
  else if(path==='/api/privacy/admin/command'&&request.method==='POST'&&exact(input,['action','data'])&&(enabled?['save_document','publish_document','incident','incident_update']:['save_document','publish_document']).includes(input.action)&&obj(input.data)){name='naitea_privacy_admin_command';args={p_action:input.action,p_data:input.data};}
  else if(path==='/api/privacy/family-action'&&request.method==='POST'&&exact(input,['id','version','action','changes','supportGrant'])&&id(input.id)&&id(input.version)&&['erasure_preview','erase','restrict','rectify'].includes(input.action)&&obj(input.changes)&&(input.supportGrant===null||id(input.supportGrant))){name='naitea_privacy_family_action';args={p_id:input.id,p_version:input.version,p_action:input.action,p_changes:input.changes,p_support:input.supportGrant};}
  else return fail(400,'PRIVACY_INVALID');
  const value=await rpc(name,args,download?8*1024*1024:1048576);if(value?.ownerId&&value.ownerId.toLowerCase()!==user.id.toLowerCase())return fail(503,'PRIVACY_UNAVAILABLE');
  return value===null?fail(404,'PRIVACY_NOT_FOUND'):respond(200,name==='naitea_privacy_admin_overview'?{...value,acquisitionEnabled:acquisitionEnabled(env)}:value,download?{'Content-Disposition':'attachment; filename="naitea-reversibilite.json"'}:{});
 }catch(e){return fail(e instanceof PrivacyError?e.status:503,e instanceof PrivacyError?e.code:'PRIVACY_UNAVAILABLE');}
};}
export async function scheduledPrivacy(env,{fetchImpl=globalThis.fetch}={}){
 if(!privacyEnabled(env)||!secret(env)||!origin(env)||!str(env.NAITEA_BOOKING_BREVO_KEY,1000,10))return {disabled:true};
 const rpc=rpcClient(env,fetchImpl);const result={accepted:0,failed:0,uncertain:0};
 for(let n=0;n<3;n++){
  let job;try{job=await rpc('naitea_privacy_mail_job',{p_action:'claim'});}catch{break;}if(!job)break;
  if(!id(job.id)||!id(job.claim)||!id(job.requestId)||!email(job.email)||!['request_opened','request_resolved','extension','deadline_reminder'].includes(job.kind))break;
  const intro=job.kind==='extension'?'Ta demande nécessite un délai supplémentaire en raison '+(job.reason==='complexity'?'de sa complexité.':'du nombre de demandes.'):job.kind==='request_resolved'?'Une décision a été enregistrée pour ta demande.':'Une demande de droits est à traiter dans ton espace Confidentialité & RGPD.';
  const text=intro+'\nRéférence : '+job.requestId+'\nÉchéance : '+String(job.kind==='extension'?job.proposedDueAt:job.dueAt)+'\n'+(job.kind==='request_resolved'?(job.decision||'Contacte le responsable du traitement pour obtenir la réponse complète.')+'\nRéférence de réponse : '+(job.responseReference||'réponse à demander à la professionnelle')+'\nTu peux saisir la CNIL et exercer un recours juridictionnel si tu contestes cette décision.\n':'')+'\n'+origin(env)+'/confidentialite-rgpd\nAucun détail de réservation n’est inclus dans cet email.';
  const state=await sendPrivacyMail(env,fetchImpl,{email:job.email,id:job.id,subject:'Naïtea · suivi de ta demande de confidentialité',text});result[state]++;
  try{await rpc('naitea_privacy_mail_job',{p_action:'record',p_id:job.id,p_claim:job.claim,p_state:state});}catch{}
 }
 // Simulation is always allowed; destructive apply additionally requires DB approval.
 if(env.NAITEA_PRIVACY_PURGES_ENABLED==='true')try{await rpc('naitea_privacy_maintenance',{p_apply:true});}catch{}
 return result;
}
