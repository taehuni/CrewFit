import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPlanChange,patchPlanMonth,planMutationFailure,planMutationRequest,runPlanMutation,sendPlanMutation,validSavedPlan} from './savedPlanCalendar.js';
import {api} from '../../shared/api.js';
import {newWorkoutDraft} from './planDrafts.js';

const id='12345678-1234-4234-8234-123456789abc';
const row=(planId,date,time='19:00:00')=>({id:planId,scheduled_on:date,start_time:time,title:'걷기',sport:'walking',minutes:30,note:''});
function fakeCache(entries){
 const data=new Map(entries.map(([key,value])=>[JSON.stringify(key),value]));
 return {data,getQueriesData:({queryKey})=>[...data].map(([key,value])=>[JSON.parse(key),value]).filter(([key])=>queryKey.every((part,i)=>key[i]===part)),setQueryData:(key,value)=>data.set(JSON.stringify(key),value)};
}

test('a retried new plan reuses the same client ID after a timeout, so the server can return the saved plan',async()=>{
 const draft=newWorkoutDraft('2026-12-03',id),bodies=[];let attempt=0;
 const original=globalThis.fetch;
 globalThis.fetch=(_url,init)=>{bodies.push(JSON.parse(init.body));attempt++;
  if(attempt===1)return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true}));
  return Promise.resolve(Response.json({...draft,start_time:'19:00:00'}));};
 try{
  const request=planMutationRequest({draft});
  // Shortened deadline for the test; production uses MUTATION_TIMEOUT_MS.
  const quick=(path,options)=>api(path,{...options,timeoutMs:15});
  await assert.rejects(sendPlanMutation(quick,'t',request),error=>error.code==='request_timeout');
  const saved=await sendPlanMutation(api,'t',planMutationRequest({draft}));
  assert.equal(saved.id,id);
  assert.deepEqual(bodies.map(body=>body.id),[id,id]);
 }finally{globalThis.fetch=original;}
 const failure=planMutationFailure({code:'request_timeout'},'create');
 assert.equal(failure.uncertain,true);assert.match(failure.message,/저장 결과 확인이 필요/);assert.match(failure.message,/중복으로 추가되지 않아요/);
});

test('save success is applied before the list refresh, and a refresh failure stays a refresh failure',async()=>{
 const events=[];let finishRefresh;
 const outcome=await runPlanMutation({
  send:async()=>row(id,'2026-12-03'),isCurrent:()=>true,
  apply:result=>events.push(['apply',result.id]),
  refresh:()=>new Promise((_,reject)=>{finishRefresh=()=>reject(new Error('offline'));events.push(['refresh']);}),
 });
 assert.equal(outcome.stale,false);assert.equal(outcome.result.id,id);
 assert.deepEqual(events[0],['apply',id]);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events[1],['refresh']);
 finishRefresh();
 assert.equal(await outcome.refreshed,false);
});

test('late response after account switch is not applied',async()=>{
 let applied=false,refreshed=false;
 const outcome=await runPlanMutation({send:async()=>row(id,'2026-12-03'),isCurrent:()=>false,apply:()=>{applied=true;},refresh:()=>{refreshed=true;}});
 assert.deepEqual(outcome,{stale:true});assert.equal(applied,false);assert.equal(refreshed,false);
});

test('failed save never applies and is reported with the server message',async()=>{
 let applied=false;
 await assert.rejects(runPlanMutation({send:async()=>{throw Object.assign(new Error('입력값을 확인해 주세요.'),{status:400});},isCurrent:()=>true,apply:()=>{applied=true;},refresh:()=>{}}),/입력값/);
 assert.equal(applied,false);
 assert.deepEqual(planMutationFailure({message:'입력값을 확인해 주세요.'},'update'),{uncertain:false,message:'입력값을 확인해 주세요.'});
 assert.equal(planMutationFailure(new TypeError('Failed to fetch'),'delete').uncertain,true);
});

test('confirmed rows patch only already loaded months, including a move to another month',()=>{
 const cache=fakeCache([[['workout-plans','me','2026-12'],[row('a','2026-12-01'),row(id,'2026-12-03')]],[['workout-plans','me','2027-01'],[]],[['workout-plans','other','2026-12'],[row(id,'2026-12-03')]]]);
 applyPlanChange(cache,'me',{saved:row(id,'2027-01-05')});
 assert.deepEqual(cache.data.get(JSON.stringify(['workout-plans','me','2026-12'])).map(p=>p.id),['a']);
 assert.deepEqual(cache.data.get(JSON.stringify(['workout-plans','me','2027-01'])).map(p=>p.id),[id]);
 assert.equal(cache.data.get(JSON.stringify(['workout-plans','other','2026-12'])).length,1,'other account cache untouched');
 assert.equal(cache.data.has(JSON.stringify(['workout-plans','me','2027-02'])),false);
 applyPlanChange(cache,'me',{removedId:id});
 assert.deepEqual(cache.data.get(JSON.stringify(['workout-plans','me','2027-01'])),[]);
 assert.deepEqual(patchPlanMonth([row('b','2026-12-03','20:00:00')],'2026-12',{saved:row('c','2026-12-03','07:00:00')}).map(p=>p.id),['c','b']);
});

test('mutation requests use explicit methods and only accept a complete saved row',()=>{
 assert.deepEqual(planMutationRequest({deleteId:id}),{path:'/coach/plans/'+id,method:'DELETE',kind:'delete',deleteId:id});
 assert.equal(planMutationRequest({draft:{},editing:{id}}).method,'PUT');
 assert.equal(validSavedPlan(row(id,'2026-12-03')),true);
 for(const value of [null,{},{id,scheduled_on:'bad',start_time:'19:00'}])assert.equal(validSavedPlan(value),false);
});
