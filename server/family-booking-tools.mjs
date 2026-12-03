import {bytes,esc,safeURL} from './public-workshop.mjs';
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const HEX=/^[a-f0-9]{64}$/;
export function familyRPC(config,fetchImpl){return async(name,args)=>{
 const response=await fetchImpl(config.url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{apikey:config.service,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args)});
 if(!response.ok){response.body?.cancel().catch(()=>{});throw Error('Family service unavailable');}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,262144)));
};}
export function validFamilyPolicy(policy){return policy&&HEX.test(policy.version||'')&&typeof policy.controller_name==='string'&&policy.controller_name.length>0&&policy.controller_name.length<=160&&typeof policy.contact_email==='string'&&policy.contact_email.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(policy.contact_email)&&typeof policy.cancellation==='string'&&policy.cancellation.length<=2000&&typeof policy.cancellation_url==='string'&&policy.cancellation_url.length<=1000&&(policy.cancellation||safeURL(policy.cancellation_url))&&/^\/professionnelle\/[a-z0-9]+(?:-[a-z0-9]+)*\/confidentialite$/.test(policy.notice_path||'');}
export async function familyContext(c,fetchImpl,kind,link){const context=await familyRPC(c,fetchImpl)('naitea_family_booking_context',{p_kind:kind,p_link:link});return context?.kind===kind&&UUID.test(context.offer_id||'')&&validFamilyPolicy(context.policy)?context:null;}
export function familyPolicyFields(policy){
 if(!validFamilyPolicy(policy))throw Error('Family policy unavailable');
 return '<section class="naitea-booking-policy"><h2>Annulation et données personnelles</h2>'+(policy.cancellation?'<p>'+esc(policy.cancellation).replace(/\r?\n/g,'<br>')+'</p>':'')+(safeURL(policy.cancellation_url)?'<p><a href="'+esc(safeURL(policy.cancellation_url))+'" target="_blank" rel="noreferrer">Lire les conditions d’annulation et de report</a></p>':'')+'<input type="hidden" name="policy_version" value="'+policy.version+'"><label class="naitea-booking-consent"><input type="checkbox" name="policy_ack" value="yes" required> J’accepte les conditions d’annulation et de report présentées.</label><p>Vos coordonnées sont utilisées par '+esc(policy.controller_name)+' pour organiser votre réservation. Aucun message commercial ne sera envoyé. <a href="'+esc(policy.notice_path)+'" target="_blank" rel="noreferrer">Utilisation de vos données et vos droits</a>.</p><p class="fine">Ne renseignez aucune information de santé. Le règlement s’effectue directement auprès de la professionnelle ; aucun paiement en ligne n’est effectué.</p></section>';
}
export function readVisitAddress(form,modality){
 const keys=['visit_street','visit_postal_code','visit_city'];
 if(modality!=='home'){if(keys.some(key=>form.get(key)))throw Error('Address not expected');return null;}
 const read=(key,max)=>{if(form.getAll(key).length!==1)throw Error('Address required');const value=(form.get(key)||'').normalize('NFC').trim();if(!value||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error('Address invalid');return value;};
 const address={street:read('visit_street',200),postalCode:read('visit_postal_code',5),city:read('visit_city',150),country:'France'};
 if(!/^\d{5}$/.test(address.postalCode))throw Error('Address invalid');return address;
}
export const visitAddressFields=()=>'<fieldset class="naitea-booking-conditional"><legend>Adresse du rendez-vous à domicile *</legend><p>Cette adresse est transmise uniquement à votre professionnelle pour préparer sa visite. Elle est distincte de l’adresse de facturation.</p><div class="naitea-booking-grid"><div class="field"><label for="visit_street">Adresse complète *</label><input id="visit_street" name="visit_street" autocomplete="street-address" maxlength="200" required></div><div class="field"><label for="visit_postal_code">Code postal *</label><input id="visit_postal_code" name="visit_postal_code" autocomplete="postal-code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></div><div class="field"><label for="visit_city">Ville *</label><input id="visit_city" name="visit_city" autocomplete="address-level2" maxlength="150" required></div></div></fieldset>';
