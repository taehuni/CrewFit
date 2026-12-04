import test from 'node:test';
import assert from 'node:assert/strict';
import {consumeSurfaceBack, nativeBackAction} from './nativeBack.js';

test('an open surface consumes Android Back before route navigation; closed surface releases it',()=>{
 const target=new EventTarget();let closed=0;
 assert.equal(consumeSurfaceBack(target),false);
 const close=e=>{closed++;e.preventDefault();};target.addEventListener('crewfit:surface-back',close);
 assert.equal(consumeSurfaceBack(target),true);assert.equal(closed,1);
 target.removeEventListener('crewfit:surface-back',close);assert.equal(consumeSurfaceBack(target),false);
});

test('native entry pages minimize instead of looping through protected home', () => {
 for (const pathname of ['/', '/login', '/home']) {
  for (const canGoBack of [true, false]) {
   assert.equal(nativeBackAction({pathname, canGoBack, signedIn: pathname === '/home'}), 'minimize');
  }
 }
});
test('native direct auth links return to login and protected pages return home', () => {
 for (const pathname of ['/signup', '/forgot', '/verify-email', '/reset-password']) {
  assert.equal(nativeBackAction({pathname, canGoBack:false, signedIn:false}), '/login');
 }
 assert.equal(nativeBackAction({pathname:'/me', canGoBack:false, signedIn:true}), '/home');
 assert.equal(nativeBackAction({pathname:'/signup', canGoBack:true, signedIn:false}), 'history');
});
