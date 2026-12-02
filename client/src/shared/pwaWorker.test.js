import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildServiceWorker, cacheableAssets, cacheDecision, PWA_CACHE_PREFIX, PWA_SHELL } from './pwaWorker.js';
import { registerServiceWorker, shouldRegisterServiceWorker } from './pwa.js';

const ORIGIN = 'https://crewfit.example';
const ASSETS = cacheableAssets(['assets/index-a1B2c3D4.js', 'assets/index-Zz9_8-7x.css', 'index.html', 'sw.js', 'assets/vision-12345678.wasm', 'assets/app.js', 'crewfit-mark.svg']);
const req = (url, { method = 'GET', mode = 'cors', headers = {} } = {}) => ({ method, url, mode, headers: new Headers(headers) });
const plain = request => ({ method: request.method, url: request.url, mode: request.mode, hasAuthorization: request.headers.has('authorization') });

test('only hashed JS/CSS build files enter the asset allowlist', () => {
  assert.deepEqual(ASSETS, ['/assets/index-Zz9_8-7x.css', '/assets/index-a1B2c3D4.js']);
});

test('authenticated, API, OAuth, cross-origin, user media and unknown URLs are never cacheable', () => {
  const decide = request => cacheDecision(plain(request), ORIGIN, PWA_SHELL, ASSETS);
  for (const request of [
    req('https://project.supabase.co/rest/v1/meals?select=*'),
    req('https://project.supabase.co/storage/v1/object/sign/media/u/photo.jpg?token=x'),
    req('https://www.googleapis.com/calendar/v3/calendars/primary/events'),
    req(ORIGIN + '/api/coach/plans'),
    req(ORIGIN + '/assets/index-a1B2c3D4.js', { headers: { Authorization: 'Bearer secret' } }),
    req(ORIGIN + '/assets/index-a1B2c3D4.js', { method: 'POST' }),
    req(ORIGIN + '/assets/index-a1B2c3D4.js?token=x'),
    req(ORIGIN + '/uploads/video.mp4'),
    req(ORIGIN + '/assets/vision-12345678.wasm'),
    req(ORIGIN + '/auth/google?calendar=1&code=secret', { mode: 'navigate' }),
    req(ORIGIN + '/auth/callback#access_token=secret', { mode: 'navigate' }),
    req(ORIGIN + '/reset-password?code=secret', { mode: 'navigate' }),
    req(ORIGIN + '/?code=secret', { mode: 'navigate' }),
    req(ORIGIN + '/home?access_token=secret', { mode: 'navigate' }),
    req(ORIGIN + '/?token_hash=secret', { mode: 'navigate' }),
    req(ORIGIN + '/#access_token=secret', { mode: 'navigate' }),
    req(ORIGIN + '/sw.js'),
  ]) assert.equal(decide(request), 'bypass', request.url);
  assert.equal(decide(req(ORIGIN + '/home', { mode: 'navigate' })), 'navigate');
  assert.equal(decide(req(ORIGIN + '/offline.html')), 'shell');
  assert.equal(decide(req(ORIGIN + '/assets/index-a1B2c3D4.js')), 'asset');
});

function workerFixture(network, { shellNetwork = async request => response('shell ' + new URL(request.url).pathname) } = {}) {
  const stores = new Map(), listeners = {}, calls = { skipWaiting: 0, claim: 0, fetched: [] };
  const key = value => { const url = typeof value === 'string' ? value : value.url; return url.startsWith('http') ? new URL(url).pathname + new URL(url).search : url; };
  class FakeCache {
    constructor() { this.entries = new Map(); }
    async match(value) { return this.entries.get(key(value)); }
    async put(value, response) { this.entries.set(key(value), response); }
  }
  const caches = {
    open: async name => { if (!stores.has(name)) stores.set(name, new FakeCache()); return stores.get(name); },
    keys: async () => [...stores.keys()], delete: async name => stores.delete(name),
  };
  class FakeRequest { constructor(url, init) { this.url = url; this.cache = init?.cache; this.credentials = init?.credentials; } }
  const self = { location: { origin: ORIGIN }, addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: () => { calls.skipWaiting++; }, clients: { claim: () => { calls.claim++; } } };
  const fetch = async request => {
    calls.fetched.push(request.url);
    const result = await (request.cache === 'reload' ? shellNetwork(request) : network(request));
    if (result.url === undefined) result.url = request.url;
    return result;
  };
  const version = 'build-1';
  vm.runInNewContext(buildServiceWorker({ version, assets: ASSETS }), { self, caches, fetch, Request: FakeRequest, Response, URL, Headers });
  async function lifecycle(type) { const waits = []; listeners[type]({ waitUntil: p => waits.push(p) }); await Promise.all(waits); }
  async function dispatch(request) {
    let responded; const waits = [];
    listeners.fetch({ request, respondWith: p => { responded = Promise.resolve(p); }, waitUntil: p => waits.push(p) });
    const result = responded ? await responded : undefined;
    await Promise.all(waits);
    return { handled: !!responded, result };
  }
  return { stores, listeners, calls, caches, lifecycle, dispatch, current: PWA_CACHE_PREFIX + version };
}
function response(body, { status = 200, type = 'basic', headers = {}, redirected = false, url } = {}) {
  return { body, status, ok: status >= 200 && status < 300, type, redirected, url, headers: new Headers(headers), clone() { return response(body, { status, type, headers, redirected, url: this.url }); } };
}

test('install caches only the local shell and does not skip waiting; activate removes old versions without claiming', async () => {
  const w = workerFixture(async () => response('net'));
  await w.caches.open(PWA_CACHE_PREFIX + 'old');
  await w.caches.open('unrelated-cache');
  await w.lifecycle('install');
  assert.deepEqual([...w.stores.get(w.current).entries.keys()].sort(), [...PWA_SHELL].sort());
  assert.equal(w.calls.skipWaiting, 0);
  await w.lifecycle('activate');
  assert.deepEqual([...w.stores.keys()].sort(), ['unrelated-cache', w.current].sort());
  assert.equal(w.calls.claim, 0);
});

test('offline navigation shows the static shell and never stores HTML or callback URLs', async () => {
  const w = workerFixture(async () => { throw new TypeError('offline'); });
  await w.lifecycle('install');
  const before = [...w.stores.get(w.current).entries.keys()];
  const page = await w.dispatch(req(ORIGIN + '/coach?view=plans', { mode: 'navigate' }));
  assert.equal(page.handled, true); assert.equal(page.result.body, 'shell /offline.html');
  const callback = await w.dispatch(req(ORIGIN + '/auth/google?calendar=1&code=secret', { mode: 'navigate' }));
  assert.equal(callback.handled, false);
  assert.deepEqual([...w.stores.get(w.current).entries.keys()], before);
});

test('online navigation is passed through from the network without caching', async () => {
  const w = workerFixture(async () => response('<html>live</html>'));
  await w.lifecycle('install');
  const page = await w.dispatch(req(ORIGIN + '/home', { mode: 'navigate' }));
  assert.equal(page.result.body, '<html>live</html>');
  assert.equal(w.stores.get(w.current).entries.has('/home'), false);
});

test('allowlisted build assets are cached by path; private, no-store and unknown responses are not', async () => {
  let headers = {};
  const w = workerFixture(async () => response('js', { headers }));
  await w.lifecycle('install');
  await w.dispatch(req(ORIGIN + '/assets/index-a1B2c3D4.js'));
  await w.dispatch(req(ORIGIN + '/assets/index-a1B2c3D4.js'));
  assert.equal(w.calls.fetched.filter(url => url.endsWith('index-a1B2c3D4.js')).length, 1, 'second load is served from cache');
  headers = { 'Cache-Control': 'no-store' };
  await w.dispatch(req(ORIGIN + '/assets/index-Zz9_8-7x.css'));
  assert.equal(w.stores.get(w.current).entries.has('/assets/index-Zz9_8-7x.css'), false);
  for (const request of [req(ORIGIN + '/api/me', { headers: { Authorization: 'Bearer secret' } }), req('https://project.supabase.co/auth/v1/user'), req(ORIGIN + '/media/photo.jpg')]) {
    assert.equal((await w.dispatch(request)).handled, false);
  }
});

test('updates never take over an open page or force a reload', () => {
  const w = workerFixture(async () => response('net'));
  assert.equal(w.listeners.message, undefined);
  assert.equal(w.calls.skipWaiting, 0);
  const calls = [];
  registerServiceWorker({prod:true,native:false,win:{
    location:{protocol:'https:',hostname:'crewfit.example'},
    document:{readyState:'complete'},
    navigator:{serviceWorker:{register:async (...args)=>{calls.push(args);return {};}}},
  }});
  assert.deepEqual(calls,[['/sw.js',{scope:'/',updateViaCache:'none'}]]);
});

test('old worker bypasses newly deployed assets while HTML stays network fresh', async () => {
  const w = workerFixture(async () => response('<html>new bundle</html>'));
  await w.lifecycle('install');
  assert.equal((await w.dispatch(req(ORIGIN+'/assets/new-99999999.js'))).handled,false);
  assert.equal((await w.dispatch(req(ORIGIN+'/home',{mode:'navigate'}))).result.body,'<html>new bundle</html>');
});

test('shell installation rejects private, redirected, unexpected and failed responses without leaving a partial cache', async () => {
  for (const options of [{headers:{'Cache-Control':'private'}},{headers:{'Cache-Control':'no-store'}},{redirected:true},{url:ORIGIN+'/login'},{type:'opaque'},{status:404}]) {
    let count=0;
    const w=workerFixture(async()=>response('net'),{shellNetwork:async request=>{
      assert.equal(request.credentials,'omit');
      return response('shell',++count===2?options:{});
    }});
    await assert.rejects(w.lifecycle('install'),/invalid_offline_shell/);
    assert.equal(w.stores.has(w.current),false);
  }
});

test('registration is limited to production web builds on HTTPS or a local preview', () => {
  const base = { prod: true, native: false, protocol: 'https:', hostname: 'crewfit.example', supported: true };
  assert.equal(shouldRegisterServiceWorker(base), true);
  assert.equal(shouldRegisterServiceWorker({ ...base, protocol: 'http:', hostname: 'localhost' }), true);
  assert.equal(shouldRegisterServiceWorker({ ...base, prod: false }), false, 'dev server');
  assert.equal(shouldRegisterServiceWorker({ ...base, native: true, hostname: 'localhost' }), false, 'Capacitor app');
  assert.equal(shouldRegisterServiceWorker({ ...base, protocol: 'http:', hostname: '192.168.0.5' }), false);
  assert.equal(shouldRegisterServiceWorker({ ...base, supported: false }), false);
});
