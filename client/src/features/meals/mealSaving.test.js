import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeal } from './mealRecord.js';

const requestId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherRequestId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sourceId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const meal = { eaten_on: '2026-11-29', meal_type: 'breakfast', items: [{ name: '오트밀', amount: '한 그릇', kcal: 100 }], note: null };

// Models the database's unique request/source constraints, not network ordering.
// The SQL is checked separately against an isolated PostgreSQL-compatible DB.
function rpcDb({ loseResponse = false } = {}) {
  const stored = [], calls = [];
  let lost = false;
  return { stored, calls, async rpc(name, input) {
    calls.push({ name, input });
    assert.equal(name, 'create_meal_once');
    if (input.p_meal.expected_user_id !== 'me') return { error: { code: '42501' } };
    let row = stored.find(item => item.requestId === input.p_request_id || (input.p_meal.source_meal_plan_id && item.source_meal_plan_id === input.p_meal.source_meal_plan_id));
    if (!row) { row = { ...input.p_meal, id: String(stored.length + 1), user_id: 'me', requestId: input.p_request_id }; stored.push(row); }
    if (loseResponse && !lost) { lost = true; return { error: new Error('response lost after commit') }; }
    return { data: structuredClone(row) };
  } };
}

test('response loss followed by the same request returns one record and one meal total', async () => {
  const db = rpcDb({ loseResponse: true });
  await assert.rejects(createMeal(db, 'me', meal, requestId), /response lost/);
  assert.equal(await createMeal(db, 'me', meal, requestId), '1');
  assert.equal(db.stored.length, 1);
  assert.equal(db.stored.reduce((sum, row) => sum + row.items[0].kcal, 0), 100);
  assert.ok(db.calls.every(call => call.input.p_request_id === requestId));
});

test('changed retry reports the committed meal link instead of claiming the edits were saved', async () => {
  const db = rpcDb({ loseResponse: true });
  await assert.rejects(createMeal(db, 'me', meal, requestId));
  await assert.rejects(createMeal(db, 'me', { ...meal, eaten_on: '2026-11-30', note: '수정' }, requestId), error => error.code === 'meal_save_conflict' && error.existingId === '1');
  assert.equal(db.stored.length, 1);
  assert.equal(db.stored[0].eaten_on, meal.eaten_on);
});

test('one plan source is reused across requests; a deliberately new direct entry can create a new record', async () => {
  const planned = rpcDb();
  const first = await createMeal(planned, 'me', { ...meal, source_meal_plan_id: sourceId }, requestId);
  assert.equal(await createMeal(planned, 'me', { ...meal, source_meal_plan_id: sourceId }, otherRequestId), first);
  assert.equal(planned.stored.length, 1);
  const direct = rpcDb();
  await createMeal(direct, 'me', meal, requestId);
  await createMeal(direct, 'me', meal, otherRequestId);
  assert.equal(direct.stored.length, 2);
});

test('the client sends no owner override and rejects foreign or incomplete confirmations', async () => {
  const db = rpcDb();
  await createMeal(db, 'me', { ...meal, user_id: 'other' }, requestId);
  assert.equal(Object.hasOwn(db.calls[0].input.p_meal, 'user_id'), false);
  assert.equal(db.calls[0].input.p_meal.expected_user_id, 'me');
  for (const data of [null, { ...meal, id: '1', user_id: 'other' }, { ...meal, id: 'bad', user_id: 'me' }]) {
    await assert.rejects(createMeal({ rpc: async () => ({ data }) }, 'me', meal, requestId), /저장 결과/);
  }
});

test('a changed request session is rejected by the expected-owner precondition before inserting', async () => {
  const db = rpcDb();
  await assert.rejects(createMeal(db, 'account-before-switch', meal, requestId), error => error.code === '42501');
  assert.equal(db.stored.length, 0);
  assert.equal(db.calls[0].input.p_meal.expected_user_id, 'account-before-switch');
});

test('invalid requests and a missing migration cannot silently fall back to unsafe inserts', async () => {
  const db = { rpc: async () => ({ error: { code: 'PGRST202' } }), from() { throw new Error('unsafe insert'); } };
  await assert.rejects(createMeal(db, 'me', meal, requestId), error => error.code === 'meal_save_unavailable');
  let calls = 0;
  await assert.rejects(createMeal({ rpc: async () => { calls++; } }, 'me', meal, 'bad'), /저장 요청/);
  assert.equal(calls, 0);
});
