import test from 'node:test';
import assert from 'node:assert/strict';
import {Capacitor} from '@capacitor/core';
import {requestPoseCamera,attachPoseCamera,watchPoseCameraVisibility,poseCameraError} from './poseCamera.js';

test('camera requests no microphone and relaxes only unsupported image constraints',async()=>{
 const calls=[],stream={};
 const mediaDevices={getUserMedia:async options=>{calls.push(options);if(calls.length===1)throw {name:'OverconstrainedError'};return stream;}};
 assert.equal(await requestPoseCamera({mediaDevices,secure:true,facing:'environment'}),stream);
 assert.equal(calls.length,2);assert(calls.every(call=>call.audio===false));
 assert.deepEqual(calls[1].video,{facingMode:{ideal:'environment'}});
});
test('denied permission never produces a second camera prompt',async()=>{
 let calls=0;
 await assert.rejects(requestPoseCamera({secure:true,mediaDevices:{getUserMedia:async()=>{calls++;throw {name:'NotAllowedError'};}}}),{name:'NotAllowedError'});
 assert.equal(calls,1);
});
test('insecure or unsupported camera fails before requesting permission',async()=>{
 let calls=0;
 await assert.rejects(requestPoseCamera({secure:false,mediaDevices:{getUserMedia:()=>calls++}}),{code:'camera_unavailable'});
 assert.equal(calls,0);
});
test('permission sheet hiding does not cancel preparation; established camera stops when hidden',()=>{
 const page=new EventTarget();page.hidden=true;
 let session={previewReady:false},stops=0;
 const remove=watchPoseCameraVisibility({document:page,getSession:()=>session,onHidden:()=>stops++});
 page.dispatchEvent(new Event('visibilitychange'));assert.equal(stops,0);
 session.previewReady=true;page.dispatchEvent(new Event('visibilitychange'));assert.equal(stops,1);
 page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));assert.equal(stops,1);
 remove();page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));assert.equal(stops,1);
});
test('late permission result releases stream without replacing a newer preview',async()=>{
 let stopped=0;const previous={};const video={srcObject:previous};
 const stream={getTracks:()=>[{stop:()=>stopped++}]};
 assert.equal(await attachPoseCamera(stream,video,{isCurrent:()=>false,isHidden:()=>false}),false);
 assert.equal(stopped,1);assert.equal(video.srcObject,previous);
});
test('preview stays inline and muted; a hidden page cannot start it',async()=>{
 const stream={};let played=0;const video={play:async()=>played++};
 await assert.rejects(attachPoseCamera(stream,video,{isCurrent:()=>true,isHidden:()=>true}),{code:'camera_hidden'});
 assert.equal(played,0);
 assert.equal(await attachPoseCamera(stream,video,{isCurrent:()=>true,isHidden:()=>false}),true);
 assert.equal(played,1);assert.equal(video.srcObject,stream);assert(video.muted&&video.playsInline&&video.autoplay);
});
test('a preview canceled during playback cannot become ready',async()=>{
 let current=true,stopped=0;const stream={getTracks:()=>[{stop:()=>stopped++}]};
 const video={play:async()=>{current=false;}};
 assert.equal(await attachPoseCamera(stream,video,{isCurrent:()=>current,isHidden:()=>false}),false);
 assert.equal(stopped,1);
});
test('camera errors distinguish permission, missing camera, occupied camera and hidden page',()=>{
 assert.match(poseCameraError({name:'NotAllowedError'}),/권한/);
 assert.match(poseCameraError({name:'NotFoundError'}),/찾지/);
 assert.match(poseCameraError({name:'NotReadableError'}),/다른 앱/);
 assert.match(poseCameraError({code:'camera_hidden'}),/화면/);
});

test('native camera denials direct the user to CrewFit camera permission in phone settings',t=>{
 t.mock.method(Capacitor,'isNativePlatform',()=>true);
 for(const name of ['NotAllowedError','SecurityError']){
  const message=poseCameraError({name});
  assert.match(message,/휴대폰 설정/);
  assert.match(message,/CrewFit의 카메라 권한/);
  assert.doesNotMatch(message,/브라우저|사이트|영구/);
 }
});

test('browser camera denials retain site permission guidance',t=>{
 t.mock.method(Capacitor,'isNativePlatform',()=>false);
 for(const name of ['NotAllowedError','SecurityError']){
  const message=poseCameraError({name});
  assert.match(message,/브라우저의 이 사이트 카메라 권한/);
  assert.doesNotMatch(message,/휴대폰 설정|영구/);
 }
});

test('native camera recovery never sends an installed app user to another browser',t=>{
 const native=t.mock.method(Capacitor,'isNativePlatform',()=>true);
 for(const error of [{code:'camera_unavailable'},{code:'camera_preview'}]){
  const message=poseCameraError(error);
  assert.match(message,/CrewFit 앱을 다시 열/);
  assert.doesNotMatch(message,/브라우저|Safari|Chrome|https/);
 }
 native.mock.mockImplementation(()=>false);
 assert.match(poseCameraError({code:'camera_unavailable'}),/https/);
 assert.match(poseCameraError({code:'camera_preview'}),/브라우저를 다시 열/);
});

import {switchPoseCamera} from './poseCamera.js';

function deferredCameraResult(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}

async function withVisibleCameraPage(run){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false}});
 try{return await run();}
 finally{if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;}
}

test('camera switch releases every old track before opening and attaching the replacement',()=>withVisibleCameraPage(async()=>{
 const events=[];
 const oldTracks=[0,1].map(index=>({onended:()=>assert.fail('old camera must not end the measurement'),stop(){assert.equal(this.onended,null);events.push(`old-${index}`);}}));
 const previous={getTracks:()=>oldTracks};
 let replacementStops=0;
 const nextTrack={stop:()=>replacementStops++,getSettings:()=>({facingMode:'user'})};
 const next={getTracks:()=>[nextTrack],getVideoTracks:()=>[nextTrack]};
 const video={srcObject:previous,play:async()=>{assert.equal(video.srcObject,next);events.push('play');}};
 const result=await switchPoseCamera({stream:previous,video,facing:'environment',isCurrent:()=>true,request:async options=>{
  assert.deepEqual(events,['old-0','old-1']);
  assert.equal(video.srcObject,null);
  assert.equal(options.facing,'environment');
  events.push('request');return next;
 }});
 assert.deepEqual(events,['old-0','old-1','request','play']);
 assert.equal(result.stream,next);
 assert.equal(result.facing,'user','the returned facing follows the device, not its preferred constraint');
 assert.equal(replacementStops,0);
 assert.equal(video.srcObject,next);
 assert(video.muted&&video.playsInline&&video.autoplay);
}));

test('a switch canceled while requesting releases a late camera without replacing a newer preview',()=>withVisibleCameraPage(async()=>{
 const pending=deferredCameraResult(),newerPreview={};
 let current=true,oldStops=0,lateStops=0,plays=0,requests=0;
 const previous={getTracks:()=>[{stop:()=>oldStops++}]};
 const late={getTracks:()=>[{stop:()=>lateStops++}]};
 const video={srcObject:previous,play:async()=>plays++};
 const switching=switchPoseCamera({stream:previous,video,facing:'environment',isCurrent:()=>current,request:()=>{requests++;return pending.promise;}});
 assert.equal(oldStops,1);
 current=false;video.srcObject=newerPreview;
 pending.resolve(late);
 assert.equal(await switching,null);
 assert.equal(lateStops,1);
 assert.equal(video.srcObject,newerPreview);
 assert.equal(plays,0);assert.equal(requests,1);
}));

test('a switch canceled during preview playback cannot become ready or overwrite a newer preview',()=>withVisibleCameraPage(async()=>{
 const playback=deferredCameraResult(),playing=deferredCameraResult(),newerPreview={};
 let current=true,stops=0;
 const track={stop:()=>stops++,getSettings:()=>({facingMode:'environment'})};
 const next={getTracks:()=>[track],getVideoTracks:()=>[track]};
 const video={play:()=>{playing.resolve();return playback.promise;}};
 const switching=switchPoseCamera({video,facing:'environment',isCurrent:()=>current,request:async()=>next});
 await playing.promise;
 assert.equal(video.srcObject,next);
 current=false;video.srcObject=newerPreview;playback.resolve();
 assert.equal(await switching,null);
 assert.equal(stops,1);
 assert.equal(video.srcObject,newerPreview);
}));

test('a timed-out switch releases a later permission result even while the session is still current',()=>withVisibleCameraPage(async()=>{
 const pending=deferredCameraResult(),newerPreview={};
 let lateStops=0,plays=0,requests=0;
 const video={play:async()=>plays++};
 const switching=switchPoseCamera({video,facing:'environment',isCurrent:()=>true,timeoutMs:1,request:()=>{requests++;return pending.promise;}});
 await assert.rejects(switching,{code:'camera_switch_timeout'});
 video.srcObject=newerPreview;
 pending.resolve({getTracks:()=>[{stop:()=>lateStops++}]});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(lateStops,1);
 assert.equal(video.srcObject,newerPreview);
 assert.equal(plays,0);assert.equal(requests,1);
}));

test('camera switching propagates permission or device failures without requesting again',()=>withVisibleCameraPage(async()=>{
 for(const name of ['NotAllowedError','SecurityError','NotReadableError']){
  let requests=0,oldStops=0,plays=0;
  const failure=Object.assign(new Error('isolated camera failure'),{name});
  const video={play:async()=>plays++};
  const previous={getTracks:()=>[{stop:()=>oldStops++}]};
  const mediaDevices={getUserMedia:async()=>{requests++;throw failure;}};
  const switching=switchPoseCamera({stream:previous,video,facing:'environment',isCurrent:()=>true,request:options=>requestPoseCamera({...options,secure:true,mediaDevices})});
  await assert.rejects(switching,error=>error===failure);
  assert.equal(requests,1,name);assert.equal(oldStops,1,name);assert.equal(plays,0,name);
  assert.equal(video.srcObject,null,name);
 }
}));

test('camera switching retains the capture dimensions used to start each measurement',()=>withVisibleCameraPage(async()=>{
 for(const dimensions of [{width:640,height:640},{width:640,height:480},{width:720,height:1280}]){
  const calls=[];
  const track={stop(){},getSettings:()=>({facingMode:'environment'})};
  const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};
  const mediaDevices={getUserMedia:async constraints=>{calls.push(constraints);return stream;}};
  const request=options=>requestPoseCamera({...options,secure:true,mediaDevices});
  const previous=await request({facing:'user',...dimensions});
  const video={srcObject:previous,play:async()=>{}};
  const result=await switchPoseCamera({stream:previous,video,facing:'environment',...dimensions,isCurrent:()=>true,request});
  assert.equal(result.stream,stream);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],{audio:false,video:{...calls[0].video,facingMode:{ideal:'environment'}}});
  assert.deepEqual(calls[1].video.width,{ideal:dimensions.width});
  assert.deepEqual(calls[1].video.height,{ideal:dimensions.height});
 }
}));
