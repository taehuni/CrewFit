import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeAuth, NATIVE_EMAIL_REDIRECT, NATIVE_RECOVERY_REDIRECT } from './nativeAuth.js';
import { createNativeAuthLaunch, initializeNativeAuthLinks } from './nativeAuthLaunch.js';

function setup() {
  const values = new Map(), paths = [], codes = [];
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const deps = { storage, now: () => 1000, open: async () => {}, close: async () => {}, navigate: path => paths.push(path),
    auth: { exchangeCodeForSession: async code => { codes.push(code); return { data: { session: { user: {} } } }; } } };
  const restart = () => {
    const bridge = createNativeAuth(deps);
    return { bridge, receiveLaunch: createNativeAuthLaunch({ storage, receive: raw => bridge.receive(raw) }) };
  };
  return { storage, values, paths, codes, deps, restart };
}

test('cold email and recovery callbacks survive full navigation without replaying the launch Intent', async () => {
  for (const [kind, redirect, destination] of [['email', NATIVE_EMAIL_REDIRECT, '/home'], ['recovery', NATIVE_RECOVERY_REDIRECT, '/reset-password']]) {
    const s = setup();
    await s.restart().bridge.requestEmail(kind, async () => {});
    const url = `${redirect}?code=one-use-synthetic-code`;
    await s.restart().receiveLaunch(url);
    await s.restart().receiveLaunch(url);
    await s.restart().receiveLaunch(url);
    assert.deepEqual(s.codes, ['one-use-synthetic-code']);
    assert.deepEqual(s.paths, [destination]);
    assert.equal(s.values.size, 1);
    const stored = [...s.values.values()][0];
    assert.match(stored, /^[a-f0-9]{64}$/);
    assert.equal(stored.includes('one-use'), false);
  }
});

test('failed cold callback is consumed once while a newly requested recovery link can succeed', async () => {
  const s = setup(), failed = `${NATIVE_RECOVERY_REDIRECT}?error=access_denied`;
  await s.restart().bridge.requestEmail('recovery', async () => {});
  await s.restart().receiveLaunch(failed);
  await s.restart().receiveLaunch(failed);
  assert.deepEqual(s.paths, ['/forgot?nativeAuth=failed']);
  await s.restart().bridge.requestEmail('recovery', async () => {});
  await s.restart().receiveLaunch(`${NATIVE_RECOVERY_REDIRECT}?code=new-synthetic-code`);
  assert.deepEqual(s.paths, ['/forgot?nativeAuth=failed', '/reset-password']);
  assert.deepEqual(s.codes, ['new-synthetic-code']);
});

test('warm callback does not overwrite the consumed original launch marker', async () => {
  const s = setup(), original = `${NATIVE_EMAIL_REDIRECT}?code=original`;
  let app = s.restart();
  await app.bridge.requestEmail('email', async () => {});
  await app.receiveLaunch(original);
  app = s.restart();
  await app.receiveLaunch(original);
  await app.bridge.requestEmail('recovery', async () => {});
  await app.bridge.receive(`${NATIVE_RECOVERY_REDIRECT}?code=warm`);
  await s.restart().receiveLaunch(original);
  assert.deepEqual(s.codes, ['original', 'warm']);
  assert.deepEqual(s.paths, ['/home', '/reset-password']);
});

test('same callback delivered by both appUrlOpen and getLaunchUrl is exchanged and navigated once', async () => {
  const s = setup(), app = s.restart(), url = `${NATIVE_RECOVERY_REDIRECT}?code=duplicate-event`;
  await app.bridge.requestEmail('recovery', async () => {});
  await app.bridge.receive(url);
  await app.receiveLaunch(url);
  await app.bridge.receive(url);
  assert.deepEqual(s.codes, ['duplicate-event']);
  assert.deepEqual(s.paths, ['/reset-password']);
});

test('unrelated launch links are not marked; blocked persistence never exchanges a code', async () => {
  let calls = 0;
  const receive = async () => { calls++; return true; };
  const launch = createNativeAuthLaunch({ storage: { getItem: () => null, setItem: () => { throw new Error('storage blocked'); } }, receive });
  assert.equal(await launch('https://example.test/auth/recovery?code=synthetic'), false);
  await assert.rejects(launch(`${NATIVE_EMAIL_REDIRECT}?code=synthetic`), /storage blocked/);
  assert.equal(calls, 0);
});

test('an early appUrlOpen waits for cold Intent consumption before any navigation can unload the page', async () => {
  const s = setup(), url = `${NATIVE_RECOVERY_REDIRECT}?code=early-callback`;
  let notify, releaseLaunch, markerAtNavigation;
  const app = {
    addListener: async (_name, callback) => { notify = callback; return { remove: async () => {} }; },
    getLaunchUrl: () => new Promise(resolve => { releaseLaunch = resolve; }),
  };
  s.deps.navigate = path => {
    markerAtNavigation = s.storage.getItem('crewfit-native-auth-launch');
    assert.match(markerAtNavigation, /^[a-f0-9]{64}$/);
    s.paths.push(path);
  };
  const bridge = createNativeAuth(s.deps);
  await bridge.requestEmail('recovery', async () => {});
  const starting = initializeNativeAuthLinks({ app, storage: s.storage, receive: raw => bridge.receive(raw) });
  await Promise.resolve();
  notify({ url });
  assert.deepEqual(s.paths, []);
  assert.deepEqual(s.codes, []);
  releaseLaunch({ url });
  await starting;
  notify({ url });
  assert.deepEqual(s.paths, ['/reset-password']);
  assert.deepEqual(s.codes, ['early-callback']);
  await s.restart().receiveLaunch(url);
  assert.deepEqual(s.paths, ['/reset-password']);
});

test('a queued new link after normal launch and later warm links remain usable', async () => {
  const s = setup();
  let notify, releaseLaunch;
  const app = {
    addListener: async (_name, callback) => { notify = callback; return { remove: async () => {} }; },
    getLaunchUrl: () => new Promise(resolve => { releaseLaunch = resolve; }),
  };
  const bridge = createNativeAuth(s.deps);
  await bridge.requestEmail('email', async () => {});
  const starting = initializeNativeAuthLinks({ app, storage: s.storage, receive: raw => bridge.receive(raw) });
  await Promise.resolve();
  notify({ url: `${NATIVE_EMAIL_REDIRECT}?code=queued-new-link` });
  releaseLaunch(undefined);
  await starting;
  await bridge.requestEmail('recovery', async () => {});
  notify({ url: `${NATIVE_RECOVERY_REDIRECT}?code=later-warm-link` });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(s.codes, ['queued-new-link', 'later-warm-link']);
  assert.deepEqual(s.paths, ['/home', '/reset-password']);
});

test('launch lookup failure removes the waiting listener and permits a clean initialization retry', async () => {
  const s = setup(), url = `${NATIVE_RECOVERY_REDIRECT}?code=retry-after-plugin-error`;
  let notify, removed = false;
  const app = {
    addListener: async (_name, callback) => { notify = callback; return { remove: async () => { removed = true; } }; },
    getLaunchUrl: async () => { notify({ url }); throw new Error('lookup failed'); },
  };
  const bridge = createNativeAuth(s.deps);
  await bridge.requestEmail('recovery', async () => {});
  await assert.rejects(initializeNativeAuthLinks({ app, storage: s.storage, receive: raw => bridge.receive(raw) }), /lookup failed/);
  assert.equal(removed, true);
  assert.deepEqual(s.paths, []);
  assert.deepEqual(s.codes, []);
  app.getLaunchUrl = async () => ({ url });
  await initializeNativeAuthLinks({ app, storage: s.storage, receive: raw => bridge.receive(raw) });
  assert.deepEqual(s.paths, ['/reset-password']);
  assert.deepEqual(s.codes, ['retry-after-plugin-error']);
});
