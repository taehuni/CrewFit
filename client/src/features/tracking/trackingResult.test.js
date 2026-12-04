import test from 'node:test';
import assert from 'node:assert/strict';
import { trackingResultMetrics, trackingResultDate } from './trackingResult.js';

test('result date preserves session start, uses legacy first fix only if absent, and never invents today', () => {
  const startedAt = Date.UTC(2026, 11, 1, 23, 59), firstFix = Date.UTC(2026, 11, 2, 0, 1);
  const format = value => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(value);
  assert.equal(trackingResultDate({startedAt,points:[[0,0,firstFix]]}), format(startedAt));
  assert.equal(trackingResultDate({points:[[0,0,firstFix]]}), format(firstFix));
  for (const startedAt of [0, NaN, Infinity, -1, 1e20]) assert.equal(trackingResultDate({startedAt}), '측정 날짜 없음');
  assert.equal(trackingResultDate({points:[]}), '측정 날짜 없음');
});

test('result metrics format duration, running pace and cycling speed in their units', () => {
  const track = { elapsed: 1800000, distance: 5000, points: [[], []] };
  assert.deepEqual(trackingResultMetrics(track, 'running'), { duration: '00:30:00', distance: '5.00', rateLabel: '평균 페이스', rate: '6:00', rateUnit: '분/km', durationLabel: '30분 0초', rateDisplay: '6′00″', rateDisplayUnit: '/km' });
  assert.equal(trackingResultMetrics(track, 'cycling').rate, '10.0');
  assert.equal(trackingResultMetrics({...track,elapsed:3723000}, 'walking').durationLabel, '1시간 2분 3초');
  assert.equal(trackingResultMetrics({...track,elapsed:59000}, 'walking').durationLabel, '59초');
  assert.equal(trackingResultMetrics({ ...track, elapsed: 3661000 }, 'walking').duration, '01:01:01');
});
test('no GPS route or zero duration cannot invent a pace or speed', () => {
  for (const track of [
    { elapsed: 60000, distance: 0, points: [] },
    { elapsed: 0, distance: 100, points: [[], []] },
    { elapsed: 60000, distance: 100, points: [[]] },
  ]) for (const sport of ['running', 'cycling']) assert.equal(trackingResultMetrics(track, sport).rate, '—');
});
