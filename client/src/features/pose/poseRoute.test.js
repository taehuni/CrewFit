import test from 'node:test';
import assert from 'node:assert/strict';
import {poseRoute,poseNoPhotoChoice,poseTimerRequested} from './poseRoute.js';
import {exerciseRecordDraft,exerciseRecordState,cleanExerciseName,exerciseReturnSelection} from '../activities/exerciseRecordDraft.js';

test('no-photo alternative keeps the chosen exercise instead of a fixed squat',()=>{
 assert.deepEqual(poseNoPhotoChoice('squat'),{kind:'local',href:'/pose?view=local&exercise=squat'});
 assert.deepEqual(poseNoPhotoChoice('pushup'),{kind:'local',href:'/pose?view=local&exercise=pushup'});
 assert.deepEqual(poseNoPhotoChoice('lunge'),{kind:'local',href:'/pose?view=local&exercise=lunge'});
 assert.deepEqual(poseNoPhotoChoice('bodyweight_squat'),{kind:'local',href:'/pose?view=local&exercise=squat'});
 assert.deepEqual(poseNoPhotoChoice('floor_pushup'),{kind:'local',href:'/pose?view=local&exercise=pushup'});
 for(const id of ['lat_pulldown','forward_lunge','other','',undefined])assert.deepEqual(poseNoPhotoChoice(id),{kind:'timer'});
});
test('time-only mode is an explicit URL choice, separate from criterion existence',()=>{
 assert.equal(poseTimerRequested('?view=manual&exercise=lat_pulldown&record=time'),true);
 for(const search of ['','?exercise=lat_pulldown','?record=times','?record='])assert.equal(poseTimerRequested(search),false);
 assert.equal(poseRoute('?view=manual&exercise=lat_pulldown&record=time'),'selection');
});
test('measurement draft carries only owner-checked date, name and actual time',()=>{
 const session='0b0c5e7e-1d2f-4a3b-9c4d-5e6f7a8b9c0d';
 const state=exerciseRecordState({owner:'u1',name:' 랫 풀다운 ',date:'2026-12-01',durationSeconds:125,sessionId:session,returnTo:'/pose?view=history#pose-history-title'});
 const draft=exerciseRecordDraft(state,'u1','2026-12-01');
 assert.deepEqual(draft.values.sets,[{name:'랫 풀다운',reps:'',weight:''}]);
 assert.equal(draft.values.minutes,'2');assert.equal(draft.values.seconds,'5');assert.equal(draft.values.date,'2026-12-01');
 assert.equal(draft.values.sport,'gym');assert.equal(draft.values.distance,'');
 assert.equal(draft.requestId,session);assert.equal(draft.returnTo,'/pose?view=history#pose-history-title');
 assert.equal(exerciseRecordDraft(state,'u2','2026-12-01'),null,'another account never receives the draft');
 assert.equal(exerciseRecordDraft(null,'u1','2026-12-01'),null);
 const camera=exerciseRecordDraft(exerciseRecordState({owner:'u1',name:'벤치프레스'}),'u1','2026-12-01');
 assert.equal(camera.values.minutes,'');assert.equal(camera.requestId,null);assert.equal(camera.returnTo,'/pose');
 const unsafe=exerciseRecordDraft(exerciseRecordState({owner:'u1',name:'x',date:'2026-12-09',durationSeconds:-3,sessionId:'bad',returnTo:'https://evil.example'}),'u1','2026-12-01');
 assert.equal(unsafe.values.date,'2026-12-01');assert.equal(unsafe.values.minutes,'');assert.equal(unsafe.requestId,null);assert.equal(unsafe.returnTo,'/pose');
 for(const name of ['', '  ', 'a\u0000b', 'x'.repeat(101), 42])assert.equal(cleanExerciseName(name),'');
});

test('default and legacy manual entry choose an exercise without automatic classification',()=>{
 for(const search of ['', '?view=manual', '?view=manual&exercise=bench_press', '?view=unknown'])assert.equal(poseRoute(search),'selection');
 assert.equal(poseRoute('?view=auto'),'auto');
});

test('manual record cancellation preserves the same local, photo or time-only exercise for its owner',()=>{
 for(const [exercise,name,timerOnly] of [['lat_pulldown','랫 풀다운',false],['lat_pulldown','랫 풀다운',true],['other','나의 운동',true]]){
  const state=exerciseRecordState({owner:'u1',name,selection:{exercise,timerOnly}});
  assert.deepEqual(exerciseReturnSelection(state,'u1'),{exercise,name,timerOnly});
  assert.equal(exerciseReturnSelection(state,'u2'),null);
 }
 const state=exerciseRecordState({owner:'u1',name:'런지',returnTo:'/pose?view=local&exercise=lunge'});
 assert.equal(exerciseRecordDraft(state,'u1','2026-12-01').returnTo,'/pose?view=local&exercise=lunge');
 for(const returnTo of ['//evil.example','/pose?next=https://evil.example','/pose?view=local&exercise=lunge&next=evil','/pose?view=local&exercise=other']){
  assert.equal(exerciseRecordDraft(exerciseRecordState({owner:'u1',name:'운동',returnTo}),'u1','2026-12-01').returnTo,'/pose');
 }
 assert.equal(exerciseReturnSelection(exerciseRecordState({owner:'u1',name:'운동',selection:{exercise:'../../x'}}),'u1'),null);
});
test('only supported explicit local choices open the real-time evaluator',()=>{
 for(const exercise of ['squat','lunge','pushup'])assert.equal(poseRoute(`?view=local&exercise=${exercise}`),'local');
 for(const exercise of ['', 'bench_press','other'])assert.equal(poseRoute(`?view=local&exercise=${exercise}`),'selection');
});
test('saved-result deep links and criteria remain reachable after changing the default',()=>{
 assert.equal(poseRoute('', '#pose-history-title'),'history');
 assert.equal(poseRoute('?view=history'),'history');
 assert.equal(poseRoute('?view=manual','#pose-history-title'),'history');
 assert.equal(poseRoute('?view=criteria'),'criteria');
});
test('a hash-only change cannot remount an active local or automatic measurement',()=>{
 assert.equal(poseRoute('?view=local&exercise=squat','#pose-history-title'),'local');
 assert.equal(poseRoute('?view=auto','#pose-history-title'),'auto');
});
