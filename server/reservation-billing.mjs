import {validBuyerAddress} from './test-invoice-model.mjs';

export const reservationBillingEnabled=env=>env.NAITEA_BOOKING_BILLING_ENABLED==='true';
export function reservationBillingFields(){
 return '<fieldset class="naitea-booking-conditional naitea-reservation-billing"><legend>Adresse de facturation</legend><p>Pour préparer votre facture, indiquez l’adresse du parent qui réserve. Elle reste privée et ne sert pas d’adresse de visite à domicile.</p><label class="naitea-booking-consent"><input type="checkbox" name="billing_opposed" value="yes" data-billing-opposed aria-controls="billing_address_fields"> Je m’oppose à communiquer mon adresse de facturation en tant que particulier.</label><div id="billing_address_fields" class="naitea-booking-grid" data-billing-fields><div class="field naitea-billing-street"><label for="billing_street">Adresse de facturation *</label><input id="billing_street" name="billing_street" autocomplete="billing street-address" maxlength="200" required></div><div class="field"><label for="billing_postal_code">Code postal *</label><input id="billing_postal_code" name="billing_postal_code" autocomplete="billing postal-code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></div><div class="field"><label for="billing_city">Ville *</label><input id="billing_city" name="billing_city" autocomplete="billing address-level2" maxlength="200" required></div><p class="fine">France. Les réservations de test sont limitées aux particuliers en France.</p></div></fieldset>';
}
export function readReservationBilling(form,required){
 const keys=['billing_street','billing_postal_code','billing_city','billing_opposed'];
 if([...form.keys()].some(k=>k.startsWith('billing_')&&!keys.includes(k))||keys.some(k=>form.getAll(k).length>1))throw Error('BILLING_INVALID');
 const present=keys.some(k=>form.has(k));
 if(!required){if(present)throw Error('BILLING_UNEXPECTED');return null;}
 const clean=key=>(form.get(key)||'').normalize('NFC').trim();
 if(form.has('billing_opposed')&&form.get('billing_opposed')!=='yes')throw Error('BILLING_INVALID');
 const address={street:clean('billing_street'),postalCode:clean('billing_postal_code'),city:clean('billing_city'),country:'France',addressOpposed:form.get('billing_opposed')==='yes'};
 if(!validBuyerAddress(address))throw Error('BILLING_INVALID');
 return address;
}
export const reserveWithBilling=(rpc,action,args,billing)=>rpc('naitea_reserve_with_billing',{p_action:action,p_args:args,p_billing:billing});
