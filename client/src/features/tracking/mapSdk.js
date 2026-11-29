export function createMapSdkLoader({window,document,setTimeout,clearTimeout,queueMicrotask}) {
  const listeners=new Set();
  let promise=null,pending=null,script=null,authHook=null,previousAuthHook;

  function releaseAuthHook() {
    if(listeners.size||pending||!authHook)return;
    if(window.navermap_authFailure===authHook) {
      if(previousAuthHook===undefined)delete window.navermap_authFailure;
      else window.navermap_authFailure=previousAuthHook;
    }
    authHook=null;
  }
  function cleanPending(attempt) {
    clearTimeout(attempt.timer);
    if(window.crewfitNaverMapReady===attempt.ready) {
      if(attempt.previousReady===undefined)delete window.crewfitNaverMapReady;
      else window.crewfitNaverMapReady=attempt.previousReady;
    }
  }
  function fail(error) {
    const attempt=pending;
    pending=null;
    promise=null;
    script?.remove();
    script=null;
    if(attempt) {
      cleanPending(attempt);
      attempt.reject(error);
    }
    // A ready SDK may authenticate only when a map is created. Its resolved
    // promise cannot reject later, so every mounted map also subscribes here.
    for(const listener of [...listeners]) {
      try { listener(error); } catch { /* Keep other maps subscribed if one teardown fails. */ }
    }
    releaseAuthHook();
  }
  function ensureAuthHook() {
    if(authHook)return;
    previousAuthHook=window.navermap_authFailure;
    authHook=()=>fail(new Error('map-auth-failed'));
    window.navermap_authFailure=authHook;
  }
  function subscribe(listener) {
    listeners.add(listener);
    ensureAuthHook();
    return ()=>{listeners.delete(listener);releaseAuthHook();};
  }
  function load({key,gl=false}) {
    if(!key?.trim())return Promise.reject(new Error('map-not-configured'));
    if(promise)return promise;
    ensureAuthHook();
    let resolve,reject;
    promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    const result=promise;
    const attempt={resolve,reject,previousReady:window.crewfitNaverMapReady};
    pending=attempt;
    attempt.ready=()=>queueMicrotask(()=>{
      if(pending!==attempt)return;
      const maps=window.naver?.maps;
      if(!maps?.Map)return fail(new Error('map-load-failed'));
      cleanPending(attempt);
      pending=null;
      resolve(maps);
      releaseAuthHook();
    });
    window.crewfitNaverMapReady=attempt.ready;
    attempt.timer=setTimeout(()=>{if(pending===attempt)fail(new Error('map-load-failed'));},15000);
    script=document.createElement('script');
    script.src=`https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(key.trim())}&callback=crewfitNaverMapReady${gl?'&submodules=gl':''}`;
    script.onerror=()=>{if(pending===attempt)fail(new Error('map-load-failed'));};
    try { document.head.appendChild(script); }
    catch { fail(new Error('map-load-failed')); }
    return result;
  }
  return {load,subscribe,isCurrent:request=>promise===request};
}

let sharedLoader;
export function getMapSdkLoader() {
  if(!sharedLoader)sharedLoader=createMapSdkLoader({window,document,setTimeout,clearTimeout,queueMicrotask});
  return sharedLoader;
}

export function disposeMapResources(resources) {
  const {observer,map,overlays}=resources;
  // Release ownership before calling the SDK: auth failure may already have
  // destroyed part of the map, or disposal may synchronously re-enter cleanup.
  resources.observer=null;
  resources.map=null;
  resources.overlays=[];
  const cleanup=action=>{try { action(); } catch { /* A broken SDK resource must not retain or block the others. */ }};
  if(observer)cleanup(()=>observer.disconnect());
  for(const overlay of overlays||[])cleanup(()=>overlay.setMap(null));
  if(map)cleanup(()=>map.destroy());
}
