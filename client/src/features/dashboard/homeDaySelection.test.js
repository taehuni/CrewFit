import test from 'node:test';
import assert from 'node:assert/strict';
import { selectedHomeDay, restoreHomeDay, loadHomeDayRecords } from './homeDaySelection.js';
import { weekDates } from './week.js';

test('week navigation resets selection to today or the displayed Monday', () => {
  const today = '2026-12-02', current = weekDates(today), prior = weekDates(today, -1);
  assert.equal(selectedHomeDay(current, today), today);
  assert.equal(selectedHomeDay(current, today, '2026-12-01'), '2026-12-01');
  assert.equal(selectedHomeDay(prior, today, today), '2026-11-23');
  assert.equal(selectedHomeDay(current, today, prior[0]), today);
});
test('home URL restores a selected past day after detail navigation and rejects impossible dates', () => {
  const today = '2026-12-02';
  const historyUrl = new URL('https://crewfit.invalid/home?date=2026-11-25');
  assert.equal(restoreHomeDay(historyUrl.searchParams.get('date'), undefined, today), '2026-11-25');
  assert.equal(restoreHomeDay(null, '2026-11-24', today), '2026-11-24');
  for (const bad of ['2026-02-30', 'invalid', '9999-12-31']) assert.equal(restoreHomeDay(bad, null, today), today);
});

test('daily records query scopes owner and date before limiting the preview', async () => {
  const rows = Array.from({ length: 12 }, (_, id) => ({ id, user_id: 'owner', performed_on: '2026-12-01' }));
  rows.push({ id: 100, user_id: 'other', performed_on: '2026-12-01' }, { id: 101, user_id: 'owner', performed_on: '2026-12-02' });
  const filters = []; let limit;
  const db = { from(table) {
    assert.equal(table, 'activities');
    return { select() { return this; }, eq(key, value) { filters.push([key, value]); return this; },
      order() { return this; }, limit(value) { limit = value; const matches = rows.filter(row => filters.every(([key, expected]) => row[key] === expected)); return Promise.resolve({ data: matches.slice(0, value), count: matches.length }); } };
  } };
  const result = await loadHomeDayRecords(db, 'owner', '2026-12-01');
  assert.equal(limit, 10); assert.equal(result.records.length, 10); assert.equal(result.count, 12);
  assert.deepEqual(filters, [['user_id', 'owner'], ['performed_on', '2026-12-01']]);
});

test('daily records failures are not presented as an empty day', async () => {
  const query = { select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return Promise.resolve({ error: new Error('offline') }); } };
  await assert.rejects(loadHomeDayRecords({ from: () => query }, 'owner', '2026-12-01'), /offline/);
});
