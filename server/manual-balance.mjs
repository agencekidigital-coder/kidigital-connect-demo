const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const cents=n=>Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000;
export const manualTargetFields='id,professional_id,workshop_booking_id,appointment_id,quoted_total_cents,manual_paid_cents,is_test';
export function declaredBalance(target,{owner,kind,bookingId,totalCents,onlinePaidCents,estimated=false}){
 if(!cents(totalCents)||!cents(onlinePaidCents)||onlinePaidCents>totalCents)throw Error('Invalid original balance');
 let total=totalCents,manual=0;
 if(target!=null){
  if(!target||Array.isArray(target)||!UUID.test(target.id||'')||target.professional_id!==owner||target.is_test!==true||!cents(target.quoted_total_cents)||target.quoted_total_cents<1||!cents(target.manual_paid_cents))throw Error('Invalid manual target');
  if((kind==='workshop'&&(target.workshop_booking_id!==bookingId||target.appointment_id!==null))||(kind==='appointment'&&(target.appointment_id!==bookingId||target.workshop_booking_id!==null)))throw Error('Invalid manual relation');
  if(!estimated&&target.quoted_total_cents!==totalCents)throw Error('Changed manual quote');
  total=target.quoted_total_cents;manual=target.manual_paid_cents;
  if(total<onlinePaidCents+manual)throw Error('Invalid declared total');
 }
 return {totalCents:total,onlinePaidCents,manualPaidCents:manual,paidCents:onlinePaidCents+manual,balanceDueCents:total-onlinePaidCents-manual,estimated:target==null&&estimated};
}
