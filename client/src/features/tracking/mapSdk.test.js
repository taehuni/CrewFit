import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapSdkLoader,disposeMapResources} from './mapSdk.js';

function harness(previousHook) {
  const window={navermap_authFailure:previousHook},scripts=[],timers=new Map();
  let timerId=0;
  const document={createElement:()=>({removed:false,remove(){this.removed=true;}}),head:{appendChild(script){scripts.push(script);}}};
  const loader=createMapSdkLoader({window,document,queueMicrotask,setTimeout(fn){timers.set(++timerId,fn);return timerId;},clearTimeout(id){timers.delete(id);}});
  const ready=()=>{window.naver={maps:{Map(){}}};window.crewfitNaverMapReady();};
  return {window,scripts,timers,loader,ready};
}
const options={key:'isolated-test-client',gl:true};

test('authentication failure after SDK ready invalidates the shared cache and notifies mounted maps',async()=>{
  const h=harness(),failures=[];
  const unsubscribe=h.loader.subscribe(error=>failures.push(error.message));
  const first=h.loader.load(options);
  assert.equal(h.loader.load(options),first);
  h.ready();await first;
  assert.equal(h.timers.size,0);
  assert.equal(h.loader.isCurrent(first),true);
  assert.equal(typeof h.window.navermap_authFailure,'function');
  h.window.navermap_authFailure();
  assert.deepEqual(failures,['map-auth-failed']);
  assert.equal(h.loader.isCurrent(first),false);
  assert.equal(h.scripts[0].removed,true);
  const retry=h.loader.load(options);
  assert.notEqual(retry,first);
  assert.equal(h.scripts.length,2);
  h.ready();await retry;
  assert.equal(h.loader.isCurrent(retry),true);
  unsubscribe();
});

test('unsubscribing one map preserves other listeners and the final unsubscribe restores the previous hook',async()=>{
  const previousHook=()=>{},h=harness(previousHook),calls=[];
  const stopFirst=h.loader.subscribe(()=>calls.push('first'));
  const stopSecond=h.loader.subscribe(()=>calls.push('second'));
  const pending=h.loader.load(options);h.ready();await pending;
  const installedHook=h.window.navermap_authFailure;
  stopFirst();
  assert.equal(h.window.navermap_authFailure,installedHook);
  h.window.navermap_authFailure();
  assert.deepEqual(calls,['second']);
  stopSecond();
  assert.equal(h.window.navermap_authFailure,previousHook);
  installedHook();
  assert.deepEqual(calls,['second']);
});

test('a load in progress remains handled after its last map unmounts without notifying that map',async()=>{
  const previousHook=()=>{},h=harness(previousHook),calls=[];
  const stop=h.loader.subscribe(()=>calls.push('unmounted'));
  const pending=h.loader.load(options);
  stop();
  assert.notEqual(h.window.navermap_authFailure,previousHook);
  h.window.navermap_authFailure();
  await assert.rejects(pending,/map-auth-failed/);
  assert.deepEqual(calls,[]);
  assert.equal(h.window.navermap_authFailure,previousHook);
  assert.equal(h.timers.size,0);
});

test('failure before the ready microtask prevents a stale resolve and a retry ignores old script errors',async()=>{
  const h=harness(),stop=h.loader.subscribe(()=>{});
  const first=h.loader.load(options),oldError=h.scripts[0].onerror;
  h.ready();
  h.window.navermap_authFailure();
  await assert.rejects(first,/map-auth-failed/);
  const retry=h.loader.load(options);
  oldError();
  assert.equal(h.loader.isCurrent(retry),true);
  h.ready();await retry;
  assert.equal(h.loader.isCurrent(retry),true);
  stop();
});

test('loading and timeout failures clear callbacks and remain retryable',async()=>{
  const h=harness(),stop=h.loader.subscribe(()=>{});
  const first=h.loader.load(options);
  h.scripts[0].onerror();
  await assert.rejects(first,/map-load-failed/);
  assert.equal(h.window.crewfitNaverMapReady,undefined);
  const second=h.loader.load(options);
  [...h.timers.values()][0]();
  await assert.rejects(second,/map-load-failed/);
  assert.equal(h.window.crewfitNaverMapReady,undefined);
  const third=h.loader.load(options);h.ready();await third;
  assert.equal(h.scripts.length,3);
  stop();
});

test('partially destroyed SDK resources are all released once even when cleanup throws or re-enters',()=>{
  const calls=[],resources={observer:null,map:null,overlays:[]};
  const assertReleased=()=>assert.deepEqual(resources,{observer:null,map:null,overlays:[]});
  resources.observer={disconnect(){assertReleased();calls.push('observer');throw Error('observer already detached');}};
  resources.overlays=[
    {setMap(value){assert.equal(value,null);assertReleased();calls.push('first overlay');throw Error('overlay already destroyed');}},
    {setMap(value){assert.equal(value,null);calls.push('second overlay');}},
  ];
  resources.map={destroy(){assertReleased();calls.push('map');disposeMapResources(resources);throw TypeError("Cannot read properties of null (reading 'isArray')");}};
  assert.doesNotThrow(()=>disposeMapResources(resources));
  assert.deepEqual(calls,['observer','first overlay','second overlay','map']);
  assert.doesNotThrow(()=>disposeMapResources(resources));
  assert.deepEqual(calls,['observer','first overlay','second overlay','map']);
  assertReleased();
});

test('late auth failure with an already destroyed map leaves fallback, retry and unmount cleanup safe',async()=>{
  const h=harness(),resources={observer:null,map:null,overlays:[]};
  let fallback=false,firstDisposals=0,retryDisposals=0;
  const stop=h.loader.subscribe(()=>{fallback=true;disposeMapResources(resources);});
  const first=h.loader.load(options);h.ready();await first;
  resources.map={destroy(){firstDisposals++;throw TypeError("Cannot read properties of null (reading 'isArray')");}};
  assert.doesNotThrow(()=>h.window.navermap_authFailure());
  assert.equal(fallback,true);
  assert.equal(firstDisposals,1);
  assert.doesNotThrow(()=>disposeMapResources(resources)); // Retry's previous effect cleanup.
  const retry=h.loader.load(options);h.ready();await retry;
  fallback=false;
  resources.map={destroy(){retryDisposals++;}};
  assert.equal(h.loader.isCurrent(retry),true);
  assert.doesNotThrow(()=>{stop();disposeMapResources(resources);}); // Unmount.
  assert.doesNotThrow(()=>disposeMapResources(resources));
  assert.equal(firstDisposals,1);
  assert.equal(retryDisposals,1);
  assert.equal(fallback,false);
});
