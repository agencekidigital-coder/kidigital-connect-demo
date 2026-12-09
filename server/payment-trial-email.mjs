import {bytes,esc} from './public-workshop.mjs';
import {redactStripeConnectionMessage} from './stripe-connection-diagnostic.mjs';

// One provider attempt, following the same JSON transport as the verified
// founder email test. A timeout or an unreadable response never starts a retry.
export async function sendPaymentTrialEmail(config,trial,fetchImpl){
 const secrets=[config.brevo,config.key,config.service,config.webhook];
 const diagnostic=(stage,code,httpStatus=null,message=null)=>({stage,code,httpStatus,message:redactStripeConnectionMessage(message,secrets)?.slice(0,300)||null});
 if(typeof config.brevo!=='string'||config.brevo.length<10||!/^[^\s@]+@naitea\.fr$/i.test(config.sender||''))return{state:'failed',diagnostic:diagnostic('CONFIG','MAIL_CONFIG_INVALID')};
 let body,headers;
 try{
  const money=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}),date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(trial.starts_at));
  const cancelled=config.booking&&config.event==='cancelled',heading=config.booking?(cancelled?'Votre réservation de test est annulée':'Votre réservation de test est confirmée'):'Votre rendez-vous de test est confirmé';
  const text=heading+'.\n'+trial.title+'\n'+(config.booking?'Date du test : ':'Créneau fictif : ')+date+'\nPaiement de test : '+money.format(trial.amount_cents/100)+'\nSolde théorique : '+money.format(cancelled?0:(trial.total_cents-trial.amount_cents)/100)+'\n'+(config.booking?(cancelled?'Le paiement de test a été remboursé. Le créneau ou les places ont été libérés.':'Cette réservation de test apparaît dans l’agenda de la professionnelle. Aucun argent réel débité.'):'Aucun argent réel débité, aucun rendez-vous ajouté à votre agenda.');
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body style="background:#fef8ed;color:#590425;font-family:Arial,sans-serif"><main style="max-width:620px;margin:32px auto;padding:24px"><h1>'+esc(heading)+'</h1><p>'+esc(text).replace(/\n/g,'<br>')+'</p><p><a href="'+config.origin+'/paiements-test">Suivre mes tests</a> · <a href="'+config.origin+'/confidentialite">Confidentialité</a></p></main></body></html>';
  body=JSON.stringify({sender:{name:'Naïtea',email:config.sender},to:[{email:trial.recipient}],headers:{idempotencyKey:trial.mail_id},subject:config.booking?'Naïtea — '+(cancelled?'annulation':'confirmation')+' de votre réservation de test':'Naïtea — confirmation de votre rendez-vous de test',textContent:text,htmlContent:html.replace(/[^\x00-\x7F]/gu,c=>'&#'+c.codePointAt(0)+';')});
  headers=new Headers({'api-key':config.brevo,'Content-Type':'application/json',Accept:'application/json'});
 }catch(error){return{state:'failed',diagnostic:diagnostic('PREPARATION','MAIL_PREPARATION_FAILED',null,error?.message)};}
 let response;
 try{response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',headers,body,redirect:'manual',signal:AbortSignal.timeout(10000)});}
 catch(error){return{state:'uncertain',diagnostic:diagnostic('REQUEST',error?.name==='TimeoutError'||error?.name==='AbortError'?'MAIL_TIMEOUT':'MAIL_REQUEST_FAILED',null,error?.message)};}
 const status=response.status;
 try{
  if(status===201)return{state:'accepted',diagnostic:diagnostic('RESPONSE','MAIL_ACCEPTED',status)};
  let detail;
  try{detail=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,16384)));}catch{}
  if(status===400&&detail?.code==='duplicate_parameter')return{state:'accepted',diagnostic:diagnostic('RESPONSE','MAIL_ALREADY_REQUESTED',status)};
  const rejected=[400,401,402,403,404,422,429].includes(status);
  const code={401:'MAIL_KEY_REJECTED',402:'MAIL_CREDITS_REQUIRED',403:'MAIL_PERMISSION_REQUIRED',429:'MAIL_RATE_LIMITED'}[status]||(rejected?'MAIL_REJECTED':'MAIL_RESPONSE_UNCERTAIN');
  return{state:rejected?'failed':'uncertain',diagnostic:diagnostic('RESPONSE',code,status,typeof detail?.message==='string'?detail.message:null)};
 }finally{response.body?.cancel().catch(()=>{});}
}
