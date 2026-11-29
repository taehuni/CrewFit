import test from 'node:test';
import assert from 'node:assert/strict';
import {fitRouteViewport,watchRouteViewport} from './routeViewport.js';

class LatLng {
  constructor(lat,lng) { this.lat=lat;this.lng=lng; }
  equals(other) { return this.lat===other.lat&&this.lng===other.lng; }
}
class LatLngBounds {
  constructor(sw,ne) { assert.ok(sw&&ne);this.south=sw.lat;this.west=sw.lng;this.north=ne.lat;this.east=ne.lng; }
  extend(p) { this.south=Math.min(this.south,p.lat);this.north=Math.max(this.north,p.lat);this.west=Math.min(this.west,p.lng);this.east=Math.max(this.east,p.lng); }
  hasLatLng(p) { return p.lat>=this.south&&p.lat<=this.north&&p.lng>=this.west&&p.lng<=this.east; }
}
const maps={LatLng,LatLngBounds};
function harness(clamped=false) {
  let visible,center,zoom,fitCalls=0;
  const map={
    setCenter(p) { center=p;visible=new LatLngBounds(new LatLng(p.lat-.01,p.lng-.01),new LatLng(p.lat+.01,p.lng+.01)); },
    setZoom(z) { zoom=z; },
    fitBounds(bounds) { fitCalls++;visible=bounds; },
    getBounds() { return clamped?new LatLngBounds(new LatLng(25,95),new LatLng(35,115)):visible; },
  };
  return {map,read:()=>({center,zoom,fitCalls,visible})};
}
test('a stationary or repeated point keeps useful neighborhood context',()=>{
  for(const segment of [[[37.5,127,1]],[[37.5,127,1],[37.5,127,2]]]) {
    const h=harness();assert.equal(fitRouteViewport(maps,h.map,[segment]),true);
    assert.deepEqual(h.read().center,new LatLng(37.5,127));assert.equal(h.read().zoom,15);assert.equal(h.read().fitCalls,0);
  }
});
test('a route includes all segments in either travel direction without mutating fixes',()=>{
  for(const segments of [[[[37.5,127,1],[37.51,127.01,2]],[[37.49,126.99,100000]]],[[[37.51,127.01,1],[37.5,127,2],[37.49,126.99,3]]]]) {
    const before=JSON.stringify(segments),h=harness();assert.equal(fitRouteViewport(maps,h.map,segments),true);
    const b=h.read().visible;assert.deepEqual([b.south,b.west,b.north,b.east],[37.49,126.99,37.51,127.01]);
    assert.equal(JSON.stringify(segments),before);assert.equal(h.read().fitCalls,1);
  }
});
test('a successfully loaded map that clamps overseas positions must not be shown as the route',()=>{
  for(const points of [[[37.422,-122.084,1]],[[37.422,-122.084,1],[37.423,-122.083,2]]]) {
    assert.equal(fitRouteViewport(maps,harness(true).map,[points]),false);
  }
});
test('empty paths do not move the map',()=>{
  const h=harness();assert.equal(fitRouteViewport(maps,h.map,[]),false);assert.equal(h.read().fitCalls,0);assert.equal(h.read().center,undefined);
});

test('waits for the settled camera to detect late clamping, ignores user panning and detaches on exit',async()=>{
  const listeners=new Set();
  const Event={addListener(map,event,fn){const h={event,fn};listeners.add(h);return h;},once(map,event,fn){const h={event,fn,once:true};listeners.add(h);return h;},removeListener(h){listeners.delete(h);}};
  const emit=event=>{for(const h of [...listeners])if(h.event===event){if(h.once)listeners.delete(h);h.fn();}};
  for(const clamped of [false,true]){
    const h=harness(),original=h.map.getBounds;let lateClamp=false,active=true,visible=0,unavailable=0;
    h.map.getBounds=()=>lateClamp?new LatLngBounds(new LatLng(25,95),new LatLng(35,115)):original();
    const watcher=watchRouteViewport({...maps,Event},h.map,[[[37.422,-122.084,1]]],{isActive:()=>active,onVisible:()=>visible++,onUnavailable:()=>unavailable++});
    watcher.fit();assert.equal(visible+unavailable,0);
    emit('init');lateClamp=clamped;emit('idle');await Promise.resolve();
    assert.equal(visible,clamped?0:1);assert.equal(unavailable,clamped?1:0);
    lateClamp=true;emit('idle'); // A user pan must not replace a valid map with fallback.
    assert.equal(unavailable,clamped?1:0);
    watcher.stop();active=false;emit('idle');emit('init');watcher.fit();assert.equal(listeners.size,0);
  }
});

test('synchronous idle cannot dispose a map during camera updates, and queued checks stop on exit',async()=>{
  let idle,active=true,destroyed=false,unavailable=0;
  const Event={addListener(map,event,fn){idle=fn;return fn;},once(){return ()=>{};},removeListener(){}};
  const h=harness(true),originalCenter=h.map.setCenter;
  h.map.setCenter=p=>{originalCenter(p);idle();};
  h.map.setZoom=()=>assert.equal(destroyed,false);
  let watcher=watchRouteViewport({...maps,Event},h.map,[[[37.422,-122.084,1]]],{isActive:()=>active,onVisible(){},onUnavailable(){unavailable++;destroyed=true;watcher.stop();}});
  assert.doesNotThrow(()=>watcher.fit());assert.equal(unavailable,0);await Promise.resolve();assert.equal(unavailable,1);
  destroyed=false;unavailable=0;
  watcher=watchRouteViewport({...maps,Event},h.map,[[[37.422,-122.084,1]]],{isActive:()=>active,onVisible(){},onUnavailable(){unavailable++;}});
  watcher.fit();watcher.stop();active=false;await Promise.resolve();assert.equal(unavailable,0);
});
