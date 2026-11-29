import test from 'node:test';
import assert from 'node:assert/strict';
import { savePlans } from './coach.js';

const turnId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const first = { position: 0, title: '저녁 걷기', sport: 'walking', scheduled_on: '2026-11-29', start_time: '19:00', minutes: 20, note: '' };
function database({ failAfterCommit = false, racingPlan = null, initial = [] } = {}) {
  const rows = initial.map(row => ({ ...row })), calls = [];
  let lost = false;
  const db = { rows, calls, from(table) {
    const filters = [], query = { table, filters };
    calls.push(query);
    const matches = row => filters.every(([key, value]) => row[key] === value);
    return {
      select() { return this; },
      eq(key, value) { filters.push([key, value]); return this; },
      async maybeSingle() { return { data: table === 'coach_turns' && filters.some(([key, value]) => key === 'user_id' && value === 'me') ? { proposals: [first, first] } : null }; },
      async order() { return { data: structuredClone(rows.filter(matches)) }; },
      async upsert(requested, options) {
        assert.equal(options.ignoreDuplicates, true);
        if (racingPlan) { rows.push({ ...racingPlan, user_id: 'me', turn_id: turnId, id: 'racing' }); racingPlan = null; }
        for (const row of requested) if (!rows.some(saved => saved.user_id === row.user_id && saved.turn_id === row.turn_id && saved.position === row.position)) rows.push({ ...row, id: String(rows.length + 1), start_time: row.start_time + ':00' });
        if (failAfterCommit && !lost) { lost = true; return { error: { message: 'response lost after commit' } }; }
        return { data: null };
      },
    };
  } };
  return db;
}

test('the same proposal retry confirms one committed plan after response loss', async () => {
  const db = database({ failAfterCommit: true });
  await assert.rejects(savePlans(db, 'me', { turn_id: turnId, items: [first] }), { status: 503 });
  const result = await savePlans(db, 'me', { turn_id: turnId, items: [first] });
  assert.equal(result.length, 1);
  assert.equal(db.rows.length, 1);
  assert.equal(result[0].start_time, '19:00:00');
});

test('edited retry returns a conflict without changing the saved plan or adding selected siblings', async () => {
  const db = database({ failAfterCommit: true });
  await assert.rejects(savePlans(db, 'me', { turn_id: turnId, items: [first] }));
  const edited = { ...first, title: '다음 날 걷기', scheduled_on: '2026-11-30' };
  await assert.rejects(savePlans(db, 'me', { turn_id: turnId, items: [edited, { ...first, position: 1 }] }), { status: 409 });
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].title, first.title);
  assert.equal(db.rows[0].scheduled_on, first.scheduled_on);
});

test('a concurrent different save between preflight and upsert is also reported as conflict', async () => {
  const db = database({ racingPlan: { ...first, title: '다른 창의 변경' } });
  await assert.rejects(savePlans(db, 'me', { turn_id: turnId, items: [first] }), { status: 409 });
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].title, '다른 창의 변경');
});

test('all plan reads are scoped to the current owner and turn', async () => {
  const db = database({ initial: [{ ...first, id: 'other', user_id: 'other', turn_id: turnId }] });
  const result = await savePlans(db, 'me', { turn_id: turnId, items: [first] });
  assert.equal(result.length, 1);
  assert.equal(result[0].user_id, 'me');
  for (const call of db.calls.filter(call => call.table === 'workout_plans' && call.filters.length)) {
    assert.ok(call.filters.some(([key, value]) => key === 'user_id' && value === 'me'));
    assert.ok(call.filters.some(([key, value]) => key === 'turn_id' && value === turnId));
  }
});
