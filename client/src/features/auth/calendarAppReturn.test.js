import test from 'node:test';
import assert from 'node:assert/strict';
import {beginCalendarAppReturn,calendarAppReturnLink,calendarWebHandoffUrl,cancelCalendarAppReturn,consumeCalendarAppReturn,isCalendarReturnLink,CALENDAR_APP_RETURN_FAILED,CALENDAR_APP_RETURN_KEY,CALENDAR_WEB_ORIGIN} from './calendarAppReturn.js';
import {createNativeAuth,NATIVE_AUTH_REDIRECT,NATIVE_RECOVERY_REDIRECT} from './nativeAuth.js';
import {createNativeAuthLaunch} from './nativeAuthLaunch.js';

const nonce='abcdefghijklmnopqrstuvwxyz012345';
function memory(){const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};}
function started(time=1000){const storage=memory();beginCalendarAppReturn({storage,userId:'owner',next:'/coach?view=plans&date=2026-12-03&calendar_plan=p1',now:()=>time,nonce});return storage;}

test('handoff opens only the fixed production origin and carries no credentials',()=>{
 const url=new URL(calendarWebHandoffUrl({nonce,userId:'owner',next:'https://evil.example/x'}));
 assert.equal(url.origin,CALENDAR_WEB_ORIGIN);assert.equal(url.pathname,'/me/settings');
 assert.equal(url.searchParams.get('calendar_next'),'/home');
 assert.equal(url.searchParams.get('app_return'),nonce);assert.equal(url.searchParams.get('calendar_owner'),'owner');
 assert.doesNotMatch(url.href,/token|code=/);
 assert.equal(calendarAppReturnLink(nonce),'com.crewfit.app://auth/calendar?return='+nonce);
 assert.equal(calendarAppReturnLink('javascript:alert(1)'),'');
});

test('same owner within the TTL returns once to the stored plan, ignoring any destination in the link',()=>{
 const storage=started();
 const raw='com.crewfit.app://auth/calendar?return='+nonce;
 assert.equal(consumeCalendarAppReturn({raw,storage,userId:'owner',now:()=>2000}),'/coach?view=plans&date=2026-12-03&calendar_plan=p1');
 assert.equal(storage.values.has(CALENDAR_APP_RETURN_KEY),false);
 assert.equal(consumeCalendarAppReturn({raw,storage,userId:'owner',now:()=>2000}),null,'a duplicate warm event must not overwrite the successful destination');
 const extra=started();
 assert.equal(consumeCalendarAppReturn({raw:raw+'&next=%2F%2Fevil.example',storage:extra,userId:'owner',now:()=>2000}),CALENDAR_APP_RETURN_FAILED);
});

test('another account, expired, future-dated or unknown nonce cannot navigate to the plan',()=>{
 const raw='com.crewfit.app://auth/calendar?return='+nonce;
 assert.equal(consumeCalendarAppReturn({raw,storage:started(),userId:'other',now:()=>2000}),CALENDAR_APP_RETURN_FAILED);
 assert.equal(consumeCalendarAppReturn({raw,storage:started(),userId:null,now:()=>2000}),CALENDAR_APP_RETURN_FAILED);
 assert.equal(consumeCalendarAppReturn({raw,storage:started(),userId:'owner',now:()=>1000+30*60*1000+1}),CALENDAR_APP_RETURN_FAILED);
 assert.equal(consumeCalendarAppReturn({raw,storage:started(5000),userId:'owner',now:()=>1000}),CALENDAR_APP_RETURN_FAILED);
 const storage=started();
 assert.equal(consumeCalendarAppReturn({raw:'com.crewfit.app://auth/calendar?return=zyxwvutsrqponmlkjihgfedcba543210',storage,userId:'owner',now:()=>2000}),null);
 assert.equal(storage.values.has(CALENDAR_APP_RETURN_KEY),true,'an unrelated link must not consume the pending return');
 cancelCalendarAppReturn(storage,nonce);assert.equal(storage.values.has(CALENDAR_APP_RETURN_KEY),false);
});

test('an older return cannot interrupt a newer pending handoff',()=>{
 const storage=started(), newer='zyxwvutsrqponmlkjihgfedcba543210';
 beginCalendarAppReturn({storage,userId:'owner',next:'/coach?view=plans&date=2026-12-04',now:()=>2000,nonce:newer});
 assert.equal(consumeCalendarAppReturn({raw:calendarAppReturnLink(nonce),storage,userId:'owner',now:()=>3000}),null);
 assert.equal(consumeCalendarAppReturn({raw:calendarAppReturnLink(newer),storage,userId:'owner',now:()=>3000}),'/coach?view=plans&date=2026-12-04');
});

test('calendar link is separate from Google/email/recovery deep links, which keep their behaviour',async()=>{
 assert.equal(isCalendarReturnLink('com.crewfit.app://auth/calendar?return='+nonce),true);
 for(const raw of [NATIVE_AUTH_REDIRECT+'?code=a',NATIVE_RECOVERY_REDIRECT+'?code=a','https://auth/calendar?return='+nonce])assert.equal(isCalendarReturnLink(raw),false);
 assert.equal(consumeCalendarAppReturn({raw:NATIVE_AUTH_REDIRECT+'?code=a',storage:started(),userId:'owner'}),null);
 const values=new Map(),paths=[],codes=[];
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const bridge=createNativeAuth({storage,now:()=>1000,open:async()=>{},close:async()=>{},navigate:path=>paths.push(path),
  auth:{signInWithOAuth:async()=>({data:{url:'https://auth.example/authorize'}}),exchangeCodeForSession:async code=>{codes.push(code);return {data:{session:{user:{}}}};}}});
 // The Google bridge itself never treats the calendar return as an auth callback.
 assert.equal(await bridge.receive('com.crewfit.app://auth/calendar?return='+nonce),false);
 await bridge.start('/coach');await bridge.receive(NATIVE_AUTH_REDIRECT+'?code=google-code');
 assert.deepEqual(codes,['google-code']);assert.deepEqual(paths,['/coach']);
 // Cold-start replay protection also covers the calendar link.
 let received=0;const launch=createNativeAuthLaunch({storage,receive:async()=>{received++;return true;}});
 await launch('com.crewfit.app://auth/calendar?return='+nonce);await launch('com.crewfit.app://auth/calendar?return='+nonce);
 assert.equal(received,1);
});
