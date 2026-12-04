import test from 'node:test';
import assert from 'node:assert/strict';
import {visionLiveFeedback} from './poseVisionFeedback.js';

const previous=[{status:'confirmed',message:'이전에 받은 관찰'},{status:'improve',message:'이전에 받은 확인 요청'}];

test('paused and retrying sessions display the current problem instead of stale observations',()=>{
 for(const input of [
  {phase:'paused',paused:true,message:'선택한 운동을 화면에서 확인하지 못했어요.'},
  {phase:'waiting',paused:true,message:'관찰 다시 시도를 눌러 주세요.'},
  {phase:'retrying',message:'분석 연결이 끊겼어요. 35초 뒤 다시 확인해요.'},
 ]){
  const feedback=visionLiveFeedback({...input,items:previous,observedAt:8});
  assert.equal(feedback.message,input.message);
  assert.doesNotMatch(feedback.label,/최근 관찰/);
 }
});

test('capture and analysis phases remain visible even after an observation or retry',()=>{
 for(const phase of ['capturing','analyzing']){
  const feedback=visionLiveFeedback({phase,items:previous,message:'이전 연결 실패 안내',observedAt:8});
  assert.notEqual(feedback.message,'이전 연결 실패 안내');
  assert.ok(previous.every(item=>item.message!==feedback.message));
  assert.equal(feedback.label,phase==='capturing'?'동작 촬영 중':'자세 관찰 확인 중');
 }
});

test('waiting between requests identifies the previous observation and its time',()=>{
 assert.deepEqual(visionLiveFeedback({phase:'waiting',items:previous,observedAt:65}),{
  label:'최근 관찰 · 1분 5초',message:'이전에 받은 확인 요청',
 });
 assert.equal(visionLiveFeedback({phase:'waiting',items:previous,observedAt:0}).label,'최근 관찰 · 0분 0초');
 assert.equal(visionLiveFeedback({phase:'waiting',items:previous}).label,'최근 관찰');
});

test('no observation stays in a waiting state without inventing feedback',()=>{
 const feedback=visionLiveFeedback({phase:'idle',message:'천천히 동작을 보여 주세요.'});
 assert.deepEqual(feedback,{label:'첫 관찰 대기',message:'천천히 동작을 보여 주세요.'});
 for(const phase of ['paused','retrying'])assert.ok(visionLiveFeedback({phase}).message);
});
