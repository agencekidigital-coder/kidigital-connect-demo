(function () {
  'use strict';
  if (document.body?.dataset.page !== 'billing-setup') return;
  const $ = id => document.getElementById(id), form = $('billingSetupForm'), refs = globalThis.NaiteaTaxReferences || [];
  const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  let client, owner = '', generation = 0, profile = null, payload = null, busy = false;
  const controllers = new Set();
  const errors = { BILLING_INVALID: 'Vérifie les champs et les identifiants SIREN / SIRET.', BILLING_PROFILE_CHANGED: 'Tes informations ont changé dans un autre onglet. Recharge les informations enregistrées avant de modifier cette version.', AUTH_REQUIRED: 'Reconnecte-toi pour préparer ta facturation.', ACCESS_REQUIRED: 'Ton invitation doit être activée pour continuer.' };
  function reset() { generation++; controllers.forEach(c => c.abort()); controllers.clear(); owner = ''; profile = payload = null; busy = false; form.reset(); form.hidden = true; $('billingSetupStatus').textContent = ''; $('billingSetupOwner').textContent = ''; $('billingSetupFields').disabled = false; $('billingSetupSave').disabled = false; $('billingSetupReload').disabled = false; }
  function status(text, error = false) { $('billingSetupStatus').textContent = text; $('billingSetupStatus').dataset.error = String(error); }
  function notice(title, message, login = false, retry = false) { $('billingSetupNotice').hidden = false; $('billingSetupNoticeTitle').textContent = title; $('billingSetupMessage').textContent = message; $('billingSetupLogin').hidden = !login; $('billingSetupRetry').hidden = !retry; }
  function conditional() {
    $('billingCompany').hidden = form.elements.entity.value !== 'company';
    const regime = form.elements.taxRegime.value, choice = refs.find(ref => ref.id === $('billingTaxReference').value);
    $('billingTaxed').hidden = regime !== 'taxed'; $('billingExempt').hidden = !['franchise', 'exempt'].includes(regime);
    $('billingExemption').readOnly = !!choice; $('billingTaxHelp').textContent = choice?.note || 'Renseigne uniquement le fondement applicable à ton activité. Un atelier de bien-être ne bénéficie pas automatiquement de l’exonération des soins.';
    $('billingTaxSource').hidden = !choice; if (choice) $('billingTaxSource').href = choice.url;
  }
  for (const ref of refs) { const option = document.createElement('option'); option.value = ref.id; option.textContent = ref.label; $('billingTaxReference').insertBefore(option, $('billingTaxReference').lastElementChild); }
  form.elements.entity.addEventListener('change', conditional);
  form.elements.taxRegime.addEventListener('change', () => { const regime = form.elements.taxRegime.value; if (regime === 'franchise') { const ref = refs.find(ref => ref.id === 'franchise'); $('billingTaxReference').value = 'franchise'; if (ref) form.elements.exemption.value = ref.mention; } else if ($('billingTaxReference').value === 'franchise') { $('billingTaxReference').value = ''; form.elements.exemption.value = ''; } conditional(); });
  $('billingTaxReference').addEventListener('change', () => { const ref = refs.find(ref => ref.id === $('billingTaxReference').value); if (ref) { form.elements.taxRegime.value = ref.regime; form.elements.exemption.value = ref.mention; } else { form.elements.taxRegime.value = 'exempt'; form.elements.exemption.value = ''; } conditional(); });
  async function request(snapshot, body = null) {
    const user = owner, session = await client.auth.getSession();
    if (snapshot !== generation || session.error || session.data?.session?.user?.id !== user || !session.data.session.access_token) throw Error('Session à vérifier.');
    const controller = new AbortController(); controllers.add(controller); const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch('/api/billing-profile', { method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store', signal: controller.signal, headers: { Authorization: 'Bearer ' + session.data.session.access_token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (snapshot !== generation) throw Error('Session modifiée.');
      const data = await response.json(); if (snapshot !== generation) throw Error('Session modifiée.');
      if (!response.ok) { const error = Error(errors[data.error] || 'La préparation de la facturation est indisponible. Réessaie.'); error.code = data.error; error.known = response.status < 500; throw error; }
      if (data.mode !== 'setup') throw Error('Cette réponse ne correspond pas à la préparation de la facturation.');
      return data;
    } finally { clearTimeout(timer); controllers.delete(controller); }
  }
  async function refresh(snapshot, saved = false) {
    const data = await request(snapshot); if (snapshot !== generation) return;
    if (data.ownerId !== owner || data.version !== null && !UUID.test(data.version || '') || !data.details || typeof data.details !== 'object' || Array.isArray(data.details) || !Array.isArray(data.missing)) throw Error('Les informations reçues sont incomplètes.');
    profile = data; payload = null;
    for (const [key, value] of Object.entries(data.details)) { const input = form.elements.namedItem(key); if (!input) continue; if (input.type === 'checkbox') input.checked = value === true; else input.value = String(value); }
    $('billingTaxReference').value = data.details.taxRegime === 'franchise' ? 'franchise' : refs.find(ref => ref.mention === data.details.exemption)?.id || (data.details.exemption ? 'other' : ''); conditional();
    const list = $('billingMissing'); list.replaceChildren(); for (const text of data.missing) { if (typeof text !== 'string' || text.length > 200) throw Error('Liste incomplète.'); const li = document.createElement('li'); li.textContent = text; list.append(li); }
    $('billingMissingIntro').textContent = data.missing.length ? 'Tu peux enregistrer maintenant. Il restera à compléter :' : 'Les champs nécessaires sont renseignés. Tu peux activer les PDF des paiements de test depuis les bons cadeaux ou le suivi des réservations.';
    $('billingSetupNotice').hidden = true; form.hidden = false; $('billingSetupFields').disabled = false; $('billingSetupSave').textContent = 'Enregistrer mes informations';
    status(saved ? 'Informations de facturation enregistrées. Elles seront conservées pour la suite.' : '');
  }
  function schedule() { reset(); const snapshot = generation; notice('Vérification de ta connexion…', ''); setTimeout(() => load(snapshot), 0); }
  async function load(snapshot) {
    try { const session = await client.auth.getSession(); if (snapshot !== generation) return; if (session.error || !session.data?.session?.access_token) return notice('Connecte-toi pour continuer.', 'Utilise ton compte invité à la bêta.', true); const checked = await client.auth.getUser(); if (snapshot !== generation) return; if (checked.error || !UUID.test(checked.data?.user?.id || '') || checked.data.user.id !== session.data.session.user?.id) return notice('Connexion à vérifier.', 'Reconnecte-toi à ton compte professionnel.', true); owner = checked.data.user.id; $('billingSetupOwner').textContent = checked.data.user.email || ''; await refresh(snapshot); }
    catch (error) { if (snapshot === generation) notice('Informations indisponibles.', error.message, ['AUTH_REQUIRED', 'ACCESS_REQUIRED'].includes(error.code), true); }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (!profile || !owner || busy) return; const snapshot = generation;
    if (!payload) { if (!form.reportValidity()) return; const details = { ...profile.details }; for (const key of Object.keys(details)) { const input = form.elements.namedItem(key); if (!input) continue; details[key] = input.type === 'checkbox' ? input.checked : key === 'vatRate' ? Number(input.value) : input.value.normalize('NFC').trim(); } details.siren = details.siren.replace(/[\s.]/g, ''); details.siret = details.siret.replace(/[\s.]/g, ''); details.vatId = details.vatId.toUpperCase(); payload = { details, expected_version: profile.version }; }
    busy = true; $('billingSetupFields').disabled = true; $('billingSetupSave').disabled = true; $('billingSetupReload').disabled = true; status('Enregistrement…');
    try { const result = await request(snapshot, payload); if (snapshot !== generation) return; if (!['SAVED', 'ALREADY_SAVED'].includes(result.code) || !UUID.test(result.version || '')) throw Error('Réponse non confirmée.'); await refresh(snapshot, true); }
    catch (error) { if (snapshot !== generation) return; if (error.known) { payload = null; $('billingSetupFields').disabled = false; status(error.message, true); } else { $('billingSetupSave').textContent = 'Vérifier cet enregistrement'; status('La réponse n’est pas confirmée. Clique sur « Vérifier cet enregistrement » pour reprendre la même demande, ou recharge les informations enregistrées.', true); } }
    finally { if (snapshot === generation) { busy = false; $('billingSetupSave').disabled = false; $('billingSetupReload').disabled = false; } }
  });
  $('billingSetupReload').addEventListener('click', () => { if (!busy) schedule(); }); $('billingSetupRetry').addEventListener('click', () => { if (client) schedule(); else start(); });
  async function start() {
    try { const flags = await fetch('/api/deployment', { cache: 'no-store', credentials: 'omit' }).then(response => response.ok ? response.json() : null); if (!flags?.billingProfileSetup) return notice('Cette préparation n’est pas ouverte.', 'Tu peux déjà préparer ta fiche et tes offres.'); const config = await fetch('/api/public-config', { cache: 'no-store', credentials: 'omit' }).then(response => response.ok ? response.json() : null); if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config?.url || '') || typeof config.publishableKey !== 'string') throw Error(); const sdk = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm'); client = sdk.createClient(config.url, config.publishableKey); client.auth.onAuthStateChange((event, session) => { if (owner && session?.user?.id === owner && ['TOKEN_REFRESHED', 'SIGNED_IN', 'USER_UPDATED'].includes(event)) return; schedule(); }); schedule(); }
    catch { notice('Connexion indisponible.', 'Réessaie un peu plus tard.', false, true); }
  }
  start();
})();
