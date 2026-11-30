/* Billing details stay in this form only; no browser storage or public prefill. */
(function(){
 for(const form of document.querySelectorAll('.naitea-booking-form')){
  const toggle=form.querySelector('[data-billing-opposed]'),fields=form.querySelector('[data-billing-fields]');
  if(!toggle||!fields)continue;
  const update=()=>{fields.hidden=toggle.checked;for(const input of fields.querySelectorAll('input')){input.disabled=toggle.checked;input.required=!toggle.checked;}};
  toggle.addEventListener('change',update);update();
 }
})();
