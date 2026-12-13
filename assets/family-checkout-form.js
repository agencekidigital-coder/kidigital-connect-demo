(function(){
 'use strict';
 for(const form of document.querySelectorAll('form')){
  const acknowledgement=form.querySelector('[name="payment_test_ack"]');if(!acknowledgement)continue;
  const label=acknowledgement.closest('label');
  const update=()=>{const gift=form.dataset.giftActive==='1',selection=form.querySelector(gift?'[name="gift_balance_method"]:checked,[name="gift_balance_method"][type="hidden"]':'[name="payment_method"]:checked,[name="payment_method"][type="hidden"]'),online=selection?.value==='online';
   const billing=form.querySelector('[data-family-billing]');if(billing){billing.hidden=!online;billing.disabled=!online;}
   if(gift)return;label.hidden=!online;acknowledgement.disabled=!online;acknowledgement.required=online;if(!online)acknowledgement.checked=false;
  };
  form.addEventListener('change',update);update();
 }
})();
