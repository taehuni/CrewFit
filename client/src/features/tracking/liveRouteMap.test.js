import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveRouteMap } from './liveRouteMap.js';

const first = [37.5, 127, 1000], second = [37.501, 127.001, 2000], third = [37.502, 127.002, 3000];
const clone = points => points.map(point => [...point]);
const tick = async () => { await Promise.resolve(); await Promise.resolve(); };

function harness({ paused = false, clamped = false, synchronousIdle = false, failInConstructor = false } = {}) {
  const instances = [], polylines = [], markers = [], observers = [], listeners = new Set(), subscribers = new Set(), timers = new Map(), states = [], calls = [];
  let request, resolve, reject, loads = 0, timerId = 0;
  const emit = event => {
    for (const handle of [...listeners]) if (handle.event === event) {
      if (handle.once) listeners.delete(handle);
      handle.callback();
    }
  };
  const fail = () => { request = null; for (const subscriber of [...subscribers]) subscriber(); };
  class LatLng { constructor(lat, lng) { this.lat = lat; this.lng = lng; } }
  class Size { constructor(width, height) { this.width = width; this.height = height; } }
  class Point { constructor(x, y) { this.x = x; this.y = y; } }
  class MockMap {
    constructor(element, options) { this.options = options; this.center = options.center; this.destroyed = false; instances.push(this); calls.push('map:new'); if (failInConstructor) fail(); }
    setCenter(position) { assert.equal(this.destroyed, false); this.center = position; calls.push('map:center'); if (synchronousIdle) emit('idle'); }
    setSize(size) { assert.equal(this.destroyed, false); this.size = size; calls.push('map:size'); }
    getBounds() { calls.push('map:bounds'); return { hasLatLng: point => !clamped && Math.abs(point.lat - this.center.lat) < .01 && Math.abs(point.lng - this.center.lng) < .01 }; }
    destroy() { assert.equal(this.destroyed, false); this.destroyed = true; calls.push('map:destroy'); }
  }
  class Polyline {
    constructor(options) { this.path = options.path; this.map = options.map; this.options = options; polylines.push(this); calls.push('line:new'); }
    setPath(path) { assert.equal(this.map.destroyed, false); this.path = path; calls.push('line:path'); }
    setMap(map) { this.map = map; calls.push('line:map'); }
  }
  class Marker {
    constructor(options) { Object.assign(this, options); markers.push(this); calls.push('marker:new'); }
    setPosition(position) { assert.equal(this.map.destroyed, false); this.position = position; calls.push('marker:position'); }
    setMap(map) { this.map = map; calls.push('marker:map'); }
  }
  class Observer {
    constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; calls.push('observer:disconnect'); }
  }
  const maps = { Map: MockMap, Polyline, Marker, LatLng, Size, Point, Event: {
    addListener(map, event, callback) { const handle = { event, callback }; listeners.add(handle); return handle; },
    once(map, event, callback) { const handle = { event, callback, once: true }; listeners.add(handle); return handle; },
    removeListener(handle) { listeners.delete(handle); },
  } };
  const sdk = {
    load() { loads++; request = new Promise((yes, no) => { resolve = yes; reject = no; }); return request; },
    subscribe(callback) { subscribers.add(callback); return () => subscribers.delete(callback); },
    isCurrent: value => Boolean(request) && value === request,
  };
  const element = { offsetWidth: 360, offsetHeight: 240 };
  const createController = () => createLiveRouteMap({
    element, sdk, key: 'isolated-test', customStyleId: 'existing-style', paused,
    ResizeObserver: Observer, onChange: state => states.push(state),
    setTimeout(callback) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  });
  const controller = createController();
  return {
    controller, createController, element, instances, polylines, markers, observers, listeners, subscribers, timers, states, calls, emit, fail,
    read: () => ({ loads, state: states.at(-1) }),
    async ready() { resolve(maps); await tick(); emit('init'); emit('idle'); await tick(); },
    async reject() { reject(Error('sdk unavailable')); await tick(); },
    runTimers() { for (const callback of [...timers.values()]) callback(); },
    setClamped(value) { clamped = value; },
  };
}

test('empty or unusable fixes never load the SDK, and one point centers its marker at neighborhood zoom', async () => {
  const h = harness();
  for (const points of [[], null, [[NaN, 127, 1]]]) h.controller.update(points);
  assert.equal(h.read().loads, 0);
  h.controller.update([first]);
  assert.equal(h.read().loads, 1);
  await h.ready();
  assert.equal(h.instances.length, 1);
  assert.deepEqual(h.instances[0].options, { center: h.markers[0].position, zoom: 16, gl: true, customStyleId: 'existing-style' });
  assert.equal(h.markers[0].title, '최근 수집 위치');
  assert.equal(h.read().state.phase, 'ready');
  h.controller.destroy();
});

test('fresh polling arrays and changed timestamps do no map work; movement reuses map, path and marker', async () => {
  const h = harness();
  h.controller.update([first, second]); await h.ready();
  h.calls.length = 0;
  for (let index = 1; index <= 5; index++) h.controller.update(clone([first, second]).map(point => [point[0], point[1], point[2] + index]));
  assert.deepEqual(h.calls, []);
  h.controller.update([first, second, third]);
  assert.equal(h.instances.length, 1); assert.equal(h.polylines.length, 1); assert.equal(h.markers.length, 1);
  assert.equal(h.calls.filter(call => call === 'line:path').length, 1);
  assert.equal(h.calls.filter(call => call === 'marker:position').length, 1);
  assert.deepEqual(h.markers[0].position, h.instances[0].center);
  assert.equal(h.markers[0].position.lat, third[0]);
  h.controller.destroy();
});

test('signal gaps remain separate lines while unchanged earlier segments are not redrawn', async () => {
  const h = harness(), afterGap = [37.505, 127.005, 40000];
  h.controller.update([first, second]); await h.ready();
  const originalPath = h.polylines[0].path;
  h.controller.update([first, second, afterGap]);
  assert.equal(h.polylines.length, 2);
  assert.equal(h.polylines[0].path, originalPath);
  assert.equal(h.polylines[1].path.length, 1);
  h.controller.update([first, second, afterGap, [37.506, 127.006, 41000]]);
  assert.equal(h.polylines.length, 2); assert.equal(h.polylines[1].path.length, 2);
  assert.equal(h.polylines[0].path, originalPath);
  h.controller.destroy();
});

test('changing timestamps that introduce a signal gap does redraw the disconnected geometry', async () => {
  const h = harness();
  h.controller.update([first, second]); await h.ready();
  h.controller.update([first, [second[0], second[1], 40000]]);
  assert.equal(h.polylines.length, 2);
  assert.equal(h.polylines[0].path.length, 1);
  assert.equal(h.polylines[1].path.length, 1);
  h.controller.destroy();
});

test('panning and zooming preserve manual view until the current-position action restores following', async () => {
  for (const event of ['dragstart', 'zoom_changed']) {
    const h = harness();
    h.controller.update([first]); await h.ready();
    h.emit(event);
    assert.equal(h.read().state.following, false);
    const manualCenter = h.instances[0].center;
    h.controller.update([first, second]);
    h.setClamped(true); h.emit('idle'); await tick();
    assert.equal(h.instances[0].center, manualCenter);
    assert.equal(h.read().state.phase, 'ready');
    h.setClamped(false); h.controller.follow(); h.emit('idle'); await tick();
    assert.equal(h.instances[0].center.lat, second[0]);
    assert.equal(h.read().state.following, true);
    h.controller.destroy();
  }
});

test('hidden screens suppress updates and resize, then apply only the latest route to the same map', async () => {
  const h = harness();
  h.controller.update([first]); await h.ready();
  h.controller.setPaused(true); h.calls.length = 0;
  h.controller.update([first, second]); h.controller.update([first, second, third]);
  h.element.offsetWidth = 640; h.observers[0].callback(); h.emit('idle'); h.controller.follow(); h.runTimers(); await tick();
  assert.deepEqual(h.calls, []);
  h.controller.setPaused(false); h.emit('idle'); await tick();
  assert.equal(h.instances.length, 1); assert.equal(h.markers.length, 1);
  assert.equal(h.markers[0].position.lat, third[0]); assert.equal(h.instances[0].size.width, 640);
  assert.equal(h.calls.filter(call => call === 'line:path').length, 1);
  h.controller.destroy();
});

test('SDK completion while hidden is deferred and an unmounted pending load never creates a map', async () => {
  const hidden = harness(); hidden.controller.update([first]); hidden.controller.setPaused(true); await hidden.ready();
  assert.equal(hidden.instances.length, 0);
  hidden.controller.update([first, second]); hidden.controller.setPaused(false); hidden.emit('idle'); await tick();
  assert.equal(hidden.instances.length, 1); assert.equal(hidden.instances[0].center.lat, second[0]);
  hidden.controller.destroy();
  const unmounted = harness(); unmounted.controller.update([first]); unmounted.controller.destroy(); await unmounted.ready();
  assert.equal(unmounted.instances.length, 0); assert.equal(unmounted.subscribers.size, 0);
  const initiallyHidden = harness({ paused: true }); initiallyHidden.controller.update([first]);
  assert.equal(initiallyHidden.read().loads, 0);
  initiallyHidden.controller.setPaused(false); await initiallyHidden.ready(); assert.equal(initiallyHidden.instances.length, 1);
  initiallyHidden.controller.destroy();
});

test('settled clamping fails safely without presenting an unrelated region, including synchronous idle', async () => {
  for (const synchronousIdle of [false, true]) {
    const h = harness({ clamped: true, synchronousIdle }); h.controller.update([first]); await h.ready();
    assert.equal(h.read().state.phase, 'error'); assert.equal(h.read().state.error, 'coverage');
    assert.equal(h.instances[0].destroyed, true); assert.equal(h.listeners.size, 0);
    assert.equal(h.timers.size, 0); assert.ok(h.polylines.every(line => line.map === null));
    h.controller.update([first, second]); assert.equal(h.instances.length, 1);
    h.controller.destroy();
  }
});

test('a stationary map validates even without idle, and a queued check cannot revive a hidden or destroyed map', async () => {
  const h = harness(); h.controller.update([first]);
  // ready normally emits idle, so suppress it until the timeout path executes.
  h.controller.setPaused(true); await h.ready(); h.controller.setPaused(false);
  assert.equal(h.read().state.phase, 'loading'); h.runTimers(); await tick(); assert.equal(h.read().state.phase, 'ready');
  h.controller.update([first, second]); h.setClamped(true); h.emit('idle'); h.controller.setPaused(true); await tick();
  assert.equal(h.read().state.phase, 'ready');
  h.controller.setPaused(false); h.emit('idle'); h.controller.destroy(); await tick();
  assert.equal(h.read().state.phase, 'ready'); assert.equal(h.listeners.size, 0); assert.equal(h.timers.size, 0);
});

test('SDK load/auth failures and mutation exceptions stay isolated and release every resource', async () => {
  const rejected = harness(); rejected.controller.update([first]); await rejected.reject();
  assert.equal(rejected.read().state.phase, 'error'); assert.equal(rejected.instances.length, 0); rejected.controller.destroy();
  const auth = harness(); auth.controller.update([first]); await auth.ready();
  assert.doesNotThrow(auth.fail); assert.equal(auth.read().state.phase, 'error');
  assert.equal(auth.instances[0].destroyed, true); assert.equal(auth.markers[0].map, null);
  assert.equal(auth.observers[0].disconnected, true); assert.equal(auth.listeners.size, 0);
  assert.doesNotThrow(() => { auth.controller.destroy(); auth.controller.destroy(); });
  assert.equal(auth.subscribers.size, 0);
  const mutation = harness(); mutation.controller.update([first]); await mutation.ready();
  mutation.polylines[0].setPath = () => { throw Error('SDK unavailable'); };
  assert.doesNotThrow(() => mutation.controller.update([first, second]));
  assert.equal(mutation.read().state.phase, 'error'); assert.equal(mutation.instances[0].destroyed, true); mutation.controller.destroy();
});

test('synchronous auth failure during map creation releases the just-created instance', async () => {
  const h = harness({ failInConstructor: true }); h.controller.update([first]); await h.ready();
  assert.equal(h.read().state.phase, 'error'); assert.equal(h.instances.length, 1); assert.equal(h.instances[0].destroyed, true);
  assert.equal(h.polylines.length, 0); assert.equal(h.markers.length, 0); assert.equal(h.listeners.size, 0);
  h.controller.destroy();
});

test('explicit retry after a rejected load starts a fresh controller and recovers the current route', async () => {
  const h = harness(); h.controller.update([first]); await h.reject();
  h.controller.update([first, second]); assert.equal(h.read().loads, 1);
  h.controller.destroy(); const retry = h.createController(); retry.update([first, second]); await h.ready();
  assert.equal(h.read().loads, 2); assert.equal(h.read().state.phase, 'ready');
  assert.equal(h.instances.length, 1); assert.equal(h.markers[0].position.lat, second[0]);
  retry.destroy(); assert.equal(h.subscribers.size, 0); assert.equal(h.listeners.size, 0);
});

test('an auth failure during a camera update cannot leave behind a viewport timer', async () => {
  const h = harness(); h.controller.update([first]); await h.ready();
  h.instances[0].setCenter = () => h.fail();
  assert.doesNotThrow(() => h.controller.update([first, second]));
  assert.equal(h.read().state.phase, 'error'); assert.equal(h.timers.size, 0); assert.equal(h.instances[0].destroyed, true);
  h.controller.destroy();
});

test('unmount releases observers, map, listeners and overlays once, and later callbacks do nothing', async () => {
  const h = harness(); h.controller.update([first, second]); await h.ready();
  h.controller.destroy(); const operations = h.calls.length;
  h.controller.destroy(); h.controller.update([first, second, third]); h.controller.setPaused(false); h.controller.follow();
  h.observers[0].callback(); h.emit('idle'); h.fail(); h.runTimers(); await tick();
  assert.equal(h.calls.length, operations); assert.equal(h.listeners.size, 0); assert.equal(h.subscribers.size, 0);
  assert.equal(h.instances[0].destroyed, true); assert.equal(h.markers[0].map, null); assert.equal(h.polylines[0].map, null);
});
