import {stripeSandboxConfig,STRIPE_SANDBOX_VERSION} from './stripe-sandbox-config.mjs';
import {verifyStripeSignature,paymentOutcome} from './workshop-checkout.mjs';
import {bytes} from './public-workshop.mjs';
import {stripeConnectionError,redactStripeConnectionMessage} from './stripe-connection-diagnostic.mjs';
import {sendPaymentTrialEmail} from './payment-trial-email.mjs';
import {FAMILY_CHECKOUT_KIND,familyCheckoutWebhook,familyCheckoutEnabled} from './family-checkout.mjs';
import {GIFT_CHECKOUT_KIND,giftCheckoutWebhook,giftCheckoutEnabled} from './gift-checkout.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,ACCOUNT=/^acct_[A-Za-z0-9]+$/,SESSION=/^cs_test_[A-Za-z0-9_]+$/,PI=/^pi_[A-Za-z0-9]+$/,REFUND=/^re_[A-Za-z0-9]+$/;
const KIND='naitea_family_trial_v1';
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const errors={AUTH_REQUIRED:'Reconnectez-vous à Naïtea.',PAYMENT_TEST_FORBIDDEN:'Le parcours de test n’est pas encore ouvert pour ce compte.',PAYMENT_TEST_DISABLED:'Le parcours Stripe de test est désactivé.',STRIPE_NOT_CONNECTED:'Connectez votre compte Stripe de test.',INVALID_REQUEST:'Vérifiez les informations de l’essai.',PAYMENT_TEST_SERVICE:'Choisissez un accompagnement de votre compte dont le tarif permet ce test.',PAYMENT_TEST_DATE:'Choisissez un créneau fictif entre une heure et 90 jours à partir de maintenant.',PAYMENT_TEST_PENDING:'Un essai reste en attente. Vérifiez-le ou annulez-le avant d’en créer un autre.',PAYMENT_TEST_LIMIT:'La limite de dix essais quotidiens est atteinte.',PAYMENT_TEST_CHANGED:'Cet essai a changé. Actualisez son état.',PAYMENT_TEST_MISMATCH:'Le paiement reçu doit être vérifié.',WEBHOOK_REQUIRED:'Le retour de paiement Stripe doit être configuré avant de lancer un essai.',STRIPE_INCOMPLETE:'Terminez la configuration du compte Stripe de test.',UNAVAILABLE:'Le service ne peut pas confirmer cette opération. Vérifiez l’essai avant de recommencer.'};
Object.assign(errors,{STRIPE_CONNECTION_UNAVAILABLE:'La connexion au compte Stripe ne peut pas être finalisée pour le moment.',STRIPE_KEY_INVALID:'Stripe refuse la clé de test configurée par Naïtea. Vérifiez cette clé dans Cloudflare.',STRIPE_PERMISSIONS:'La clé Stripe de test ne permet pas cette opération. Vérifiez ses autorisations dans Stripe.',STRIPE_REQUEST_CONFLICT:'Stripe signale un conflit sur la demande de connexion. Conservez la référence affichée pour vérification.'});
const publicTrial=r=>({id:r.id,title:r.title,starts_at:r.starts_at,duration_minutes:r.duration_minutes,total_cents:r.total_cents,amount_cents:r.amount_cents,scenario:r.scenario,state:r.state,refund_status:r.refund_status,mail_state:r.mail_state,refund_mail_state:r.refund_mail_state||'not_requested',expires_at:r.expires_at});
function validTrial(r,owner){
 if(!plain(r)||!UUID.test(r.id||'')||!UUID.test(r.professional_id||'')||owner&&r.professional_id!==owner||!ACCOUNT.test(r.stripe_account||'')||r.session_id!==null&&!SESSION.test(r.session_id||'')||!['prepared','creating','pending','paid','expired','failed'].includes(r.state)||r.state==='paid'&&!PI.test(r.payment_intent||'')||!Number.isSafeInteger(r.total_cents)||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<50||r.amount_cents>r.total_cents||r.total_cents>10000000||!Number.isFinite(Date.parse(r.created_at))||!Number.isFinite(Date.parse(r.expires_at))||typeof r.recipient!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.recipient)||typeof r.send_email!=='boolean')throw Error('Invalid trial');return r;
}
function validAccount(a,id){if(a?.id!==id||a.livemode!==false||a.dashboard!=='full'||a.defaults?.responsibilities?.fees_collector!=='stripe'||a.defaults?.responsibilities?.losses_collector!=='stripe'||!a.configuration?.merchant)throw Error('Invalid account');return a.configuration.merchant.capabilities?.card_payments?.status==='active';}
function validSession(s,r){return s?.livemode===false&&SESSION.test(s.id||'')&&s.mode==='payment'&&s.currency==='eur'&&s.amount_total===r.amount_cents&&s.client_reference_id===r.id&&s.metadata?.naitea_kind===KIND&&s.metadata?.naitea_trial_id===r.id;}
export function familyTrialCheckoutParams(r,origin){
 validTrial(r);const back=origin+'/paiements-test?retour='+r.id;
 return new URLSearchParams({mode:'payment',locale:'fr',success_url:back,cancel_url:back+'&annule=1',expires_at:String(Math.floor(Date.parse(r.expires_at)/1000)),customer_email:r.recipient,client_reference_id:r.id,'metadata[naitea_kind]':KIND,'metadata[naitea_trial_id]':r.id,'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'eur','line_items[0][price_data][unit_amount]':String(r.amount_cents),'line_items[0][price_data][product_data][name]':r.scenario==='deposit'?'Acompte de démonstration Naïtea':'Rendez-vous de démonstration Naïtea','adaptive_pricing[enabled]':'false',integration_identifier:'naitea-family-test-qtsvlmzn'});
}
function clients(c,fetchImpl,trace={}){
 const read=async r=>{const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,524288)));if(!r.ok){const code=Object.hasOwn(errors,value?.message)?value.message:'UNAVAILABLE';throw Object.assign(Error(code),{code});}return value;};
 const sendRPC=(name,args,bearer,timeout=15000)=>fetchImpl(c.url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(timeout),headers:{apikey:bearer?c.publishableKey:c.service,...(bearer?{Authorization:'Bearer '+bearer}:{}),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args)}).then(read);
 const resetStripeTrace=()=>{trace.stripeStatus=null;trace.stripeRequestId=null;trace.stripeCode=null;trace.stripeParameter=null;trace.stripeMessage=null;trace.stripeReason=null;};
 const rpc=(name,args,bearer)=>{trace.stage=name==='naitea_payment_test_workspace'?'WORKSPACE_READ':args.p_action==='account_bind'?'ACCOUNT_BIND':'TRIAL_STORAGE';resetStripeTrace();return sendRPC(name,args,bearer);};
 const connectionDiagnostic=async(owner,connected=false)=>{try{return await sendRPC('naitea_payment_test_connection_diagnostic',{p_owner:owner,p_input:{stage:connected?'CONNECTED':trace.stage,status:connected?null:trace.stripeStatus??null,code:connected?null:trace.stripeCode??null,parameter:connected?null:trace.stripeParameter??null,message:connected?null:trace.stripeMessage??null,requestId:connected?null:trace.stripeRequestId??null}},undefined,3000);}catch{return false;}};
 const worker=(action,owner,id,input={})=>rpc('naitea_payment_test_worker',{p_action:action,p_owner:owner,p_id:id,p_input:input});
 const stripe=async(path,{params,json,idempotency,account}={})=>{
  trace.stage=path==='/v2/core/accounts'?'STRIPE_CREATE':path.startsWith('/v2/core/accounts/')?'STRIPE_STATUS':path==='/v2/core/account_links'?'STRIPE_ONBOARDING':'STRIPE_PAYMENT';resetStripeTrace();
  const r=await fetchImpl('https://api.stripe.com'+path,{method:params||json?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+c.key,'Stripe-Version':STRIPE_SANDBOX_VERSION,Accept:'application/json',...(account?{'Stripe-Account':account}:{}),...(idempotency?{'Idempotency-Key':idempotency}:{}),...(params||json?{'Content-Type':json?'application/json':'application/x-www-form-urlencoded'}:{})},...(params||json?{body:json?JSON.stringify(json):params}:{})});
  trace.stripeStatus=r.status;const reference=r.headers.get('request-id');if(/^req_[A-Za-z0-9]{1,100}$/.test(reference||''))trace.stripeRequestId=reference;
  let value,body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,524288));value=JSON.parse(body);}catch{if(!r.ok)trace.stripeMessage=redactStripeConnectionMessage(body,[c.key,c.service,c.webhook,c.brevo]);throw Object.assign(Error('Invalid Stripe response'),{code:r.status===401?'STRIPE_KEY_INVALID':r.status===403?'STRIPE_PERMISSIONS':'UNAVAILABLE'});}
  if(!r.ok){const detail=stripeConnectionError(value,[c.key,c.service,c.webhook,c.brevo]);trace.stripeCode=detail.code;trace.stripeParameter=detail.parameter;trace.stripeMessage=detail.message;trace.stripeReason=detail.reason;}
  if(!r.ok)throw Object.assign(Error('Stripe unavailable'),{code:r.status===401?'STRIPE_KEY_INVALID':r.status===403?'STRIPE_PERMISSIONS':r.status===409?'STRIPE_REQUEST_CONFLICT':'UNAVAILABLE',definiteRejection:[400,401,403,404].includes(r.status)&&['invalid_request_error','authentication_error','permission_error'].includes(value?.error?.type)});return value;
 };
 const mailResult=(owner,id,result)=>rpc('naitea_payment_test_mail_result',{p_owner:owner,p_id:id,p_state:result.state,p_diagnostic:result.diagnostic});
 const refundMail=(action,row,input={})=>rpc('naitea_payment_test_refund_mail',{p_action:action,p_owner:row.professional_id,p_id:row.id,p_input:input});
 return{rpc,worker,stripe,connectionDiagnostic,fetchImpl,mailResult,refundMail};
}
async function sendConfirmation(c,client,row){
 if(!row.send_email||row.mail_state!=='waiting'||row.refund_status==='succeeded')return row;
 let claim;try{claim=await client.worker('mail_claim',row.professional_id,row.id);}catch{return row;}if(!claim)return row;validTrial(claim,row.professional_id);
 const result=await sendPaymentTrialEmail(c,claim,client.fetchImpl);
 try{return validTrial(await client.mailResult(row.professional_id,row.id,result),row.professional_id);}catch{return {...claim,mail_state:'uncertain'};}
}
async function sendRefundConfirmation(c,client,row){
 if(row.refund_status!=='succeeded'||row.refund_mail_state!=='waiting')return row;
 let claim;try{claim=await client.refundMail('claim',row);}catch{return row;}if(!claim||claim.refund_mail_state!=='sending'||!UUID.test(claim.refund_mail_id||''))return row;validTrial(claim,row.professional_id);
 const result=await sendPaymentTrialEmail({...c,event:'refunded'},{...claim,mail_id:claim.refund_mail_id},client.fetchImpl);
 try{return validTrial(await client.refundMail('result',claim,{state:result.state,diagnostic:result.diagnostic}),row.professional_id);}catch{return{...claim,refund_mail_state:'uncertain'};}
}
async function settle(c,client,row,s,outcome){
 if(!validSession(s,row)||s.id!==row.session_id&&row.session_id!==null)throw Error('Payment mismatch');
 const paymentIntent=typeof s.payment_intent==='string'?s.payment_intent:s.payment_intent?.id;
 if(outcome==='paid'&&!PI.test(paymentIntent||''))throw Error('Missing payment intent');
 const saved=validTrial(await client.worker('settle',null,row.id,{account:row.stripe_account,session:s.id,amount:s.amount_total,currency:s.currency,outcome,paymentIntent:outcome==='paid'?paymentIntent:null}),row.professional_id);
 return sendConfirmation(c,client,saved);
}
async function accountStatus(client,id){
 if(!ACCOUNT.test(id||''))throw Error('Invalid account');
 const q=new URLSearchParams({'include[0]':'configuration.merchant','include[1]':'defaults','include[2]':'requirements'}),account=await client.stripe('/v2/core/accounts/'+id+'?'+q);return validAccount(account,id);
}
async function recover(c,client,row,{expire=false,now=Date.now()}={}){
 if(['paid','expired','failed'].includes(row.state)){
  if(row.refund_id&&(row.refund_status==='pending'||row.refund_mail_state==='waiting'))row=await refreshRefund(c,client,row);
  return {row:await sendConfirmation(c,client,row)};
 }
 if(row.state==='prepared'){
  if(expire)row=validTrial(await client.worker('cancel_prepared',row.professional_id,row.id),row.professional_id);
  return{row};
 }
 let s;
 if(row.session_id)s=await client.stripe('/v1/checkout/sessions/'+row.session_id,{account:row.stripe_account});
 else{
  const q=new URLSearchParams({limit:'20','created[gte]':String(Math.floor(Date.parse(row.created_at)/1000)-120),'created[lte]':String(Math.ceil(Date.parse(row.expires_at)/1000)+120)}),list=await client.stripe('/v1/checkout/sessions?'+q,{account:row.stripe_account});
  if(!Array.isArray(list?.data)||list.data.length>20||list.has_more!==false||list.data.some(x=>x.livemode!==false||!SESSION.test(x.id||'')))throw Error('Incomplete payment search');
  const matches=list.data.filter(x=>x.client_reference_id===row.id||x.metadata?.naitea_trial_id===row.id);
  if(matches.length>1)throw Error('Ambiguous payment');
  if(!matches.length){if(expire&&now>Date.parse(row.expires_at)+60000)row=validTrial(await client.worker('clear_missing',row.professional_id,row.id),row.professional_id);return{row};}
  s=matches[0];if(!validSession(s,row))throw Error('Payment mismatch');row=validTrial(await client.worker('bind',row.professional_id,row.id,{session:s.id}),row.professional_id);
 }
 if(!validSession(s,row)||s.id!==row.session_id)throw Error('Payment mismatch');
 if(expire&&s.status==='open'&&s.payment_status==='unpaid')s=await client.stripe('/v1/checkout/sessions/'+s.id+'/expire',{account:row.stripe_account,params:new URLSearchParams(),idempotency:'naitea-trial-expire-'+row.id});
 if(!validSession(s,row)||s.id!==row.session_id)throw Error('Payment mismatch');
 const outcome=paymentOutcome('checkout.session.expired',s);if(outcome)return{row:await settle(c,client,row,s,outcome)};
 const url=s.status==='open'&&s.payment_status==='unpaid'?checkoutURL(s.url):null;return{row,url};
}
function checkoutURL(value){const url=new URL(value);if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Invalid checkout URL');return url.href;}
async function refreshRefund(c,client,row,requestMail=false){
 const r=await client.stripe('/v1/refunds/'+row.refund_id,{account:row.stripe_account});return saveRefund(c,client,row,r,false,requestMail);
}
async function saveRefund(c,client,row,r,event=false,requestMail=false){
 if(!REFUND.test(r?.id||'')||r.payment_intent!==row.payment_intent||r.amount!==row.amount_cents||r.currency!=='eur'||!['pending','succeeded','failed','canceled'].includes(r.status)||row.refund_id&&row.refund_id!==r.id)throw Error('Refund mismatch');
 let saved=validTrial(await client.worker(event?'refund_event':'refund',event?null:row.professional_id,row.id,{refund:r.id,status:r.status,...(event?{account:row.stripe_account}:{})}),row.professional_id);
 if(requestMail&&['pending','succeeded'].includes(r.status))try{saved=validTrial(await client.refundMail('request',saved),row.professional_id);}catch{return saved;}
 return r.status==='succeeded'?sendRefundConfirmation(c,client,saved):saved;
}
export function createFamilyPaymentTestHandler({fetchImpl=globalThis.fetch,now=Date.now}={}){
 return async(request,env={})=>{
  const url=new URL(request.url),c=stripeSandboxConfig(env),auth=request.headers.get('authorization')||'';
  const respond=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
  const trace={stage:'AUTH',authorized:false,stripeStatus:null,stripeRequestId:null};
  const fail=(status,code)=>respond(status,{code,error:code==='STRIPE_CONNECTION_UNAVAILABLE'&&trace.stripeReason?trace.stripeReason:errors[code]||errors.UNAVAILABLE,...(trace.authorized&&status>=500?{diagnostic:{stage:trace.stage,...(Number.isInteger(trace.stripeStatus)?{stripe_status:trace.stripeStatus}:{}),...(trace.stripeRequestId?{stripe_request_id:trace.stripeRequestId}:{}),...(trace.stripeCode?{stripe_error_code:trace.stripeCode}:{}),...(trace.stripeParameter?{stripe_parameter:trace.stripeParameter}:{})}}:{})});
  if(!c)return request.method==='GET'&&!auth?respond(200,{available:false}):fail(423,'PAYMENT_TEST_DISABLED');
  if(url.origin!==c.origin||url.search||!['GET','POST'].includes(request.method)||request.headers.get('sec-fetch-site')==='cross-site')return fail(400,'INVALID_REQUEST');
  if(request.method==='GET'&&!auth)return respond(200,{available:true,familyCheckout:familyCheckoutEnabled(env),giftCheckout:giftCheckoutEnabled(env)});
  if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8200)return fail(401,'AUTH_REQUIRED');
  if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||(request.headers.get('content-type')||'').split(';')[0].trim()!=='application/json'))return fail(403,'INVALID_REQUEST');
  let input={action:'read'};
  try{if(request.method==='POST'){
   input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,2048)));
   const keys={connect:['action'],create:['action','serviceId','scenario','startsAt','requestId','sendEmail'],refresh:['action','trialId'],expire:['action','trialId'],refund:['action','trialId'],refund_email:['action','trialId']};
   if(!plain(input)||!Object.hasOwn(keys,input.action)||!exact(input,keys[input.action])||input.trialId&&!UUID.test(input.trialId)||input.action==='create'&&(!UUID.test(input.serviceId||'')||!UUID.test(input.requestId||'')||!['full','deposit'].includes(input.scenario)||typeof input.sendEmail!=='boolean'||typeof input.startsAt!=='string'||!Number.isFinite(Date.parse(input.startsAt))))return fail(400,'INVALID_REQUEST');
  }}catch{return fail(400,'INVALID_REQUEST');}
  const client=clients(c,fetchImpl,trace);let verifiedOwner=null;
  try{
   const verified=await fetchImpl(c.url+'/auth/v1/user',{method:'GET',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{apikey:c.publishableKey,Authorization:auth}});
   if(!verified.ok){verified.body?.cancel().catch(()=>{});return fail(401,'AUTH_REQUIRED');}
   const user=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(verified,65536)));if(!UUID.test(user?.id||'')||user.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
   trace.authorized=true;verifiedOwner=user.id;
   const workspace=await client.rpc('naitea_payment_test_workspace',{p_action:'read',p_input:{}},auth.slice(7));
   if(workspace?.owner!==user.id||!Array.isArray(workspace.services)||!Array.isArray(workspace.trials)||workspace.account!==null&&!ACCOUNT.test(workspace.account||''))throw Error('Workspace mismatch');
   const ready=workspace.account?await accountStatus(client,workspace.account):false;
   if(input.action==='read'){
    const services=workspace.services.map(s=>{if(!UUID.test(s.id||'')||typeof s.title!=='string'||s.title.length>120||!Number.isSafeInteger(s.price_cents)||s.price_cents<50||s.price_cents>10000000||!Number.isInteger(s.duration_minutes))throw Error('Invalid catalogue');return{id:s.id,title:s.title,price_cents:s.price_cents,duration_minutes:s.duration_minutes};});
    const trials=workspace.trials.map(t=>{if(!UUID.test(t.id||'')||!Number.isSafeInteger(t.amount_cents)||!Number.isSafeInteger(t.total_cents)||t.amount_cents<50||t.amount_cents>t.total_cents||typeof t.title!=='string'||t.title.length>120||!['prepared','creating','pending','paid','expired','failed'].includes(t.state))throw Error('Invalid trials');return publicTrial(t);});
    return respond(200,{owner:user.id,status:workspace.account?ready?'ready':'incomplete':'not_connected',webhookReady:!!c.webhook,emailReady:typeof c.brevo==='string'&&c.brevo.length>=10&&/^[^\s@]+@naitea\.fr$/.test(c.sender||''),services,trials});
   }
   if(input.action==='connect'){
    if(ready){await client.connectionDiagnostic(user.id,true);return respond(200,{status:'ready'});}let account=workspace.account;
    if(!account){const a=await client.stripe('/v2/core/accounts',{idempotency:'naitea-test-connect-v2-'+user.id,json:{identity:{country:'FR'},dashboard:'full',configuration:{merchant:{capabilities:{card_payments:{requested:true}}}},defaults:{currency:'eur',responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},include:['configuration.merchant','defaults']}});if(!ACCOUNT.test(a?.id||'')||a.livemode!==false)throw Error('Account mismatch');const saved=await client.worker('account_bind',user.id,null,{account:a.id});if(saved?.account!==a.id)throw Error('Account binding failed');account=a.id;if(await accountStatus(client,account)){await client.connectionDiagnostic(user.id,true);return respond(200,{status:'ready'});}}
    const back=c.origin+'/paiements-test',link=await client.stripe('/v2/core/account_links',{json:{account,use_case:{type:'account_onboarding',account_onboarding:{collection_options:{fields:'eventually_due'},refresh_url:back,return_url:back}}}}),target=new URL(link.url);if(!['https://connect.stripe.com','https://accounts.stripe.com'].includes(target.origin)||target.username||target.password)throw Error('Invalid onboarding URL');await client.connectionDiagnostic(user.id,true);return respond(200,{status:'incomplete',url:target.href});
   }
   if(!c.webhook)return fail(423,'WEBHOOK_REQUIRED');
   if(input.action==='create'){
    if(!ready)return fail(409,'STRIPE_INCOMPLETE');
    const result=await client.rpc('naitea_payment_test_workspace',{p_action:'prepare',p_input:{service:input.serviceId,scenario:input.scenario,startsAt:input.startsAt,requestId:input.requestId,sendEmail:input.sendEmail}},auth.slice(7));
    if(result?.owner!==user.id)throw Error('Wrong trial owner');let row=validTrial(result.trial,user.id);if(row.stripe_account!==workspace.account)throw Error('Wrong trial account');
    if(row.session_id){const current=await recover(c,client,row);return respond(200,{trial:publicTrial(current.row),...(current.url?{url:current.url}:{})});}
    row=validTrial(await client.worker('claim',user.id,row.id),user.id);if(row.stripe_account!==workspace.account)throw Error('Trial account changed');if(row.state!=='creating'||Date.parse(row.expires_at)<=now())return fail(409,'PAYMENT_TEST_CHANGED');
    let s;try{s=await client.stripe('/v1/checkout/sessions',{account:row.stripe_account,params:familyTrialCheckoutParams(row,c.origin),idempotency:'naitea-family-trial-'+row.id});}catch(e){if(e.definiteRejection)await client.worker('abort',user.id,row.id);throw e;}
    if(!validSession(s,row)||s.status!=='open')throw Error('Session mismatch');const target=checkoutURL(s.url);row=validTrial(await client.worker('bind',user.id,row.id,{session:s.id}),user.id);return respond(200,{trial:publicTrial(row),url:target});
   }
   let row=validTrial(await client.worker('get',user.id,input.trialId),user.id);if(row.stripe_account!==workspace.account)throw Error('Trial account changed');
   if(input.action==='refund_email'){
    if(row.state!=='paid'||row.refund_status!=='succeeded'||!REFUND.test(row.refund_id||''))return fail(409,'PAYMENT_TEST_CHANGED');
    const refund=await client.stripe('/v1/refunds/'+row.refund_id,{account:row.stripe_account});if(refund?.status!=='succeeded')return fail(409,'PAYMENT_TEST_CHANGED');
    row=await saveRefund(c,client,row,refund,false,true);return respond(200,{trial:publicTrial(row)});
   }
   if(input.action==='refund'){
    if(row.state!=='paid'||!PI.test(row.payment_intent||''))return fail(409,'PAYMENT_TEST_CHANGED');
    if(row.refund_id)row=await refreshRefund(c,client,row,true);else{
     const session=await client.stripe('/v1/checkout/sessions/'+row.session_id,{account:row.stripe_account});if(!validSession(session,row)||session.id!==row.session_id||session.payment_status!=='paid'||session.payment_intent!==row.payment_intent)throw Error('Payment mismatch');
     row=await saveRefund(c,client,row,await client.stripe('/v1/refunds',{account:row.stripe_account,params:new URLSearchParams({payment_intent:row.payment_intent,amount:String(row.amount_cents),'metadata[naitea_trial_id]':row.id}),idempotency:'naitea-family-trial-refund-'+row.id}),false,true);
    }
    return respond(200,{trial:publicTrial(row)});
   }
   const current=await recover(c,client,row,{expire:input.action==='expire',now:now()});return respond(200,{trial:publicTrial(current.row),...(current.url&&input.action!=='expire'?{url:current.url}:{})});
  }catch(e){if(input.action==='connect'&&verifiedOwner&&['STRIPE_CREATE','STRIPE_STATUS','STRIPE_ONBOARDING'].includes(trace.stage))await client.connectionDiagnostic(verifiedOwner);let code=Object.hasOwn(errors,e.code)?e.code:'UNAVAILABLE';if(code==='UNAVAILABLE'&&input.action==='connect')code='STRIPE_CONNECTION_UNAVAILABLE';return fail(code==='AUTH_REQUIRED'?401:code==='PAYMENT_TEST_FORBIDDEN'?403:code==='INVALID_REQUEST'?400:['UNAVAILABLE','STRIPE_CONNECTION_UNAVAILABLE','STRIPE_KEY_INVALID','STRIPE_PERMISSIONS','STRIPE_REQUEST_CONFLICT'].includes(code)?503:409,code);}
 };
}
export function createFamilyPaymentTestWebhook({fetchImpl=globalThis.fetch,now=Date.now}={}){
 return async(request,env={})=>{
  const c=stripeSandboxConfig(env),respond=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});if(!c?.webhook)return respond(423,{error:'PAYMENT_TEST_DISABLED'});
  if(request.method!=='POST'||new URL(request.url).search)return respond(405,{error:'METHOD_NOT_ALLOWED'});
  let raw,event;try{raw=await bytes(request,262144);if(!await verifyStripeSignature(raw,request.headers.get('stripe-signature'),c.webhook,Math.floor(now()/1000)))return respond(400,{error:'INVALID_SIGNATURE'});event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return respond(400,{error:'INVALID_EVENT'});}
  const s=event.data?.object;if(event.livemode!==false||!ACCOUNT.test(event.account||''))return respond(400,{error:'INVALID_EVENT'});
  if(s?.metadata?.naitea_kind===FAMILY_CHECKOUT_KIND)return familyCheckoutWebhook(event,env,fetchImpl);
  if(s?.metadata?.naitea_kind===GIFT_CHECKOUT_KIND)return giftCheckoutWebhook(event,env,fetchImpl);
  if(['refund.created','refund.updated','refund.failed'].includes(event.type)){
   if(!UUID.test(s?.metadata?.naitea_trial_id||'')||!REFUND.test(s?.id||''))return respond(200,{received:true,ignored:true});
   const client=clients(c,fetchImpl);
   try{const row=await client.worker('event_get',null,s.metadata.naitea_trial_id,{account:event.account});if(!row)return respond(200,{received:true,ignored:true});validTrial(row);if(row.state!=='paid')throw Error('Trial not paid');const actual=await client.stripe('/v1/refunds/'+s.id,{account:event.account});if(actual.id!==s.id)throw Error('Refund mismatch');await saveRefund(c,client,row,actual,true);return respond(200,{received:true});}catch{return respond(503,{error:'PAYMENT_TEST_UNAVAILABLE'});}
  }
  if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type)||s?.metadata?.naitea_kind!==KIND)return respond(200,{received:true,ignored:true});
  if(!UUID.test(s.metadata.naitea_trial_id||'')||!SESSION.test(s.id||''))return respond(400,{error:'INVALID_EVENT'});
  const client=clients(c,fetchImpl);
  try{const row=await client.worker('event_get',null,s.metadata.naitea_trial_id,{account:event.account});if(!row)return respond(200,{received:true,ignored:true});validTrial(row);
   const actual=await client.stripe('/v1/checkout/sessions/'+s.id,{account:event.account});if(actual.id!==s.id||!validSession(actual,row)||row.session_id&&row.session_id!==actual.id)throw Error('Payment mismatch');const outcome=paymentOutcome(event.type,actual);if(outcome)await settle(c,client,row,actual,outcome);return respond(200,{received:true,pending:!outcome});
  }catch{return respond(503,{error:'PAYMENT_TEST_UNAVAILABLE'});}
 };
}
