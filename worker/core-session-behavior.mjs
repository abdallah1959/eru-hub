import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../core.js', import.meta.url), 'utf8');
const start = source.indexOf('  /* ---------- session ---------- */');
const end = source.indexOf('  /* ---------- toast ---------- */', start);
assert.ok(start >= 0 && end > start, 'Could not locate the shared session implementation');
const sessionSource = source.slice(start, end);

function createHarness(fetchImpl = async () => new Response('{}', { status: 200 })) {
  const values = new Map();
  const listeners = new Map();
  const state = { reloads: 0, dispatches: 0 };
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  const sandbox = {
    API: 'https://api.example.test',
    localStorage: storage,
    LS: {
      get(key, fallback) { try { const value = storage.getItem(key); return value == null ? fallback : JSON.parse(value); } catch { return fallback; } },
      set(key, value) { try { storage.setItem(key, JSON.stringify(value)); } catch {} },
      del(key) { try { storage.removeItem(key); } catch {} }
    },
    window: {
      addEventListener(name, fn) {
        const group = listeners.get(name) || [];
        group.push(fn);
        listeners.set(name, group);
      }
    },
    document: { dispatchEvent() { state.dispatches++; } },
    CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
    location: { reload() { state.reloads++; } },
    fetch: fetchImpl,
    URLSearchParams,
    Response,
    Promise,
    Error,
    JSON,
    Math,
    Date
  };
  vm.createContext(sandbox);
  vm.runInContext(sessionSource + '\n globalThis.__sessionTest = { api, setSession, clearSession, token, user };', sandbox);
  return {
    api: sandbox.__sessionTest.api,
    setSession: sandbox.__sessionTest.setSession,
    token: sandbox.__sessionTest.token,
    state,
    storageListeners: listeners.get('storage') || [],
    setRaw(key, value) { values.set(key, value); }
  };
}

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

{
  const pending = deferred();
  const h = createHarness(() => pending.promise);
  h.setSession('account-A-token', { id: 'A' });
  const request = h.api('/api/private', { sample: true });
  h.setSession('account-B-token', { id: 'B' });
  pending.resolve(new Response(JSON.stringify({ privateData: 'A' }), { status: 200 }));
  await assert.rejects(request, e => e.code === 'stale_session');
  assert.equal(h.token(), 'account-B-token');
  assert.equal(h.state.reloads, 0);
}

{
  const pending = deferred();
  const h = createHarness(() => pending.promise);
  h.setSession('account-A-token', { id: 'A' });
  const request = h.api('/api/private', {});
  h.setSession('account-B-token', { id: 'B' });
  pending.resolve(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }));
  await assert.rejects(request, e => e.code === 'stale_session');
  assert.equal(h.token(), 'account-B-token');
  assert.equal(h.state.reloads, 0, 'A stale 401 must not log out or reload account B');
}

{
  let sentBody;
  const h = createHarness(async (_url, options) => {
    sentBody = JSON.parse(options.body);
    return new Response('{}', { status: 200 });
  });
  h.setSession('trusted-session-token', { id: 'A' });
  await h.api('/api/private', { t: 'attacker-controlled-token', value: 1 });
  assert.equal(sentBody.t, 'trusted-session-token', 'Caller-supplied token must not override the captured session');
  assert.equal(sentBody.value, 1);
}

{
  const h = createHarness();
  h.setRaw('eru_token', JSON.stringify('account-B-token'));
  h.storageListeners.forEach(fn => fn({ key: 'eru_token', oldValue: JSON.stringify('account-A-token'), newValue: JSON.stringify('account-B-token') }));
  assert.equal(h.state.reloads, 1, 'Cross-tab token changes must reload page-local private state');
}

process.stdout.write('PASS delayed success from old account is discarded\n');
process.stdout.write('PASS stale 401 cannot clear or reload the new account\n');
process.stdout.write('PASS caller-supplied token cannot override captured session\n');
process.stdout.write('PASS cross-tab account changes reload private page state\n');
process.stdout.write('4 browser-session behavior checks passed.\n');
