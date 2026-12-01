(function(root,factory){
 'use strict';const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.NaiteaCohortMfa=value;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const name='Administration Naïtea',uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const messages={
  AUTH_REQUIRED:'Ta session a expiré. Reconnecte-toi à l’administration.',
  MFA_QR_INVALID:'Le QR code n’a pas pu être affiché. Actualise la page pour reprendre la configuration.',
  mfa_factor_name_conflict:'Une configuration est déjà en cours. Actualise cette page pour la reprendre.',
  mfa_totp_enroll_not_enabled:'La configuration par application est momentanément indisponible.',
  mfa_totp_verify_not_enabled:'La vérification par application est momentanément indisponible.',
  too_many_enrolled_mfa_factors:'Le nombre maximal d’applications est atteint. Contacte l’assistance.',
  MFA_UNAVAILABLE:'La configuration est momentanément indisponible. Réessaie dans quelques instants.',
  MFA_RATE_LIMIT:'Trop de tentatives. Patiente une minute avant de réessayer.'
 };
 function failure(code){return Object.assign(Error(messages[code]||messages.MFA_UNAVAILABLE),{code});}
 function providerFailure(error){
  if(error?.status===429||['over_request_rate_limit','over_mfa_rate_limit'].includes(error?.code))return failure('MFA_RATE_LIMIT');
  if(error?.status===401||['session_not_found','session_expired','bad_jwt'].includes(error?.code))return failure('AUTH_REQUIRED');
  return failure(Object.hasOwn(messages,error?.code)?error.code:'MFA_UNAVAILABLE');
 }
 function qrImage(value){
  if(typeof value!=='string'||value.length>512*1024)throw failure('MFA_QR_INVALID');
  const match=/^data:image\/svg\+xml(?:;utf-8|;charset=utf-8)?,([\s\S]+)$/i.exec(value);
  if(!match)throw failure('MFA_QR_INVALID');
  let svg=match[1];
  if(!svg.trimStart().startsWith('<')){try{svg=decodeURIComponent(svg);}catch{throw failure('MFA_QR_INVALID');}}
  if(!/^\s*(?:<\?xml[^>]*>\s*)?<svg(?:\s|>)/i.test(svg))throw failure('MFA_QR_INVALID');
  // The SDK returns literal SVG in a data URL. Escape #, %, Unicode and newlines
  // before assigning an inert <img> source; never put the SVG in the document.
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 }
 function factors(data){return [...(Array.isArray(data?.all)?data.all:[]),...(Array.isArray(data?.totp)?data.totp:[])];}
 async function enroll(auth,checkCurrent=()=>{}){
  try{
   checkCurrent();const user=await auth.getUser();checkCurrent();
   if(user.error||!uuid.test(user.data?.user?.id||'')||user.data.user.is_anonymous)throw failure('AUTH_REQUIRED');
   const listed=await auth.mfa.listFactors();checkCurrent();if(listed.error)throw providerFailure(listed.error);
   const all=factors(listed.data),verified=all.find(f=>f.factor_type==='totp'&&f.status==='verified'&&uuid.test(f.id||''));
   if(verified)return{kind:'verify',factorId:verified.id};
   // Supabase's `totp` list contains only verified factors. Abandoned enrollments
   // are in `all`; discard only this screen's unverified setup on an explicit click.
   const stale=[...new Set(all.filter(f=>f.factor_type==='totp'&&f.status==='unverified'&&f.friendly_name===name&&uuid.test(f.id||'')).map(f=>f.id))];
   for(const factorId of stale){checkCurrent();const removed=await auth.mfa.unenroll({factorId});checkCurrent();if(removed.error)throw providerFailure(removed.error);}
   const result=await auth.mfa.enroll({factorType:'totp',friendlyName:name});checkCurrent();if(result.error)throw providerFailure(result.error);
   const data=result.data;if(!uuid.test(data?.id||'')||data.type!=='totp'||typeof data.totp?.secret!=='string'||!/^[A-Z2-7]{16,128}$/.test(data.totp.secret))throw failure('MFA_QR_INVALID');
   return{kind:'enroll',factorId:data.id,qr:qrImage(data.totp.qr_code),secret:data.totp.secret};
  }catch(error){if(error?.message==='STALE')throw error;throw providerFailure(error);}
 }
 return{enroll,qrImage};
});
