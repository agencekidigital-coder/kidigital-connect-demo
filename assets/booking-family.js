(function(){
 for(const toggle of document.querySelectorAll('[data-family-toggle]')){
  const target=document.getElementById(toggle.dataset.familyToggle);
  if(!target)continue;
  const update=()=>{target.hidden=!toggle.checked;target.disabled=!toggle.checked;};
  toggle.addEventListener('change',update);update();
 }
 const panel=document.querySelector('.naitea-workshop-payment');
 const seats=document.getElementById('seats');
 const amount=panel?.querySelector('[data-workshop-payment-amount]');
 if(!seats||!amount)return;

 const unit=Number(panel.dataset.unit),price=Number(panel.dataset.total);
 const label=panel.querySelector('[data-workshop-payment-label]');
 const total=panel.querySelector('[data-workshop-payment-total]');
 const balance=panel.querySelector('[data-workshop-payment-balance]');
 const chooseMethod=Boolean(panel.querySelector('input[type=radio][name=payment_method]'));
 const methods={
  online:'Montant à régler maintenant',
  onsite:'À régler le jour de l’atelier'
 };
 const currency=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'});
 const update=()=>{
  const count=Number(seats.value);
  amount.textContent=currency.format(unit*count/100);
  if(balance){
   total.textContent=currency.format(price*count/100);
   balance.textContent=currency.format((price-unit)*count/100);
  }
  if(chooseMethod){
   const method=panel.querySelector('[name=payment_method]:checked')?.value;
   label.textContent=methods[method]??'Tarif total de l’atelier';
  }
 };
 seats.addEventListener('change',update);
 panel.addEventListener('change',update);
 update();
})();
