import {refundLive,liveCheckoutConfig,liveForKind} from './live-checkout.mjs';
import {liveAttachment} from './live-payment-documents.mjs';
import {stripeLiveConfig,stripeLive,readLivePlatform,liveAccountState,ACCOUNT} from './stripe-live-config.mjs';
import {familyRPC,UUID} from './family-booking-tools.mjs';
import {bytes} from './public-workshop.mjs';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
// Public-facing status for the signed-in professional. Never use presentation
// state as an authorization for creating a charge.
export function paymentWorkspace(m,c,env){
 const settings={platformConfigured:!!c.key,webhookConfigured:!!c.webhook,connectWebhookConfigured:!!c.connectWebhook};
 const offers=m.offers.map(o=>{
  const live=liveForKind(env,o.kind,o.id);
  return {...o,available:o.selected===true&&o.approved===true&&o.available===true&&live,
   testOnly:o.kind==='workshop'&&!live&&env.NAITEA_FAMILY_WORKSHOPS_TEST_ONLY==='true'};
 });
 let opening='closed';
 if(!c.key)opening='platform';
 else if(!m.connected||m.cardStatus!=='active'||m.payoutStatus!=='active'||m.requirementsDue!==false)opening='account';
 else if(!m.billingReady||!m.numberingConfirmed)opening='billing';
 else if(!m.familyReady)opening='family';
 else if(!m.offers.some(o=>o.selected===true))opening='offers';
 else if(!m.platformVerified||!c.webhook||!c.connectWebhook)opening='notifications';
 else if(!m.snapshotReceived||!m.connectReceived)opening='verification';
 else if(m.paymentsReady===true&&m.enabled===true&&offers.some(o=>o.available))opening='open';
 return {...m,...settings,opening,offers:offers.map(o=>({...o,available:opening==='open'&&o.available})),refundsAvailable:!!liveCheckoutConfig(env)};
}
async function recordDiagnostic(c,fetchImpl,owner,stage,error){
 if(!UUID.test(owner||'')||!['PLATFORM','ACCOUNT_CREATE','ACCOUNT_BIND','ACCOUNT_STATUS','ONBOARDING','DASHBOARD'].includes(stage))return;
 try{
  const r=await fetchImpl(c.url+'/rest/v1/rpc/naitea_live_connection_diagnostic',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(3000),headers:{apikey:c.service,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_owner:owner,p_input:{stage,status:Number.isInteger(error.status)&&error.status>=400&&error.status<=599?error.status:null,code:error.safeCode??null,parameter:error.safeParameter??null,message:error.safeMessage??null,requestId:/^req_[A-Za-z0-9]{1,100}$/.test(error.reference||'')?error.reference:null}})});
  r.body?.cancel().catch(()=>{});
 }catch{}
}
export function createLivePaymentConnectHandler({fetchImpl=globalThis.fetch}={}){return async(request,env)=>{
 const c=stripeLiveConfig(env),url=new URL(request.url),bearer=request.headers.get('authorization')||'';
 const giftView=url.search==='?view=gifts';
 if(!c)return reply(423,{code:'LIVE_CONNECTION_PREPARING',available:false});
 if(url.origin!==c.origin||url.search&&!giftView||giftView&&request.method!=='GET'||request.headers.get('sec-fetch-site')==='cross-site'||!['GET','POST'].includes(request.method))return reply(400,{code:'INVALID_REQUEST'});
 if(request.method==='GET'&&!giftView&&!bearer)return reply(200,{available:true,configured:!!c.key});
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8200)return reply(401,{code:'AUTH_REQUIRED'});
 if(request.method==='POST'&&(request.headers.get('origin')!==c.origin||(request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json'))return reply(403,{code:'ORIGIN_FORBIDDEN'});
 const db=familyRPC(c,fetchImpl);let stage='AUTH',actor=null;
 try{
  const auth=await fetchImpl(c.url+'/auth/v1/user',{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:c.publishableKey,Authorization:bearer,Accept:'application/json'}});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return reply(401,{code:'AUTH_REQUIRED'});}
  const user=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(auth,65536)));if(!UUID.test(user?.id||'')||user.is_anonymous===true)return reply(401,{code:'AUTH_REQUIRED'});
  stage='ACCESS';
  const readWorkspace=async()=>{
   const rpc=giftView?'naitea_live_gift_workspace':'naitea_live_payment_workspace';
   const r=await fetchImpl(c.url+'/rest/v1/rpc/'+rpc,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:c.publishableKey,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json'},body:'{}'});
   if(!r.ok){
    let failure;try{failure=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,16384)));}catch{}r.body?.cancel().catch(()=>{});
    const error=Error('Workspace unavailable');
    if(['42501','P0001'].includes(failure?.code)){
     if(failure.message==='AUTH_REQUIRED')error.accessStatus=401;
     else if(['BETA_ACCESS_REQUIRED','ACCESS_REQUIRED'].includes(failure.message))error.accessStatus=403;
    }
    throw error;
   }
   const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,262144)));
   if(m?.owner!==user.id||!Array.isArray(giftView?m.purchases:m.offers))throw Error('Owner mismatch');
   return m;
  };
  const model=await readWorkspace();actor=user.id;
  if(request.method==='GET')return reply(200,giftView?model:paymentWorkspace(model,c,env));
  const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,32768)));
  if(input?.action==='document'){
   if(!exact(input,['action','id','event'])||!UUID.test(input.id)||!['confirmed','cancelled'].includes(input.event))return reply(400,{code:'INVALID_REQUEST'});
   const doc=await liveAttachment(c,fetchImpl,user.id,input.id,input.event);
   return doc?reply(200,{owner:user.id,file:doc.file}):reply(404,{code:'NOT_FOUND'});
  }
  if(input?.action==='refund'){
   if(!exact(input,['action','id','amount'])||!UUID.test(input.id)||!Number.isSafeInteger(input.amount)||input.amount<0)return reply(400,{code:'INVALID_REQUEST'});
   if(!liveCheckoutConfig(env))return reply(423,{code:'CLOSED',message:'Le remboursement en ligne est désactivé.'});
   try{
    const result=await refundLive(env,fetchImpl,user.id,input.id,input.amount);
    if(!result)return reply(409,{code:'UNAVAILABLE',message:'Vérifie le montant et le statut de cette commande avant de continuer.'});
    return reply(200,{owner:user.id,...result});
   }catch{return reply(503,{code:'CHECK_REFUND',message:'Vérifie le remboursement dans Stripe avant toute autre action.'});}
  }
  if(input?.action==='configure'){
   if(!exact(input,['action','version','settings'])||input.version!==null&&!UUID.test(input.version||'')||!exact(input.settings,['invoicePrefix','nextSequence','resetAnnually','numberingConfirmed','offers'])||typeof input.settings.invoicePrefix!=='string'||!/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(input.settings.invoicePrefix)||/^TEST/.test(input.settings.invoicePrefix)||!Number.isInteger(input.settings.nextSequence)||input.settings.nextSequence<1||input.settings.nextSequence>999999||typeof input.settings.resetAnnually!=='boolean'||input.settings.numberingConfirmed!==true||!Array.isArray(input.settings.offers)||input.settings.offers.length>200||input.settings.offers.some(o=>!exact(o,['kind','id'])||!['appointment','workshop','gift'].includes(o.kind)||!UUID.test(o.id||'')))return reply(400,{code:'INVALID_PREFERENCES',message:'Vérifie la série, le prochain numéro et la sélection de tes offres.'});
   const r=await fetchImpl(c.url+'/rest/v1/rpc/naitea_live_payment_configure',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:c.publishableKey,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_version:input.version,p_input:input.settings})});
   if(!r.ok){r.body?.cancel().catch(()=>{});return reply(409,{code:'PREFERENCES_CHANGED',message:'Les informations ont changé. Actualise cet espace avant d’enregistrer à nouveau.'});}
   const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,262144)));if(m?.owner!==user.id)throw Error('Owner mismatch');
   return reply(200,{owner:user.id,model:paymentWorkspace(m,c,env)});
  }
  if(!exact(input,['action'])||!['connect','refresh','dashboard','platform'].includes(input.action))return reply(400,{code:'INVALID_REQUEST'});
  if(!c.key)return reply(409,{code:'PLATFORM_NOT_CONFIGURED',message:'Naïtea prépare la connexion Stripe réelle. Aucune information bancaire n’est demandée ici.'});
  stage='PLATFORM';const platform=await readLivePlatform(c,fetchImpl);
  if(input.action==='platform')return reply(200,{owner:user.id,status:platform.activationRequired?'PLATFORM_ACTIVATION_REQUIRED':'PLATFORM_VERIFIED'});
  if(input.action==='connect'&&!model.connected&&platform.activationRequired)return reply(409,{code:'PLATFORM_ACTIVATION_REQUIRED',message:'La connexion à Stripe est vérifiée. L’activation du compte plateforme Naïtea doit être terminée avant de connecter une professionnelle.'});
  await db('naitea_live_connection_worker',{p_action:'platform',p_owner:null,p_input:{platform:c.platform}});
  const worker=(action,input={})=>db('naitea_live_connection_worker',{p_action:action,p_owner:user.id,p_input:input});
  let connection=await worker('get'),id=connection?.account_id;
  if(connection&&(!ACCOUNT.test(id||'')||connection.professional_id!==user.id||connection.platform_account!==c.platform))throw Error('Invalid connection');
  if(!id){
   if(input.action!=='connect')return reply(409,{code:'CONNECT_REQUIRED'});
   const attempt=await worker('claim');if(!UUID.test(attempt?.id||'')||typeof attempt.requiresReview!=='boolean')throw Error('Invalid connection attempt');
   if(attempt.requiresReview)return reply(409,{code:'CONNECTION_REVIEW_REQUIRED',message:'Une connexion précédente doit être retrouvée auprès de Stripe avant d’en créer une autre. Contacte Naïtea pour la vérifier.'});
   stage='ACCOUNT_CREATE';
   const a=await stripeLive(c,fetchImpl,'/v2/core/accounts',{idempotency:'naitea-live-connect-v2-'+attempt.id,json:{identity:{country:'FR'},dashboard:'full',configuration:{merchant:{capabilities:{card_payments:{requested:true}}}},defaults:{currency:'eur',responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},metadata:{naitea_connection:attempt.id},include:['configuration.merchant','defaults']}});
   liveAccountState(a,a?.id);stage='ACCOUNT_BIND';connection=await worker('bind',{platform:c.platform,account:a.id});if(connection?.account_id!==a.id)throw Error('Account binding failed');id=a.id;
  }
  stage='ACCOUNT_STATUS';
  const q=new URLSearchParams({'include[0]':'defaults','include[1]':'configuration.merchant','include[2]':'requirements'}),account=await stripeLive(c,fetchImpl,'/v2/core/accounts/'+id+'?'+q),state=liveAccountState(account,id);
  await worker('status',{platform:c.platform,account:id,...state});
  if(input.action==='refresh'||input.action==='connect'&&state.cardStatus==='active'&&state.payoutStatus==='active'&&!state.requirementsDue)return reply(200,{owner:user.id,status:state.cardStatus,model:paymentWorkspace(await readWorkspace(),c,env)});
  stage=input.action==='dashboard'?'DASHBOARD':'ONBOARDING';
  const back=c.origin+'/parametres-paiements',use_case=input.action==='dashboard'?{type:'account_dashboard',account_dashboard:{refresh_url:back}}:{type:'account_onboarding',account_onboarding:{collection_options:{fields:'eventually_due'},refresh_url:back,return_url:back}};
  const link=await stripeLive(c,fetchImpl,'/v2/core/account_links',{json:{account:id,use_case}}),target=new URL(link.url);
  if(!['https://connect.stripe.com','https://accounts.stripe.com','https://dashboard.stripe.com'].includes(target.origin)||target.username||target.password)throw Error('Invalid Stripe account link');
  return reply(200,{owner:user.id,status:state.cardStatus,url:target.href});
 }catch(error){
  if(stage==='ACCESS'){
   if(error.accessStatus===401)return reply(401,{code:'AUTH_REQUIRED'});
   if(error.accessStatus===403)return reply(403,{code:'ACCESS_REQUIRED'});
   return reply(503,{code:'LIVE_WORKSPACE_UNAVAILABLE',message:'Ton espace de paiements est momentanément indisponible. Actualise la page pour réessayer.'});
  }
  await recordDiagnostic(c,fetchImpl,actor,stage,error);
  return reply(503,{code:'LIVE_CONNECTION_UNCERTAIN',stage,...(Number.isInteger(error.status)?{stripeStatus:error.status}:{}),...(/^req_[A-Za-z0-9]{1,100}$/.test(error.reference||'')?{reference:error.reference}:{}),...(error.safeCode?{stripeCode:error.safeCode}:{}),message:error.safeReason||(error.status===401?'Stripe refuse la clé réelle configurée par Naïtea.':error.status===403?'La clé réelle de Naïtea n’a pas les droits nécessaires pour cette opération.':'La connexion Stripe doit être vérifiée. Rechargez ce même espace avant de recommencer.')});
 }
};}
