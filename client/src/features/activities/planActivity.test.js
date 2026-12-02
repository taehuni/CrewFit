import test from 'node:test';
import assert from 'node:assert/strict';
import { planActivityDraft,requestedWorkoutPlan,loadActivityPlan,activityPlanSearch } from './planActivity.js';
import { activityPayload } from './record.js';

const plan = { title: '저녁 러닝', sport: 'running', scheduled_on: '2026-10-28', minutes: 30, note: '천천히 시작' };
const draftFor = state => planActivityDraft({planOwnerId:'owner', ...state}, 'owner');
test('plan supplies editable date, duration and notes without invented measurements', () => {
  const draft = draftFor({ workoutPlan: plan, returnTo: 'https://example.com' });
  assert.equal(draft.values.date, '2026-10-28');
  assert.equal(draft.values.minutes, '30');
  assert.equal(draft.values.note, '');
  assert.equal(draft.note, plan.note);
  assert.equal(draft.returnTo, '/coach?view=plans&date=2026-10-28');
  assert.equal(draft.values.distance, '');
  assert.deepEqual(activityPayload(draft.values).errors, {});
  assert.equal(activityPayload(draft.values).activity.distance_m, null, 'unmeasured distance stays empty, not 0');
  assert.deepEqual(activityPayload({ ...draft.values, minutes: '24', distance: '3' }).errors, {});
});
test('invalid navigation data does not seed the activity form', () => {
  for (const state of [null, {}, { workoutPlan: [] }]) assert.equal(planActivityDraft(state), null);
  for (const patch of [{sport:'bad'}, {scheduled_on:'2026-02-30'}, {scheduled_on:'2026-1-1'}, {minutes:'30'}, {minutes:0}, {minutes:241}, {title:''}, {note:[]}, {note:'x'.repeat(1001)}]) {
    assert.equal(draftFor({workoutPlan:{...plan,...patch}}), null);
  }
});
test('gym plan can be completed with time only; no predicted reps or weight', () => {
  const draft = draftFor({workoutPlan:{...plan,sport:'gym',note:null}});
  assert.deepEqual(draft.values.sets, [{name:'',reps:'',weight:''}]);
  const timeOnly = activityPayload(draft.values);
  assert.deepEqual(timeOnly.errors, {});assert.deepEqual(timeOnly.sets, []);
  const partial = activityPayload({...draft.values, sets:[{name:'Squat',reps:'10',weight:''}]});
  assert.ok(partial.errors['weight-0']);
});
test('plan draft cannot carry over when signed-in account changes', () => {
  assert.equal(planActivityDraft({workoutPlan:plan,planOwnerId:'original'}, 'another'), null);
  assert.equal(planActivityDraft({workoutPlan:plan}, 'owner'), null);
});

const planId='12345678-1234-4234-8234-123456789abc';
function planClient({owner='owner',row={...plan,id:planId,user_id:'owner'},completion=null,error=null}={}){
 const calls=[];
 return {calls,auth:{getUser:async()=>({data:{user:owner?{id:owner}:null}})},from:table=>{
  const query={};
  for(const method of ['select','eq','maybeSingle','abortSignal'])query[method]=(...args)=>{calls.push([table,method,...args]);return query;};
  query.then=(resolve,reject)=>Promise.resolve({data:table==='workout_plans'?row:completion,error}).then(resolve,reject);
  return query;
 }};
}
test('plan URL survives a new tab and GPS selection while owner navigation state remains a legacy input only',()=>{
 assert.deepEqual(requestedWorkoutPlan(`?plan=${planId}`,null,'owner'),{requested:true,id:planId});
 assert.deepEqual(requestedWorkoutPlan('?plan=bad',{planOwnerId:'owner',workoutPlan:{id:planId}},'owner'),{requested:true,id:null});
 assert.deepEqual(requestedWorkoutPlan('?plan=',null,'owner'),{requested:true,id:null});
 assert.deepEqual(requestedWorkoutPlan('',{planOwnerId:'other',workoutPlan:{id:planId}},'owner'),{requested:false,id:null});
 assert.deepEqual(requestedWorkoutPlan('',{planOwnerId:'owner',workoutPlan:{id:planId}},'owner'),{requested:true,id:planId});
 const gps=activityPlanSearch({planId,gpsDraftId:'gps-1'});
 assert.equal(gps.get('plan'),planId);
 assert.equal(gps.get('gpsDraft'),'gps-1');
 assert.equal(activityPlanSearch({planId,sport:'running'}).get('plan'),planId);
});
test('plan prefill is reloaded through current owner filters and includes an existing completion',async()=>{
 const client=planClient({completion:{activity_id:19}}),signal=new AbortController().signal;
 const loaded=await loadActivityPlan(client,'owner',planId,signal);
 assert.equal(loaded.title,plan.title);
 assert.equal(loaded.activity_id,19);
 for(const table of ['workout_plans','workout_plan_records'])assert.ok(client.calls.some(call=>call[0]===table&&call[1]==='eq'&&call[2]==='user_id'&&call[3]==='owner'));
 assert.equal(client.calls.filter(call=>call[1]==='abortSignal').length,2);
});
test('deleted, foreign, invalid or changed-account plan is never used for a record',async()=>{
 for(const row of [null,{...plan,id:planId,user_id:'other'}])assert.equal(await loadActivityPlan(planClient({row}),'owner',planId),null);
 const changed=planClient({owner:'another'});
 await assert.rejects(loadActivityPlan(changed,'owner',planId),/로그인 계정/);
 assert.equal(changed.calls.length,0);
 await assert.rejects(loadActivityPlan(planClient(),'owner','not-a-plan'),/계획 주소/);
 await assert.rejects(loadActivityPlan(planClient({error:{code:'42501'}}),'owner',planId),error=>error.code==='42501');
});
