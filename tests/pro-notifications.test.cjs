const { test } = require('node:test');
const assert = require('node:assert/strict');
const { create, storageKey, readIdentifiers, mergeRead, unreadCount, validatePayload } = require('../assets/pro-notifications.js');
const A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const item = (bookingId = ONE, overrides = {}) => ({
  id: 'appointment:' + bookingId, kind: 'appointment', bookingId, title: 'Massage bébé de test',
  amountCents: 5000, balanceDueCents: 0, occurredAt: '2026-11-29T12:30:00Z', startsAt: '2026-12-03T10:00:00Z', ...overrides,
});
const payload = (ownerId = A, notifications = [item()], hasMore = false) => ({ ownerId, mode: 'test', notifications, hasMore });
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  let user = { id: A }, callbackDepth = false, workspace = true, sessionHeld = null;
  const subscriptions = new Set(), browserEvents = new Map(), docEvents = new Map(), timers = new Map();
  const stored = new Map(), writes = [], calls = [], deferred = [];
  let nextTimer = 0, handleFetch = async () => Response.json(payload(user.id));
  const browser = {
    setTimeout(fn) { const id = ++nextTimer; deferred.push({ id, fn }); return id; },
    clearTimeout(id) { const entry = deferred.find(value => value.id === id); if (entry) entry.fn = null; },
    setInterval(fn, ms) { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearInterval(id) { timers.delete(id); },
    addEventListener(name, fn) { if (!browserEvents.has(name)) browserEvents.set(name, new Set()); browserEvents.get(name).add(fn); },
    removeEventListener(name, fn) { browserEvents.get(name)?.delete(fn); },
  };
  const doc = {
    visibilityState: 'visible',
    querySelectorAll() { return []; }, getElementById() { return null; },
    addEventListener(name, fn) { docEvents.set(name, fn); }, removeEventListener(name) { docEvents.delete(name); },
  };
  const storage = {
    getItem(key) { return stored.get(key) || null; },
    setItem(key, value) { writes.push({ key, value }); stored.set(key, value); },
  };
  const client = { auth: {
    async getSession() {
      assert.equal(callbackDepth, false, 'Supabase calls must be deferred outside the auth callback');
      const value = user ? { data: { session: { user: { ...user }, access_token: 'fixture-' + user.id } } } : { data: { session: null } };
      if (sessionHeld) { const held = sessionHeld; sessionHeld = null; await held; }
      return value;
    },
    onAuthStateChange(fn) { subscriptions.add(fn); return { data: { subscription: { unsubscribe() { subscriptions.delete(fn); } } } }; },
  } };
  const controller = create({
    browser, document: doc, storage, getClient: () => client, isWorkspace: () => workspace,
    showModal() {}, closeModal() {}, goWorkshop() {}, goAppointment() {},
    fetchImpl: async (url, options) => { calls.push({ url, options }); return handleFetch(url, options); },
  });
  return {
    controller, calls, writes, stored, storage, subscriptions, timers,
    setFetch(fn) { handleFetch = fn; },
    setWorkspace(value) { workspace = value; },
    setUser(value) { user = value; },
    holdSession(promise) { sessionHeld = promise; },
    emit(value, event = value ? 'SIGNED_IN' : 'SIGNED_OUT') {
      user = value; callbackDepth = true;
      for (const fn of subscriptions) fn(event, value ? { user: value } : null);
      callbackDepth = false;
    },
    async flushDeferred() { for (const entry of deferred.splice(0)) entry.fn?.(); await settle(); },
    dispatch(name, event = {}) { for (const fn of browserEvents.get(name) || []) fn(event); },
    visibility(value) { doc.visibilityState = value; docEvents.get('visibilitychange')?.(); },
  };
}

test('payment payload is owner-scoped, restricted to confirmed test data, whitelisted and deduplicated', () => {
  const value = validatePayload(payload(A, [item(), item(), item(TWO, { occurredAt: '2026-11-29T13:00:00Z', parentEmail: 'private@example.test', token: 'never-copy' })]), A);
  assert.deepEqual(value.notifications.map(row => row.bookingId), [TWO, ONE]);
  assert(!JSON.stringify(value).includes('private@example.test'));
  assert(!JSON.stringify(value).includes('never-copy'));
  assert.throws(() => validatePayload(payload(B), A));
  assert.throws(() => validatePayload({ ...payload(), mode: 'live' }, A));
  assert.throws(() => validatePayload(payload(A, Array.from({ length: 101 }, () => item())), A));
  for (const change of [{ amountCents: 0 }, { amountCents: 10.5 }, { balanceDueCents: -1 }, { id: 'workshop:' + ONE }, { startsAt: null }, { occurredAt: 'invalid' }, { title: '' }, { bookingId: '../other' }]) {
    assert.throws(() => validatePayload(payload(A, [item(ONE, change)]), A));
  }
});

test('read identifiers never accept payload data and are isolated by professional UUID', () => {
  const id = item().id;
  assert.notEqual(storageKey(A), storageKey(B));
  assert.equal(storageKey(A.toUpperCase()), storageKey(A));
  assert.throws(() => storageKey('../another-user'));
  assert.deepEqual(readIdentifiers(JSON.stringify([id, id, { id, amountCents: 5000 }, 'email@example.test', 'invalid'])), [id]);
  assert.deepEqual(readIdentifiers('{broken'), []);
  assert.deepEqual(mergeRead([id], [id, item(TWO).id]), [id, item(TWO).id]);
  assert.equal(unreadCount([item(), item(TWO)], [id]), 1);
});

test('refresh is read-only, authenticated and stores only read IDs after an explicit action', async () => {
  const f = fixture();
  await f.controller.refresh();
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.equal(call.url, '/api/payment-notifications');
  assert.equal(call.options.method, 'GET');
  assert.equal(call.options.credentials, 'omit');
  assert.equal(call.options.cache, 'no-store');
  assert.equal(call.options.headers.Authorization, 'Bearer fixture-' + A);
  assert.equal(f.controller.getSnapshot().unread, 1);
  assert.deepEqual(f.writes, []);
  f.controller.markRead(item().id);
  assert.equal(f.controller.getSnapshot().unread, 0);
  assert.deepEqual(f.writes, [{ key: storageKey(A), value: JSON.stringify([item().id]) }]);
  assert(!JSON.stringify(f.writes).includes('Massage'));
  assert(!JSON.stringify(f.writes).includes('5000'));
  await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().unread, 0);
  f.controller.destroy();
});

test('auth change purges immediately, defers auth access and discards late data from the previous account', async () => {
  const f = fixture();
  await f.controller.refresh();
  f.controller.markAllRead();
  let resolveA;
  f.setFetch(() => new Promise(resolve => { resolveA = resolve; }));
  const pending = f.controller.refresh(); await settle();
  const signal = f.calls.at(-1).options.signal;
  f.emit({ id: B });
  assert.equal(signal.aborted, true);
  assert.equal(f.controller.getSnapshot().owner, null);
  assert.deepEqual(f.controller.getSnapshot().notifications, []);
  resolveA(Response.json(payload(A))); await pending;
  assert.deepEqual(f.controller.getSnapshot().notifications, []);
  f.setFetch(async () => Response.json(payload(B, [item(TWO)])));
  await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().owner, B);
  assert.equal(f.controller.getSnapshot().unread, 1);
  assert.deepEqual(f.controller.getSnapshot().read, []);
  f.controller.markAllRead();
  assert.deepEqual(JSON.parse(f.stored.get(storageKey(A))), [item().id]);
  assert.deepEqual(JSON.parse(f.stored.get(storageKey(B))), [item(TWO).id]);
  f.controller.destroy();
});

test('logout while obtaining a session prevents even the outgoing payment request', async () => {
  const f = fixture();
  let release;
  f.holdSession(new Promise(resolve => { release = resolve; }));
  const pending = f.controller.refresh();
  f.emit(null);
  release(); await pending;
  assert.equal(f.calls.length, 0);
  assert.equal(f.controller.getSnapshot().owner, null);
  f.controller.destroy();
});

test('mark all read during refresh leaves newly arriving payments unread', async () => {
  const f = fixture(); await f.controller.refresh();
  let resolve;
  f.setFetch(() => new Promise(done => { resolve = done; }));
  const pending = f.controller.refresh(); await settle();
  f.controller.markAllRead();
  resolve(Response.json(payload(A, [item(), item(TWO)]))); await pending;
  assert.equal(f.controller.getSnapshot().unread, 1);
  assert.deepEqual(f.controller.getSnapshot().read, [item().id]);
  f.controller.destroy();
});

test('foreign owner and rejected sessions remove stale notifications instead of displaying another account', async () => {
  const f = fixture(); await f.controller.refresh();
  f.setFetch(async () => Response.json(payload(B)));
  await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().owner, null);
  assert.deepEqual(f.controller.getSnapshot().notifications, []);
  f.setFetch(async () => Response.json(payload())); await f.controller.refresh();
  f.setFetch(async () => new Response('', { status: 401 })); await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().unread, 0);
  assert.deepEqual(f.controller.getSnapshot().notifications, []);
  f.controller.destroy();
});

test('hidden tabs, parent view and guests do not issue payment requests', async () => {
  const f = fixture();
  f.visibility('hidden'); await f.controller.refresh(); assert.equal(f.calls.length, 0);
  f.visibility('visible');
  // No visibility listener is registered before start; explicit refresh controls the fixture.
  f.setWorkspace(false); await f.controller.refresh(); assert.equal(f.calls.length, 0);
  f.setWorkspace(true); f.setUser(null); await f.controller.refresh(); assert.equal(f.calls.length, 0);
  f.controller.destroy();
});

test('storage denial leaves read state usable in memory and snapshots cannot mutate it', async () => {
  const f = fixture();
  f.storage.getItem = () => { throw Error('blocked'); };
  f.storage.setItem = () => { throw Error('blocked'); };
  await f.controller.refresh(); f.controller.markAllRead();
  assert.equal(f.controller.getSnapshot().unread, 0);
  const snapshot = f.controller.getSnapshot(); snapshot.read.length = 0; snapshot.notifications[0].title = 'changed';
  assert.equal(f.controller.getSnapshot().unread, 0);
  assert.equal(f.controller.getSnapshot().notifications[0].title, 'Massage bébé de test');
  f.controller.destroy();
});

test('start polls at sixty seconds, refreshes after auth outside callback and cleans subscriptions on destroy', async () => {
  const f = fixture(); f.controller.start(); await settle();
  assert.equal(f.calls.length, 1);
  assert([...f.timers.values()].some(timer => timer.ms === 60000));
  f.emit({ id: B });
  assert.equal(f.calls.length, 1);
  assert.equal(f.controller.getSnapshot().owner, null);
  await f.flushDeferred();
  assert.equal(f.calls.length, 2);
  assert.equal(f.controller.getSnapshot().owner, B);
  f.visibility('hidden');
  for (const timer of f.timers.values()) timer.fn();
  assert.equal(f.calls.length, 2);
  f.controller.destroy();
  assert.equal(f.subscriptions.size, 0);
  assert.equal(f.timers.size, 0);
  await f.controller.refresh(); assert.equal(f.calls.length, 2);
});

test('storage events refresh only this professional’s read IDs and never fetch providers', async () => {
  const f = fixture(); f.controller.start(); await settle();
  f.stored.set(storageKey(B), JSON.stringify([item().id]));
  f.dispatch('storage', { key: storageKey(B) });
  assert.equal(f.controller.getSnapshot().unread, 1);
  f.stored.set(storageKey(A), JSON.stringify([item().id]));
  f.dispatch('storage', { key: storageKey(A) });
  assert.equal(f.controller.getSnapshot().unread, 0);
  assert.equal(f.calls.length, 1);
  f.controller.destroy();
});
