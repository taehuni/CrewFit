import test from 'node:test';
import assert from 'node:assert/strict';
import { activityPayload, activityFormValues, recordSaveError, recordToday, saveActivity } from './record.js';
const base = {sport: 'running', date: '2026-09-13', minutes: '31', distance: '5.2', note: ' test ', sets: []};
test('creation and editing use minutes plus seconds without losing precision', () => {
  for (const editing of [false, true]) {
    const result = activityPayload({ ...base, minutes: '0', seconds: '45' }, { editing });
    assert.deepEqual(result.errors, {});
    assert.equal(result.activity.duration_sec, 45);
    assert.equal(activityPayload({ ...base, seconds: '15' }, { editing }).activity.duration_sec, 1875);
    for (const seconds of ['', '-1', '60', '1.5', 'Infinity']) {
      assert.ok(activityPayload({ ...base, seconds }, { editing }).errors.seconds);
    }
    assert.ok(activityPayload({ ...base, minutes: '35791394', seconds: '8' }, { editing }).errors.minutes);
    assert.deepEqual(activityPayload({ ...base, minutes: '35791394', seconds: '7' }, { editing }).errors, {});
  }
  assert.ok(activityPayload({ ...base, minutes: '0', seconds: '0' }).errors.minutes);
  assert.deepEqual(activityPayload({ ...base, minutes: '0', seconds: '0' }, { editing: true }).errors, {});
});
test('running payload converts units and trims note', () => {
  const result = activityPayload(base);
  assert.deepEqual(result.errors, {});
  assert.equal(result.activity.duration_sec, 1860);
  assert.equal(result.activity.distance_m, 5200);
  assert.equal(result.activity.note, 'test');
});
test('blank, fractional minutes, invalid date and oversized numeric values are rejected', () => {
  for (const change of [{minutes: ''}, {minutes: '1.5'}, {minutes:'35791395'}, {distance:'Infinity'}, {distance:'-1'}, {date:'2026-02-30'}]) {
    assert.ok(Object.keys(activityPayload({...base, ...change}).errors).length);
  }
});
test('distance is optional: blank is null and 0 stays a real 0', () => {
  for (const editing of [false, true]) {
    assert.deepEqual(activityPayload({...base, distance: ''}, {editing}).errors, {});
    assert.equal(activityPayload({...base, distance: '  '}, {editing}).activity.distance_m, null);
    assert.equal(activityPayload({...base, distance: '0'}, {editing}).activity.distance_m, 0);
    assert.equal(activityPayload({...base, sport: 'swimming', distance: '0'}, {editing}).activity.distance_m, 0);
  }
  assert.ok(activityPayload({...base, sport: 'swimming', distance: '10.5'}).errors.distance);
});
test('time errors are short and name one cause each', () => {
  assert.equal(activityPayload({...base, minutes: ''}).errors.minutes, '분을 입력해 주세요.');
  assert.equal(activityPayload({...base, minutes: '-1'}).errors.minutes, '분은 0 이상 정수로 입력해 주세요.');
  assert.equal(activityPayload({...base, minutes: '35791395'}).errors.minutes, '운동 시간이 너무 길어요.');
  assert.equal(activityPayload({...base, seconds: '75'}).errors.seconds, '초는 0~59로 입력해 주세요.');
  assert.equal(activityPayload({...base, minutes: '0', seconds: '0'}).errors.minutes, '1초 이상 입력해 주세요.');
  for (const message of Object.values({...activityPayload({...base, minutes: 'x', seconds: 'y'}).errors})) assert.ok(message.length <= 20, message);
});
test('actual workouts cannot be dated after Korea today; an unchanged future edit date is kept', () => {
  const today = '2026-12-01';
  assert.equal(activityPayload({...base, date: '2026-12-02'}, {today}).errors.date, '오늘 이후 날짜는 기록할 수 없어요.');
  assert.deepEqual(activityPayload({...base, date: today}, {today}).errors, {});
  assert.deepEqual(activityPayload({...base, date: '2020-01-01'}, {today}).errors, {});
  assert.deepEqual(activityPayload({...base, date: '2026-12-05'}, {editing: true, today, originalDate: '2026-12-05'}).errors, {});
  assert.ok(activityPayload({...base, date: '2026-12-06'}, {editing: true, today, originalDate: '2026-12-05'}).errors.date);
  assert.equal(recordToday(Date.UTC(2026, 10, 30, 15, 0)), '2026-12-01', 'KST midnight boundary');
  assert.equal(recordToday(Date.UTC(2026, 10, 30, 14, 59)), '2026-11-30');
});
test('gym saves with exercise and time only; reps and weight are never invented', () => {
  const blankRow = activityPayload({...base, sport: 'gym', sets: [{name: '', reps: '', weight: ''}]});
  assert.deepEqual(blankRow.errors, {}); assert.deepEqual(blankRow.sets, []); assert.equal(blankRow.activity.details, undefined);
  const named = activityPayload({...base, sport: 'gym', sets: [{name: ' 랫 풀다운 ', reps: '', weight: ''}]});
  assert.deepEqual(named.errors, {}); assert.deepEqual(named.sets, []);
  assert.deepEqual(named.activity.details, {exercise_label: '랫 풀다운'});
  assert.deepEqual(activityPayload({...base, sport: 'gym', sets: []}).errors, {});
});
test('a partly entered set is an error, never silently dropped or completed', () => {
  for (const row of [{name: 'Bench', reps: '10', weight: ''}, {name: 'Bench', reps: '', weight: '20'}, {name: '', reps: '10', weight: '20'}]) {
    const result = activityPayload({...base, sport: 'gym', sets: [row]});
    assert.ok(Object.keys(result.errors).length, JSON.stringify(row));
  }
  const mixed = activityPayload({...base, sport: 'gym', sets: [{name: 'Squat', reps: '10', weight: '0'}, {name: 'Bench', reps: '', weight: ''}]});
  assert.ok(mixed.errors['reps-1']);
  const full = activityPayload({...base, sport: 'gym', sets: [{name: 'Squat', reps: '10', weight: '0'}, {name: '', reps: '', weight: ''}]});
  assert.deepEqual(full.errors, {}); assert.equal(full.sets.length, 1); assert.equal(full.activity.details, undefined);
});
test('editing a time-only gym record keeps other details and can add complete sets', () => {
  const values = activityFormValues({activity: {id: 1, sport: 'gym', performed_on: '2026-11-30', duration_sec: 600, distance_m: null, note: null, details: {exercise_label: '스쿼트', source: 'x'}}, sets: []});
  assert.equal(values.originalHadSets, false); assert.equal(values.sets[0].name, '스쿼트');
  const same = activityPayload(values, {editing: true});
  assert.deepEqual(same.errors, {}); assert.deepEqual(same.activity.details, {exercise_label: '스쿼트', source: 'x'});
  const withSet = activityPayload({...values, sets: [{name: '스쿼트', reps: '12', weight: '0'}]}, {editing: true});
  assert.deepEqual(withSet.activity.details, {source: 'x'}); assert.equal(withSet.sets.length, 1);
  assert.ok(activityPayload({...values, sets: [{name: '스쿼트', reps: '12', weight: ''}]}, {editing: true}).errors['weight-0']);
});
test('DB future-date and pre-migration errors become short, input-keeping messages', async () => {
  assert.equal(recordSaveError({code: '22008', message: 'record_date_in_future'}).code, 'activity_date_future');
  assert.equal(recordSaveError({code: '22023'}, {gymWithoutSets: true}).code, 'activity_save_unavailable');
  const other = {code: '22023'}; assert.equal(recordSaveError(other), other);
  const request = '11111111-1111-4111-8111-111111111111';
  const time = activityPayload({...base, sport: 'gym', sets: [{name: '벤치', reps: '', weight: ''}]});
  let args;
  const db = {rpc: async (...values) => { args = values; return {data: {activity: {...values[1].p_activity, id: '5', user_id: 'user-a'}, sets: []}}; }};
  assert.equal(await saveActivity(db, 'user-a', time, request), '5');
  assert.deepEqual(args[1].p_sets, []); assert.deepEqual(args[1].p_activity.details, {exercise_label: '벤치'});
  await assert.rejects(saveActivity({rpc: async () => ({error: {code: '22023', message: 'Invalid sets'}})}, 'user-a', time, request), e => e.code === 'activity_save_unavailable');
});
test('gym validates sets and numbers each exercise case-insensitively', () => {
  const result = activityPayload({...base, sport: 'gym', sets: [
    {name:' Squat ', reps:'10', weight:'0'}, {name:'squat', reps:'12', weight:'20.5'},
    {name:'Bench', reps:'8', weight:'40'},
  ]});
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.sets.map(s => s.set_no), [1, 2, 1]);
  assert.equal(result.sets[0].exercise_name, 'Squat');
  assert.equal(result.activity.distance_m, null);
  for (const sets of [[{name:'a',reps:'0',weight:'0'}], [{name:'a',reps:'1.5',weight:'-1'}], [{name:'a',reps:'1',weight:'1.001'}], Array.from({length:101},()=>({name:'a',reps:'1',weight:'0'}))]) {
    assert.ok(Object.keys(activityPayload({...base, sport:'gym', sets}).errors).length);
  }
});
test('running and gym use the same owner-checked transactional save request', async () => {
  let rpc;
  const request='11111111-1111-4111-8111-111111111111';
  const db={rpc:async(...args)=>{rpc=args;return {data:{activity:{...args[1].p_activity,id:'42',user_id:'user-a'},sets:args[1].p_sets}};}};
  assert.equal(await saveActivity(db, 'user-a', activityPayload(base),request),'42');
  assert.equal(rpc[1].p_activity.expected_user_id,'user-a');
  const gym = activityPayload({...base, sport:'gym', sets:[{name:'Squat',reps:'10',weight:'0'}]});
  assert.equal(await saveActivity(db, 'user-a', gym,request),'42');
  assert.equal(rpc[0], 'create_activity_once');
  assert.equal(rpc[1].p_request_id,request);
  assert.equal(rpc[1].p_sets.length, 1);
  await assert.rejects(saveActivity({rpc:async()=>({error:new Error('offline')})}, 'user-a', gym,request), /offline/);
});
