import test from 'node:test';
import assert from 'node:assert/strict';
import {requestPoseObservation,validatePoseObservation} from './poseObservation.js';
import {createVisionRecovery} from './poseVision.js';
import {GYM_EXERCISE_CRITERIA} from './gymCriteria.js';
import {visionCriteria} from './poseVision.js';
import {buildPoseSession} from './poseSessions.js';

const validResponse=(exercise='leg_press',status='improve')=>({exercise,matched:true,observations:visionCriteria(exercise).observable.slice(0,2).map((label,index)=>({key:`criterion_${index}`,label,status,message:`${label}: 이번 촬영에서 확인한 움직임이에요.`,source_id:exercise}))});

test('an empty or malformed successful HTTP reply stops observation instead of staying in analysis',()=>{
 for(const response of [null,undefined,{}, {exercise:'leg_press',observations:[]},{exercise:'squat',matched:true,observations:[]}]){
  assert.throws(()=>validatePoseObservation(response,'leg_press'),error=>{
   assert.equal(error.code,'analysis_invalid_response');
   assert.equal(createVisionRecovery().failed(error).retry,false);return true;
  });
 }
 const unmatched={exercise:'leg_press',matched:false,observations:[]};assert.equal(validatePoseObservation(unmatched,'leg_press'),unmatched);
});

test('broken findings become a non-retryable analysis failure before display or result saving',()=>{
 for(const change of [
  value=>{value.observations=[];},value=>{value.observations.pop();},
  value=>{value.observations[0]=null;},value=>{value.observations[0]={};},
  value=>{value.observations[1]=value.observations[0];},
  value=>{value.observations[0].key='criterion_99';},
  value=>{value.observations[0].source_id='barbell_curl';},
  value=>{value.observations[0].label='다른 운동의 항목';},
  value=>{value.observations[0].status='safe';},
  value=>{value.observations[0].message=' ';},
  value=>{value.observations[0].message='a'.repeat(501);},
  value=>{value.reason={message:'잘못된 응답'};},
  value=>{value.matched=false;},
 ]){
  const response=validResponse();change(response);
  assert.throws(()=>validatePoseObservation(response,'leg_press'),error=>error.code==='analysis_invalid_response'&&!createVisionRecovery().failed(error).retry);
 }
});

test('every referenced exercise accepts complete explicit findings and keeps its result saveable',()=>{
 const exercises=GYM_EXERCISE_CRITERIA.filter(item=>visionCriteria(item.id));
 assert.equal(exercises.length,49);
 for(const criterion of exercises)for(const status of ['confirmed','improve','uncertain']){
  const response=validResponse(criterion.id,status);
  assert.equal(validatePoseObservation(response,criterion.id),response);
  const result=buildPoseSession({id:'00000000-0000-4000-8000-000000000001',measured_on:'2026-12-06',exercise:criterion.id,view:'auto',reps:null,duration_seconds:60,observations:response.observations.map(({key,label,message,source_id})=>({key,label,message,source_id}))});
  assert.equal(result.observations.length,2,criterion.id);
  assert.equal(result.reps,null,criterion.id);
 }
});
test('capture finishing after an auth refresh uses latest token and clears frames',async()=>{
 let token='before',finish;const frames=['mock-frame'];const pending=requestPoseObservation({capture:()=>new Promise(resolve=>{finish=()=>resolve(frames);}),request:async options=>{assert.equal(options.token,'after');assert.equal(options.body.exercise,'leg_press');return {matched:true};},getToken:()=>token,exercise:'leg_press',signal:new AbortController().signal,isCurrent:()=>true});
 token='after';finish();assert.equal((await pending).matched,true);assert.equal(frames.length,0);
});
test('cancel or account/camera change during capture never sends frames',async()=>{
 for(const cancel of [false,true]){const controller=new AbortController(),frames=['mock'];let finish,current=true,calls=0;const pending=requestPoseObservation({capture:()=>new Promise(resolve=>{finish=()=>resolve(frames);}),request:async()=>calls++,getToken:()=>'',exercise:'leg_press',signal:controller.signal,isCurrent:()=>current});if(cancel)controller.abort();else current=false;finish();assert.equal(await pending,null);assert.equal(calls,0);assert.equal(frames.length,0);}
});
