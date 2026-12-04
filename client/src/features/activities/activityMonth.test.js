import test from 'node:test';
import assert from 'node:assert/strict';
import { loadActivityMonth, monthRange, shiftMonth, summarizeActivityMonth } from './activityMonth.js';

const activity = (id, overrides = {}) => ({ id, user_id: 'owner', sport: 'running', performed_on: '2026-12-02', duration_sec: 600, distance_m: 1000, ...overrides });

function mockDb(source, { cap = 1000, failAt, responseAt } = {}) {
  const calls = [];
  return { calls, from(table) {
    const state = { table, filters: [], orders: [] };
    calls.push(state);
    const query = {
      select(fields) { state.fields = fields; return this; },
      eq(key, value) { state.filters.push([key, value]); return this; },
      gte(key, value) { state.from = [key, value]; return this; },
      lte(key, value) { state.to = [key, value]; return this; },
      gt(key, value) { state.cursor = [key, value]; return this; },
      order(key, options) { state.orders.push([key, options]); return this; },
      limit(value) { state.limit = value; return this; },
      abortSignal(signal) { state.signal = signal; return this; },
      then(resolve, reject) {
        if (calls.length === failAt) return Promise.resolve({ error: new Error('offline') }).then(resolve, reject);
        if (responseAt) {
          const response = responseAt(calls.length, state);
          if (response !== undefined) return Promise.resolve(response).then(resolve, reject);
        }
        const data = source.filter(row => state.filters.every(([key, value]) => row[key] === value)
          && row.performed_on >= state.from[1] && row.performed_on <= state.to[1]
          && (!state.cursor || BigInt(row.id) > BigInt(state.cursor[1])))
          .sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1)
          .slice(0, Math.min(cap, state.limit));
        return Promise.resolve({ data }).then(resolve, reject);
      },
    };
    return query;
  } };
}

test('month ranges handle leap years, Monday offsets and the entire supported final year', () => {
  const leap = monthRange('2024-02-29');
  assert.equal(leap.month, '2024-02');
  assert.equal(leap.from, '2024-02-01');
  assert.equal(leap.to, '2024-02-29');
  assert.equal(leap.dates.length, 29);
  assert.equal(leap.offsetMonday, 3);
  assert.equal(monthRange('1900-02').dates.length, 28);
  assert.equal(monthRange('2000-02').dates.length, 29);
  assert.equal(monthRange('2026-06').offsetMonday, 0);
  assert.equal(monthRange('9999-12').to, '9999-12-31');
  assert.equal(new Set(leap.dates).size, 29);
  for (const value of ['2026-02-29', '2026-13', '2026-00', '1899-12', '10000-01', '2026-2', null, '2026-12-00']) {
    assert.throws(() => monthRange(value), /invalid_activity_month/);
  }
});

test('month navigation crosses years and clamps at supported boundaries', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2024-02-29', 12), '2025-02');
  assert.equal(shiftMonth('1900-01', -1), '1900-01');
  assert.equal(shiftMonth('9999-12', 1), '9999-12');
  for (const delta of [0.5, NaN, Infinity, '1']) assert.throws(() => shiftMonth('2026-12', delta), /invalid_month_shift/);
});

test('monthly summaries distinguish records from active days and group actual measures only', () => {
  const rows = [
    activity(1), activity(2, { duration_sec: 900, distance_m: 1500 }),
    activity(3, { sport: 'gym', duration_sec: 1800, distance_m: null }),
    activity(4, { performed_on: '2026-12-03', sport: 'swimming', duration_sec: 1200, distance_m: 500 }),
  ];
  assert.deepEqual(summarizeActivityMonth(rows), {
    count: 4, activeDays: 2, durationSec: 4500, distanceM: 3000,
    days: {
      '2026-12-02': { count: 3, durationSec: 3300, sports: ['running', 'gym'] },
      '2026-12-03': { count: 1, durationSec: 1200, sports: ['swimming'] },
    },
    sports: [
      { sport: 'running', count: 2, durationSec: 1500, distanceM: 2500 },
      { sport: 'swimming', count: 1, durationSec: 1200, distanceM: 500 },
      { sport: 'gym', count: 1, durationSec: 1800, distanceM: 0 },
    ],
  });
  assert.equal(rows[0].duration_sec, 600);
});

test('empty months and missing or invalid measures do not create invented totals', () => {
  assert.deepEqual(summarizeActivityMonth(), { count: 0, activeDays: 0, durationSec: 0, distanceM: 0, days: {}, sports: [] });
  const values = [null, undefined, -1, NaN, Infinity, false, '100'];
  const summary = summarizeActivityMonth(values.map((value, i) => activity(i + 1, { duration_sec: value, distance_m: value })));
  assert.equal(summary.count, values.length);
  assert.equal(summary.activeDays, 1);
  assert.equal(summary.durationSec, 0);
  assert.equal(summary.distanceM, 0);
});

test('all records load beyond 500 and below server row caps, until an empty page', async () => {
  const source = Array.from({ length: 1203 }, (_, index) => activity(index + 1));
  for (const cap of [1000, 113]) {
    const db = mockDb(source, { cap });
    const rows = await loadActivityMonth(db, 'owner', '2026-12');
    assert.equal(rows.length, 1203);
    assert.equal(new Set(rows.map(row => row.id)).size, 1203);
    assert.equal(rows.at(-1).id, 1203);
    assert.equal(db.calls.length, Math.ceil(1203 / Math.min(cap, 500)) + 1);
    for (const call of db.calls) {
      assert.equal(call.table, 'activities');
      assert.equal(call.fields, 'id,sport,performed_on,duration_sec,distance_m');
      assert.deepEqual(call.filters, [['user_id', 'owner']]);
      assert.deepEqual(call.orders, [['id', { ascending: true }]]);
      assert.deepEqual(call.from, ['performed_on', '2026-12-01']);
      assert.deepEqual(call.to, ['performed_on', '2026-12-31']);
      assert.equal(call.limit, 500);
    }
    assert.deepEqual(db.calls.at(-1).cursor, ['id', '1203']);
  }
});

test('each page stays user, month and sport scoped, forwards signal and excludes private fields', async () => {
  const db = mockDb([
    activity(1, { note: 'private', details: { secret: true }, activity_routes: [{ points: [] }] }),
    activity(2, { user_id: 'other' }), activity(3, { performed_on: '2026-11-30' }),
    activity(4, { sport: 'gym' }), activity(5, { performed_on: '2027-01-01' }), activity(6),
  ], { cap: 1 });
  const signal = new AbortController().signal;
  const rows = await loadActivityMonth(db, 'owner', '2026-12', 'running', signal);
  assert.deepEqual(rows.map(row => row.id), [1, 6]);
  assert.deepEqual(Object.keys(rows[0]), ['id', 'sport', 'performed_on', 'duration_sec', 'distance_m']);
  for (const call of db.calls) {
    assert.deepEqual(call.filters, [['user_id', 'owner'], ['sport', 'running']]);
    assert.equal(call.signal, signal);
  }
});

test('invalid filters and cancelled requests stop before querying', async () => {
  const db = mockDb([]);
  for (const [user, month, sport] of [['', '2026-12', ''], ['owner', '2026-02-30', ''], ['owner', '2026-12', 'invalid']]) {
    await assert.rejects(loadActivityMonth(db, user, month, sport));
  }
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadActivityMonth(db, 'owner', '2026-12', '', controller.signal), { name: 'AbortError' });
  assert.equal(db.calls.length, 0);
});

test('query failures, malformed responses and mid-query cancellation never return a partial month', async () => {
  await assert.rejects(loadActivityMonth(mockDb([activity(1), activity(2)], { cap: 1, failAt: 2 }), 'owner', '2026-12'), /offline/);
  await assert.rejects(loadActivityMonth(mockDb([], { responseAt: () => ({ data: null }) }), 'owner', '2026-12'), /invalid_month_response/);
  const controller = new AbortController();
  const db = mockDb([activity(1)], { responseAt: call => {
    if (call === 2) { controller.abort(); return { data: [] }; }
  } });
  await assert.rejects(loadActivityMonth(db, 'owner', '2026-12', '', controller.signal), { name: 'AbortError' });
  assert.equal(db.calls.length, 2);
});

test('invalid, unsafe, repeated and out-of-order IDs fail instead of looping or undercounting', async () => {
  for (const id of [null, 0, -1, '1),id.gt.0', '9223372036854775808', Number.MAX_SAFE_INTEGER + 1]) {
    const db = mockDb([], { responseAt: () => ({ data: [activity(id)] }) });
    await assert.rejects(loadActivityMonth(db, 'owner', '2026-12'), /invalid_month_cursor/);
  }
  for (const data of [[activity(2), activity(1)], [activity(1), activity(1)]]) {
    await assert.rejects(loadActivityMonth(mockDb([], { responseAt: () => ({ data }) }), 'owner', '2026-12'), /invalid_month_order/);
  }
  const repeats = mockDb([], { responseAt: () => ({ data: [activity('9007199254740993')] }) });
  await assert.rejects(loadActivityMonth(repeats, 'owner', '2026-12'), /invalid_month_order/);
  assert.equal(repeats.calls.length, 2);
});

test('out-of-month, impossible dates and wrong sports invalidate the whole response', async () => {
  for (const overrides of [{ performed_on: '2026-11-30' }, { performed_on: '2026-12-32' }, { sport: 'invalid' }, { sport: 'gym' }]) {
    const db = mockDb([], { responseAt: call => ({ data: call === 1 ? [activity(1)] : [activity(2, overrides)] }) });
    await assert.rejects(loadActivityMonth(db, 'owner', '2026-12', 'running'), /invalid_month_row/);
  }
});
