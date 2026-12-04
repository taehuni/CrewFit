import test from 'node:test';
import assert from 'node:assert/strict';
import {createSustainedSignal,appendStableBaseline,SIDE_BASELINE_SPREAD} from './poseEvidence.js';

test('sustained evidence requires both five samples and the inclusive 480 ms boundary',()=>{
 const fast=createSustainedSignal();for(const t of [0,30,60,90,120,479])assert.equal(fast.update('high',t),false);assert.equal(fast.update('high',480),true);
 const sparse=createSustainedSignal();for(const t of [0,160,320,480])assert.equal(sparse.update('high',t),false);assert.equal(sparse.update('high',640),true);
 const regular=createSustainedSignal();for(const t of [0,120,240,360])assert.equal(regular.update('high',t),false);assert.equal(regular.update('high',480),true);
});

test('changes, missing evidence, time gaps and explicit reset discard temporal evidence',()=>{
 for(const interrupt of [gate=>gate.update('low',500),gate=>gate.update(null,500),gate=>gate.update('high',1181),gate=>gate.update('high',NaN),gate=>gate.update('high',480),gate=>gate.reset()]){
  const gate=createSustainedSignal();for(const t of [0,120,240,360,480])gate.update('high',t);interrupt(gate);
  for(const t of [2000,2120,2240,2360])assert.equal(gate.update('high',t),false);assert.equal(gate.update('high',2480),true);
 }
});

test('baseline spread checks the whole window so a gradual large drift cannot hide in adjacent samples',()=>{
 let samples=[];for(const torso of [0,5,10,15])samples=appendStableBaseline(samples,{torso,heel:0},SIDE_BASELINE_SPREAD);assert.equal(samples.length,4);
 samples=appendStableBaseline(samples,{torso:20,heel:0},SIDE_BASELINE_SPREAD);assert.deepEqual(samples,[{torso:20,heel:0}]);
 samples=appendStableBaseline(samples,{torso:20,heel:.11},SIDE_BASELINE_SPREAD);assert.deepEqual(samples,[{torso:20,heel:.11}]);
});
