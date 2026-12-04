import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptPosition, createTracker, distanceBetween, routeSegments, trackingPayload, saveTrackedActivity } from './tracking.js';
import { loadOwnRoute, loadPostRoute } from './routes.js';
const epoch = Date.parse('2026-09-30T15:00:00Z');
const a = [37.5, 127, epoch], b = [37.5001, 127, epoch + 5000];
const fix = p => ({ coords: { latitude: p[0], longitude: p[1], accuracy: 5 }, timestamp: p[2] });
test('distance and sampling reject inaccurate, stale, invalid, duplicate and implausible fixes', () => {
  assert.ok(Math.abs(distanceBetween(a, b) - 11.12) < .05);
  assert.ok(acceptPosition(fix(b), a, 'running', b[2]));
  assert.equal(acceptPosition({ ...fix(b), coords: { ...fix(b).coords, accuracy: 80 } }, a, 'running', b[2]), null);
  assert.equal(acceptPosition(fix(a), a, 'running', epoch), null);
  assert.equal(acceptPosition(fix(b), a, 'running', epoch + 30000), null);
  assert.equal(acceptPosition(fix([95, 127, epoch]), null, 'running', epoch), null);
  assert.equal(acceptPosition(fix([38, 127, epoch + 1000]), a, 'running', epoch + 1000), null);
  assert.equal(acceptPosition(fix(b), a, 'gym', b[2]), null);
  assert.equal(acceptPosition(fix(b), a, 'walking', epoch), null);
});
test('long gaps split both distance and map lines', () => {
  const c = [38, 127, epoch + 60000];
  assert.equal(acceptPosition(fix(c), b, 'running', c[2]).distance, 0);
  assert.deepEqual(routeSegments([a, b, c]), [[a, b], [c]]);
  assert.deepEqual(routeSegments([[null, 0, 1]]), []);
});
test('tracker starts time at its first usable fix, clears watches and ignores late callbacks', () => {
  let elapsed = 0, wall = epoch, callback, errback, calls = 0, cleared = [], state;
  const geo = { watchPosition(ok, fail) { callback = ok; errback = fail; calls++; return 0; }, clearWatch(id) { cleared.push(id); } };
  const tracker = createTracker({ geo, now: () => elapsed, wallNow: () => wall, onChange: s => state = s });
  tracker.start('running'); tracker.start('running'); assert.equal(calls, 1);
  elapsed = 10000; wall += 10000; tracker.tick(); assert.equal(state.elapsed, 0); assert.equal(state.status, 'waiting'); assert.equal(state.startedAt, undefined);
  callback(fix([a[0], a[1], wall])); assert.equal(state.elapsed, 0); assert.equal(state.startedAt, wall);
  elapsed += 5000; wall += 5000; callback(fix([b[0], b[1], wall])); tracker.tick(); assert.equal(state.elapsed, 5000);
  tracker.stop(); assert.equal(state.status, 'done'); assert.deepEqual(cleared, [0]);
  callback(fix([37.5002, 127, epoch + 10000])); assert.equal(state.points.length, 2);
  tracker.start('walking'); errback({ code: 1 }); assert.equal(state.status, 'idle'); assert.match(state.message, /권한/);
  tracker.dispose();
});
test('preparation expires after thirty seconds without recording time and can be retried or cancelled', () => {
  let elapsed = 0, wall = epoch, fail, staleFix, state, clears = 0;
  const geo = {watchPosition(ok, error) { staleFix = ok; fail = error; return 1; }, clearWatch() { clears++; }};
  const tracker = createTracker({geo, now: () => elapsed, wallNow: () => wall, onChange: next => state = next});
  tracker.start('walking'); elapsed = 29999; tracker.tick();
  assert.equal(state.status, 'waiting'); assert.equal(state.elapsed, 0); assert.equal(state.points.length, 0);
  elapsed = 30000; tracker.tick();
  assert.equal(state.status, 'idle'); assert.equal(state.elapsed, 0); assert.equal(state.startedAt, undefined); assert.match(state.message, /30초/);
  staleFix(fix(a)); assert.equal(state.points.length, 0);
  wall += 30000; tracker.start('walking');
  assert.equal(state.elapsed, 0); assert.equal(state.startedAt, undefined);
  elapsed += 5000; tracker.stop();
  assert.equal(state.status, 'idle'); assert.equal(state.elapsed, 0); assert.match(state.message, /취소/);
  tracker.start('walking'); elapsed += 5000; fail({code: 1});
  assert.equal(state.status, 'idle'); assert.equal(state.elapsed, 0); assert.match(state.message, /권한/);
  assert.equal(clears, 3);
  tracker.dispose();
});

test('the first fix must be within five seconds and fifty metres before timing starts', () => {
  let time = 0, wall = epoch, callback, state;
  const tracker = createTracker({geo:{watchPosition(ok){callback=ok;return 1;},clearWatch(){}},now:()=>time,wallNow:()=>wall,onChange:next=>state=next});
  tracker.start('running'); time=10000; wall+=10000;
  for(const candidate of [fix([a[0],a[1],wall-5001]), {...fix([a[0],a[1],wall]),coords:{latitude:a[0],longitude:a[1],accuracy:51}}]){
    callback(candidate); assert.equal(state.status,'waiting'); assert.equal(state.elapsed,0); assert.equal(state.points.length,0);
  }
  callback({...fix([a[0],a[1],wall-5000]),coords:{latitude:a[0],longitude:a[1],accuracy:50}});
  assert.equal(state.status,'running'); assert.equal(state.startedAt,wall); assert.equal(state.elapsed,0); assert.equal(state.points.length,1);
  time+=1000; tracker.tick(); assert.equal(state.elapsed,1000);
  tracker.dispose();
});

test('a first fix arriving after the preparation deadline cannot start even before the next tick', () => {
  let time=0,wall=epoch,state,clears=0;const callbacks=[];
  const tracker=createTracker({geo:{watchPosition(ok){callbacks.push(ok);return callbacks.length;},clearWatch(){clears++;}},now:()=>time,wallNow:()=>wall,onChange:next=>state=next});
  tracker.start('walking'); time=30000; wall+=30000; callbacks[0](fix([a[0],a[1],wall]));
  assert.equal(state.status,'idle'); assert.equal(state.elapsed,0); assert.equal(state.points.length,0); assert.equal(clears,1);
  tracker.start('walking'); callbacks[0](fix([a[0],a[1],wall]));
  assert.equal(state.status,'waiting'); assert.equal(state.points.length,0,'the previous request cannot start the retried session');
  callbacks[1](fix([a[0],a[1],wall])); assert.equal(state.status,'running'); assert.equal(state.elapsed,0);
  tracker.dispose();
});

test('a valid first fix may start at monotonic zero and the six-hour limit excludes preparation', () => {
  for(const preparation of [0,10000]){
    let time=0,wall=epoch,callback,state;
    const tracker=createTracker({geo:{watchPosition(ok){callback=ok;return 1;},clearWatch(){}},now:()=>time,wallNow:()=>wall,onChange:next=>state=next});
    tracker.start('running'); time=preparation; wall+=preparation; callback(fix([a[0],a[1],wall]));
    time+=1000; tracker.tick(); assert.equal(state.elapsed,1000);
    time=preparation+21600000; tracker.tick(); assert.equal(state.status,'done'); assert.equal(state.elapsed,21600000); assert.match(state.message,/6시간/);
    tracker.dispose();
  }
});

test('preparation across midnight saves the accepted start date rather than the request date', () => {
  let time=0,wall=Date.parse('2026-12-01T23:59:50+09:00'),callback,state;
  const tracker=createTracker({geo:{watchPosition(ok){callback=ok;return 1;},clearWatch(){}},now:()=>time,wallNow:()=>wall,onChange:next=>state=next});
  tracker.start('walking'); time=15000; wall+=15000; callback(fix([a[0],a[1],wall]));
  const acceptedAt=wall; time+=5000; wall+=5000; callback(fix([b[0],b[1],wall])); tracker.stop();
  const payload=trackingPayload('walking',state);
  assert.equal(payload.p_started_at,new Date(acceptedAt).toISOString()); assert.equal(payload.p_performed_on,'2026-12-02'); assert.equal(payload.p_duration_sec,5);
  tracker.dispose();
});
test('late wake lock acquisition is released after leaving tracking', async () => {
  let resolve, releases = 0;
  const tracker = createTracker({ geo: { watchPosition() { return 1; }, clearWatch() {} }, wakeLock: { request: () => new Promise(r => resolve = r) }, onChange() {} });
  tracker.start('running'); await Promise.resolve(); tracker.dispose();
  resolve({ release: async () => { releases++; } }); await new Promise(r => setImmediate(r)); assert.equal(releases, 1);
});
test('save validates track, derives KST date and sends a single atomic RPC without client user id', async () => {
  const track = { points: [a, b], distance: 11.12, elapsed: 5000 };
  const payload = trackingPayload('running', track, ' 메모 ');
  assert.equal(payload.p_performed_on, '2026-10-01'); assert.equal(payload.p_distance_m, 11); assert.equal(payload.p_note, '메모');
  assert.ok(!('user_id' in payload));
  const calls = []; const db = { async rpc(...args) { calls.push(args); return { data: 12 }; } };
  assert.equal(await saveTrackedActivity(db, 'running', track), '12'); assert.equal(calls.length, 1); assert.equal(calls[0][0], 'save_tracked_activity');
  for (const bad of [{ ...track, points: [a] }, { ...track, elapsed: 0 }, { ...track, elapsed: 21600001 }, { ...track, distance: NaN }]) assert.throws(() => trackingPayload('running', bad));
  assert.throws(() => trackingPayload('gym', track));
  await assert.rejects(saveTrackedActivity({ rpc: async () => ({ error: {} }) }, 'running', track), /再|재시도/);
});
test('restored older GPS sessions keep their stored start and duration across midnight', () => {
  const startedAt = Date.parse('2026-12-01T23:59:30+09:00');
  const firstFix = Date.parse('2026-12-02T00:01:30+09:00');
  const track = { startedAt, points: [[37.5, 127, firstFix], [37.5001, 127, firstFix + 30000]], elapsed: 150000, distance: 11 };
  const payload = trackingPayload('walking', track);
  assert.equal(payload.p_started_at, new Date(startedAt).toISOString());
  assert.equal(payload.p_performed_on, '2026-12-01');
  assert.equal(payload.p_duration_sec, 150);
  assert.deepEqual(payload.p_points, track.points, 'GPS timestamps are preserved');
  const restored = trackingPayload('walking', JSON.parse(JSON.stringify(track)));
  assert.deepEqual(restored, payload, 'recovery keeps the stored start rather than inferring from fixes');
  const legacy = trackingPayload('walking', { ...track, startedAt: undefined });
  assert.equal(legacy.p_started_at, new Date(firstFix).toISOString());
  assert.equal(legacy.p_performed_on, '2026-12-02', 'older results without a stored start keep their first-fix fallback');
  for (const invalid of [0, -1, NaN, Infinity, 8640000000000000, '2026-12-01T14:59:30Z']) {
    assert.throws(() => trackingPayload('walking', { ...track, startedAt: invalid }));
  }
});
function dbFixture(post, own = true) {
  const tables = [];
  return { tables, from(table) { tables.push(table); const q = { select() { return q; }, eq() { return q; }, async maybeSingle() { return { data: table === 'posts' ? post : table === 'activities' ? own ? { id: 1 } : null : { points: [a, b] } }; } }; return q; } };
}
test('route reads require own record or a currently visible post with explicit opt-in', async () => {
  let db = dbFixture({ activity_id: 1, include_route: false }); assert.equal(await loadPostRoute(db, 1), null); assert.deepEqual(db.tables, ['posts']);
  db = dbFixture(null); assert.equal(await loadPostRoute(db, 1), null);
  db = dbFixture({ activity_id: 1, include_route: true }); assert.deepEqual((await loadPostRoute(db, 1)).points, [a, b]);
  db = dbFixture(null, false); assert.equal(await loadOwnRoute(db, 'me', 1), null); assert.deepEqual(db.tables, ['activities']);
  assert.equal(await loadOwnRoute({}, 'me', 'bad'), null);
});
