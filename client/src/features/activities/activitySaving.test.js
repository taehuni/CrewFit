import test from 'node:test';
import assert from 'node:assert/strict';
import {saveActivity} from './record.js';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',request='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const input={activity:{sport:'running',performed_on:'2026-11-29',duration_sec:1200,distance_m:3000,note:'synthetic'},sets:[]};
function fixture(){
 const rows=new Map();let current=owner,lost=false;
 const db={rpc:async(name,args)=>{
  assert.equal(name,'create_activity_once');
  if(args.p_activity.expected_user_id!==current)return {error:{code:'42501'}};
  const key=current+':'+args.p_request_id;
  if(!rows.has(key))rows.set(key,{activity:{...args.p_activity,id:String(rows.size+1),user_id:current},sets:args.p_sets});
  if(lost){lost=false;return {error:Error('synthetic response lost')};}
  return {data:structuredClone(rows.get(key))};
 }};
 return {db,rows,lose:()=>{lost=true;},switchOwner:()=>{current=other;}};
}
test('response loss retries confirm one direct activity for every supported sport',async()=>{
 for(const sport of ['running','walking','cycling','swimming','gym','other']){
  const s=fixture(),payload={activity:{...input.activity,sport,distance_m:['gym','other'].includes(sport)?null:3000},sets:sport==='gym'?[{exercise_name:'Squat',set_no:1,reps:10,weight_kg:0}]:[]};
  s.lose();await assert.rejects(saveActivity(s.db,owner,payload,request));
  assert.equal(await saveActivity(s.db,owner,payload,request),'1');assert.equal(s.rows.size,1);
 }
});
test('changed retry never silently reports the original activity as the new values',async()=>{
 const s=fixture();s.lose();await assert.rejects(saveActivity(s.db,owner,input,request));
 await assert.rejects(saveActivity(s.db,owner,{...input,activity:{...input.activity,duration_sec:1800}},request),error=>error.code==='activity_save_conflict'&&error.existingId==='1');
 assert.equal(s.rows.size,1);assert.equal([...s.rows.values()][0].activity.duration_sec,1200);
});
test('gym sets are compared and changed exercise/reps cannot pass a retry confirmation',async()=>{
 const s=fixture(),gym={activity:{...input.activity,sport:'gym',distance_m:null},sets:[{exercise_name:'Squat',set_no:1,reps:10,weight_kg:20}]};
 await saveActivity(s.db,owner,gym,request);
 await assert.rejects(saveActivity(s.db,owner,{...gym,sets:[{...gym.sets[0],reps:15}]},request),error=>error.code==='activity_save_conflict');
});
test('gym creation preserves the entered exercise order',async()=>{
 const s=fixture(),gym={activity:{...input.activity,sport:'gym',distance_m:null},sets:[{exercise_name:'Squat',set_no:1,reps:10,weight_kg:0},{exercise_name:'Bench',set_no:1,reps:8,weight_kg:20}]};
 await saveActivity(s.db,owner,gym,request);
 assert.deepEqual([...s.rows.values()][0].sets.map(row=>row.exercise_name),['Squat','Bench']);
});
test('a changed session is rejected before saving and a foreign confirmation is rejected too',async()=>{
 const s=fixture();s.switchOwner();await assert.rejects(saveActivity(s.db,owner,input,request),error=>error.code==='42501');assert.equal(s.rows.size,0);
 await assert.rejects(saveActivity({rpc:async()=>({data:{activity:{...input.activity,id:'1',user_id:other},sets:[]}})},owner,input,request));
});
test('missing migration fails safely without reverting to a duplicate-prone insert',async()=>{
 let called=0;
 const db={from:()=>{throw Error('unsafe fallback');},rpc:async()=>{called++;return {error:{code:'PGRST202'}};}};
 await assert.rejects(saveActivity(db,owner,input,request),error=>error.code==='activity_save_unavailable');assert.equal(called,1);
 await assert.rejects(saveActivity(db,owner,input,'invalid'));assert.equal(called,1);
});
