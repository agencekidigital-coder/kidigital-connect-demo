/* Private booking and payment notifications. Only read identifiers are stored on this device. */
(function (root) {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const EVENT_ID = /^(?:live:)?(?:(?:refund|booking):)?(workshop|appointment|gift|trial):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const MAX_ITEMS = 100, MAX_READ = 5000;
  const STORAGE_PREFIX = 'naitea-payment-notifications-read-v1:';
  const money = cents => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
  function storageKey(owner) {
    if (typeof owner !== 'string' || !UUID.test(owner)) throw Error('Invalid notification owner');
    return STORAGE_PREFIX + owner.toLowerCase();
  }
  function readIdentifiers(value) {
    try {
      const list = typeof value === 'string' ? JSON.parse(value) : value;
      return Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string' && EVENT_ID.test(id)).map(id => id.toLowerCase()))].slice(-MAX_READ) : [];
    } catch { return []; }
  }
  function mergeRead(current, identifiers) {
    return readIdentifiers([...readIdentifiers(current), ...readIdentifiers(identifiers)]);
  }
  function unreadCount(rows, read) {
    const identifiers = new Set(readIdentifiers(read));
    return rows.filter(row => !identifiers.has(row.id)).length;
  }
  function validatePayload(payload, owner) {
    if (!payload || typeof payload.ownerId !== 'string' || payload.ownerId.toLowerCase() !== owner || !['test', 'live'].includes(payload.mode) || !Array.isArray(payload.notifications) || payload.notifications.length > MAX_ITEMS || typeof payload.hasMore !== 'boolean') throw Error('Invalid notifications');
    const unique = new Map(), live = payload.mode === 'live';
    for (const row of payload.notifications) {
      if (!row || !['workshop', 'appointment', 'gift', 'trial'].includes(row.kind) || (live && row.kind === 'trial') || typeof row.bookingId !== 'string' || !UUID.test(row.bookingId)) throw Error('Invalid booking');
      if (row.type === 'booking') {
        const id = (row.isTest ? '' : 'live:') + 'booking:' + row.kind + ':' + row.bookingId.toLowerCase();
        if (!['appointment', 'workshop'].includes(row.kind) || typeof row.isTest !== 'boolean' || row.id !== id ||
            typeof row.title !== 'string' || !row.title.trim() || row.title.length > 250 ||
            typeof row.occurredAt !== 'string' || !Number.isFinite(Date.parse(row.occurredAt)) ||
            typeof row.startsAt !== 'string' || !Number.isFinite(Date.parse(row.startsAt))) throw Error('Invalid booking notification');
        unique.set(id, { id, kind: row.kind, bookingId: row.bookingId.toLowerCase(), type: 'booking', isTest: row.isTest,
          title: row.title, occurredAt: row.occurredAt, startsAt: row.startsAt });
        continue;
      }
      if (['refunded', 'isDeposit', 'bookingConfirmed'].some(field => Object.hasOwn(row, field) && typeof row[field] !== 'boolean')) throw Error('Invalid payment type');
      const id = (live ? 'live:' : '') + (row.refunded ? 'refund:' : '') + row.kind + ':' + row.bookingId.toLowerCase();
      if (typeof row.id !== 'string' || row.id.toLowerCase() !== id || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 250 ||
          !Number.isSafeInteger(row.amountCents) || row.amountCents < 50 || !Number.isSafeInteger(row.balanceDueCents) || row.balanceDueCents < 0 ||
          ((row.refunded || row.kind === 'gift') && (row.balanceDueCents || row.isDeposit)) ||
          typeof row.occurredAt !== 'string' || !Number.isFinite(Date.parse(row.occurredAt)) ||
          (row.kind === 'gift' ? row.startsAt !== null : typeof row.startsAt !== 'string' || !Number.isFinite(Date.parse(row.startsAt)))) throw Error('Invalid notification');
      const item = { id, kind: row.kind, bookingId: row.bookingId.toLowerCase(), title: row.title, amountCents: row.amountCents, balanceDueCents: row.balanceDueCents, occurredAt: row.occurredAt, startsAt: row.startsAt, refunded: row.refunded === true, isDeposit: row.isDeposit ?? row.balanceDueCents > 0, bookingConfirmed: row.bookingConfirmed === true };
      if (!unique.has(item.id)) unique.set(item.id, item);
    }
    return { notifications: [...unique.values()].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id)), hasMore: payload.hasMore };
  }
  function create(deps) {
    const browser = deps.browser || root, doc = deps.document || root.document;
    const fetchImpl = deps.fetchImpl || ((...args) => browser.fetch(...args));
    let storage;
    try { storage = deps.storage === undefined ? browser.localStorage : deps.storage; } catch { storage = null; }
    let started = false, destroyed = false, client = null, subscription = null, owner = null;
    let mode = null, rows = [], read = [], hasMore = false, loaded = false, loading = false, message = '';
    let generation = 0, inFlight = null, pollTimer = null, clientTimer = null, deferredTimer = null, announcementTimer = null, attempts = 0;
    const workspace = () => !destroyed && deps.isWorkspace();
    const visible = () => workspace() && (!doc || doc.visibilityState !== 'hidden');
    const current = task => !destroyed && inFlight === task && generation === task.generation && visible();
    const text = (tag, value, className) => {
      const element = doc.createElement(tag); element.textContent = value;
      if (className) element.className = className;
      return element;
    };
    const ownModal = () => doc?.getElementById('naiteaPaymentNotifications');
    function readStored() {
      if (!owner) return [];
      try { return readIdentifiers(storage?.getItem(storageKey(owner))); } catch { return []; }
    }
    function closeOwnModal() { if (ownModal()) deps.closeModal(); }
    function abort() {
      generation++;
      inFlight?.controller.abort(); inFlight = null; loading = false;
    }
    function clearOwner() {
      abort(); owner = null; rows = []; read = []; loaded = false; mode = null; hasMore = false; message = '';
      browser.clearTimeout(announcementTimer); announcementTimer = null;
      closeOwnModal();
      const status = doc?.getElementById('naiteaPaymentNotificationsStatus');
      if (status) { status.textContent = ''; status.hidden = true; }
    }
    function announce(additions) {
      const count = additions.length;
      if (!doc?.body || !visible() || !count) return;
      let status = doc.getElementById('naiteaPaymentNotificationsStatus');
      if (!status) {
        status = text('p', '', 'naitea-beta-status'); status.id = 'naiteaPaymentNotificationsStatus';
        status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); doc.body.append(status);
      }
      status.hidden = false;
      const first = additions[0];
      const booking = first.type === 'booking' || first.bookingConfirmed && !first.refunded;
      const suffix = (first.type === 'booking' ? first.isTest : mode === 'test') ? ' de test' : '';
      status.textContent = count > 1 ? count + ' nouvelles notifications.' :
        booking ? 'Une réservation' + suffix + ' a été confirmée.' :
        (first.refunded ? 'Un remboursement' : 'Un nouveau paiement') + suffix + ' a été confirmé.';
      browser.clearTimeout(announcementTimer);
      announcementTimer = browser.setTimeout(() => {
        status.textContent = ''; status.hidden = true; announcementTimer = null;
      }, 8000);
    }
    function button(label, action, id) {
      const element = text('button', label, 'btn secondary small'); element.type = 'button';
      element.dataset.privateNotifications = action;
      if (id) element.dataset.id = id;
      return element;
    }
    function paintModal() {
      const host = ownModal(); if (!host || !workspace()) return;
      const focused = host.contains(doc.activeElement) ? doc.activeElement : null;
      const focusAction = focused?.dataset?.privateNotifications;
      const focusId = focused?.dataset?.id;
      const toolbar = text('div', '', 'v8-toolbar');
      const refreshButton = button(loading ? 'Actualisation…' : 'Actualiser', 'refresh');
      refreshButton.disabled = loading;
      const all = button('Tout marquer comme lu', 'read-all');
      all.title = 'Le marquage comme lu s’applique à cet appareil.';
      all.disabled = !owner || !unreadCount(rows, read);
      const count = unreadCount(rows, read);
      toolbar.append(refreshButton);
      if (loaded && rows.length) toolbar.append(all, text('span', count === 0 ? 'Tout est lu' : count + (count > 1 ? ' non lues' : ' non lue')));
      const status = text('p', message || (loading && !loaded ? 'Chargement des notifications…' : !owner ? 'Connecte-toi pour retrouver tes notifications.' : ''), 'fine');
      status.setAttribute('role', 'status'); status.hidden = !status.textContent;
      const list = text('div', '', 'v8-news');
      const identifiers = new Set(read);
      for (const row of rows) {
        const item = text('article', '', identifiers.has(row.id) ? '' : 'unread');
        item.dataset.paymentNotificationId = row.id;
        const body = text('div', '');
        const booking = row.type === 'booking' || row.bookingConfirmed && !row.refunded;
        const test = row.type === 'booking' ? row.isTest : mode === 'test';
        const suffix = test ? ' (test)' : '';
        const label = row.refunded ? 'Remboursement confirmé' : row.kind === 'gift' ? 'Bon cadeau acheté' : row.kind === 'trial' ? 'Essai de paiement' : row.isDeposit ? 'Acompte reçu' : 'Paiement reçu';
        const bookingLabel = row.kind === 'workshop' ? 'Réservation d’atelier confirmée' : 'Réservation d’accompagnement confirmée';
        if (booking) {
          body.append(text('strong', bookingLabel + suffix));
          if (row.type !== 'booking') body.append(text('p', label + ' · ' + money(row.amountCents)));
        } else body.append(text('strong', label + suffix + ' · ' + money(row.amountCents)));
        body.append(text('p', row.title));
        const eventDate = booking ? row.startsAt : row.occurredAt;
        const date = text('time', new Date(eventDate).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }));
        date.dateTime = eventDate; body.append(date);
        if (row.balanceDueCents > 0) body.append(text('p', (test ? 'Solde simulé · ' : 'Reste à régler · ') + money(row.balanceDueCents)));
        const actions = text('div', '', 'v8-toolbar');
        const one = button(identifiers.has(row.id) ? 'Lu' : 'Marquer comme lu', 'read-one', row.id);
        one.disabled = identifiers.has(row.id);
        actions.append(one);
        if (row.kind === 'gift' || row.kind === 'trial' || row.refunded) {
          const link = text('a', row.kind === 'trial' ? 'Voir mes essais' : 'Voir le suivi', 'btn secondary small');
          link.href = mode === 'live' ? '/parametres-paiements#liveSales' : '/paiements-test#' +
            (row.kind === 'gift' ? 'giftCheckoutSection' : row.kind === 'trial' ? 'paymentTestTrials' : 'familyCheckoutSection');
          actions.append(link);
        } else actions.append(button(row.kind === 'workshop' ? 'Voir mes ateliers' : 'Voir le rendez-vous', 'visit', row.id));
        item.append(body, actions); list.append(item);
      }
      if (loaded && !message && !rows.length) list.append(text('p', 'Aucune notification pour le moment.'));
      host.replaceChildren(toolbar, status);
      if (loaded && mode === 'test' && !rows.some(row => row.type === 'booking' && !row.isTest)) host.append(text('p', 'Mode test · Aucun débit réel.', 'fine'));
      host.append(list);
      if (hasMore) host.append(text('p', 'Les 100 opérations les plus récentes sont affichées.', 'fine'));
      if (focusAction) {
        const controls = [...host.querySelectorAll('[data-private-notifications]')];
        const next = controls.find(control => !control.disabled && control.dataset.privateNotifications === focusAction && control.dataset.id === focusId)
          || controls.find(control => !control.disabled && focusId && control.dataset.id === focusId)
          || controls.find(control => !control.disabled);
        next?.focus();
      }
    }
    function decorate() {
      if (!doc) return;
      if (!workspace()) {
        if (inFlight) abort();
        closeOwnModal();
        doc.querySelectorAll('.v8-bell[data-private-notifications="open"]').forEach(element => element.remove());
        const status = doc.getElementById('naiteaPaymentNotificationsStatus'); if (status) status.hidden = true;
        return;
      }
      const count = unreadCount(rows, read);
      const bellHosts = new Set();
      for (const element of doc.querySelectorAll('[data-v8="notifications"], [data-private-notifications="open"]')) {
        // The historical chrome preserves the desktop host and recreates its bell.
        // Keep one bell per host instead of accumulating private and demo buttons.
        if (element.classList.contains('v8-bell')) {
          if (bellHosts.has(element.parentElement)) { element.remove(); continue; }
          bellHosts.add(element.parentElement);
        }
        element.removeAttribute('data-v8'); element.dataset.privateNotifications = 'open';
        element.setAttribute('aria-label', 'Notifications de paiement, ' + count + ' non lue(s)');
        const badge = element.querySelector('span');
        if (badge) { badge.textContent = count ? String(count) : ''; badge.hidden = count === 0; }
      }
    }
    function paint() { decorate(); paintModal(); }
    function connect() {
      const next = deps.getClient();
      if (!next?.auth) return false;
      if (next !== client) {
        subscription?.unsubscribe(); clearOwner(); client = next;
        const result = client.auth.onAuthStateChange((event, session) => {
          const nextOwner = session?.user?.id?.toLowerCase();
          if (owner && nextOwner === owner && ['TOKEN_REFRESHED', 'SIGNED_IN', 'USER_UPDATED', 'INITIAL_SESSION'].includes(event)) return;
          clearOwner(); decorate();
          browser.clearTimeout(deferredTimer);
          // Never run Supabase requests from inside its auth callback lock.
          deferredTimer = browser.setTimeout(() => { if (started && visible()) refresh(); }, 0);
        });
        subscription = result?.data?.subscription || null;
      }
      return true;
    }
    async function perform(task) {
      try {
        const result = await client.auth.getSession();
        if (!current(task)) return;
        const session = result?.data?.session, user = session?.user;
        if (result?.error || !user?.id || !UUID.test(user.id) || user.is_anonymous || !session.access_token) {
          owner = null; rows = []; read = []; loaded = false; mode = null; hasMore = false;
          message = 'Connecte-toi pour retrouver tes notifications.'; return;
        }
        const uid = user.id.toLowerCase();
        if (owner !== uid) {
          owner = uid; rows = []; read = readStored(); loaded = false; mode = null; hasMore = false;
        }
        const response = await fetchImpl('/api/payment-notifications', { method: 'GET', credentials: 'omit', cache: 'no-store', signal: task.controller.signal, headers: { Authorization: 'Bearer ' + session.access_token } });
        if (!current(task) || owner !== uid) return;
        if (response.status === 401 || response.status === 403) {
          rows = []; read = []; owner = null; loaded = false; mode = null; hasMore = false;
          message = 'Ta session doit être vérifiée. Reconnecte-toi.'; return;
        }
        if (response.status === 423) {
          rows = []; loaded = false; mode = null; hasMore = false;
          message = 'Les notifications ne sont pas activées pour le moment.'; return;
        }
        if (!response.ok) throw Error('Notifications unavailable');
        const payload = await response.json();
        if (!current(task) || owner !== uid) return;
        let verified;
        try { verified = validatePayload(payload, uid); }
        catch {
          rows = []; read = []; owner = null; loaded = false; mode = null; hasMore = false;
          throw Error('Notifications unavailable');
        }
        const previous = new Set(rows.map(row => row.id)), initial = !loaded || mode !== payload.mode;
        mode = payload.mode;
        rows = verified.notifications; hasMore = verified.hasMore; loaded = true; message = '';
        if (!initial) announce(rows.filter(row => !previous.has(row.id) && !read.includes(row.id)));
      } catch (error) {
        if (current(task) && error?.name !== 'AbortError') message = 'Impossible de charger les notifications. Réessaie avec Actualiser.';
      } finally {
        if (inFlight === task && generation === task.generation) { inFlight = null; loading = false; paint(); }
      }
    }
    function refresh() {
      if (!visible()) return Promise.resolve();
      if (!connect()) { message = 'Connexion en cours…'; paint(); return Promise.resolve(); }
      if (inFlight) return inFlight.promise;
      const task = { generation: ++generation, controller: new AbortController(), promise: null };
      inFlight = task; loading = true; message = ''; paint();
      task.promise = perform(task); return task.promise;
    }
    function persistRead(identifiers) {
      if (!owner) return;
      read = mergeRead(mergeRead(readStored(), read), identifiers);
      try { storage?.setItem(storageKey(owner), JSON.stringify(read)); } catch { /* Read state still works in memory. */ }
      paint();
    }
    function markRead(id) {
      if (workspace() && owner && rows.some(row => row.id === id)) persistRead([id]);
    }
    function markAllRead() {
      if (workspace() && owner) persistRead(rows.map(row => row.id));
    }
    function open() {
      if (!workspace()) return;
      deps.showModal('Notifications', 'Réservations, paiements et remboursements confirmés.', '<section id="naiteaPaymentNotifications"></section>');
      paint(); ownModal()?.querySelector('button')?.focus(); refresh();
    }
    function click(event) {
      const target = event.target?.closest?.('[data-private-notifications], [data-v8="notifications"]');
      if (!target || !workspace()) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const action = target.dataset.privateNotifications || 'open';
      if (action === 'open') open();
      if (action === 'refresh') refresh();
      if (action === 'read-all') markAllRead();
      if (action === 'read-one') markRead(target.dataset.id);
      if (action === 'visit') {
        const row = rows.find(value => value.id === target.dataset.id); if (!row) return;
        markRead(row.id); closeOwnModal();
        if (row.kind === 'workshop') deps.goWorkshop(row.bookingId);
        else deps.goAppointment(row.startsAt);
      }
    }
    function focus() { if (visible()) refresh(); }
    function manualUpdate() { if(visible()){if(inFlight)abort();refresh();} }
    function visibility() { if (visible()) refresh(); else if (inFlight) abort(); }
    function pagehide() { clearOwner(); decorate(); }
    function storageChanged(event) {
      if (owner && event.key === storageKey(owner)) { read = readStored(); paint(); }
    }
    function start() {
      if (started || destroyed) return;
      started = true; decorate();
      browser.addEventListener?.('click', click, true);
      browser.addEventListener?.('focus', focus);
      browser.addEventListener?.('pagehide', pagehide);
      browser.addEventListener?.('pageshow', focus);
      browser.addEventListener?.('naitea-manual-receipt-updated',manualUpdate);
      browser.addEventListener?.('storage', storageChanged);
      doc?.addEventListener('visibilitychange', visibility);
      const attach = () => {
        if (!visible()) return;
        if (connect()) { browser.clearInterval(clientTimer); clientTimer = null; refresh(); }
        else if (++attempts >= 120) { browser.clearInterval(clientTimer); clientTimer = null; message = 'Connecte-toi pour retrouver tes notifications.'; paint(); }
      };
      attach();
      if (!client) clientTimer = browser.setInterval(attach, 250);
      pollTimer = browser.setInterval(() => { if (visible()) refresh(); }, 60000);
    }
    function destroy() {
      if (destroyed) return;
      clearOwner(); destroyed = true; started = false;
      subscription?.unsubscribe(); subscription = null;
      browser.clearInterval(pollTimer); browser.clearInterval(clientTimer); browser.clearTimeout(deferredTimer);
      browser.removeEventListener?.('click', click, true);
      browser.removeEventListener?.('focus', focus);
      browser.removeEventListener?.('pagehide', pagehide);
      browser.removeEventListener?.('pageshow', focus);
      browser.removeEventListener?.('naitea-manual-receipt-updated',manualUpdate);
      browser.removeEventListener?.('storage', storageChanged);
      doc?.removeEventListener('visibilitychange', visibility);
      doc?.getElementById('naiteaPaymentNotificationsStatus')?.remove();
    }
    function getSnapshot() {
      return { owner, loaded, loading, hasMore, message, unread: unreadCount(rows, read), read: read.slice(), notifications: rows.map(row => ({ ...row })) };
    }
    decorate();
    return Object.freeze({ start, decorate, open, refresh, destroy, markRead, markAllRead, getSnapshot });
  }
  const api = Object.freeze({ create, storageKey, readIdentifiers, mergeRead, unreadCount, validatePayload });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NaiteaProNotifications = api;
})(globalThis);
