/* Private financial read model. No invoice issuance or payment mutation. */
(function(root){
'use strict';
const Period=typeof module==='object'&&module.exports?require('./finance-period.js'):root.NaiteaFinancePeriod;
const ZONE='Europe/Paris',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SUMMARY_KEYS=['receivedCents','depositsReceivedCents','paymentCount','bookedCents','confirmedCount','paidForBookingsCents','balanceDueCents','depositBalanceCents','onsiteDueCents','balanceCount','estimatedCount','importedCents','undatedImportedCents'];
const money=value=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(value/100);
function monthNow(value=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:ZONE,year:'numeric',month:'2-digit'}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month;}
function moveMonth(value,amount){if(!/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(value)||!Number.isInteger(amount))throw Error('Invalid month');const d=new Date(value+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+amount);return d.toISOString().slice(0,7);}
const monthLabel=value=>new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:ZONE}).format(new Date(value+'-01T12:00:00Z'));
const dateLabel=value=>new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:ZONE}).format(new Date(value));
const receiptDate=value=>new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
function validatePayload(p,owner,selection){
 const matching=typeof selection==='string'?p?.month===selection:p?.period?.from===selection.from&&p?.period?.to===selection.to;
 if(!p||p.ownerId!==owner||p.mode!=='test'||!matching||!p.summary||SUMMARY_KEYS.some(k=>!Number.isSafeInteger(p.summary[k])||p.summary[k]<0)||typeof p.paymentsHasMore!=='boolean'||typeof p.balancesHasMore!=='boolean')throw Error('Invalid summary');
 const s=p.summary;
 if(s.collectedCents!==undefined&&(!Number.isSafeInteger(s.collectedCents)||s.collectedCents!==s.receivedCents+(s.manualReceivedCents||0)))throw Error('Invalid collected amount');
 if(s.bookedCents!==s.paidForBookingsCents+s.balanceDueCents||s.balanceDueCents!==s.depositBalanceCents+s.onsiteDueCents||s.depositsReceivedCents>s.receivedCents||s.estimatedCount>s.confirmedCount)throw Error('Invalid totals');
 for(const [key,count] of [['payments',s.paymentCount],['balances',s.balanceCount]]){
  if(!Array.isArray(p[key])||p[key].length>100||p[key].length>count||p[key+'HasMore']!==(count>p[key].length))throw Error('Incomplete list');
  const ids=new Set();
  for(const row of p[key]){
   if(!row||!['workshop','appointment'].includes(row.kind)||!UUID.test(row.bookingId||'')||row.id!==row.kind+':'+row.bookingId||ids.has(row.id)||typeof row.title!=='string'||!row.title.trim()||row.title.length>250||typeof row.startsAt!=='string'||!Number.isFinite(Date.parse(row.startsAt))||['totalCents','paidCents','balanceDueCents'].some(k=>!Number.isSafeInteger(row[k])||row[k]<0)||row.totalCents!==row.paidCents+row.balanceDueCents||typeof row.estimated!=='boolean')throw Error('Invalid row');
   if(row.familyName!==undefined&&(typeof row.familyName!=='string'||row.familyName.length>200))throw Error('Invalid family name');
   if(row.onlinePaidCents!==undefined&&(!Number.isSafeInteger(row.onlinePaidCents)||!Number.isSafeInteger(row.manualPaidCents)||row.onlinePaidCents<0||row.manualPaidCents<0||row.paidCents!==row.onlinePaidCents+row.manualPaidCents))throw Error('Invalid paid amounts');
   if(key==='payments'&&(!Number.isSafeInteger(row.amountCents)||row.amountCents<50||row.amountCents!==(row.onlinePaidCents??row.paidCents)||typeof row.occurredAt!=='string'||!Number.isFinite(Date.parse(row.occurredAt))))throw Error('Invalid receipt');
   if(key==='balances'&&row.balanceDueCents<=0)throw Error('Invalid balance');
   ids.add(row.id);
  }
 }
 if(p.manualReceiptsAvailable===true||p.manualReceiptsEnabled===true){
  for(const k of ['manualReceivedCents','manualReceiptCount','manualEntryCount'])if(!Number.isSafeInteger(s[k])||s[k]<0)throw Error('Invalid declared total');
  if(!Array.isArray(p.manualEntries)||p.manualEntries.length>100||p.manualEntries.length>s.manualEntryCount||p.manualEntriesHasMore!==(s.manualEntryCount>p.manualEntries.length))throw Error('Incomplete manual history');
  const seen=new Set();for(const row of p.manualEntries){
   if(!row||!UUID.test(row.id||'')||seen.has(row.id)||!UUID.test(row.bookingId||'')||!['workshop','appointment'].includes(row.kind)||!['receipt','correction'].includes(row.type)||typeof row.title!=='string'||!row.title.trim()||row.title.length>250||typeof row.familyName!=='string'||row.familyName.length>200||!['cash','bank_transfer','cheque','card_terminal'].includes(row.method)||!Number.isSafeInteger(row.amountCents)||row.amountCents<1||!/^\d{4}-\d{2}-\d{2}$/.test(row.receivedOn||'')||!Number.isFinite(Date.parse(row.createdAt))||(row.reversedAt!==null&&!Number.isFinite(Date.parse(row.reversedAt))))throw Error('Invalid manual history');
   if(row.type==='correction'&&(!UUID.test(row.correctsId||'')||!['amount_error','date_error','method_error','duplicate','not_received'].includes(row.reason)||row.reversedAt!==null))throw Error('Invalid correction');
   if(row.type==='receipt'&&(row.reason!==null||row.correctsId!==null))throw Error('Invalid original receipt');
   seen.add(row.id);
  }
 }
 return p;
}
function create(deps){
 const browser=deps.browser||root,doc=deps.document||root.document,fetchImpl=deps.fetchImpl||((...args)=>browser.fetch(...args));
 let client=null,subscription=null,active=false,checked=false,enabled=false,started=false,destroyed=false,owner=null,loading=false,payload=null,notice='',generation=0,controller=null,poll=null,clientTimer=null,retryTimer=null,attempts=0;
 let month=monthNow(),tab='payments',kind='all',updatedAt=null;
 let periodType='month',anchor=Period.today(),periodFrom='',periodTo='';
 const selectedPeriod=()=>Period.selection(periodType,periodType==='month'?month+'-01':periodType==='last30'?Period.today():anchor,periodFrom,periodTo);
 const selection=()=>periodType==='month'?month:selectedPeriod();
 const periodQuery=()=>periodType==='month'?'month='+encodeURIComponent(month):new URLSearchParams(selectedPeriod()).toString();
 let invoicesConfigured=false,invoicesAvailable=false;
 const page=()=>!destroyed&&deps.isPage(),current=version=>page()&&active&&generation===version;
 const node=(tag,cls,value)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;};
 const button=(label,action)=>{const b=node('button','btn secondary',label);b.type='button';b.addEventListener('click',action);return b;};
 const manualEditor=root.NaiteaManualReceipts?.create({getClient:()=>client||deps.getClient(),getOwner:()=>owner,isCurrent:uid=>page()&&active&&owner===uid,onSaved:(message,receivedMonth)=>{month=receivedMonth;anchor=receivedMonth+'-01';periodType='month';tab='manualEntries';load(message).then(()=>doc.getElementById('naiteaFinanceReload')?.focus());},onRefresh:message=>load(message)});
 const invoiceEditor=root.NaiteaProInvoices?.create({getClient:()=>client||deps.getClient(),getOwner:()=>owner,isCurrent:uid=>page()&&active&&owner===uid,isWritable:()=>invoicesConfigured});
 function clear(){generation++;controller?.abort();controller=null;manualEditor?.reset();invoiceEditor?.reset();loading=false;payload=null;owner=null;updatedAt=null;notice='';browser.clearTimeout(retryTimer);retryTimer=null;}
 function connect(){
  const next=deps.getClient();if(!next)return false;
  if(client!==next){subscription?.unsubscribe();client=next;subscription=null;}
  if(!subscription){const r=client.auth.onAuthStateChange((event,session)=>{
   if(event==='INITIAL_SESSION')return;
   if(owner&&session?.user?.id===owner&&['TOKEN_REFRESHED','SIGNED_IN','USER_UPDATED'].includes(event))return;
   clear();month=monthNow();periodType='month';anchor=Period.today();periodFrom=periodTo='';tab='payments';kind='all';if(page()&&active){paint();retryTimer=browser.setTimeout(load,0);}
  });subscription=r.data.subscription;}
  return true;
 }
 async function load(afterMessage=''){
  if(!page()||!active||!enabled||loading)return;
  let selected,query;try{selected=selection();query=periodQuery();}catch(error){payload=null;notice=error.message;paint();return;}
  const version=++generation;loading=true;payload=null;updatedAt=null;notice='Chargement des montants…';paint();
  try{
   if(!connect()){notice='Connexion en cours…';if(attempts++<20)retryTimer=browser.setTimeout(load,250);return;}
   const auth=await client.auth.getUser();if(!current(version))return;
   const uid=auth.data?.user?.id;if(auth.error||!UUID.test(uid||'')||auth.data.user.is_anonymous){notice='Connecte-toi pour retrouver tes paiements.';return;}
   owner=uid;
   const session=await client.auth.getSession();if(!current(version))return;
   if(session.error||session.data?.session?.user?.id!==uid||!session.data.session.access_token)throw Error('Invalid session');
   controller=new AbortController();
   const response=await fetchImpl('/api/financial-summary?'+query,{method:'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]),headers:{Authorization:'Bearer '+session.data.session.access_token}});
   const result=await response.json();if(!current(version)||owner!==uid||periodQuery()!==query)return;
   if(!response.ok)throw Error(result.error==='FINANCIAL_PERIOD_TOO_LARGE'?'FINANCIAL_PERIOD_TOO_LARGE':'Summary unavailable');
   payload=validatePayload(result,uid,selected);updatedAt=new Date();notice=typeof afterMessage==='string'?afterMessage:'';
  }catch(error){if(current(version)){payload=null;notice=error.message==='FINANCIAL_PERIOD_TOO_LARGE'?'Cette période dépasse la limite de 2 000 écritures par source de la bêta. Choisis une période plus courte.':'Les montants n’ont pas pu être vérifiés. Actualise pour réessayer.';}}
  finally{if(current(version)){loading=false;controller=null;paint();}}
 }
 function changeMonth(value){if(loading||!/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(value))return;month=value;anchor=value+'-01';periodType='month';tab='payments';load();}
 function paint(){
  if(!active||!page())return;
  const app=doc.getElementById('app');if(!app)return;
  const focused=app.contains(doc.activeElement)?doc.activeElement.id:null;
  const panel=node('section','naitea-finance');panel.id='naiteaPrivateFinance';
  const heading=node('div','naitea-family-heading'),icon=node('img');icon.src='/assets/berceau/transparent/inscriptions.png';icon.alt='';icon.width=64;icon.height=64;heading.append(icon,node('h1',null,'Paiements et suivi financier'));
  panel.append(heading,node('p','naitea-finance-intro','Suis tes encaissements et ton activité sur la période de ton choix.'));
  const demo=node('p','naitea-finance-test','Paiements de test uniquement. Aucun argent réel encaissé.');panel.append(demo);
  if(!checked){panel.append(node('p',null,'Vérification de la configuration…'));app.replaceChildren(panel);return;}
  if(!enabled){panel.append(node('p',null,'Le suivi financier connecté n’est pas disponible dans cet environnement.'));app.replaceChildren(panel);return;}
  const controls=node('div','naitea-finance-controls');
  const typeField=node('label','field');typeField.htmlFor='naiteaFinancePeriod';typeField.append(node('span',null,'Période'));const type=node('select');type.id=typeField.htmlFor;
  for(const [value,label]of [['day','Jour'],['week','Semaine'],['month','Mois'],['year','Année'],['last30','30 derniers jours'],['custom','Période libre']]){const o=node('option',null,label);o.value=value;type.append(o);}type.value=periodType;type.disabled=loading;type.setAttribute('aria-label','Période');type.addEventListener('change',()=>{let prior;try{prior=selectedPeriod();}catch{prior=Period.selection('month',month+'-01');}periodType=type.value;if(periodType==='custom'){periodFrom=prior.from;periodTo=prior.to;}if(periodType==='month')month=anchor.slice(0,7);tab='payments';load();});typeField.append(type);controls.append(typeField);
  const inputField=(label,id,inputType,value)=>{const field=node('label','field');field.htmlFor=id;field.append(node('span',null,label));const input=node('input');input.type=inputType;input.id=id;input.value=value;input.disabled=loading;field.append(input);controls.append(field);return input;};
  if(periodType==='month'){
   const previous=button('Mois précédent',()=>changeMonth(moveMonth(month,-1))),next=button('Mois suivant',()=>changeMonth(moveMonth(month,1)));previous.disabled=loading||month==='2000-01';next.disabled=loading||month==='2100-12';controls.append(previous);
   const input=inputField('Mois affiché','naiteaFinanceMonth','month',month);input.min='2000-01';input.max='2100-12';input.addEventListener('change',()=>changeMonth(input.value));controls.append(next);
  }else if(periodType==='custom'){
   const from=inputField('Du','naiteaFinanceFrom','date',periodFrom),to=inputField('Au (inclus)','naiteaFinanceTo','date',periodTo);for(const i of[from,to]){i.min='2000-01-01';i.max='2100-12-31';}
   const apply=button('Afficher la période',()=>{try{Period.range(from.value,to.value);}catch(error){status.textContent=error.message;return;}periodFrom=from.value;periodTo=to.value;tab='payments';load();});apply.disabled=loading;controls.append(apply);
  }else if(periodType!=='last30'){
   const year=periodType==='year',step=periodType==='week'?7:1;
   const move=n=>{if(loading)return;if(year){const y=Number(anchor.slice(0,4))+n;if(y<2000||y>2100)return;anchor=y+'-01-01';}else{const value=Period.shift(anchor,n*step);if(!Period.validDay(value))return;anchor=value;}tab='payments';load();};
   const previous=button(year?'Année précédente':periodType==='week'?'Semaine précédente':'Jour précédent',()=>move(-1)),next=button(year?'Année suivante':periodType==='week'?'Semaine suivante':'Jour suivant',()=>move(1));previous.disabled=next.disabled=loading;controls.append(previous);
   const input=inputField(year?'Année':periodType==='week'?'Date de la semaine':'Jour affiché',year?'naiteaFinanceYear':'naiteaFinanceDay',year?'number':'date',year?anchor.slice(0,4):anchor);input.min=year?'2000':'2000-01-01';input.max=year?'2100':'2100-12-31';input.addEventListener('change',()=>{const value=year?input.value+'-01-01':input.value;if(!Period.validDay(value)){status.textContent='Choisis une date valide.';return;}anchor=value;tab='payments';load();});controls.append(next);
  }
  const reload=button('Actualiser les montants',load);reload.id='naiteaFinanceReload';reload.disabled=loading;
  controls.append(reload);panel.append(controls);
  const status=node('p','naitea-finance-status',notice);status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(status);
  if(payload){
   const s=payload.summary,label=periodType==='month'?'en '+monthLabel(month):Period.label(selectedPeriod()),cards=node('div','naitea-finance-metrics');cards.classList.add('has-collected');
   const metric=(name,value,detail,id)=>{const card=node('section','naitea-finance-metric');card.dataset.financeMetric=id;card.append(node('h2',null,name),node('strong',null,money(value)),node('p',null,detail));return card;};
   const manualEnabled=payload.manualReceiptsEnabled===true,manualAvailable=payload.manualReceiptsAvailable===true||manualEnabled;
   cards.classList.toggle('has-manual',manualAvailable);
   cards.append(metric('Encaissements bruts de test',s.collectedCents??s.receivedCents+(s.manualReceivedCents||0),'Stripe et règlements sur place déclarés '+label+'. TVA comprise si applicable.','collected'));
   cards.append(metric('Paiements Stripe confirmés',s.receivedCents,s.paymentCount+' paiement(s) de test '+label,'received'));
   if(manualAvailable)cards.append(metric('Règlements sur place déclarés',s.manualReceivedCents,s.manualReceiptCount+' déclaration(s) active(s) de test '+label,'manual'));
   cards.append(metric('Réservations confirmées',s.bookedCents,s.confirmedCount+' prestation(s) prévue(s) '+label,'booked'),metric('Reste à recevoir',s.balanceDueCents,'Pour les prestations '+label,'balance'));
   panel.append(cards);
   const details=node('div','naitea-finance-explanation');
   details.append(node('p',null,'Paiements confirmés : dont '+money(s.depositsReceivedCents)+' d’acomptes. La date du règlement détermine la période d’encaissement.'),node('p',null,'Reste à recevoir : '+money(s.depositBalanceCents)+' après acompte et '+money(s.onsiteDueCents)+' à régler sur place. La date de la prestation détermine sa période.'));
   if(s.estimatedCount)details.append(node('p',null,s.estimatedCount+' réservation(s) sur place estimée(s) au tarif actuel de l’atelier, faute de tarif historique enregistré.'));
   panel.append(details);
   const tabs=node('div','naitea-workspace-tabs');tabs.setAttribute('aria-label','Liste financière');
   const choices=[['payments','Paiements Stripe ('+s.paymentCount+')'],['balances','Soldes à recevoir ('+s.balanceCount+')']];if(manualAvailable)choices.push(['manualEntries','Règlements déclarés ('+s.manualEntryCount+')']);
   if(!choices.some(([value])=>value===tab))tab='payments';
   for(const [value,label] of choices){const b=button(label,()=>{tab=value;paint();});b.className='naitea-workspace-tab';b.setAttribute('aria-pressed',String(tab===value));tabs.append(b);}panel.append(tabs);
   const filterField=node('label','naitea-finance-kind');filterField.htmlFor='naiteaFinanceKind';filterField.append(node('span',null,'Filtrer la liste'));
   const filter=node('select');filter.id=filterField.htmlFor;for(const [value,label] of [['all','Ateliers et rendez-vous'],['workshop','Ateliers'],['appointment','Rendez-vous']]){const o=node('option',null,label);o.value=value;filter.append(o);}filter.value=kind;filter.addEventListener('change',()=>{kind=filter.value;paint();});filterField.append(filter);panel.append(filterField);
   const list=node('div','naitea-finance-list');list.setAttribute('aria-label',tab==='payments'?'Paiements confirmés':tab==='manualEntries'?'Règlements déclarés':'Soldes à recevoir');
   const rows=payload[tab].filter(row=>kind==='all'||row.kind===kind);
   for(const row of rows){
    const item=node('article','naitea-finance-row');item.dataset.financeRow=row.id;
    const copy=node('div','naitea-finance-row-copy');copy.append(node('span','naitea-finance-type',row.kind==='workshop'?'Atelier':'Rendez-vous'),node('h3',null,row.title),node('p',null,'Prestation le '+dateLabel(row.startsAt)));
    if(row.familyName)copy.append(node('p','naitea-finance-family',row.familyName));
    if(tab==='payments')copy.append(node('p',null,'Paiement confirmé le '+dateLabel(row.occurredAt)));
    if(row.estimated)copy.append(node('p','fine','Montant estimé au tarif actuel.'));
    const amounts=node('div','naitea-finance-row-amounts');
    if(tab==='payments'){amounts.append(node('span',null,(row.onlinePaidCents??row.paidCents)<row.totalCents?'Acompte reçu (test)':'Reçu (test)'),node('strong',null,money(row.amountCents)),node('small',null,'Total de la prestation : '+money(row.totalCents)),node('small',null,'Solde : '+money(row.balanceDueCents)));if(row.manualPaidCents>0)amounts.append(node('small',null,'Déclaré sur place (test) : '+money(row.manualPaidCents)));}
    else if(tab==='manualEntries'){
     const methods=root.NaiteaManualReceipts?.METHODS||{},reasons=root.NaiteaManualReceipts?.REASONS||{};
     copy.append(node('p',null,'Date déclarée : '+receiptDate(row.receivedOn)),node('p',null,methods[row.method]||row.method),node('p',null,'Saisie le '+dateLabel(row.createdAt)));
     if(row.type==='correction')copy.append(node('p',null,'Correction de saisie : '+(reasons[row.reason]||row.reason)+'. Aucun remboursement effectué.'));
     if(row.reversedAt!==null)copy.append(node('p',null,'Déclaration corrigée, exclue des montants reçus.'));
     amounts.append(node('span',null,row.type==='correction'?'Correction de déclaration':row.reversedAt?'Déclaration corrigée':'Déclaré (test)'),node('strong',null,(row.type==='correction'?'-':'')+money(row.amountCents)));
    }else{
     amounts.append(node('span',null,'À recevoir'),node('strong',null,money(row.balanceDueCents)),node('small',null,'Déjà payé en ligne (test) : '+money(row.onlinePaidCents??row.paidCents)));
     if(row.manualPaidCents>0)amounts.append(node('small',null,'Déclaré sur place (test) : '+money(row.manualPaidCents)));
    }
    const visit=button(row.kind==='workshop'?'Voir mes ateliers':'Voir dans l’agenda',()=>row.kind==='workshop'?deps.goWorkshops():deps.goAppointment(row.startsAt));
    const actions=node('div','naitea-finance-row-actions');
    if(manualEnabled&&manualEditor&&tab==='balances')actions.append(button('Enregistrer un règlement',()=>manualEditor.record(row)));
    if(manualEnabled&&manualEditor&&tab==='manualEntries'&&row.type==='receipt'&&row.reversedAt===null)actions.append(button('Corriger cette déclaration',()=>manualEditor.correct(row)));
    if(invoicesConfigured&&invoiceEditor&&(tab==='payments'||tab==='manualEntries'&&row.type==='receipt'&&row.reversedAt===null))actions.append(button('Préparer une facture de test',()=>invoiceEditor.prepare(row,tab==='manualEntries')));
    actions.append(visit);item.append(copy,amounts,actions);list.append(item);
   }
   if(!rows.length)list.append(node('p','naitea-finance-empty',tab==='payments'?'Aucun paiement confirmé dans cette liste.':tab==='manualEntries'?'Aucun règlement déclaré dans cette liste.':'Aucun solde à recevoir dans cette liste.'));
   panel.append(list);
   if(payload[tab+'HasMore'])panel.append(node('p','fine','Les '+payload[tab].length+' premières lignes sont affichées. Les totaux portent sur toute la période.'));
   const imported=node('section','naitea-finance-imports');imported.append(node('h2',null,'Historique importé'),node('p',null,money(s.importedCents)+' déclaré(s) '+label+'. Ces montants sont séparés des paiements Stripe et des réservations ci-dessus.'));
   if(s.undatedImportedCents)imported.append(node('p',null,money(s.undatedImportedCents)+' importé(s) sans date, hors des totaux mensuels.'));panel.append(imported);
   panel.append(node('p','naitea-finance-footnote',manualAvailable?'Montants de test. Les règlements sur place sont déclarés par la professionnelle et ne sont pas vérifiés par une banque. Les frais Stripe, versements bancaires et remboursements ne sont pas synchronisés.':'Montants bruts de test. Les frais Stripe, virements et remboursements ne sont pas suivis ici. Les règlements sur place ne sont pas enregistrés comme encaissés.'));
   if(manualAvailable&&!manualEnabled)panel.append(node('p','fine','Les nouvelles déclarations de test sont temporairement désactivées. Leur historique reste consultable.'));
   if(updatedAt)panel.append(node('p','fine','Actualisé à '+new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:ZONE}).format(updatedAt)+' (heure de Paris).'));
  }else if(!loading){const login=node('a','btn secondary','Me connecter');login.href='/connexion.html?mode=login';panel.append(login);}
  const invoices=node('section','naitea-finance-invoices naitea-invoice-section');invoices.id='naiteaTestInvoices';
  if(!(payload&&invoicesAvailable&&invoiceEditor))invoices.append(node('h2',null,'Factures'),node('span','naitea-finance-soon','🔒 Bientôt disponible'),node('p',null,'L’émission et l’envoi des factures seront ouverts après validation du parcours de facturation.'));panel.append(invoices);
  app.replaceChildren(panel);if(payload&&invoicesAvailable&&invoiceEditor)invoiceEditor.mount(invoices);if(focused)doc.getElementById(focused)?.focus({preventScroll:true});
 }
 function decorate(){
  if(!page()){if(active){active=false;clear();}doc.body.classList.remove('naitea-finance-workspace');return;}
  doc.body.classList.add('naitea-finance-workspace');
  if(!active){active=true;paint();if(enabled)load();}else paint();
 }
 const refresh=()=>{if(page()&&active&&!manualEditor?.isOpen()&&!invoiceEditor?.isOpen()&&doc.visibilityState!=='hidden'&&(!updatedAt||Date.now()-updatedAt.getTime()>30000))load();};
 const suspend=()=>{clear();if(active&&page())paint();};
 async function start(){
  if(started)return;started=true;
  try{const r=await fetchImpl('/api/deployment',{cache:'no-store',credentials:'omit'});const flags=r.ok?await r.json():{};enabled=flags.workshopCheckoutConfigured===true&&flags.realBookings===true;invoicesConfigured=flags.testInvoicesConfigured===true;invoicesAvailable=flags.testInvoicesAvailable===true||invoicesConfigured;}catch{}finally{checked=true;if(page()){active=true;paint();if(enabled)load();}}
  let tries=0;clientTimer=browser.setInterval(()=>{if(destroyed||connect()||++tries>100)browser.clearInterval(clientTimer);},100);
  poll=browser.setInterval(refresh,60000);browser.addEventListener('focus',refresh);doc.addEventListener('visibilitychange',refresh);browser.addEventListener('pagehide',suspend);
 }
 function destroy(){destroyed=true;active=false;clear();subscription?.unsubscribe();browser.clearInterval(poll);browser.clearInterval(clientTimer);browser.removeEventListener('focus',refresh);doc.removeEventListener('visibilitychange',refresh);browser.removeEventListener('pagehide',suspend);}
 return {start,decorate,destroy};
}
const api={create,monthNow,moveMonth,validatePayload};if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaProFinance=api;
})(globalThis);
