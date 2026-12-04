import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeExercise,createExerciseFeedback} from './exerciseAnalysis.js';
import {createPoseCalibration} from './poseCalibration.js';
import {createFeedbackPresentation} from './poseFeedbackPresentation.js';
import {buildPoseSession} from './poseSessions.js';

function frame({bent=false,missing=false,raised=false}={}){
 const rows=Array.from({length:33},()=>({x:0,y:0,visibility:0}));
 for(const [index,x,y] of [[11,bent?.35:.5,bent?.4:.2],[12,bent?.36:.51,bent?.4:.2],[23,bent?.35:.5,bent?.65:.45],[25,.5,.65],[27,.5,.85],[29,.46,raised?.81:.85],[31,.55,.85]])rows[index]={x,y,visibility:missing&&(index===29||index===31)?.2:.95};
 return rows;
}
function session(){
 const engine=createExerciseFeedback('squat','side'),gate=createPoseCalibration(),presentation=createFeedbackPresentation();let time=0;
 const send=(options,delta=120)=>{
  time+=delta;const rows=options===null?[]:frame(options),pose=analyzeExercise(rows,1000,1000,'squat','side'),feedback=engine.update(pose,rows,1000,1000,time),tracking=gate.update({pose,feedback,time});
  return {feedback,tracking,live:presentation.update({feedback,trackingReady:tracking.ready,time}),time};
 };
 const repeat=(options,count)=>{let result;for(let i=0;i<count;i++)result=send(options);return result;};
 return {presentation,send,repeat};
}
const get=(items,key)=>items.find(item=>item.key===key);

test('eight observed repetitions without signals retain steady results instead of an empty summary',()=>{
 const run=session();run.repeat({},14);let result;
 for(let rep=0;rep<8;rep++){
  const bent=run.repeat({bent:true},5);assert.equal(bent.live.kind,'steady');assert.equal(bent.live.message,get(bent.feedback.items,'heel').message);
  result=run.repeat({},3);assert.equal(result.live.kind,'waiting');
 }
 assert.equal(result.tracking.rep.count,8);
 const summary=run.presentation.summary();assert.equal(summary.items.length,2);
 assert.ok(summary.items.every(item=>item.state==='steady'));assert.match(summary.summary,/올바른 자세라는 판정은 아니에요/);
 assert.ok(summary.items.every(item=>/관찰할 수 있었던 구간/.test(item.message)));
});

test('eight repetitions with unavailable feet explicitly retain heel uncertainty and torso observation',()=>{
 const run=session();run.repeat({missing:true},14);let result;
 for(let rep=0;rep<8;rep++){
  const bent=run.repeat({bent:true,missing:true},5);assert.equal(bent.live.kind,'blocked');assert.equal(bent.live.item.reason,'occluded');
  result=run.repeat({missing:true},3);
 }
 assert.equal(result.tracking.rep.count,8);assert.equal(result.live.kind,'blocked');
 const summary=run.presentation.summary();assert.equal(get(summary.items,'heel').state,'unknown');assert.match(get(summary.items,'heel').message,/보이지 않아.*판단하지 못했어요/);
 assert.equal(get(summary.items,'torso').state,'steady');
 // The existing persisted format has no state field; each message must retain its meaning.
 const payload=buildPoseSession({id:'12345678-1234-1234-1234-123456789abc',measured_on:'2026-12-04',exercise:'squat',view:'side',reps:8,duration_seconds:10,observations:summary.items.map(({key,label,message})=>({key,label,message}))});
 assert.match(get(payload.observations,'heel').message,/판단하지 못했어요/);assert.match(get(payload.observations,'torso').message,/기울기 증가 신호는 관찰되지 않았어요/);
});

test('eight heel-rise repetitions preserve 120 ms detector cues for reading and retain them on finish',()=>{
 const run=session();run.repeat({},14);let result;
 for(let rep=0;rep<8;rep++){
  const signal=run.repeat({bent:true,raised:true},5);assert.equal(get(signal.feedback.items,'heel').state,'observe');assert.equal(signal.live.held,false);
  result=run.send({});assert.equal(get(result.feedback.items,'heel').state,'unknown');assert.equal(result.live.kind,'observe');assert.equal(result.live.held,true);assert.match(result.live.label,/직전에/);
  result=run.repeat({},2);
 }
 assert.equal(result.tracking.rep.count,8);
 const summary=run.presentation.summary();assert.equal(get(summary.items,'heel').state,'observe');assert.match(get(summary.items,'heel').message,/뒤꿈치가 들리는/);
 assert.equal(get(summary.items,'torso').state,'steady');
});

test('a cue expires exactly 3.5 seconds after its final detection, not after a render',()=>{
 const presentation=createFeedbackPresentation(),signal={key:'heel',label:'뒤꿈치',state:'observe',message:'뒤꿈치가 들리는 모습이 반복돼요.'},waiting={...signal,state:'unknown',reason:'movement',message:'움직임 대기'};
 const send=(items,time)=>presentation.update({feedback:{ready:true,items},trackingReady:true,time});
 assert.equal(send([signal],0).held,false);assert.equal(send([signal],120).held,false);
 assert.equal(send([waiting],3619).held,true);assert.equal(send([waiting],3620).kind,'waiting');
 assert.equal(presentation.summary().items[0].state,'observe');
});

test('loss and camera reset clear live cues immediately while a new session clears all evidence',()=>{
 const run=session();run.repeat({},14);run.repeat({bent:true,raised:true},5);
 const lost=run.send(null);assert.equal(lost.live.kind,'tracking');assert.equal(lost.live.held,false);assert.equal(run.presentation.summary().items.find(item=>item.key==='heel').state,'observe');
 const recovered=run.repeat({},14);assert.notEqual(recovered.live.kind,'observe');
 run.repeat({bent:true,raised:true},5);run.presentation.resetLive();assert.equal(run.send({}).live.kind,'waiting');assert.equal(get(run.presentation.summary().items,'heel').state,'observe');
 run.presentation.reset();assert.deepEqual(run.presentation.summary().items,[]);
});

test('recovering a heel baseline replaces missing-only summary with scoped evidence and retains the limitation',()=>{
 const run=session();run.repeat({missing:true},14);run.repeat({bent:true,missing:true},5);assert.equal(get(run.presentation.summary().items,'heel').state,'unknown');
 const early=run.repeat({},11);assert.equal(early.live.kind,'blocked');assert.equal(early.live.item.reason,'heel-baseline');
 const standing=run.send({});assert.equal(standing.live.kind,'waiting');assert.equal(get(standing.live.items,'heel').reason,'movement');
 const observed=run.repeat({bent:true},5);assert.equal(observed.live.kind,'steady');
 const heel=get(run.presentation.summary().items,'heel');assert.equal(heel.state,'steady');assert.match(heel.message,/관찰할 수 있었던 구간/);assert.match(heel.message,/일부 구간/);
});

test('normal movement and sampling waits never become a camera failure; readouts are excluded',()=>{
 const run=session();assert.equal(run.repeat({},14).live.kind,'waiting');assert.equal(run.repeat({bent:true},4).live.kind,'waiting');
 const summary=run.presentation.summary();assert.deepEqual(summary.items.map(item=>item.key),['heel','torso']);assert.ok(summary.items.every(item=>item.state==='unknown'));
 assert.ok(summary.items.every(item=>/운동 구간이 충분하지 않아/.test(item.message)));assert.doesNotMatch(summary.summary,/확인 신호가 없는 항목/);
});

test('a hidden heel immediately replaces its retained cue even when overall tracking is still ready',()=>{
 const run=session();run.repeat({},14);run.repeat({bent:true,raised:true},5);
 const hidden=run.send({missing:true});assert.equal(hidden.tracking.ready,true);assert.equal(hidden.live.kind,'blocked');assert.equal(hidden.live.held,false);assert.equal(hidden.live.item.reason,'occluded');
 assert.equal(get(run.presentation.summary().items,'heel').state,'observe');assert.match(get(run.presentation.summary().items,'heel').message,/일부 구간은 발/);
});

test('invalid or reversed time cannot preserve a live cue or contaminate session evidence',()=>{
 const run=session();run.repeat({},14);const observed=run.repeat({bent:true,raised:true},5),before=run.presentation.summary();
 for(const time of [observed.time-1,NaN,-1]){
  const result=run.presentation.update({feedback:observed.feedback,trackingReady:true,time});assert.equal(result.kind,'tracking');assert.equal(result.held,false);assert.deepEqual(run.presentation.summary(),before);
 }
});

test('live torso cues stay concise while results preserve the full observation and unavailable items',()=>{
 const presentation=createFeedbackPresentation(),torso={key:'torso',label:'상체 기울기',state:'observe',message:'기준 자세보다 상체 기울기가 크게 늘어난 모습이 반복돼요. 체형과 동작에 따라 달라지며, 앞으로 기울이는 것 자체가 오류는 아니에요.'},heel={key:'heel',label:'뒤꿈치',state:'unknown',reason:'occluded',message:'발 전체를 보여 주세요.'};
 const live=presentation.update({feedback:{ready:true,items:[heel,torso]},trackingReady:true,time:0});
 assert.equal(live.message,'상체 기울기가 시작 자세보다 커졌어요. 카메라를 고정하고 천천히 한 번 더 확인해 주세요.');
 const held=presentation.update({feedback:{ready:true,items:[heel,{...torso,state:'unknown',reason:'movement'}]},trackingReady:true,time:120});assert.equal(held.message,live.message);assert.equal(held.held,true);
 const summary=presentation.summary();assert.match(get(summary.items,'torso').message,/앞으로 기울이는 것 자체가 오류는 아니에요/);assert.equal(get(summary.items,'heel').state,'unknown');assert.match(summary.summary,/관찰이 부족한 항목과 그 이유/);
});

test('an opposite hip direction clears retained advice while new evidence is still gathering',()=>{
 const presentation=createFeedbackPresentation();
 const lower={key:'bodyLine',label:'골반 위치',state:'observe',direction:'lower',message:'골반이 아래로 내려가 보여요.'};
 const send=(item,time)=>presentation.update({feedback:{ready:true,items:[item]},trackingReady:true,time});
 assert.equal(send(lower,0).kind,'observe');
 const gathering=send({...lower,state:'unknown',direction:'higher',message:'움직임을 확인하고 있어요.'},120);
 assert.equal(gathering.kind,'waiting');assert.equal(gathering.held,false);assert.doesNotMatch(gathering.message,/아래로/);
 const higher=send({...lower,direction:'higher',message:'골반이 위로 올라가 보여요.'},720);
 assert.equal(higher.item.direction,'higher');assert.match(higher.message,/위로/);
});

test('both observed hip directions survive the session summary and existing save format',()=>{
 const presentation=createFeedbackPresentation();
 for(const [time,direction,message] of [[0,'lower','골반이 아래로 내려가 보여요.'],[1200,'higher','골반이 위로 올라가 보여요.']]){
  presentation.update({feedback:{ready:true,items:[{key:'bodyLine',label:'골반 위치',state:'observe',direction,message}]},trackingReady:true,time});
 }
 const summary=presentation.summary();assert.equal(summary.items.length,1);assert.match(summary.items[0].message,/위아래/);assert.doesNotMatch(summary.items[0].message,/반복해서/);
 const payload=buildPoseSession({id:'12345678-1234-1234-1234-123456789abc',measured_on:'2026-12-04',exercise:'pushup',view:'side',reps:3,duration_seconds:20,observations:summary.items.map(({key,label,message})=>({key,label,message}))});
 assert.match(payload.observations[0].message,/위아래/);assert.equal(payload.observations[0].direction,undefined);
 presentation.reset();assert.equal(presentation.summary().items.length,0);
});

test('quiet observations retain the body-part-specific evidence without claiming correct form',()=>{
 const presentation=createFeedbackPresentation(),items=[{key:'heel',label:'뒤꿈치',state:'steady',message:'뚜렷한 들림 신호는 관찰되지 않았어요.'},{key:'torso',label:'상체 기울기',state:'steady',message:'기준 대비 큰 기울기 증가 신호는 관찰되지 않았어요.'}];
 const live=presentation.update({feedback:{ready:true,items},trackingReady:true,time:0});assert.equal(live.message,items[0].message);
 const summary=presentation.summary();assert.match(summary.items[0].message,/들림/);assert.match(summary.items[1].message,/기울기/);assert.notEqual(summary.items[0].message,summary.items[1].message);
 assert.match(summary.summary,/올바른 자세라는 판정은 아니에요/);
});
