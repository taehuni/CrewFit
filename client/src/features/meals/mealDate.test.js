import test from 'node:test';
import assert from 'node:assert/strict';
import { FUTURE_MEAL_MESSAGE, isFutureMealDate, kstToday } from './mealDate.js';
import { createMeal, mealPayload, updateMeal } from './mealRecord.js';

// Fixed instants: KST = UTC+9, so 15:00 UTC is local midnight.
const BEFORE_MIDNIGHT = Date.parse('2026-12-01T14:59:59.999Z'); // KST 2026-12-01 23:59:59.999
const AT_MIDNIGHT = Date.parse('2026-12-01T15:00:00.000Z');     // KST 2026-12-02 00:00:00
const requestId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const form = date => ({ date, type: 'lunch', items: [{ name: '현미밥', amount: '', kcal: '' }], note: '' });

test('KST today switches exactly at local midnight, independent of the device time zone', () => {
  assert.equal(kstToday(BEFORE_MIDNIGHT), '2026-12-01');
  assert.equal(kstToday(AT_MIDNIGHT), '2026-12-02');
  assert.equal(kstToday(Date.parse('2026-12-31T15:00:00Z')), '2027-01-01');
});

test('today and past dates are allowed; tomorrow is rejected around midnight', () => {
  const today = kstToday(BEFORE_MIDNIGHT);
  assert.equal(isFutureMealDate('2026-12-01', today), false);
  assert.equal(isFutureMealDate('2025-01-01', today), false);
  assert.equal(isFutureMealDate('2026-12-02', today), true);
  assert.deepEqual(mealPayload(form('2026-12-01'), { today }).errors, {});
  assert.match(mealPayload(form('2026-12-02'), { today }).errors.date, /아직 오지 않은 날짜/);
  // One millisecond later the same entry becomes today's record.
  assert.deepEqual(mealPayload(form('2026-12-02'), { today: kstToday(AT_MIDNIGHT) }).errors, {});
});

test('create and update refuse future records before any database call', async () => {
  let calls = 0;
  const db = { rpc: async () => { calls++; return {}; }, from: () => { calls++; throw new Error('unexpected'); } };
  const meal = { ...mealPayload(form('2026-12-01'), { today: '2026-12-01' }).meal, eaten_on: '2026-12-02' };
  await assert.rejects(createMeal(db, 'me', meal, requestId, { today: '2026-12-01' }), error => error.code === 'meal_future_date');
  await assert.rejects(updateMeal(db, 'me', 7, meal, { today: '2026-12-01' }), error => error.code === 'meal_future_date' && /식사 기록/.test(error.message));
  assert.equal(calls, 0);
});

test('an existing future-dated record can still be corrected to a real date', async () => {
  const calls = [];
  const q = { eq: () => q, select: () => q, maybeSingle: async () => ({ data: { id: 7 }, error: null }) };
  const db = { from: () => ({ update: body => { calls.push(body); return q; } }) };
  const corrected = mealPayload(form('2026-11-30'), { today: '2026-12-01' }).meal;
  await updateMeal(db, 'me', 7, corrected, { today: '2026-12-01' });
  assert.equal(calls[0].eaten_on, '2026-11-30');
});

test('database date rejection gives the same recovery message when the device clock is ahead', async () => {
  const meal = mealPayload(form('2026-12-02'), { today: '2026-12-02' }).meal;
  const rejection = { error: { code: '22008', message: 'record_date_in_future' } };
  const q = { eq: () => q, select: () => q, maybeSingle: async () => rejection };
  const db = { rpc: async () => rejection, from: () => ({ update: () => q }) };
  const readable = error => error.code === 'meal_future_date' && error.message === FUTURE_MEAL_MESSAGE;
  await assert.rejects(createMeal(db, 'me', meal, requestId, { today: '2026-12-02' }), readable);
  await assert.rejects(updateMeal(db, 'me', 7, meal, { today: '2026-12-02' }), readable);
});
