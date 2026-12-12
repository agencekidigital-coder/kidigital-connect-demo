(function(){
 'use strict';
 for(const form of document.querySelectorAll('form')){
  const acknowledgement=form.querySelector('[name="payment_test_ack"]');if(!acknowledgement)continue;
  const label=acknowledgement.closest('label');
  const update=()=>{if(form.dataset.giftActive==='1')return;const selection=form.querySelector('[name="payment_method"]:checked,[name="payment_method"][type="hidden"]'),online=selection?.value==='online';label.hidden=!online;acknowledgement.disabled=!online;acknowledgement.required=online;if(!online)acknowledgement.checked=false;};
  form.addEventListener('change',update);update();
 }
})();
