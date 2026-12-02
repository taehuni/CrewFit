import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceWorkoutPlanId,recordWorkoutPlan,loadPlanLinkCandidates,linkActivityToPlan} from './planCompletion.js';
const id='12345678-1234-4234-8234-123456789abc';
const other='22345678-1234-4234-8234-123456789abc',third='32345678-1234-4234-8234-123456789abc';
function linkDb({ownLink=null,plans=[],links=[]}={}){
 const calls=[];
 const db={calls,from:table=>{
  const query={table,filters:[]};
  for(const method of ['select','eq','in','order','limit','abortSignal'])query[method]=(...args)=>{calls.push([table,method,...args]);if(method==='eq'||method==='in')query.filters.push(args);return query;};
  query.maybeSingle=()=>{calls.push([table,'maybeSingle']);return Promise.resolve({data:ownLink,error:null});};
  query.then=(resolve,reject)=>Promise.resolve({data:table==='workout_plans'?plans:links,error:null}).then(resolve,reject);
  return query;
 }};
 return db;
}
const saved={id:'41',sport:'gym',performed_on:'2026-12-01'};
test('only same-day, same-sport, unlinked own plans are offered; nothing is linked automatically',async()=>{
 const db=linkDb({plans:[{id,user_id:'u1',title:'하체',sport:'gym',scheduled_on:'2026-12-01',start_time:'19:00:00'},{id:other,user_id:'u1',title:'상체',sport:'gym',scheduled_on:'2026-12-01',start_time:'20:00:00'},{id:third,user_id:'u2',title:'남의 계획',sport:'gym',scheduled_on:'2026-12-01',start_time:'21:00:00'}],links:[{plan_id:other}]});
 assert.deepEqual(await loadPlanLinkCandidates(db,'u1',saved,'2026-12-01'),[{id,title:'하체',start_time:'19:00:00'}]);
 assert.ok(db.calls.some(call=>call[0]==='workout_plans'&&call[1]==='eq'&&call[2]==='sport'&&call[3]==='gym'));
 assert.ok(db.calls.some(call=>call[0]==='workout_plans'&&call[1]==='eq'&&call[2]==='scheduled_on'&&call[3]==='2026-12-01'));
 assert.ok(!db.calls.some(call=>call[1]==='rpc'));
 assert.deepEqual(await loadPlanLinkCandidates(linkDb({ownLink:{plan_id:id}}),'u1',saved,'2026-12-01'),[],'already linked record');
 assert.deepEqual(await loadPlanLinkCandidates(linkDb(),'u1',{...saved,performed_on:'2026-12-02'},'2026-12-01'),[],'future record');
 assert.deepEqual(await loadPlanLinkCandidates(linkDb(),'u1',{...saved,sport:'yoga'},'2026-12-01'),[]);
});
test('explicit plan link uses one RPC and reports duplicates or a missing migration clearly',async()=>{
 let args;
 assert.equal(await linkActivityToPlan({rpc:async(...values)=>{args=values;return {data:41};}},id,'41'),41);
 assert.deepEqual(args,['link_activity_to_plan',{p_plan_id:id,p_activity_id:'41'}]);
 await assert.rejects(linkActivityToPlan({rpc:async()=>({error:{code:'23505'}})},id,'41'),e=>e.code==='plan_link_conflict');
 await assert.rejects(linkActivityToPlan({rpc:async()=>({error:{code:'PGRST202'}})},id,'41'),e=>e.code==='plan_link_unavailable');
 await assert.rejects(linkActivityToPlan({rpc:async()=>({data:99})},id,'41'));
 await assert.rejects(linkActivityToPlan({rpc:async()=>{throw new Error('must not call');}},'bad','41'),/계획/);
});
test('plan completion with a future date or before the time-only migration keeps a clear reason',async()=>{
 await assert.rejects(recordWorkoutPlan({rpc:async()=>({error:{code:'22008',message:'record_date_in_future'}})},id,{activity:{sport:'running'},sets:[]}),e=>e.code==='activity_date_future');
 await assert.rejects(recordWorkoutPlan({rpc:async()=>({error:{code:'22023'}})},id,{activity:{sport:'gym'},sets:[]}),e=>e.code==='activity_save_unavailable');
});
test('plan source must have matching owner and a valid ID',()=>{
 assert.equal(sourceWorkoutPlanId({planOwnerId:'a',workoutPlan:{id}},'a'),id);
 assert.equal(sourceWorkoutPlanId({planOwnerId:'a',workoutPlan:{id}},'b'),null);
 assert.equal(sourceWorkoutPlanId({planOwnerId:'a',workoutPlan:{id:'bad'}},'a'),null);
});
test('GPS imports finalize and link the plan in a single RPC',async()=>{
 const payload={activity:{note:'걷기'},sets:[]};
 const db={rpc:async(name,args)=>{assert.equal(name,'record_workout_plan_gps');assert.deepEqual(args,{p_plan_id:id,p_draft_id:'draft',p_note:'걷기'});return {data:43};}};
 assert.equal(await recordWorkoutPlan(db,id,payload,'draft'),43);
});
test('plan recording uses one atomic RPC and propagates failure without an ordinary insert fallback',async()=>{
 const payload={activity:{sport:'walking'},sets:[]};
 const db={rpc:async(name,args)=>{assert.equal(name,'record_workout_plan');assert.deepEqual(args,{p_plan_id:id,p_activity:payload.activity,p_sets:[]});return {data:42};}};
 assert.equal(await recordWorkoutPlan(db,id,payload),42);
 await assert.rejects(recordWorkoutPlan({rpc:async()=>({error:{code:'PGRST202'}})},id,payload),/입력한 내용은 유지/);
});
