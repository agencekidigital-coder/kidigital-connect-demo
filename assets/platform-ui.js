(function (root) {
  'use strict';
  root.NaiteaPlatform = {
    create(deps) {
      const T = root.NaiteaPlatformTools, B = root.BerceauTools, { esc, ic } = deps;
      const state = deps.getState;
      let bookingDraft = {}, draftKey = '', connection = { configured: false, connected: false }, googleReviews = [], selectedLocation = '', loadedReviewLocation = '', busy = false, workshopAI = false;
      const googleReplyDrafts = new Map();
      let chatContext = {}, chatHistory = [], chatOpen = false;
      let giftCropper = null, giftImageDraft = {}, giftImageBusy = false, giftImageFailed = false, giftEditRevision = 0;
      let giftLogoCropper=null,giftLogoBusy=false,giftLogoFailed=false,giftLogoRevision=0,giftResizeObserver=null;
      let giftTemplateEditor = null, giftTemplateDraft = null, giftStudioEditor = null, giftStudioDraft = null,giftFontSignature='';
      const S=root.NaiteaGiftStudio,G=root.NaiteaGiftPublication;let giftExample={},giftManualCode='';
      const manualGift=()=>local().gifts?.find(g=>g.code===giftManualCode);
      const editableGiftDesign=()=>manualGift()?.design||local().giftDesign;
      let giftShare={form:null,available:false,loading:false,busy:false,model:null,error:'',catalogue:null},giftShareRevision=0,giftShareAuth;
      let giftOrdersHost=null,giftOrdersEpoch=0,giftOrdersAuth,giftOrdersController=null,giftOrdersLast=0,giftOrdersFocus=null,giftOrdersClear=null;
      function mountGiftOrders(){
        const list=document.querySelector('.berceau-gift-list'),metrics=document.querySelector('.berceau-gift-metrics');
        if(!list||!metrics||giftOrdersHost?.isConnected)return;
        const host=document.createElement('section');host.className='card';host.id='naiteaGiftPurchases';metrics.after(host);giftOrdersHost=host;
        host.innerHTML='<h2>Achats réels de bons cadeaux</h2><div class="berceau-toolbar"><button class="btn secondary" type="button" data-gift-orders-refresh>Actualiser les achats</button><a class="btn secondary" href="/parametres-paiements#liveSales">Gérer les remboursements</a></div><p role="status" data-gift-live-status></p><div data-gift-live-rows></div><details data-gift-test-history><summary>Historique des achats de test</summary><div class="grid3 berceau-gift-metrics" data-gift-test-metrics></div><p role="status" data-gift-orders-status></p><div data-gift-orders-rows></div><div data-gift-orders-billing></div></details>';
        const notice=document.querySelector('.berceau-gift-page > .v8-demo');
        if(notice)notice.remove();
        const liveStatus=host.querySelector('[data-gift-live-status]');
        const liveRows=host.querySelector('[data-gift-live-rows]');
        const testHistory=host.querySelector('[data-gift-test-history]');
        const testMetrics=host.querySelector('[data-gift-test-metrics]');
        const testRows=host.querySelector('[data-gift-orders-rows]');
        const testBilling=host.querySelector('[data-gift-orders-billing]');
        const status=host.querySelector('[data-gift-orders-status]');
        const clear=()=>{
          giftOrdersEpoch++;
          giftOrdersController?.abort();
          for(const node of [metrics,liveRows,testMetrics,testRows,testBilling])node.replaceChildren();
          list.hidden=true;
          liveStatus.textContent=status.textContent='Vérification des achats enregistrés…';
        };
        giftOrdersClear=clear;
        const nonNegativeInteger=value=>Number.isSafeInteger(value)&&value>=0;
        const dateFormat=new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Paris'});
        async function loadLive(token,owner,current,signal){
          try{
            const response=await fetch('/api/live-payment-connect?view=gifts',{
              headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',redirect:'error',signal
            });
            if(!current()||await deps.getAccessToken()!==token||!current())return;
            if(response.status===423){
              metrics.replaceChildren();
              liveRows.replaceChildren();
              liveStatus.textContent='Le suivi des achats réels est indisponible sur cet espace.';
              testHistory.open=true;
              return;
            }
            if(!response.ok)throw Error('Les achats réels sont momentanément indisponibles.');
            const data=await response.json();
            if(!current())return;
            const m=data.metrics;
            if(data.owner!==owner||!m||!['created','offeredCents','refundedCents','usedCents'].every(key=>nonNegativeInteger(m[key]))
              ||!Array.isArray(data.purchases)||data.purchases.length>30)throw Error('Les achats réels ne peuvent pas être chargés.');

            const rows=document.createDocumentFragment();
            for(const r of data.purchases){
              if(typeof r.title!=='string'||!nonNegativeInteger(r.amountCents)||!nonNegativeInteger(r.refundedCents)
                ||!['pending','processing','paid'].includes(r.state)||!Number.isFinite(Date.parse(r.date)))throw Error('Le suivi des achats réels est incomplet.');
              const article=document.createElement('article');
              const title=document.createElement('h3');
              const detail=document.createElement('p');
              const dates=document.createElement('small');
              title.textContent=r.title;
              dates.textContent=dateFormat.format(new Date(r.date));
              let payment='Paiement à confirmer';
              if(r.review)payment='À vérifier dans Stripe';
              else if(r.refundPending)payment='Remboursement en cours';
              else if(r.refundedCents>0)payment=r.refundedCents===r.amountCents?'Remboursé':'Remboursé en partie';
              else if(r.state==='paid')payment=r.fulfilled?'Payé':'Bon en préparation';
              detail.textContent=B.formatCents(r.amountCents)+' · '+payment;
              article.append(title,dates,detail);
              if(r.allocated){
                const hint=document.createElement('p');
                hint.className='fine';
                hint.textContent='Ce bon est lié à une réservation. Gère le rendez-vous dans Mes paiements avant le remboursement du bon.';
                article.append(hint);
              }
              rows.append(article);
            }
            metrics.innerHTML='<div class="card"><p>Bons payés</p><strong data-gift-live-count></strong></div><div class="card"><p>Valeur achetée</p><strong data-gift-live-value></strong></div><div class="card"><p>Montant utilisé</p><strong data-gift-live-used></strong><p>Montants appliqués aux rendez-vous confirmés.</p></div>';
            metrics.querySelector('[data-gift-live-count]').textContent=m.created;
            metrics.querySelector('[data-gift-live-value]').textContent=B.formatCents(m.offeredCents);
            metrics.querySelector('[data-gift-live-used]').textContent=B.formatCents(m.usedCents);
            liveRows.replaceChildren(rows);
            liveStatus.textContent=(data.purchases.length===30?'Les 30 commandes les plus récentes.':data.purchases.length?'':'Aucun achat réel enregistré.')
              +(m.refundedCents?' '+B.formatCents(m.refundedCents)+' remboursés sur la valeur achetée.':'');
          }catch{
            if(current()){
              metrics.replaceChildren();
              liveRows.replaceChildren();
              liveStatus.textContent='Impossible de charger les achats réels. Actualise pour réessayer.';
            }
          }
        }
        async function load(command=null){
          if(!host.isConnected||deps.mode()!=='pro'||deps.page()!=='cadeaux')return;
          const epoch=++giftOrdersEpoch,identity=state();giftOrdersController?.abort();const controller=giftOrdersController=new AbortController();
          const current=()=>epoch===giftOrdersEpoch&&host.isConnected&&identity===state()&&!controller.signal.aborted;
          let liveLoad;
          try{const token=await deps.getAccessToken(),owner=await deps.getAccountOwner?.();if(!current())return;if(!token||!owner){clear();liveStatus.textContent=status.textContent='Connecte-toi pour retrouver tes achats.';return;}
            if(!command)liveLoad=loadLive(token,owner,current,controller.signal);
            const response=await fetch('/api/gift-booking-payments',{method:command?'POST':'GET',headers:{Authorization:'Bearer '+token,...(command?{'Content-Type':'application/json'}:{})},...(command?{body:JSON.stringify(command)}:{}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
            const data=await response.json();if(!current()||await deps.getAccessToken()!==token||!current())return;
            if(!response.ok)throw Error(command?data.error:'Les achats ne peuvent pas être chargés. Actualise pour réessayer.');
            if(data.owner!==owner||!/[a-f0-9-]{36}/.test(owner))throw Error('Connexion à vérifier.');
            if(command){const f=host.querySelector('[data-gift-billing-form]');if(f)delete f.dataset.dirty;status.textContent='Envoi automatique enregistré pour les prochains achats de test.';return load();}
            const m=data.metrics;if(!m||!['created','offeredCents','refundedCents'].every(k=>Number.isSafeInteger(m[k])&&m[k]>=0)||!Array.isArray(data.purchases)||data.purchases.length>30||!data.billing)throw Error('Suivi incomplet. Actualise pour réessayer.');
            testMetrics.innerHTML='<div class="card"><p>Bons payés en test</p><strong data-gift-paid-count></strong></div><div class="card"><p>Valeur achetée en test</p><strong data-gift-paid-value></strong></div><div class="card"><p>Montant utilisé en test</p><strong data-gift-used-value></strong></div>';
            testMetrics.querySelector('[data-gift-paid-count]').textContent=m.created;testMetrics.querySelector('[data-gift-paid-value]').textContent=B.formatCents(m.offeredCents);testMetrics.querySelector('[data-gift-used-value]').textContent=B.formatCents(Number.isSafeInteger(m.usedCents)?m.usedCents:0);
            const rows=testRows;rows.replaceChildren();
            for(const r of data.purchases){if(!/^[a-f0-9-]{36}$/.test(r.id||'')||!Number.isSafeInteger(r.amount_cents)||!['pending','paid','expired','failed'].includes(r.state)||typeof r.title!=='string'||!/^\/bon-cadeau\.html\?suivi=[a-f0-9]{64}#modele=[a-f0-9-]{36}$/.test(r.path||''))throw Error('Suivi incomplet.');
              const article=document.createElement('article'),title=document.createElement('h3'),detail=document.createElement('p'),link=document.createElement('a');title.textContent=r.title;detail.textContent=B.formatCents(r.amount_cents)+' · '+(r.refund_status==='succeeded'?'Remboursé':r.refund_status&& !['failed','canceled'].includes(r.refund_status)?'Remboursement en cours':({paid:'Payé en test',pending:'Paiement à confirmer',expired:'Expiré',failed:'Non payé'})[r.state])+(r.document_number?' · PDF '+r.document_number:'')+(r.credit_number?' · Avoir '+r.credit_number:'');link.href=r.path;link.textContent='Voir le bon et son suivi';link.className='btn secondary small';article.append(title,detail,link);rows.append(article);}
            status.textContent=(data.purchases.length?'Les 30 achats de test les plus récents.':'Aucun achat Stripe de test enregistré pour ce compte.')+(m.refundedCents?' Dont '+B.formatCents(m.refundedCents)+' remboursés en test.':'');
            const box=testBilling;if(!box.querySelector('form')?.dataset.dirty){
              box.innerHTML='<h3>Le PDF avec la confirmation d’achat</h3><p data-gift-billing-status></p><p><a href="/parametres-facturation">Compléter mon identité de facturation</a></p><form data-gift-billing-form><label class="field"><span>Traitement de mes bons cadeaux</span><select name="mode" required><option value="">Choisir le traitement applicable</option><option value="single">Usage unique : lieu et TVA connus à l’achat</option><option value="multiple">Usages multiples : TVA déterminée à l’utilisation</option></select></label><label class="checkline" data-gift-tax-known hidden><input type="checkbox" name="known"> Je confirme que le lieu et la TVA des prestations couvertes sont connus dès l’achat.</label><label class="checkline"><input type="checkbox" name="enabled"> Joindre automatiquement le PDF aux confirmations d’achat de test</label><p class="fine">Facture pour un bon à usage unique ; reçu d’achat sans TVA à l’émission pour un bon à usages multiples. Les PDF sont numérotés et portent la mention de test. Un remboursement génère un avoir. Les achats précédents ne sont pas réexpédiés.</p><button class="btn secondary" type="submit">Enregistrer l’envoi automatique</button></form>';
              const b=data.billing,f=box.querySelector('form');f.elements.mode.value=b.mode||'';f.elements.known.checked=b.known===true;f.elements.enabled.checked=b.enabled===true;f.elements.enabled.disabled=!b.profileReady;
              box.querySelector('[data-gift-billing-status]').textContent=b.ready?'Le PDF sera joint aux confirmations des prochains achats de test.':b.profileReady?'Choisis le traitement de tes bons puis active l’envoi automatique.':'Complète ton identité légale et ton régime de TVA pour activer le PDF automatique.';
              const sync=()=>{const single=f.elements.mode.value==='single';box.querySelector('[data-gift-tax-known]').hidden=!single;f.elements.known.required=single;};sync();f.addEventListener('input',()=>{f.dataset.dirty='1';sync();});
              f.addEventListener('submit',async e=>{e.preventDefault();if(!f.reportValidity())return;const button=f.querySelector('button');button.disabled=true;await load({action:'billing',enabled:f.elements.enabled.checked,mode:f.elements.mode.value,known:f.elements.known.checked});if(f.isConnected){button.disabled=false;delete f.dataset.dirty;}});
            }
          }catch(error){if(current()){testMetrics.replaceChildren();testRows.replaceChildren();if(!command)testBilling.replaceChildren();status.textContent=error.message||'Le suivi de test est indisponible.';}}
          finally{await liveLoad;}
        }
        host.querySelector('[data-gift-orders-refresh]').addEventListener('click',()=>load());
        if(!giftOrdersAuth&&deps.onAuthChange)giftOrdersAuth=deps.onAuthChange(event=>{if(!['SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))return;giftOrdersClear?.();if(giftOrdersHost?.isConnected)giftOrdersHost.dispatchEvent(new Event('gift-orders-reload'));});
        host.addEventListener('gift-orders-reload',()=>setTimeout(()=>load(),0));
        const focus=()=>{if(host.isConnected&&document.visibilityState==='visible'&&Date.now()-giftOrdersLast>3000){giftOrdersLast=Date.now();load();}};if(giftOrdersFocus){window.removeEventListener('focus',giftOrdersFocus);document.removeEventListener('visibilitychange',giftOrdersFocus);}giftOrdersFocus=focus;window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
        clear();load();
      }
      const local = () => state().berceau;
      const giftOffers=()=>giftShare.available&&deps.getGiftCatalogue?(giftShare.catalogue||[]):state().offers;
      const sharedGiftState=()=>({...state(),offers:giftOffers()});
      // Upgrade only unchanged stock offers from older local demos. User-defined modes stay intact.
      const seed = state().offers.find(o => o.id === 'o1' && o.title === 'Accompagnement post-partum' && o.description === 'Présence et soutien à domicile pour traverser les premières semaines sereinement.' && !o.modalities);
      if (seed) { seed.modalities = ['À domicile', 'En visio']; seed.modalityDetails = { home: { zone: state().profile.city, fees: { enabled: false } }, video: { platform: 'Google Meet' } }; }
      const portage = state().offers.find(o => o.id === 'o2' && o.title === 'Séance individuelle portage' && o.description === 'Un moment personnalisé pour trouver le portage qui convient à votre famille.' && !o.modalities);
      if (portage) { portage.modalities = ['En cabinet', 'En visio']; portage.modalityDetails = { office: { address: 'Adresse du cabinet à préciser avec la professionnelle' }, video: { platform: 'Zoom' } }; }
      const field = (label, name, value = '', extra = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${extra}></label>`;
      const icon = (id, cls = '') => `<img class="naitea-pictogram ${cls}" src="${id === 'cadeau' ? '/_vercel/image?url=%2Fassets%2Flanding%2Fbrand-additions%2Fcadeau-3d.png&amp;w=256&amp;q=80' : '/assets/berceau/transparent/' + id + '.png'}" alt="" loading="lazy" width="80" height="80">`;
      const button = (action, text, extra = '') => `<button class="btn secondary" type="button" data-platform="${action}" ${extra}>${text}</button>`;
      function eventForm(html, event) {
        const e = event || {}, box = document.createElement('div'); box.innerHTML = html;
        const form = box.querySelector('form'), category = form.elements.category;
        const known = Object.values(T.categories).flat(), custom = e.category && !known.includes(e.category);
        category.innerHTML = Object.entries(T.categories).map(([group, values]) => `<optgroup label="${esc(group)}">${values.map(v => `<option ${v === (e.category || 'Massage bébé') ? 'selected' : ''}>${esc(v)}</option>`).join('')}</optgroup>`).join('') + `<option value="__custom" ${custom ? 'selected' : ''}>Ma propre catégorie</option>`;
        category.closest('.field').insertAdjacentHTML('afterend', field('Ta catégorie', 'customCategory', custom ? e.category : '', 'maxlength="100"'));
        const place = form.elements.place, address = e.venueAddress || {};
        place.type = 'hidden'; place.required = false; place.closest('.field').hidden = true;
        place.closest('.field').insertAdjacentHTML('afterend', `<fieldset class="naitea-workshop-location"><legend>Modalité et lieu</legend><div class="naitea-choice-row"><label><input name="workshopModality" type="radio" value="venue" ${e.workshopModality !== 'video' ? 'checked' : ''}> Dans un lieu</label><label><input name="workshopModality" type="radio" value="video" ${e.workshopModality === 'video' ? 'checked' : ''}> À distance</label></div><div data-workshop-venue>${field('Nom du lieu', 'venueName', e.venueName || (e.workshopModality !== 'video' ? e.place : ''), 'required maxlength="150" placeholder="Cabinet, maison des familles…"')}${field('Numéro et rue', 'venueStreet', address.street, 'required maxlength="200" autocomplete="street-address"')}<div class="inputgrid">${field('Code postal', 'venuePostalCode', address.postalCode, 'required maxlength="20"')}${field('Ville', 'venueCity', address.city, 'required maxlength="100"')}</div></div><div data-workshop-video><label class="field"><span>Outil de visioconférence</span><select name="videoPlatform">${['Zoom', 'Google Meet', 'Microsoft Teams', 'WhatsApp', 'Autre'].map(v => `<option ${v === (e.videoPlatform || 'Zoom') || v === 'Autre' && e.videoPlatform && !['Zoom', 'Google Meet', 'Microsoft Teams', 'WhatsApp'].includes(e.videoPlatform) ? 'selected' : ''}>${v}</option>`).join('')}</select></label>${field('Autre outil', 'videoOther', e.videoPlatform || '', 'maxlength="100"')}<p class="fine">Le lien privé de connexion se communique aux inscrits. N’ajoute pas de code d’accès dans la description publique.</p></div></fieldset><fieldset class="naitea-audiences"><legend>À qui s’adresse cet atelier ?</legend><div class="naitea-check-grid">${T.audiences.map(a => `<label><input type="checkbox" name="audiences" value="${a}" ${(e.targetAudiences || ['Jeunes parents', 'Bébés']).includes(a) ? 'checked' : ''}> ${a}</label>`).join('')}</div><label class="checkline"><input type="checkbox" name="ageEnabled" ${e.childAge ? 'checked' : ''}> Préciser l’âge des enfants</label><div data-child-age class="inputgrid">${field('À partir de', 'minAge', e.childAge?.min ?? 0, 'type="number" min="0" max="216"')}${field('Jusqu’à', 'maxAge', e.childAge?.max ?? 12, 'type="number" min="0" max="216"')}<label class="field"><span>Unité</span><select name="ageUnit"><option value="months">Mois</option><option value="years" ${e.childAge?.unit === 'years' ? 'selected' : ''}>Ans</option></select></label></div></fieldset>`);
        const description = form.elements.description; description.maxLength = 5000; description.rows = 7;
        description.closest('.field').insertAdjacentHTML('afterend', `<div class="naitea-description-tools">${button('draft-description', 'M’aider à rédiger')}<p class="fine" id="naiteaDescriptionStatus" role="status">Une proposition selon le titre, à relire et personnaliser.</p></div>`);
        // The old demonstration SVG generator is no longer offered as a photo.
        form.querySelector('[data-action="v5-ai-cover"]')?.nextElementSibling?.remove(); form.querySelector('[data-action="v5-ai-cover"]')?.remove();
        return box.innerHTML;
      }
      function workshopFields() {
        const form = document.querySelector('#createEvent,#editEvent'); if (!form?.elements.workshopModality) return;
        const video = form.querySelector('[name="workshopModality"]:checked')?.value === 'video';
        for (const [selector, enabled] of [['[data-workshop-venue]', !video], ['[data-workshop-video]', video], ['[data-child-age]', form.elements.ageEnabled.checked]]) {
          const box = form.querySelector(selector); box.hidden = !enabled; box.querySelectorAll('input,select').forEach(n => n.disabled = !enabled);
        }
        const other = form.elements.videoOther.closest('label'), showOther = video && form.elements.videoPlatform.value === 'Autre'; other.hidden = !showOther; form.elements.videoOther.disabled = !showOther; form.elements.videoOther.required = showOther;
        const custom = form.elements.customCategory.closest('label'), showCustom = form.elements.category.value === '__custom'; custom.hidden = !showCustom; form.elements.customCategory.required = showCustom; form.elements.customCategory.disabled = !showCustom;
      }
      function bookingContext(form) {
        if (form.id === 'v8BookAppointment') { const offer = state().offers.find(o => o.id === deps.currentBooking().offerId); return offer && { key: 'offer:' + offer.id, offer, modes: T.modalities(offer).length ? T.modalities(offer) : ['En cabinet'] }; }
        if (form.id === 'bookEvent') { const event = state().events.find(e => e.id === form.elements.eventId.value); return event && { key: 'event:' + event.id, event, modes: [event.workshopModality === 'video' ? 'En visio' : 'Dans un lieu'] }; }
        return null;
      }
      function decorateBooking() {
        workshopFields();
        const form = document.querySelector('#v8BookAppointment,#bookEvent'); if (!form) return;
        decorateCancellation(form);
        if (form.dataset.naiteaBooking) return;
        const context = bookingContext(form); if (!context) return; form.dataset.naiteaBooking = '1';
        if (draftKey !== context.key) { draftKey = context.key; bookingDraft = {}; }
        const oldName = form.elements.namedItem('name');
        if (oldName?.type !== 'hidden') oldName?.closest('.field')?.remove();
        if (!form.elements.firstName) form.insertAdjacentHTML('afterbegin', `<div class="inputgrid">${field('Prénom (fictif)', 'firstName', bookingDraft.firstName, 'required maxlength="100" autocomplete="given-name"')}${field('Nom (fictif)', 'lastName', bookingDraft.lastName, 'required maxlength="100" autocomplete="family-name"')}</div>`);
        if (!form.elements.namedItem('name')) form.insertAdjacentHTML('beforeend', '<input type="hidden" name="name">');
        if (!form.elements.phone) form.elements.email.closest('.field').insertAdjacentHTML('afterend', field('Téléphone de test *', 'phone', bookingDraft.phone, 'type="tel" required maxlength="30" autocomplete="tel" placeholder="06 00 00 00 00 ou +33…"'));
        form.elements.phone.required = true; form.elements.phone.type = 'tel'; form.elements.phone.maxLength = 30;
        const phoneLabel = form.elements.phone.closest('.field')?.querySelector('label,span'); if (phoneLabel) phoneLabel.textContent = 'Téléphone de test *';
        form.querySelector('[name="berceauPhone"]')?.closest('.field')?.remove();
        const selected = context.modes.includes(bookingDraft.bookingModality) ? bookingDraft.bookingModality : context.modes[0];
        form.elements.email.closest('.field').insertAdjacentHTML('afterend', `<fieldset class="naitea-booking-modality"><legend>${context.event ? 'Votre atelier' : 'Choisissez la modalité'}</legend><div class="naitea-choice-row">${context.modes.map(m => `<label><input type="radio" name="bookingModality" value="${m}" ${selected === m ? 'checked' : ''} required>${m}</label>`).join('')}</div><div data-home-address>${field('Numéro et rue *', 'homeStreet', bookingDraft.homeStreet, 'maxlength="200" autocomplete="street-address"')}<div class="inputgrid">${field('Code postal *', 'homePostalCode', bookingDraft.homePostalCode, 'maxlength="20" autocomplete="postal-code"')}${field('Ville *', 'homeCity', bookingDraft.homeCity, 'maxlength="100" autocomplete="address-level2"')}</div>${field('Pays', 'homeCountry', bookingDraft.homeCountry || 'France', 'maxlength="80" autocomplete="country-name"')}<p class="fine">Cette adresse sert à organiser le déplacement. Elle ne figure pas sur la fiche publique ni dans les invitations aux autres familles.</p></div><p data-modality-detail class="fine"></p></fieldset>`);
        for (const [name, value] of Object.entries(bookingDraft)) { const input = form.elements.namedItem(name); if (input && typeof input.value === 'string' && !['hidden', 'radio', 'checkbox'].includes(input.type)) input.value = value; }
        if (form.elements.billingAddressOpposed && bookingDraft.billingAddressOpposed) { form.elements.billingAddressOpposed.checked = true; form.elements.billingAddressOpposed.dispatchEvent(new Event('change', { bubbles: true })); }
        const privacy = form.querySelector('.v9-privacy'); if (privacy) privacy.textContent = 'Vos coordonnées servent à organiser ce rendez-vous. L’adresse est demandée uniquement pour une séance à domicile. Utilisez des informations fictives dans cette démonstration, stockée sur cet appareil. Aucun renseignement de santé ni accord commercial n’est demandé.';
        modalityFields();
      }
      function decorateCancellation(form) {
        const url = root.NaiteaProfessionalProfile.safePolicyURL(state().profile.publicPage?.cancellationURL);
        const existing = form.querySelector('.naitea-booking-policy');
        if (!url) { existing?.remove(); return; }
        if (existing) { existing.querySelector('a').href = url; return; }
        const content = `<p class="naitea-booking-policy"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Consulter la politique d’annulation et de report ${ic('external', 's')}</a></p>`;
        const submit = form.querySelector('button[type="submit"]');
        if (submit) submit.insertAdjacentHTML('beforebegin', content); else form.insertAdjacentHTML('beforeend', content);
      }
      function modalityFields() {
        const form = document.querySelector('#v8BookAppointment,#bookEvent'); if (!form?.dataset.naiteaBooking) return;
        const context = bookingContext(form), selected = form.querySelector('[name="bookingModality"]:checked')?.value, home = form.querySelector('[data-home-address]');
        home.hidden = selected !== 'À domicile'; home.querySelectorAll('input').forEach(n => { n.disabled = home.hidden; n.required = !home.hidden && n.name !== 'homeCountry'; });
        const detail = context.offer?.modalityDetails || {};
        form.querySelector('[data-modality-detail]').textContent = context.event ? context.event.place : selected === 'En visio' ? 'Visioconférence : ' + (detail.video?.platform === 'Autre' ? detail.video.other : detail.video?.platform || 'outil précisé par la professionnelle') : selected === 'À domicile' ? [detail.home?.zone, detail.home?.fees?.enabled ? 'Des frais de déplacement peuvent s’appliquer ; montant à confirmer avec la professionnelle.' : ''].filter(Boolean).join(' · ') : selected === 'En cabinet' ? detail.office?.address || context.offer.location || 'Adresse précisée par la professionnelle.' : 'La professionnelle vous contactera au numéro indiqué.';
      }
      function before(form) {
        if (form.id === 'v12ContactForm') return { kind: 'contact', ids: new Set((state().v12?.messages || []).map(m => m.id)) };
        if (form.id === 'berceauBuyGift') {
          const first = form.elements.buyerFirstName.value.trim(), last = form.elements.buyerLastName.value.trim(), phone = B.normalisePhone(form.elements.phone.value);
          if (!first || !last || !phone) throw Error('Complétez le prénom, le nom et un téléphone de test valide.');
          form.elements.buyerName.value = first + ' ' + last; form.elements.phone.value = phone;
          return null;
        }
        if (['createEvent', 'editEvent'].includes(form.id)) {
          const data = Object.fromEntries(new FormData(form)); data.audiences = new FormData(form).getAll('audiences');
          const extra = T.workshop(data); form.elements.place.value = extra.place;
          // Base form understands a flat category value.
          if (data.category === '__custom') form.elements.category.add(new Option(extra.category, extra.category, true, true));
          return { kind: 'event', extra, id: data.eventId, ids: new Set(state().events.map(e => e.id)) };
        }
        const context = bookingContext(form); if (!context) return null;
        const data = Object.fromEntries(new FormData(form)), extra = T.booking(data, context.modes, B.normalisePhone);
        form.elements.namedItem('name').value = extra.name;
        return { kind: 'booking', context, extra, ids: new Set((context.offer ? state().v8.appointments : state().signups).map(r => r.id)), emails: new Set(state().v8.emails.map(e => e.id)) };
      }
      function after(pending) {
        if (!pending) return;
        if (pending.kind === 'contact') {
          const message = state().v12?.messages?.find(m => !pending.ids.has(m.id));
          if (message && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state().profile.email || '')) {
            state().v8.emails.unshift({ id: deps.uid(), to: state().profile.email, replyTo: message.email, subject: 'Demande depuis Naïtea (démonstration)', body: `Bonjour ${state().profile.first},\n\n${message.name} souhaite vous contacter.\n\n${message.message}\n\nRépondre à : ${message.email}\n\nMessage fictif, préparé mais non envoyé.`, date: new Date().toISOString(), status: 'Préparé, non envoyé', contactMessageId: message.id });
            deps.save(); document.getElementById('v12ContactStatus').textContent = 'Message fictif enregistré. Un email destiné à la professionnelle est préparé dans les automatisations, sans envoi réel.';
          }
          return;
        }
        if (pending.kind === 'event') {
          const event = state().events.find(e => e.id === pending.id || !pending.ids.has(e.id));
          if (event) { Object.assign(event, pending.extra); deps.save(); deps.render(); }
        } else if (pending.kind === 'booking') {
          const row = (pending.context.offer ? state().v8.appointments : state().signups).find(r => !pending.ids.has(r.id)); if (!row) return;
          Object.assign(row, pending.extra);
          const mode = row.modality + (row.homeAddress ? ' · ' + [row.homeAddress.street, row.homeAddress.postalCode, row.homeAddress.city].join(', ') : '');
          for (const email of state().v8.emails.filter(e => !pending.emails.has(e.id) && !e.reminderKey)) email.body += '\nModalité : ' + mode;
          deps.save(); document.querySelector('.modal')?.insertAdjacentHTML('beforeend', `<section class="naitea-booking-confirmation"><h3>Vos informations</h3><p>${esc(row.name)} · ${esc(row.phone)}</p><p>${esc(mode)}</p></section>`);
          bookingDraft = {}; draftKey = '';
        }
      }
      function giftDesignEditor() {
        const d = T.giftDesign(editableGiftDesign(), state().brand);
        return `<section class="card naitea-gift-design"><div class="naitea-section-title">${icon('cadeau')}<h2>${giftManualCode?'Personnaliser ce bon cadeau':'Personnaliser mes bons cadeaux'}</h2>${giftManualCode?button('back-gift-model','Revenir au modèle général'):''}</div><div class="naitea-gift-editor-layout"><div class="gift-controls-pane"><form id="naiteaGiftDesign">${giftFormats(d)}<fieldset><legend>Modèle de départ</legend><div class="naitea-gift-templates">${S.templates.map(([id, name]) => `<label class="naitea-template ${id}"><input type="radio" name="template" value="${id}" ${d.template === id ? 'checked' : ''}><span>${name}</span></label>`).join('')}</div></fieldset><div data-gift-builtin><details class="gift-basic-settings"><summary>Texte et couleurs (optionnel)</summary>${field('Titre du bon', 'title', d.title, 'required maxlength="80"')}${field('Petit mot de présentation', 'subtitle', d.subtitle, 'maxlength="200"')}<div class="naitea-gift-colors">${[['accent', 'Accent'], ['background', 'Fond'], ['text', 'Texte']].map(([k, label]) => field(label, k, d[k], 'type="color"')).join('')}</div></details><div class="inputgrid"><label class="field"><span>Mon logo transparent</span><input type="file" data-gift-image="logo" accept="image/png,image/webp"></label><label class="field" data-gift-photo-only><span>Ma photo</span><input type="file" data-gift-image="photo" accept="image/png,image/jpeg,image/webp"></label></div><details class="gift-photo-library"><summary>Photothèque Naïtea</summary><div data-gift-photo-bank></div></details><div class="naitea-choice-row">${button('remove-gift-logo', 'Retirer le logo')}${button('remove-gift-photo', 'Retirer la photo')}</div></div><div data-gift-template-host hidden></div><div data-gift-custom-host hidden></div><button type="button" class="btn secondary" data-platform="customize-gift-model">Personnaliser ce modèle sur mesure</button><p class="fine">Utilise tes propres photos et éléments de marque, avec les autorisations nécessaires.</p><button type="submit" class="btn">Enregistrer mon modèle</button><p id="naiteaGiftDesignStatus" role="status" class="fine"></p></form>${embedPanel()}</div><div class="gift-preview-pane"><div class="gift-preview-heading"><strong>Aperçu de ma carte</strong><span>Cliquer pour modifier un élément</span></div><div id="naiteaGiftDesignPreview"></div><div class="naitea-choice-row">${button('apply-gift-brand','Appliquer ma charte')}${button('download-gift-example','Télécharger un exemple PNG')}</div><p class="fine">Exemple fictif. Le nom, la prestation, le montant et le code sont ajoutés à l’achat.</p></div></div></section>`;
      }
      function giftFormats(d){return `<fieldset class="gift-formats"><legend>1. Choisir le format de ma carte</legend><div class="gift-format-grid">${[...S.formats,{id:'original',name:'Format d’origine',width:0,height:0}].map(f=>`<label class="gift-format-choice" ${f.id==='original'?'data-gift-original-format':''} ${f.id==='original'&&d.template!=='imported'?'hidden':''}><input type="radio" name="giftFormat" value="${f.id}" ${d.format.id===f.id?'checked':''}>${S.formatIcon(f.id)}<strong>${f.name}</strong><span>${f.id==='original'?'Proportions conservées':f.id==='custom'?'Mes dimensions':f.width+' × '+f.height+' mm'}</span></label>`).join('')}</div><div class="inputgrid" data-gift-format-custom ${d.format.id==='custom'?'':'hidden'}>${field('Largeur (mm)','giftWidth',d.format.width,'type="number" min="50" max="250"')}${field('Hauteur (mm)','giftHeight',d.format.height,'type="number" min="50" max="250"')}</div><p class="fine">PNG à 300 pixels par pouce pour les formats en millimètres. Le format d’origine conserve tout ton visuel et son récapitulatif.</p></fieldset>`;}
      function giftCard(gift, design) {
        const d=T.giftDesign(design||gift.design||local().giftDesign,state().brand);
        return S.render(d,gift,T.giftLabel(gift,state().offers));
      }
      function readDesign() {
        const form = document.getElementById('naiteaGiftDesign');
        return T.giftDesign({ ...editableGiftDesign(), ...giftImageDraft, ...(giftTemplateDraft?{imported:giftTemplateDraft}:{}), ...(giftStudioDraft?{studio:giftStudioDraft}:{}), ...Object.fromEntries(new FormData(form)),format:{id:form.elements.giftFormat.value,width:Number(form.elements.giftWidth.value),height:Number(form.elements.giftHeight.value)} }, state().brand);
      }
      function syncGiftMode(){const form=document.getElementById('naiteaGiftDesign');if(!form)return;const mode=form.querySelector('[name=template]:checked')?.value,imported=mode==='imported',custom=mode==='custom';const photoOnly=form.querySelector('[data-gift-photo-only]');if(photoOnly){photoOnly.hidden=mode!=='photo';photoOnly.querySelector('input').disabled=mode!=='photo';}const builtin=form.querySelector('[data-gift-builtin]');builtin.hidden=imported||custom;for(const input of builtin.querySelectorAll('input,textarea,select,button'))input.disabled=imported||custom;if(photoOnly&&mode!=='photo')photoOnly.querySelector('input').disabled=true;form.querySelector('[data-gift-original-format]').hidden=!imported;form.querySelector('[data-gift-template-host]').hidden=!imported;form.querySelector('[data-gift-custom-host]').hidden=imported;form.querySelector('[data-platform=customize-gift-model]').hidden=imported||custom;form.querySelector('[data-gift-format-custom]').hidden=form.elements.giftFormat.value!=='custom';}
      function personalGiftPhotos(){return state().media.map(p=>({src:p.data,name:p.name,width:1400,height:1000})).filter(p=>root.NaiteaGiftTemplate.safeImage(p.src));}
      function mountGiftStudio(){const form=document.getElementById('naiteaGiftDesign');if(!form)return;giftStudioDraft=null;const identity=state();giftStudioEditor=root.NaiteaGiftStudioEditor.bind({form,host:form.querySelector('[data-gift-custom-host]'),preview:document.getElementById('naiteaGiftDesignPreview'),get:()=>S.model(readDesign(),state().brand.name),onChange:value=>{giftStudioDraft={...value,baseTemplate:form.elements.template.value};for(const id of ['title','subtitle']){const l=value.layers.find(l=>l.id===id&&l.type==='text');if(l&&form.elements[id])form.elements[id].value=l.text.slice(0,id==='title'?80:200);}updateGiftPreview();},isCurrent:()=>form.isConnected&&identity===state()&&deps.mode()==='pro'&&deps.page()==='cadeaux'&&form.elements.template.value!=='imported',getPersonalPhotos:personalGiftPhotos,getBrand:()=>state().brand,getExample:giftFieldExample,onExampleChange:setGiftFieldExample});root.NaiteaGiftStudioEditor.photoPicker(form.querySelector('[data-gift-photo-bank]'),src=>{if(!form.isConnected||identity!==state())return;giftEditRevision++;giftCropper?.clear();giftImageBusy=giftImageFailed=false;const item=S.photos.find(p=>p.src===src);if(S.model(readDesign()).layers.some(l=>l.type==='image'&&l.role!=='logo'))giftStudioEditor.setPhoto(src,item?.width||1400,item?.height||1000);else giftStudioEditor.addImage(src,item?.width||1400,item?.height||1000);syncGiftMode();updateGiftPreview();document.getElementById('naiteaGiftDesignStatus').textContent='Photo choisie. Enregistre ton modèle pour la conserver.';},personalGiftPhotos);}
      function customizeGift(){const form=document.getElementById('naiteaGiftDesign'),design=readDesign();if(design.template==='imported')return;giftStudioDraft=S.canvas(S.model(design,state().brand.name));giftStudioEditor.replace(giftStudioDraft);form.querySelector('[name=template][value=custom]').checked=true;syncGiftMode();updateGiftPreview();}
      function mountGiftTemplate(){
        const form=document.getElementById('naiteaGiftDesign');if(!form)return;giftTemplateDraft=null;const identity=state();
        giftTemplateEditor=root.NaiteaGiftTemplate.bind({form,host:form.querySelector('[data-gift-template-host]'),preview:document.getElementById('naiteaGiftDesignPreview'),get:()=>({...readDesign().imported,fonts:readDesign().fonts}),getBrand:()=>state().brand,onChange:value=>{giftTemplateDraft=value;syncGiftMode();updateGiftPreview();},isCurrent:()=>form.isConnected&&identity===state()&&deps.mode()==='pro'&&deps.page()==='cadeaux'&&form.elements.template.value==='imported',getExample:giftFieldExample,onExampleChange:setGiftFieldExample});syncGiftMode();
      }
      function mountGiftCropper() {
        const form = document.getElementById('naiteaGiftDesign'); if (!form || !root.NaiteaImageCropper) return;
        giftCropper?.dispose(); giftImageDraft = {}; giftImageBusy = giftImageFailed = false; giftEditRevision++;
        const host = document.createElement('div'), status = form.querySelector('#naiteaGiftDesignStatus'), identity = state();host.dataset.giftPhotoCropper='';
        form.querySelector('[data-gift-builtin] .inputgrid').after(host);
        const current = () => form.isConnected && state() === identity && deps.mode() === 'pro' && deps.page() === 'cadeaux';
        giftCropper = root.NaiteaImageCropper.create({ host, ratio: 560 / 1100, label: 'Recadrer la photo du bon cadeau', isCurrent: current,
          onChange: async (blob, { pending }) => {
            const n = ++giftEditRevision; giftImageBusy = pending; giftImageFailed = !pending && !blob;
            status.textContent = pending ? 'Préparation du cadrage…' : '';
            if (!blob) return;
            giftImageBusy = true;
            const reader = new FileReader();
            reader.onload = () => { if (!current() || n !== giftEditRevision) return; giftImageDraft.photo = reader.result;giftStudioEditor?.setPhoto(reader.result,560,1100); giftImageBusy = giftImageFailed = false; status.textContent = 'Cadrage prêt. Enregistre ton modèle pour le conserver.'; updateGiftPreview(); };
            reader.onerror = () => { if (current() && n === giftEditRevision) { giftImageBusy = false; giftImageFailed = true; status.textContent = 'Photo non préparée. Réessaie avec un autre fichier.'; } };
            reader.readAsDataURL(blob);
          }, onError: error => { if (current()) status.textContent = error.message; }
        });
        const recrop = document.createElement('button'); recrop.type = 'button';recrop.dataset.giftRecrop=''; recrop.className = 'btn secondary'; recrop.textContent = 'Recadrer la photo actuelle'; recrop.hidden = !readDesign().photo;
        host.before(recrop);
        recrop.addEventListener('click', async () => {
          const n = ++giftEditRevision; recrop.disabled = true; giftImageBusy = true;
          try { const response = await fetch(readDesign().photo); if (!response.ok) throw Error('Photo indisponible. Choisis un nouveau fichier.'); const blob = await response.blob(); if (!current() || n !== giftEditRevision) return; await giftCropper.setSource(blob); }
          catch (error) { if (current() && n === giftEditRevision) { giftImageBusy = false; giftImageFailed = true; status.textContent = error.message; } }
          finally { if (current()) recrop.disabled = false; }
        });
      }
      function mountGiftLogo(){
       const form=document.getElementById('naiteaGiftDesign'),host=document.createElement('div'),identity=state();host.dataset.giftLogoCropper='';form.querySelector('[data-gift-builtin] .inputgrid').after(host);
       const current=()=>form.isConnected&&identity===state()&&deps.mode()==='pro'&&deps.page()==='cadeaux';
       giftLogoCropper=root.NaiteaImageCropper.create({host,ratio:null,transparent:true,maxEdge:2400,allowRatio:true,label:'Recadrer mon logo transparent',isCurrent:current,onChange:(blob,meta)=>{const n=++giftLogoRevision;giftLogoBusy=meta.pending;giftLogoFailed=!meta.pending&&!blob;if(!blob)return;giftLogoBusy=true;const reader=new FileReader();reader.onload=()=>{if(!current()||n!==giftLogoRevision)return;giftImageDraft.logo=reader.result;giftImageDraft.logoSize={width:meta.width,height:meta.height};giftLogoBusy=giftLogoFailed=false;giftStudioEditor?.setLogo(reader.result,meta.width,meta.height);document.getElementById('naiteaGiftDesignStatus').textContent='Logo prêt, transparence conservée. Enregistre ton modèle.';updateGiftPreview();};reader.onerror=()=>{if(current()){giftLogoBusy=false;giftLogoFailed=true;}};reader.readAsDataURL(blob);},onError:e=>{if(current())document.getElementById('naiteaGiftDesignStatus').textContent=e.message;}});
       const recrop=document.createElement('button');recrop.type='button';recrop.className='btn secondary';recrop.dataset.giftLogoRecrop='';recrop.textContent='Recadrer le logo actuel';recrop.hidden=!readDesign().logo;host.before(recrop);recrop.addEventListener('click',async()=>{recrop.disabled=true;const n=++giftLogoRevision;try{const response=await fetch(readDesign().logo);if(!response.ok)throw Error('Logo indisponible.');const blob=await response.blob();if(!current()||n!==giftLogoRevision)return;await giftLogoCropper.setSource(blob);}catch(e){if(current())document.getElementById('naiteaGiftDesignStatus').textContent=e.message;}finally{if(current())recrop.disabled=false;}});
      }
      function sizeGiftPreview(){const preview=document.getElementById('naiteaGiftDesignPreview');if(!preview)return;const d=readDesign(),m=S.model(d),ratio=d.template==='imported'&&d.format.id==='original'?d.imported.width/d.imported.height:m.width/m.height;const pane=document.querySelector('.gift-preview-pane');let top=0;for(const h of document.querySelectorAll('.topbar,.mobile-head,.naitea-beta-notice'))if(getComputedStyle(h).display!=='none')top=Math.max(top,h.getBoundingClientRect().bottom);if(pane){pane.style.top=(top+10)+'px';pane.closest('.naitea-gift-design')?.style.setProperty('--gift-controls-top',(top+pane.getBoundingClientRect().height+24)+'px');}const mobile=innerWidth<1100,maxHeight=mobile?Math.min(160,innerHeight*.2):Math.max(240,Math.min(700,innerHeight-top-115));preview.style.setProperty('--gift-preview-width',Math.min(preview.clientWidth,Math.max(110,maxHeight*ratio))+'px');giftStudioEditor?.mark();}
      function previewGift() {if(manualGift())return{...manualGift(),...giftExample};return { recipient: 'Camille', buyerName:'Alex', valueCents: Number(local().giftPreviewAmount)||6000, code: 'DEMO-EXEMPLE', professional:state().brand.name, message: 'Un instant à partager ensemble.', offerTitle: state().offers[0]?.title || 'Accompagnement individuel', offerId: state().offers[0]?.id || 'exemple', expiresAt: B.expiresInMonths(new Date(), B.giftSettings(local().giftConfig).months),...giftExample }; }
      function giftFieldExample(field){const g=previewGift();return field==='amount'?String(g.valueCents/100).replace('.',','):root.NaiteaGiftTemplate.values(g,T.giftLabel(g,state().offers))[field]||'';}
      function setGiftFieldExample(field,text){if(manualGift()&&['amount','service','code','expires'].includes(field))throw Error('La valeur, la prestation, le code et la validité de ce bon sont conservés. Tu peux personnaliser ses textes, son destinataire et son design.');if(field==='amount'){const cents=B.cents(String(text).replace(/[€\s\u00a0\u202f]/g,''));if(!Number.isSafeInteger(cents)||cents<500||cents>100000)throw Error('Indique un montant entre 5 et 1 000 €.');giftExample.valueCents=cents;local().giftPreviewAmount=cents;}else{const names={sender:'buyerName',recipient:'recipient',message:'message'};if(names[field])giftExample[names[field]]=String(text).slice(0,400);else if(field==='service'){giftExample.offerTitle=String(text).slice(0,200);giftExample.offerId='example-manual';}}updateGiftPreview();}
      function updateGiftPreview() {const node=document.getElementById('naiteaGiftDesignPreview');if(node){const d=readDesign(),gift=previewGift();const box=document.createElement('div');box.innerHTML=S.render(d,gift,T.giftLabel(gift,state().offers),true);let artwork=node.querySelector(':scope > .gift-preview-artwork');if(!artwork){artwork=document.createElement('div');artwork.className='gift-preview-artwork';node.prepend(artwork);}artwork.replaceChildren(...box.childNodes);giftTemplateEditor?.mark();giftStudioEditor?.mark();const recrop=document.querySelector('[data-gift-recrop]');if(recrop)recrop.hidden=!d.photo;const logo=document.querySelector('[data-gift-logo-recrop]');if(logo)logo.hidden=!d.logo;const fontSignature=JSON.stringify(d.template==='imported'?d.fonts:S.model(d).fonts);if(fontSignature!==giftFontSignature){giftFontSignature=fontSignature;S.ensureFonts(d).then(()=>{if(node.isConnected&&giftFontSignature===fontSignature)updateGiftPreview();});}sizeGiftPreview();updateGiftLinks();requestAnimationFrame(()=>giftStudioEditor?.mark());}}
      async function downloadGift(gift){await document.fonts.ready;const d=T.giftDesign(gift.design||local().giftDesign,state().brand),blob=await S.exportPNG(d,gift,T.giftLabel(gift,state().offers));deps.download('Naitea-bon-cadeau-personnalise-demo.png',blob,'image/png');}
      function giftURL(offerId=''){const url=new URL('/bon-cadeau.html',location.origin);if(offerId)url.searchParams.set('offre',offerId);url.hash='cadeaux='+T.encodeGift(state());return url.href;}
      function iframe(url,design){const u=new URL(url),d=G.displayDesign(design||T.giftDesign(local().giftDesign,state().brand)),f=S.format(d.format,d.template);u.searchParams.set('embed','1');return `<iframe src="${u.href}" title="Bon cadeau personnalisé" width="100%" height="${Math.ceil(760*f.height/f.width)}" style="border:0;border-radius:16px;max-width:760px;aspect-ratio:${f.width}/${f.height};height:auto;display:block" loading="lazy" referrerpolicy="no-referrer"></iframe>\n<a href="${url}">Offrir ou utiliser un bon cadeau</a>`;}
      function embedPanel(){if(manualGift())return '<section class="card"><p>Tu modifies uniquement ce bon. Son montant, sa prestation, son solde, son code et sa validité sont conservés.</p></section>';return `<section class="card naitea-gift-embed"><h2>Partager mon modèle de bon cadeau</h2><p>Le lien ouvre la carte personnalisée dans une page dédiée. Le code iframe permet de l’afficher dans ton site.</p><label class="field"><span>Prestation à montrer</span><select id="naiteaGiftEmbedOffer"><option value="">Un montant au choix</option>${state().offers.filter(o=>o.price>=5&&o.price<=1000).map(o=>`<option value="${esc(o.id)}">${esc(o.title)}</option>`).join('')}</select></label><label class="field"><span>URL du bon cadeau</span><input id="naiteaGiftURL" readonly></label>${button('publish-gift-model','Créer mon lien','hidden')}${button('unpublish-gift-model','Désactiver mon lien','hidden')}${button('copy-gift-url','Copier le lien')}<label class="field"><span>Code HTML iframe à coller dans mon site</span><textarea id="naiteaGiftIframe" readonly rows="4"></textarea></label><div class="naitea-choice-row">${button('copy-gift-iframe','Copier le code iframe')}<a class="btn secondary" id="naiteaGiftPreviewLink">Tester le bon cadeau</a></div><p id="naiteaGiftShareStatus" role="status" class="fine"></p><p class="fine">La création du lien met ton modèle en ligne, images comprises. Clique sur « Mettre à jour mon lien » pour partager tes dernières modifications. Le lien ouvre le parcours complet d’essai côté familles ; l’iframe affiche la carte avec un accès au parcours. Aucun achat ni paiement réel. Utilise uniquement des éléments publics, sans données de famille.</p></section>`;}
      function shareCurrent(){return giftShare.form?.isConnected&&giftShare.form===document.getElementById('naiteaGiftDesign')&&deps.mode()==='pro'&&deps.page()==='cadeaux';}
      async function giftModelAPI(command,token){const response=await fetch('/api/gift-models',{method:command?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(command?{'Content-Type':'application/json'}:{})},...(command?{body:JSON.stringify(command)}:{})});const result=await response.json();if(!response.ok)throw Error(result.error||'Le partage est momentanément indisponible.');return result;}
      async function mountGiftSharing(){
       const n=++giftShareRevision,form=document.getElementById('naiteaGiftDesign'),identity=state();if(!form)return;
       giftShare={form,available:false,loading:true,busy:false,model:null,error:'',catalogue:null};updateGiftLinks();
       if(!giftShareAuth&&deps.onAuthChange)giftShareAuth=deps.onAuthChange((event)=>{if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event)){giftShareRevision++;giftShare.model=null;giftShare.catalogue=null;giftShare.loading=true;if(shareCurrent())updateGiftLinks();setTimeout(()=>{if(shareCurrent())mountGiftSharing();},0);}});
       const current=()=>n===giftShareRevision&&shareCurrent()&&identity===state();
       try{const capability=await giftModelAPI();if(!current())return;giftShare.available=capability.available===true;
        if(giftShare.available){const token=await deps.getAccessToken();if(!current())return;if(!token)throw Error('Connecte-toi pour créer ton lien en ligne.');const result=await giftModelAPI(null,token);if(!current()||await deps.getAccessToken()!==token)return;giftShare.model=result.model;if(deps.getGiftCatalogue){const catalogue=await deps.getGiftCatalogue();if(!current())return;giftShare.catalogue=catalogue;const select=document.getElementById('naiteaGiftEmbedOffer'),previous=select.value;select.replaceChildren(new Option('Un montant au choix',''),...giftOffers().filter(o=>o.price>=5&&o.price<=1000).map(o=>new Option(o.title,o.id)));if(giftOffers().some(o=>o.id===previous))select.value=previous;}}
       }catch(e){if(current())giftShare.error=giftShare.available?e.message:'';}finally{if(current()){giftShare.loading=false;updateGiftLinks();}}
      }
      async function publishGiftModel(unpublish=false){
       if(!shareCurrent()||giftShare.busy)return;
       if(giftShare.loading||!unpublish&&deps.getGiftCatalogue&&giftShare.available&&giftShare.catalogue===null)await mountGiftSharing();
       if(!shareCurrent()||giftShare.loading||!giftShare.available)return;
       const n=giftShareRevision,identity=state();let document;
       try{if(!unpublish){if(deps.getGiftCatalogue&&giftShare.catalogue===null)throw Error(giftShare.error||'Attends le chargement de tes accompagnements, puis réessaie.');const design=readDesign(),error=design.template==='imported'?giftTemplateEditor?.validate():giftStudioEditor?.validate();if(error)throw Error(error);if(giftImageBusy||giftLogoBusy||giftImageFailed||giftLogoFailed)throw Error('Attends la fin du recadrage des images.');document=G.snapshot(sharedGiftState(),design);}
        giftShare.busy=true;giftShare.error='';updateGiftLinks();const token=await deps.getAccessToken();if(n!==giftShareRevision||!shareCurrent()||identity!==state())return;if(!token)throw Error('Connecte-toi pour créer ton lien en ligne.');
        const result=await giftModelAPI({action:unpublish?'unpublish':'publish',document:unpublish?null:document,revision:giftShare.model?.revision||null},token);
        if(n!==giftShareRevision||!shareCurrent()||identity!==state()||await deps.getAccessToken()!==token)return;giftShare.model=result.model;
        if(!unpublish){local().giftDesign=readDesign();deps.save();}deps.toast(unpublish?'Lien désactivé.':'Ton modèle est partagé.');
       }catch(e){if(n===giftShareRevision&&shareCurrent())giftShare.error=e.message;}
       finally{if(n===giftShareRevision&&shareCurrent()){giftShare.busy=false;updateGiftLinks();}}
      }
      function updateGiftLinks(){
       const input=document.getElementById('naiteaGiftURL');if(!input)return;const embed=document.getElementById('naiteaGiftIframe'),link=document.getElementById('naiteaGiftPreviewLink'),status=document.getElementById('naiteaGiftShareStatus'),buttons=document.querySelectorAll('[data-platform="copy-gift-url"],[data-platform="copy-gift-iframe"]'),publish=document.querySelector('[data-platform="publish-gift-model"]'),unpublish=document.querySelector('[data-platform="unpublish-gift-model"]');
       publish.hidden=!giftShare.available;publish.disabled=giftShare.loading||giftShare.busy;const saveButton=document.querySelector('#naiteaGiftDesign>button[type=submit]');if(saveButton&&!manualGift()){saveButton.textContent=giftShare.available?'Enregistrer et créer mon lien':'Enregistrer mon modèle';saveButton.disabled=giftShare.busy;}publish.textContent=giftShare.busy?'Enregistrement…':giftShare.model?.published?'Mettre à jour mon lien':'Créer mon lien';unpublish.hidden=!giftShare.available||!giftShare.model?.published;unpublish.disabled=giftShare.busy;
       try{let url,message;const offer=document.getElementById('naiteaGiftEmbedOffer').value;
        if(giftShare.loading)throw Error('Vérification du partage en ligne…');
        if(giftShare.available){if(!giftShare.model?.published)throw Error(giftShare.error||'Enregistre ton modèle pour générer ton lien et ton code iframe, ou clique sur « Créer mon lien ».');url=G.url(giftShare.model.slug,location.origin,giftShare.model.document.offers.some(o=>o.id===offer)?offer:'');let dirty=true;try{dirty=G.stable(G.snapshot(sharedGiftState(),readDesign()))!==G.stable(giftShare.model.document);}catch{}message=dirty?'Le lien affiche la dernière version partagée. Clique sur « Mettre à jour mon lien » pour publier tes modifications.':'Lien en ligne prêt : les images importées et le design sont conservés.';}
        else{const current={...state(),berceau:{...local(),giftDesign:readDesign()}};const u=new URL('/bon-cadeau.html',location.origin);if(offer)u.searchParams.set('offre',offer);u.hash='cadeaux='+T.encodeGift(current);url=u.href;message='Lien de démonstration prêt pour les photos de la photothèque. Le partage des images importées s’active sur le compte professionnel.';}
        input.value=url;embed.value=iframe(url,giftShare.available?giftShare.model.document.design:readDesign());link.href=url;link.hidden=false;buttons.forEach(b=>b.disabled=giftShare.busy);status.textContent=giftShare.error||message;
       }catch(e){input.value='';embed.value='';link.removeAttribute('href');link.hidden=true;buttons.forEach(b=>b.disabled=true);status.textContent=giftShare.error||e.message;}
      }
      function giftShop() {
        const offerId = new URLSearchParams(location.search).get('offre'), cfg = B.giftSettings(local().giftConfig), offers = state().offers.filter(o => o.price >= 5 && o.price <= 1000 && (!offerId || o.id === offerId));
        return `<main class="naitea-gift-shop"><header>${icon('cadeau')}<h1>Offrir un moment avec ${esc(state().profile.first || 'votre professionnelle')}</h1><p>Choisissez un accompagnement ou un montant à offrir.</p></header>${deps.demo}${cfg.enabled ? `<div class="naitea-gift-shop-grid">${cfg.offers ? offers.map(o => `<article class="card"><h2>${esc(o.title)}</h2><strong>${deps.money(o.price)}</strong><p>Un bon réservé à cet accompagnement.</p>${button('buy-specific-gift', 'Offrir cet accompagnement', `data-offer="${esc(o.id)}"`)}</article>`).join('') : ''}${!offerId ? `<article class="card"><h2>Un montant au choix</h2><p>${cfg.amounts.map(a => deps.money(a)).join(' · ')}${cfg.custom ? ' · ou un montant libre' : ''}</p><p>${cfg.offers && cfg.workshops ? 'Ateliers et accompagnements au choix.' : cfg.offers ? 'Accompagnements individuels au choix.' : 'Ateliers collectifs au choix.'}</p>${button('buy-generic-gift', 'Choisir mon bon cadeau')}</article>` : ''}</div>` : '<p>Les bons cadeaux ne sont pas proposés actuellement.</p>'}<p class="fine">Démonstration Naïtea. Aucun paiement ni email réel.</p></main>`;
      }
      function giftShopMode() { return new URLSearchParams(location.search).get('boutique-cadeaux') === '1'; }
      function importGiftShop() {
        if (!giftShopMode()) return;
        const token = new URLSearchParams(location.hash.slice(1)).get('cadeaux'), payload = T.decodeGift(token);
        if (token && !payload) { state().offers = []; local().giftConfig = { enabled: false }; return; }
        if (payload) { state().profile.first = payload.professional; state().profile.last = ''; state().brand.name = payload.business; state().offers = payload.offers; local().giftConfig = payload.config; local().giftDesign = payload.design; }
      }
      function decorateGift() {
        const card = document.querySelector('.berceau-gift-card');
        if (card) { const code = document.querySelector('[data-berceau="download-gift"]')?.dataset.code, gift = local().gifts.find(g => g.code === code); if (gift) card.outerHTML = giftCard(gift); }
        const purchase = document.getElementById('berceauBuyGift');
        if (purchase && !purchase.elements.buyerFirstName) {
          const original = purchase.elements.buyerName; original.type = 'hidden'; original.closest('.field').hidden = true;
          original.closest('.field').insertAdjacentHTML('afterend', field('Votre prénom (fictif)', 'buyerFirstName', '', 'required maxlength="100" autocomplete="given-name"') + field('Votre nom (fictif)', 'buyerLastName', '', 'required maxlength="100" autocomplete="family-name"'));
          purchase.elements.buyerEmail.closest('.field').insertAdjacentHTML('afterend', field('Téléphone de test *', 'phone', '', 'type="tel" required maxlength="30" autocomplete="tel"'));
        }
        if (purchase && !purchase.querySelector('.naitea-gift-selection')) purchase.querySelector('h3')?.insertAdjacentHTML('afterend', '<p class="naitea-gift-selection" role="status"></p>');
        giftSelection();
      }
      function giftSelection() {
        const select = document.getElementById('berceauGiftOffer'), status = document.querySelector('.naitea-gift-selection'); if (!status) return;
        const offer = state().offers.find(o => o.id === select?.value); status.textContent = offer ? 'Bon réservé à : ' + offer.title : T.giftLabel({ scope: B.giftSettings(local().giftConfig) });
      }
      function addPictograms() {
        const pageIcons = { dashboard: 'agenda', ateliers: 'atelier-collectif', offers: 'seance-individuelle', cadeaux: 'cadeau', facturation: 'inscriptions', rendezvous: 'creneaux-disponibles', familles: 'suivi-des-familles', communication: 'messagerie', personnaliser: 'profil-public', automations: 'automatisations', community: 'messagerie' };
        const h1 = document.querySelector('#app h1'); if (deps.mode() === 'pro' && h1 && !h1.querySelector('img')) h1.insertAdjacentHTML('afterbegin', icon(pageIcons[deps.page()] || 'profil-public', 'naitea-title-picto'));
        for (const [id, picto] of [['v12Presentation', 'profil-public'], ['v8ParentAppointments', 'seance-individuelle'], ['v8ParentWorkshops', 'atelier-collectif'], ['v12Practical', 'pres-de-chez-moi'], ['v12FAQ', 'ressources'], ['v12Contact', 'messagerie']]) {
          const heading = document.querySelector('#' + id + ' h2'); if (heading && !heading.querySelector('img')) heading.insertAdjacentHTML('afterbegin', icon(picto));
        }
        document.querySelectorAll('[data-v12-offer]').forEach(card => { if (card.querySelector('.naitea-offer-picto')) return; const title = card.querySelector('h3')?.textContent || ''; card.insertAdjacentHTML('afterbegin', icon(/sommeil/i.test(title) ? 'sommeil-de-bebe' : /portage/i.test(title) ? 'portage' : /massage|bain/i.test(title) ? 'massage-bebe' : 'seance-individuelle', 'naitea-offer-picto')); });
        document.querySelectorAll('.navbtn[data-nav]').forEach(a => { const id = pageIcons[a.dataset.nav] || (a.dataset.nav === 'communaute' ? 'messagerie' : ''); if (id && a.closest('.sidebar') && !a.querySelector('.naitea-nav-picto')) { a.querySelector('svg')?.remove(); a.insertAdjacentHTML('afterbegin', icon(id, 'naitea-nav-picto')); } });
        document.querySelectorAll('.eventcard').forEach(card => {
          if (card.querySelector('.naitea-workshop-meta')) return;
          const id = card.querySelector('[data-action="book"],[data-action="v5-edit"]')?.dataset.id, e = state().events.find(x => x.id === id); if (!e) return;
          const text = [...(e.targetAudiences || []), T.ageLabel(e.childAge), e.workshopModality === 'video' ? 'En visio · ' + e.videoPlatform : ''].filter(Boolean);
          (card.querySelector('.eventcontent') || card).insertAdjacentHTML('beforeend', `<p class="naitea-workshop-meta">${esc(text.join(' · '))}</p>`);
        });
      }
      function chatPanel() {
        const parent = document.querySelector('.v12-professional-page'); if (!parent || local().chatEnabled === false || document.getElementById('naiteaChatLauncher')) return;
        const history = chatHistory.map(row => `<p class="naitea-chat-${row.author}"><span class="naitea-chat-author">${row.author === 'question' ? 'Vous' : 'Assistant'}</span>${esc(row.text)}</p>`).join('');
        parent.insertAdjacentHTML('beforeend', `<button type="button" id="naiteaChatLauncher" data-platform="toggle-chat" aria-expanded="${chatOpen}" aria-controls="naiteaChat">${icon('messagerie')}<span>Une question ?</span></button><section id="naiteaChat" ${chatOpen ? '' : 'hidden'} aria-labelledby="naiteaChatTitle"><header><h2 id="naiteaChatTitle">Assistant d’information</h2><div>${button('clear-chat', ic('trash', 's'), 'aria-label="Effacer la discussion"')}<button type="button" data-platform="toggle-chat" aria-label="Fermer la discussion">×</button></div></header><p class="fine" id="naiteaChatPrivacy">Réponses locales à partir de cette fiche. Discussion non enregistrée ni transmise. Offres et réservations de démonstration.</p><div id="naiteaChatMessages" role="log" aria-label="Discussion avec l’assistant" aria-live="polite" aria-relevant="additions"><p class="naitea-chat-answer"><span class="naitea-chat-author">Assistant</span>Bonjour ! Quelle information recherchez-vous sur les offres de ${esc(state().profile.first || 'cette professionnelle')} ?</p>${history}</div><div class="naitea-chat-prompts">${['Les accompagnements', 'Les ateliers', 'Les horaires'].map(v => button('chat-prompt', v, `data-question="${v}"`)).join('')}</div><form id="naiteaChatForm"><label class="field"><span>Votre question</span><input name="question" required maxlength="400" autocomplete="off" aria-describedby="naiteaChatInputNote"></label><p class="fine" id="naiteaChatInputNote">Sans donnée personnelle ni renseignement de santé.</p><button class="btn" type="submit">Demander</button></form><div class="naitea-chat-actions">${button('chat-offers', 'Voir les accompagnements')}${button('chat-contact', 'Poser une question à la professionnelle')}</div></section>`);
        const messages = document.getElementById('naiteaChatMessages'); messages.scrollTop = messages.scrollHeight;
      }
      function answerChat(question) {
        const messages = document.getElementById('naiteaChatMessages'); if (!messages) return;
        const result = T.chatReply(question, state(), chatContext, { nextDate: deps.nextDate, slots: deps.slots });
        chatContext = result.context;
        chatHistory.push({ author: 'question', text: String(question).trim().slice(0, 400) }, { author: 'answer', text: result.text });
        chatHistory = chatHistory.slice(-20);
        if (messages.children.length > 19) { messages.children[1]?.remove(); messages.children[1]?.remove(); }
        for (const row of chatHistory.slice(-2)) messages.insertAdjacentHTML('beforeend', `<p class="naitea-chat-${row.author}"><span class="naitea-chat-author">${row.author === 'question' ? 'Vous' : 'Assistant'}</span>${esc(row.text)}</p>`);
        messages.scrollTop = messages.scrollHeight;
      }
      function toggleChat(open = !chatOpen, focus = true) {
        const panel = document.getElementById('naiteaChat'), launcher = document.getElementById('naiteaChatLauncher'); if (!panel || !launcher) return;
        chatOpen = open; panel.hidden = !open; launcher.setAttribute('aria-expanded', String(open));
        if (focus) (open ? panel.querySelector('input') : launcher).focus({ preventScroll: true });
      }
      function openChatDestination(id) {
        toggleChat(false, false);
        const section = document.getElementById(id); if (!section) return;
        section.scrollIntoView({ block: 'start' });
        const target = section.querySelector('h2') || section; target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true });
      }
      function afterRender() {
        if(deps.mode()!=='pro'||deps.page()!=='cadeaux'){giftManualCode='';giftExample={};}
        addPictograms(); chatPanel();
        if (giftCropper && !giftCropper.host.isConnected) { giftCropper.dispose(); giftCropper = null; giftImageDraft = {}; giftEditRevision++; giftImageBusy = giftImageFailed = false; }
        if(giftTemplateEditor&&!giftTemplateEditor.host.isConnected){giftTemplateEditor.dispose();giftTemplateEditor=null;giftTemplateDraft=null;}if(giftLogoCropper&&!giftLogoCropper.host.isConnected){giftLogoRevision++;giftLogoCropper.dispose();giftLogoCropper=null;giftLogoBusy=giftLogoFailed=false;giftResizeObserver?.disconnect();}if(giftStudioEditor&&!giftStudioEditor.host.isConnected){giftStudioEditor.dispose();giftStudioEditor=null;giftStudioDraft=null;}
        // Put working hours before the rest of the public-profile content editor.
        const hours = document.querySelector('.v11-opening-hours'), details = document.querySelector('.v12-profile-editor'); if (hours && details) details.before(hours);
        if (details && !document.getElementById('naiteaPublicContactSettings')) details.insertAdjacentHTML('afterend', `<section id="naiteaPublicContactSettings" class="card"><div class="naitea-section-title">${icon('messagerie')}<h2>Les échanges sur ma fiche</h2></div><form id="naiteaChatSettings"><label class="checkline"><input type="checkbox" name="enabled" ${local().chatEnabled !== false ? 'checked' : ''}> Afficher l’assistant d’informations sur ma fiche</label><p class="fine">L’assistant répond sur tes offres et informations pratiques. Il ne donne pas de conseil médical. Les questions restent dans la page, sans enregistrement.</p><p>Les demandes de contact préparent un email à ton adresse professionnelle ; une copie du message de démonstration reste accessible dans ton profil.</p><button type="submit" class="btn secondary">Enregistrer</button></form></section>`);
        document.querySelector('.v11-google-help')?.remove();
        const google = document.querySelector('.v10-google-connect'); if (google && !google.querySelector('#naiteaGoogleConnection')) { google.innerHTML = googleConnectionHTML(); paintGoogleStatus(); }
        const manualReply = document.querySelector('#berceauReviewAssistant'); if (manualReply && !manualReply.dataset.secondary) { manualReply.dataset.secondary = '1'; const heading = manualReply.querySelector('h2'); if (heading) heading.textContent = 'Brouillons et avis de démonstration'; manualReply.querySelectorAll('p').forEach(p => p.remove()); manualReply.insertAdjacentHTML('afterbegin', '<p class="fine">Pour les avis réels de ton établissement, utilise la connexion Google ci-dessus. Tu peux aussi préparer un brouillon à partir d’un exemple fictif.</p>'); }
        if (deps.mode() === 'pro' && deps.page() === 'cadeaux' && !document.getElementById('naiteaGiftDesign')) { document.querySelector('.berceau-gift-list')?.insertAdjacentHTML('beforebegin', giftDesignEditor()); mountGiftCropper(); mountGiftTemplate(); mountGiftStudio();mountGiftLogo();giftResizeObserver?.disconnect();giftResizeObserver=new ResizeObserver(()=>sizeGiftPreview());giftResizeObserver.observe(document.querySelector('.gift-preview-pane')); updateGiftPreview();if(!manualGift())mountGiftSharing(); }
        if(deps.mode()==='pro'&&deps.page()==='cadeaux')mountGiftOrders();
        if(deps.mode()==='pro')for(const detail of document.querySelectorAll('.berceau-gift-list [data-berceau=gift-detail]')){if(detail.parentElement.querySelector('[data-platform=personalize-issued-gift]'))continue;const b=document.createElement('button');b.type='button';b.className='btn secondary small';b.dataset.platform='personalize-issued-gift';b.dataset.code=detail.dataset.code;b.textContent='Personnaliser ce bon';detail.after(b);}
        const oldGiftLink = document.getElementById('berceauGiftLink'); if (oldGiftLink) { const label = oldGiftLink.closest('label'); label?.nextElementSibling?.remove(); const note = label?.nextElementSibling; if (note?.classList.contains('fine')) note.textContent = 'Retrouve les liens et les codes iframe dans « Ajouter les bons cadeaux à mon site » ci-dessous.'; label?.remove(); }
        const calendar = document.getElementById('berceauCalendar'); if (calendar && !calendar.querySelector('[data-platform="calendar-manage"]')) calendar.insertAdjacentHTML('beforeend', `<hr><h3>Inscrits dans mon agenda</h3><p>Prépare une liste privée pour chaque atelier. Les invitations aux familles se choisissent séparément.</p>${button('calendar-manage', 'Gérer les ateliers et les inscrits')}`);
        document.querySelectorAll('.v8-appointment').forEach(card => {
          const id = card.querySelector('[data-v8="cancel-appointment"]')?.dataset.id, row = state().v8.appointments.find(a => a.id === id);
          if (!row?.modality || card.querySelector('.naitea-private-booking')) return;
          card.insertAdjacentHTML('beforeend', `<details class="naitea-private-booking"><summary>Modalité et coordonnées</summary><p>${esc(row.name)}<br>${esc(row.email)}<br>${esc(row.phone || '')}</p><p>${esc(row.modality)}${row.homeAddress ? '<br>' + esc([row.homeAddress.street, row.homeAddress.postalCode, row.homeAddress.city, row.homeAddress.country].filter(Boolean).join(', ')) : ''}</p></details>`);
        });
        const contact = document.getElementById('v12ContactForm'); if (contact && !contact.dataset.naiteaContact) { contact.dataset.naiteaContact = '1'; const email = String(state().profile.email || ''); const intro = contact.previousElementSibling; if (intro?.tagName === 'P') intro.textContent = 'Votre message de démonstration prépare un email pour la professionnelle. Aucun envoi réel dans cet aperçu.'; if (email) contact.insertAdjacentHTML('beforeend', `<button type="button" class="btn secondary" data-platform="contact-email">Préparer l’email à la professionnelle</button>`); }
        decorateBooking();
      }
      async function api(action, body) {
        const token = await deps.getAccessToken(), response = await fetch('/api/google?action=' + action, { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
        const result = await response.json(); if (!response.ok) throw Error(result.error || 'Connexion Google indisponible.'); return result;
      }
      function googleConnectionHTML() { return `<div id="naiteaGoogleConnection"><h2>Ma fiche Google et mes avis</h2><p>Relie ton établissement pour récupérer sa note et les avis sans réponse, puis publier tes réponses après relecture.</p><p id="naiteaGoogleStatus" role="status" class="fine"></p><div class="naitea-choice-row">${button('connect-google', 'Connecter mon compte Google')}${button('load-google-reviews', 'Voir les avis sans réponse')}${button('disconnect-google', 'Déconnecter', 'hidden')}</div><div id="naiteaGoogleLocations"></div><div id="naiteaGoogleReviews"></div></div>`; }
      function paintGoogleStatus(message = '') {
        const status = document.getElementById('naiteaGoogleStatus'); if (!status) return;
        status.textContent = message || (connection.connected ? 'Compte Google relié. Choisis ton établissement pour consulter ses avis.' : connection.configured ? 'Connexion prête. Autorise l’accès à la fiche que tu gères.' : 'La connexion Google de Naïtea n’est pas encore activée. Les données de démonstration restent séparées de tes avis réels.');
        const b = document.querySelector('[data-platform="disconnect-google"]'); if (b) b.hidden = !connection.connected;
      }
      async function loadLocations() {
        const result = await api('locations');
        document.getElementById('naiteaGoogleLocations').innerHTML = `<label class="field"><span>Ton établissement</span><select id="naiteaGoogleLocation"><option value="">Choisir l’établissement</option>${result.locations.map(l => `<option value="${esc(l.name)}" ${l.name === selectedLocation ? 'selected' : ''}>${esc(l.title)} · ${esc(l.address || '')}</option>`).join('')}</select></label>`;
      }
      async function loadReviews() {
        if (!connection.connected) { paintGoogleStatus(connection.configured ? 'Connecte d’abord le compte qui gère ta fiche.' : 'Les autorisations Google Business doivent être activées pour Naïtea avant de relier ta fiche.'); return; }
        if (!selectedLocation && !document.getElementById('naiteaGoogleLocation') && document.getElementById('naiteaGoogleLocations')) await loadLocations();
        selectedLocation = document.getElementById('naiteaGoogleLocation')?.value || selectedLocation;
        if (!selectedLocation) return paintGoogleStatus('Choisis ton établissement puis actualise les avis.');
        const requestedLocation = selectedLocation, result = await api('reviews', { location: requestedLocation });
        if (requestedLocation !== selectedLocation) return;
        googleReviews.forEach((r, n) => { const input = document.getElementById('naiteaGoogleReply' + n); if (input) googleReplyDrafts.set(loadedReviewLocation + ':' + r.id, input.value); });
        googleReviews = result.reviews; loadedReviewLocation = requestedLocation;
        local().googleLocation = selectedLocation;
        const previous = local().googleReviewIds, ids = googleReviews.map(r => r.id);
        if (previous && ids.some(id => !previous.includes(id))) state().logs.unshift({ id: deps.uid(), type: 'star', text: 'De nouveaux avis Google attendent une réponse.', date: 'À l’instant · Google Business Profile' });
        local().googleReviewIds = ids;
        deps.setGoogleSummary(result);
        const inbox = document.getElementById('naiteaGoogleReviews');
        if (inbox) inbox.innerHTML = `<div class="naitea-review-summary"><strong>${Number(result.averageRating || 0).toFixed(1)}/5</strong><span> · ${result.totalReviewCount} avis Google</span></div><h3>${googleReviews.length} avis sans réponse</h3>${googleReviews.map((r, n) => `<article class="naitea-google-review"><p>${'★'.repeat(r.rating)} · ${esc(r.author || 'Client Google')}</p><p class="naitea-review-text">${esc(r.comment || 'Avis sans commentaire')}</p><label class="field"><span>Ta réponse publique</span><textarea id="naiteaGoogleReply${n}" rows="4" maxlength="4000">${esc(googleReplyDrafts.get(requestedLocation + ':' + r.id) || '')}</textarea></label><div class="naitea-choice-row">${button('draft-google-reply', 'Préparer une réponse', `data-index="${n}"`)}${button('publish-google-reply', 'Publier sur Google', `data-index="${n}"`)}</div><p class="fine" role="status" id="naiteaGoogleReplyStatus${n}"></p></article>`).join('') || '<p>Tous les avis récupérés ont déjà une réponse.</p>'}`;
        paintGoogleStatus('Avis actualisés depuis ton établissement Google. Une validation est demandée avant chaque publication.');
      }
      function calendarManage() {
        const options = state().events.map(e => `<option value="${esc(e.id)}">${esc(e.title)} · ${esc(e.date)}</option>`).join('');
        deps.showModal('Mon atelier dans Google Agenda', '', `<form id="naiteaCalendarForm"><label class="field"><span>Atelier</span><select name="eventId">${options}</select></label><label class="checkline"><input type="checkbox" name="includeRoster" checked> Ajouter les noms et emails des inscrits dans la description privée de mon événement</label><label class="checkline"><input type="checkbox" name="inviteAttendees"> Envoyer une invitation Google aux inscrits (emails réels, à confirmer)</label><p class="fine">Les invités ne voient pas les autres invités. Les adresses personnelles et numéros de téléphone ne sont jamais exportés.</p><div id="naiteaCalendarPreview"></div><div class="naitea-choice-row">${button('calendar-preview', 'Voir la liste et l’aperçu')}${button('calendar-ics', 'Télécharger pour mon agenda privé')}<button class="btn" type="submit">Mettre à jour dans Google Agenda</button></div><p id="naiteaCalendarStatus" role="status" class="fine">${connection.connected ? 'Compte Google relié.' : 'La mise à jour directe demande une connexion Google autorisée. Le téléchargement reste disponible.'}</p></form>`);
        calendarPreview();
      }
      function calendarDraft() {
        const form = document.getElementById('naiteaCalendarForm'), event = state().events.find(e => e.id === form.elements.eventId.value); if (!event) throw Error('Choisis un atelier.');
        return { form, event, payload: T.calendarPayload(event, state().signups, { includeRoster: form.elements.includeRoster.checked, inviteAttendees: form.elements.inviteAttendees.checked }, B) };
      }
      function calendarPreview() { const { event, payload } = calendarDraft(); document.getElementById('naiteaCalendarPreview').innerHTML = `<h3>${esc(event.title)}</h3><pre>${esc(payload.description)}</pre><p class="fine">${payload.attendees?.length || 0} invitation(s) demandée(s). Aucun envoi avant confirmation.</p>`; }
      async function submit(form) {
        // Only handled forms return true; callers must await this method.
        if (form.id === 'naiteaGiftDesign') { const design=readDesign();if(design.template!=='imported'&&giftStudioEditor?.validate()){document.getElementById('naiteaGiftDesignStatus').textContent=giftStudioEditor.validate();return true;}if(design.template==='imported'){const error=giftTemplateEditor?.validate();if(error){document.getElementById('naiteaGiftDesignStatus').textContent=error;return true;}}else if (giftImageBusy || giftImageFailed || giftLogoBusy || giftLogoFailed) { document.getElementById('naiteaGiftDesignStatus').textContent = 'Attends la fin du cadrage ou choisis une autre photo avant d’enregistrer.'; return true; } if(manualGift()){const gift=manualGift(),example=previewGift();gift.design=design;for(const key of ['recipient','buyerName','message'])gift[key]=example[key]||'';}else local().giftDesign = design; if (deps.save()) { if(!giftManualCode){if(giftShare.loading)await mountGiftSharing();if(giftShare.available)await publishGiftModel();} document.getElementById('naiteaGiftDesignStatus').textContent = giftManualCode?'Personnalisation de ce bon enregistrée.':giftShare.error?'Modèle enregistré sur cet appareil. '+giftShare.error:giftShare.model?.published?'Modèle enregistré et lien prêt dans la section Partager.':'Modèle enregistré pour les prochains bons.'; updateGiftPreview();updateGiftLinks(); } return true; }
        if (form.id === 'naiteaChatForm') { const q = form.elements.question.value.trim(); if (q) { answerChat(q); form.reset(); } return true; }
        if (form.id === 'naiteaChatSettings') { local().chatEnabled = form.elements.enabled.checked; if (deps.save()) { deps.render(); deps.toast('Affichage de l’assistant enregistré.'); } return true; }
        if (form.id === 'naiteaGooglePublish') {
          const reviewId = form.elements.reviewId.value, reviewLocation = form.elements.reviewLocation.value, reply = form.elements.reply.value.trim();
          if (!form.elements.confirm.checked || !reviewId || !reviewLocation || !reply) return true;
          const submit = form.querySelector('button[type="submit"]'); submit.disabled = true;
          try { await api('reply', { location: reviewLocation, review: reviewId, reply, confirmed: true }); googleReplyDrafts.delete(reviewLocation + ':' + reviewId); deps.closeModal(); await loadReviews(); deps.toast('Réponse publiée sur Google.'); } catch (e) { form.querySelector('[role="status"]').textContent = e.message; } finally { submit.disabled = false; } return true;
        }
        if (form.id === 'naiteaCalendarForm') {
          const { event, payload } = calendarDraft(), status = document.getElementById('naiteaCalendarStatus');
          if (!connection.connected) { status.textContent = 'Relie Google depuis Personnaliser mon profil pour activer la mise à jour directe.'; return true; }
          if (payload.attendees?.length && !form.elements.confirmInvites?.checked) { status.innerHTML = '<label class="checkline"><input name="confirmInvites" type="checkbox" required> Je confirme l’envoi de ces invitations réelles aux inscrits.</label>'; return true; }
          try { const result = await api('calendar', { eventId: event.id, googleEventId: local().googleEvents?.[event.id] || '', payload, sendInvites: !!payload.attendees?.length, confirmed: true }); local().googleEvents ||= {}; local().googleEvents[event.id] = result.id; deps.save(); status.textContent = 'Événement mis à jour dans Google Agenda. Actualise à nouveau après de nouvelles inscriptions.'; } catch (e) { status.textContent = e.message; } return true;
        }
        return false;
      }
      async function draftDescription(b) {
        const form = b.closest('form'), title = form.elements.title.value, audiences = new FormData(form).getAll('audiences');
        let text = T.description({ title, audiences }), source = 'Proposition locale de démonstration, sans appel à une IA distante.';
        if (workshopAI) {
          b.disabled = true;
          try {
            const token = await deps.getAccessToken(); if (!token) throw Error('Connecte-toi pour utiliser l’IA.');
            const r = await fetch('/api/workshop-description', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ title, audiences, consent: true }) });
            const result = await r.json(); if (!r.ok) throw Error(result.error || 'IA indisponible.'); text = result.text; source = 'Proposition IA, à relire et personnaliser.';
          } finally { b.disabled = false; }
        }
        const area = form.elements.description;
        if (area.value.trim()) {
          const preview = document.createElement('div'); preview.innerHTML = `<label class="field"><span>Proposition à relire</span><textarea rows="12" readonly>${esc(text)}</textarea></label>${button('use-description', 'Utiliser cette proposition')}<p class="fine">${source} Ton texte actuel reste conservé jusqu’à validation.</p>`;
          form.querySelector('.naitea-description-proposal')?.remove(); preview.className = 'naitea-description-proposal'; preview.dataset.text = text; b.closest('.naitea-description-tools').after(preview);
        } else { area.value = text; document.getElementById('naiteaDescriptionStatus').textContent = source; }
      }
      document.addEventListener('input', event => {
        const form = event.target.form;
        if (form && ['v8BookAppointment', 'bookEvent'].includes(form.id) && event.target.name) { const context = bookingContext(form); if (context) { draftKey = context.key; bookingDraft = { ...bookingDraft, ...Object.fromEntries(new FormData(form)) }; } }
        if(event.target.closest('#naiteaGiftDesign')&&!event.target.matches('[type=file]')){if(['title','subtitle','accent','background','text'].includes(event.target.name))giftStudioEditor?.patch(event.target.name,event.target.value);updateGiftPreview();}
      }, true);
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && chatOpen && event.target.closest('#naiteaChat,#naiteaChatLauncher')) { event.preventDefault(); toggleChat(false); }
      });
      document.addEventListener('change', async event => {
        if(event.target.form?.id==='naiteaGiftDesign'&&event.target.name==='template'){const form=event.target.form;if(event.target.value==='imported')form.elements.giftFormat.value='original';else if(form.elements.giftFormat.value==='original')form.elements.giftFormat.value='a6-landscape';if(event.target.value==='custom'&&!readDesign().studio.layers.length){giftStudioDraft=S.seed({...readDesign(),template:'custom'},state().brand.name);giftStudioEditor.replace(giftStudioDraft);}giftStudioDraft=null;giftStudioEditor?.replace(S.model(readDesign(),state().brand.name));syncGiftMode();updateGiftPreview();}if(event.target.form?.id==='naiteaGiftDesign'&&['giftFormat','giftWidth','giftHeight'].includes(event.target.name)){giftStudioEditor?.replace(S.model(readDesign(),state().brand.name));syncGiftMode();updateGiftPreview();}
        if (event.target.closest('#createEvent,#editEvent')) workshopFields();
        if (event.target.name === 'bookingModality') { modalityFields(); const form = event.target.form; bookingDraft = { ...bookingDraft, ...Object.fromEntries(new FormData(form)) }; }
        if (event.target.id === 'berceauGiftOffer') giftSelection();
        if(event.target.id==='naiteaGiftEmbedOffer')updateGiftLinks();
        if (event.target.id === 'naiteaGoogleLocation') selectedLocation = event.target.value;
        if (event.target.closest('#naiteaCalendarForm')) {
          const form = event.target.form;
          if (event.target.name === 'inviteAttendees' && event.target.checked) form.elements.includeRoster.checked = false;
          if (event.target.name === 'includeRoster' && event.target.checked) form.elements.inviteAttendees.checked = false;
          calendarPreview();
        }
        const type = event.target.dataset.giftImage;
        if (type) {
          const file = event.target.files?.[0], form = event.target.form; if (!file) return;
          const cropper = giftCropper;
          try {
            if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) throw Error('Utilise un PNG, JPEG ou WebP de 12 Mo maximum.');
            if (type === 'photo') { if (!cropper) throw Error('Recadrage indisponible. Actualise la page.'); syncGiftMode();await cropper.setSource(file); }
            else {await giftLogoCropper.setSource(file);}
          } catch (e) { if (form.isConnected) { if (type === 'photo') { giftImageBusy = false; giftImageFailed = true; } deps.toast(e.message); } }
          event.target.value = '';
        }
      }, true);
      document.addEventListener('click', async event => {
        const deletedMessage = event.target.closest('[data-v12="remove-message"]');
        if (deletedMessage) { state().v8.emails = state().v8.emails.filter(e => e.contactMessageId !== deletedMessage.dataset.id); deps.save(); }
        const b = event.target.closest('[data-platform]'); if (!b) return;
        const action = b.dataset.platform; event.preventDefault();
        try {
          if(action==='personalize-issued-gift'){if(!local().gifts.some(g=>g.code===b.dataset.code))return;giftManualCode=b.dataset.code;giftExample={};giftShareRevision++;deps.render();document.querySelector('.naitea-gift-design')?.scrollIntoView({block:'start'});return;}
          if(action==='back-gift-model'){giftManualCode='';giftExample={};giftShareRevision++;deps.render();return;}
          if(action==='download-gift-example'){const mode=readDesign().template,error=mode==='imported'?giftTemplateEditor?.validate():giftStudioEditor?.validate()||(giftImageBusy||giftImageFailed||giftLogoBusy||giftLogoFailed?'Attends la préparation de la photo.':'');if(error)throw Error(error);await document.fonts.ready;const d=readDesign(),gift=previewGift(),blob=await S.exportPNG(d,gift,T.giftLabel(gift,state().offers));deps.download('Naitea-modele-bon-cadeau-exemple.png',blob,'image/png');return;}
          if(action==='apply-gift-brand'){if(document.getElementById('naiteaGiftDesign')?.elements.template.value==='imported')giftTemplateEditor?.applyBrand(state().brand);else giftStudioEditor?.applyBrand(state().brand);return;}
          if(action==='customize-gift-model')return customizeGift();
          if (action === 'draft-description') return await draftDescription(b);
          if (action === 'use-description') { const form = b.closest('form'); form.elements.description.value = b.closest('.naitea-description-proposal').dataset.text; b.closest('.naitea-description-proposal').remove(); return; }
          if (action === 'remove-gift-logo' || action === 'remove-gift-photo') { const key = action.endsWith('logo') ? 'logo' : 'photo'; giftImageDraft[key] = ''; if(key==='logo'){giftLogoRevision++;giftLogoCropper?.clear();giftLogoBusy=giftLogoFailed=false;giftStudioEditor?.setLogo('');}if (key === 'photo') { giftEditRevision++; giftCropper?.clear(); giftImageBusy = giftImageFailed = false; } updateGiftPreview(); return; }
          if(action==='publish-gift-model'||action==='unpublish-gift-model')return publishGiftModel(action==='unpublish-gift-model');
          if (action === 'copy-gift-url' || action === 'copy-gift-iframe') { const input = document.getElementById(action.endsWith('url') ? 'naiteaGiftURL' : 'naiteaGiftIframe'); try { await navigator.clipboard.writeText(input.value); deps.toast('Copié.'); } catch { input.focus(); input.select(); deps.toast('Texte sélectionné. Utilise Ctrl ou Cmd C.'); } return; }
          if (action === 'buy-specific-gift' || action === 'buy-generic-gift') { deps.openGift(); if (action === 'buy-specific-gift') { const select = document.getElementById('berceauGiftOffer'); select.value = b.dataset.offer; select.dispatchEvent(new Event('change', { bubbles: true })); } return; }
          if (action === 'toggle-chat') return toggleChat();
          if (action === 'chat-prompt') return answerChat(b.dataset.question);
          if (action === 'clear-chat') { chatContext = {}; chatHistory = []; document.getElementById('naiteaChatMessages').innerHTML = '<p class="naitea-chat-answer"><span class="naitea-chat-author">Assistant</span>Discussion effacée. Quelle information recherchez-vous sur cette fiche ?</p>'; document.querySelector('#naiteaChatForm input').focus(); return; }
          if (action === 'chat-offers') return openChatDestination('v8ParentAppointments');
          if (action === 'chat-contact') return openChatDestination('v12Contact');
          if (action === 'contact-email') { const form = document.getElementById('v12ContactForm'), data = Object.fromEntries(new FormData(form)), email = state().profile.email; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) throw Error('L’adresse email de la professionnelle n’est pas renseignée.'); if (!data.message?.trim() || !data.name?.trim() || !data.email?.trim()) throw Error('Complétez votre prénom, votre email et votre question.'); location.href = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Question depuis Naïtea') + '&body=' + encodeURIComponent(`Bonjour ${state().profile.first || ''},\n\n${data.message.slice(0, 1500)}\n\n${data.name}\n${data.email}\n\nMessage préparé depuis l’aperçu Naïtea. Vérifiez les données avant envoi.`); return; }
          if (action === 'connect-google') { b.disabled = true; const result = await api('start'); location.assign(result.url); return; }
          if (action === 'disconnect-google') { await api('disconnect', {}); connection.connected = false; googleReviews = []; document.getElementById('naiteaGoogleReviews').innerHTML = ''; document.getElementById('naiteaGoogleLocations').innerHTML = ''; paintGoogleStatus(); return; }
          if (action === 'load-google-reviews') { if (busy) return; busy = true; b.disabled = true; await loadReviews(); return; }
          if (action === 'draft-google-reply') { const r = googleReviews[+b.dataset.index]; document.getElementById('naiteaGoogleReply' + b.dataset.index).value = B.localReviewReply({ rating: r.rating }); document.getElementById('naiteaGoogleReplyStatus' + b.dataset.index).textContent = 'Base de réponse locale à personnaliser. Aucun texte envoyé à une IA ni publié.'; return; }
          if (action === 'publish-google-reply') { const i = +b.dataset.index, r = googleReviews[i], reply = document.getElementById('naiteaGoogleReply' + i).value.trim(); if (!reply) throw Error('Prépare et relis ta réponse avant publication.'); deps.showModal('Publier cette réponse sur Google ?', '', `<form id="naiteaGooglePublish"><input type="hidden" name="reviewId" value="${esc(r.id)}"><input type="hidden" name="reviewLocation" value="${esc(loadedReviewLocation)}"><p>${esc(r.comment || 'Avis sans commentaire')}</p><label class="field"><span>Réponse publique</span><textarea name="reply" rows="6" required maxlength="4000">${esc(reply)}</textarea></label><label class="checkline"><input name="confirm" type="checkbox" required> J’ai relu ce texte. Je confirme sa publication réelle sur ma fiche Google.</label><button class="btn" type="submit">Publier la réponse</button><p role="status" class="fine"></p></form>`); return; }
          if (action === 'calendar-manage') return calendarManage();
          if (action === 'calendar-preview') return calendarPreview();
          if (action === 'calendar-ics') { const { event, payload } = calendarDraft(), entry = B.calendarEntry(event, 'workshop'); entry.description = payload.description; const content = B.calendarICS([entry]).replace('BEGIN:VEVENT\r\n', 'BEGIN:VEVENT\r\nCLASS:PRIVATE\r\n'); deps.download('Naitea-atelier-inscrits-prive.ics', content, 'text/calendar;charset=utf-8'); return; }
        } catch (e) { if (action.includes('google')) paintGoogleStatus(e.message); else deps.toast(e.message || 'Cette action est indisponible.'); }
        finally { busy = false; b.disabled = false; }
      }, true);
      fetch('/api/google?action=status', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(r => { if (r) { connection = r; paintGoogleStatus(); } }).catch(() => {});
      fetch('/api/workshop-description', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(r => { workshopAI = r?.configured === true; }).catch(() => {});
      selectedLocation = local().googleLocation || '';
      // Poll only while this view is open. No claim of unattended background delivery.
      setInterval(() => { if (connection.connected && selectedLocation && !document.hidden && deps.mode() === 'pro' && !busy && !document.getElementById('naiteaGooglePublish') && ![...document.querySelectorAll('.naitea-google-review textarea')].some(n => n.value.trim() || n === document.activeElement)) { busy = true; loadReviews().catch(e => paintGoogleStatus(e.message)).finally(() => busy = false); } }, 300000);
      importGiftShop();
      return { eventForm, decorateBooking, decorateGift, before, after, afterRender, submit, giftShopMode, giftShop, giftCard, downloadGift, icon };
    },
  };
})(globalThis);
