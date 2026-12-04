import test from 'node:test';
import assert from 'node:assert/strict';
import {createFormFeedback} from './poseFeedback.js';
function frame({angle=170,heelRise=0,lean=0,side='left',footVisibility=.95,front=false}={}){
 const landmarks=Array.from({length:33},()=>({x:0,y:0,visibility:0}));
 landmarks[11]={x:.5,y:.3,visibility:.95};landmarks[12]={x:front?.8:.51,y:.3,visibility:.95};
 const heel=side==='left'?29:30,toe=side==='left'?31:32;
 landmarks[heel]={x:.4,y:.85-heelRise,visibility:footVisibility};landmarks[toe]={x:.5,y:.85,visibility:footVisibility};
 const radians=lean*Math.PI/180;
 return {pose:{valid:true,angle,side,points:{hip:{x:500,y:500},shoulder:{x:500+200*Math.sin(radians),y:500-200*Math.cos(radians)}}},landmarks};
}
function session(){const engine=createFormFeedback();let time=0;return {engine,send(options={},delta=120){time+=delta;const f=frame(options);return engine.update(f.pose,f.landmarks,1000,1000,time);},repeat(options={},count=12,delta=120){let result;for(let i=0;i<count;i++)result=this.send(options,delta);return result;},lost(){time+=120;return engine.update({valid:false},[],1000,1000,time);}};}
const state=(result,key)=>result.items.find(i=>i.key===key).state;
test('calibrates the torso after 12 consecutive standing frames independently of foot visibility',()=>{
 const s=session();assert.equal(s.repeat({},11).ready,false);assert.equal(s.send().ready,true);
 const missing=session();assert.equal(missing.repeat({footVisibility:.69},11).ready,false);
 const ready=missing.send({footVisibility:.69});assert.equal(ready.ready,true);assert.equal(state(ready,'heel'),'unknown');assert.match(ready.items[0].message,/기준/);
 const bent=session();bent.repeat({},6);bent.send({angle:140});assert.equal(bent.repeat({},11).ready,false);
});

test('missing heel baseline stays unknown while torso observations continue',()=>{
 const s=session();assert.equal(s.repeat({footVisibility:.2}).ready,true);
 const moved=s.repeat({angle:100,heelRise:.04,lean:70},12);
 assert.equal(moved.ready,true);assert.equal(state(moved,'heel'),'unknown');assert.equal(state(moved,'torso'),'observe');
 assert.match(moved.items[0].message,/선 자세/);
});

test('a late heel baseline requires 12 consecutive visible-foot standing frames',()=>{
 const s=session();s.repeat({footVisibility:.2});
 s.repeat({},6);s.send({footVisibility:.2});s.repeat({},11);
 assert.equal(state(s.repeat({angle:100,heelRise:.04},5),'heel'),'unknown');
 s.repeat({},12);
 assert.equal(state(s.repeat({angle:100,heelRise:.04},4),'heel'),'unknown');
 assert.equal(state(s.send({angle:100,heelRise:.04}),'heel'),'observe');
});
test('heel observation requires five consecutive frames and clears immediately when the foot is lost',()=>{
 const s=session();s.repeat();assert.equal(state(s.repeat({angle:100,heelRise:.04},4),'heel'),'unknown');
 const raised=s.send({angle:100,heelRise:.04});assert.equal(state(raised,'heel'),'observe');assert.match(raised.items[0].message,/발바닥 접촉/);
 assert.equal(state(s.send({angle:100,footVisibility:.2}),'heel'),'unknown');
 assert.equal(state(s.repeat({angle:100},4),'heel'),'unknown');assert.equal(state(s.send({angle:100}),'heel'),'steady');
});
test('heel variation below threshold and isolated high frames never produce an observation',()=>{
 const s=session();s.repeat();for(let i=0;i<5;i++){s.send({angle:100,heelRise:.04});assert.equal(state(s.send({angle:100,heelRise:.01}),'heel'),'unknown');}
 assert.equal(state(s.repeat({angle:100,heelRise:.01},5),'heel'),'steady');
});
test('torso observation uses both absolute lean and baseline delta, with neutral qualified wording',()=>{
 const s=session();s.repeat({lean:10});assert.equal(state(s.repeat({angle:100,lean:70},4),'torso'),'unknown');
 const result=s.send({angle:100,lean:70});assert.equal(state(result,'torso'),'observe');assert.match(result.items[1].message,/체형/);assert.match(result.items[1].message,/자체가 오류는 아니에요/);
 const largeBaseline=session();largeBaseline.repeat({lean:30});assert.equal(state(largeBaseline.repeat({angle:100,lean:70},5),'torso'),'steady');
});
test('side changes, pose loss and long frame gaps discard calibration and old feedback',()=>{
 const s=session();s.repeat();s.repeat({angle:100,heelRise:.04},5);
 assert.equal(s.send({angle:100,side:'right'}).ready,false);assert.equal(state(s.send({angle:100,side:'right'}),'heel'),'unknown');
 s.repeat({side:'right'});assert.equal(s.lost().ready,false);assert.equal(s.send({side:'right',angle:100}).ready,false);
 s.repeat();assert.equal(s.send({},701).ready,false);assert.equal(s.send({angle:100}).ready,false);
 assert.equal(s.engine.reset().ready,false);
});

test('tracking resets clear both torso and heel baselines',()=>{
 for(const interrupt of [s=>s.lost(),s=>s.send({side:'right'}),s=>s.send({},701)]){
  const s=session();s.repeat();assert.equal(state(s.repeat({angle:100,heelRise:.04},5),'heel'),'observe');
  assert.equal(interrupt(s).ready,false);
  assert.equal(s.repeat({footVisibility:.2},14).ready,true);
  const result=s.repeat({angle:100,heelRise:.04},5);
  assert.equal(result.ready,true);assert.equal(state(result,'heel'),'unknown');
 }
});
test('front-facing gate needs both shoulders but permits an occluded far shoulder',()=>{
 const s=session();assert.equal(s.repeat({front:true}).ready,false);
 const engine=createFormFeedback();let result;for(let n=1;n<=12;n++){const f=frame();f.landmarks[12].visibility=.2;result=engine.update(f.pose,f.landmarks,1000,1000,n*33);}assert.equal(result.ready,true);
});
test('depth is an angle observation without a normal or safe classification',()=>{
 const s=session();const result=s.send({angle:98});const depth=result.items.find(i=>i.key==='depth');assert.equal(depth.state,'observe');assert.match(depth.message,/98°/);assert.match(depth.message,/판단할 수 없어요/);
});

test('unknown reasons distinguish normal waiting from unavailable feet without changing readiness',()=>{
 const s=session();assert.equal(s.send().items.find(i=>i.key==='torso').reason,'calibrating');
 const prepared=s.repeat({},11);assert.equal(prepared.ready,true);assert.equal(prepared.items.find(i=>i.key==='heel').reason,'movement');
 assert.equal(s.send({angle:100}).items.find(i=>i.key==='heel').reason,'sampling');
 const hidden=s.send({footVisibility:.2});assert.equal(hidden.ready,true);assert.equal(hidden.items.find(i=>i.key==='heel').reason,'occluded');
 assert.equal(s.lost().items.find(i=>i.key==='heel').reason,'tracking');
 const missing=session();missing.repeat({footVisibility:.2});assert.equal(missing.send().items.find(i=>i.key==='heel').reason,'heel-baseline');
});

test('heel and torso cues require 480 ms even when five frames arrive sooner',()=>{
 const s=session();s.repeat();const changed={angle:100,heelRise:.04,lean:70};
 for(let n=0;n<15;n++){const r=s.send(changed,33);assert.equal(state(r,'heel'),'unknown');assert.equal(state(r,'torso'),'unknown');}
 const before=s.send(changed,17);assert.equal(state(before,'heel'),'unknown');assert.equal(state(before,'torso'),'unknown');
 const boundary=s.send(changed,1);assert.equal(state(boundary,'heel'),'observe');assert.equal(state(boundary,'torso'),'observe');
 assert.doesNotMatch(boundary.items.map(item=>item.message).join(' '),/반복돼요/);
 assert.match(boundary.items.find(item=>item.key==='torso').message,/같은 촬영 위치에서 한 번 더/);
});

test('a short high-rate cue followed by neutral movement cannot carry over into another cue',()=>{
 for(const delta of [33,120]){
  const s=session();s.repeat();const high={angle:100,heelRise:.04,lean:70};
  const frames=delta===33?14:4;
  assert.equal(state(s.repeat(high,frames,delta),'heel'),'unknown');
  s.send({angle:100},delta);
  assert.equal(state(s.repeat(high,frames,delta),'heel'),'unknown');
 }
});

test('side squat calibration accepts small motion, rejects a moving torso, and recovers after a stable window',()=>{
 const small=session();let r;
 for(let i=0;i<12;i++)r=small.send({lean:i%2?5:0,heelRise:i%2?.005:0});
 assert.equal(r.ready,true);
 const shifted=session();shifted.repeat({lean:0},6);assert.equal(shifted.repeat({lean:70},6).ready,false);
 assert.equal(shifted.repeat({lean:0},11).ready,false);assert.equal(shifted.send({lean:0}).ready,true);
 assert.equal(state(shifted.repeat({angle:100,lean:70},5),'torso'),'observe');
 const moving=session();for(let i=0;i<48;i++)assert.equal(moving.send({lean:i%2?70:0}).ready,false);
});

test('unstable feet leave only heel calibration pending and can establish a later stable baseline',()=>{
 const s=session();let r;
 for(let i=0;i<24;i++)r=s.send({heelRise:i%2?.04:0});
 assert.equal(r.ready,true);assert.equal(state(r,'heel'),'unknown');assert.equal(r.items.find(item=>item.key==='heel').reason,'heel-baseline');
 assert.equal(state(s.repeat({angle:100,heelRise:.04,lean:70},5),'torso'),'observe');
 s.repeat({},12);assert.equal(state(s.repeat({angle:100,heelRise:.04},5),'heel'),'observe');
});
