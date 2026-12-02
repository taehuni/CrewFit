import test from 'node:test';
import assert from 'node:assert/strict';
import {validCalendarRequest,verifyCalendarConnection,calendarRedirect,calendarRequestFromUrl,calendarReturnRequest,calendarAccountAccess,calendarReturnContext,calendarNext,calendarProblemMessage,calendarSettingsPath,calendarConnectedPath,calendarReturnProblem,verifyLinkedGoogle} from './calendarConnection.js';
test('calendar eligibility requires an attached Google identity, not an email or provider label',()=>{
 for(const user of [null,{email:'same@gmail.com',app_metadata:{provider:'google'}},{identities:[{provider:'email'}]}]){
  const access=calendarAccountAccess(user);assert.equal(access.eligible,false);assert.match(access.reason,/웹과 앱 모두/);assert.match(access.reason,/저장한 운동 계획/);
 }
 assert.deepEqual(calendarAccountAccess({identities:[{provider:'email'},{provider:'google'}]}),{eligible:true,linkable:false,reason:''});
});
test('only a signed-in email account is offered linking; Google label alone is neither eligible nor linkable',()=>{
 const email=calendarAccountAccess({id:'owner',identities:[{provider:'email'}]});
 assert.equal(email.eligible,false);assert.equal(email.linkable,true);assert.match(email.reason,/기존 계정에 Google을 연결/);
 assert.equal(calendarAccountAccess({id:'owner',app_metadata:{provider:'google'},identities:[]}).linkable,false);
 assert.equal(calendarAccountAccess({identities:[{provider:'email'}]}).linkable,false);
});
test('link return keeps only safe non-secret context; external or unknown next is dropped',()=>{
 const nonce='abcdefghijklmnopqrstuvwxyz012345';
 const href=calendarRedirect('https://crewfit.example','owner',100,{link:true,next:'/coach?view=plans&date=2026-12-03&calendar_plan=p1',appReturn:nonce});
 assert.deepEqual(calendarRequestFromUrl(href),{userId:'owner',at:100});
 assert.deepEqual(calendarReturnContext(href),{link:true,next:'/coach?view=plans&date=2026-12-03&calendar_plan=p1',appReturn:nonce});
 for(const next of ['https://evil.example/coach','//evil.example','/admin','/\\evil'])assert.equal(calendarNext(next),'');
 const tampered=calendarRedirect('https://crewfit.example','owner',100,{next:'https://evil.example',appReturn:'short'});
 assert.deepEqual(calendarReturnContext(tampered),{link:false,next:'',appReturn:''});
 assert.doesNotMatch(href,/access_token|provider_token|refresh_token|code=/);
});
test('verified connection returns to the original plan with the app nonce, otherwise to settings',()=>{
 const nonce='abcdefghijklmnopqrstuvwxyz012345';
 assert.equal(calendarConnectedPath({next:'/coach?view=plans&date=2026-12-03',appReturn:nonce}),'/coach?view=plans&date=2026-12-03&app_return='+nonce);
 assert.equal(calendarConnectedPath({}),'/me/settings?calendar=connected#profile-connections');
 assert.equal(calendarSettingsPath({next:'/coach?view=plans',appReturn:nonce,owner:'owner'}),'/me/settings?calendar=settings&calendar_next=%2Fcoach%3Fview%3Dplans&app_return='+nonce+'&calendar_owner=owner#profile-connections');
 assert.equal(calendarSettingsPath({appReturn:nonce}),'/me/settings?calendar=settings#profile-connections');
});
test('each link failure has a distinct Korean recovery message that keeps the existing account',()=>{
 const messages=['manual_linking_disabled','identity_already_exists','access_denied','flow_state_expired'].map(code=>calendarProblemMessage(code,{link:true}));
 assert.equal(new Set(messages).size,4);
 for(const message of messages)assert.match(message,/기록·계획은 그대로/);
 assert.match(messages[0],/서비스 설정/);assert.match(messages[1],/다른 CrewFit 계정/);assert.match(messages[1],/합쳐지지 않아요/);
 assert.match(messages[2],/취소/);assert.match(messages[3],/만료/);
});
test('link callback for another account is still rejected by the owner guard',()=>{
 const authLink={present:true,error:false};
 assert.equal(calendarReturnProblem({calendar:true,authLink,returned:{userId:'owner',at:100},session:{user:{id:'other'}}},101),'account_mismatch');
 assert.equal(calendarReturnProblem({calendar:true,authLink,returned:{userId:'owner',at:100},session:{user:{id:'owner'}}},101),null);
 assert.equal(calendarReturnProblem({calendar:true,authLink:{present:true,error:true},returned:{userId:'owner',at:100},session:{user:{id:'owner'}}},101),null);
});
test('linked identity is re-read and must belong to the initiating owner',async()=>{
 const auth=user=>({getUser:async()=>({data:{user}})});
 assert.equal(await verifyLinkedGoogle(auth({id:'owner',identities:[{provider:'email'},{provider:'google'}]}),'owner'),null);
 assert.equal(await verifyLinkedGoogle(auth({id:'owner',identities:[{provider:'email'}]}),'owner'),'not_linked');
 assert.equal(await verifyLinkedGoogle(auth({id:'other',identities:[{provider:'google'}]}),'owner'),'account_mismatch');
 assert.equal(await verifyLinkedGoogle({getUser:async()=>({data:{user:null},error:new Error('expired')})},'owner'),'session_expired');
 assert.equal(await verifyLinkedGoogle({getUser:async()=>{throw new Error('offline');}},'owner'),'unreachable');
});
test('calendar return requires same owner, finite recent timestamp and no future request',()=>{
 assert.equal(validCalendarRequest({userId:'u',at:100},'u',101),true);
 for(const value of [null,{userId:'other',at:100},{userId:'u'},{userId:'u',at:NaN},{userId:'u',at:102},{userId:'u',at:0}])assert.equal(validCalendarRequest(value,'u',value?.at===0?900001:101),false);
});
test('iOS Safari return can recover non-secret context without PWA storage',()=>{
 const href=calendarRedirect('https://crewfit.example','owner',100),returned=calendarRequestFromUrl(href);
 assert.equal(new URL(href).pathname,'/auth/google');assert.deepEqual(returned,{userId:'owner',at:100});
 assert.deepEqual(calendarReturnRequest(null,returned,'owner',101),returned);
 assert.equal(calendarReturnRequest(null,null,'owner',101),null);
 assert.equal(calendarReturnRequest(null,returned,'other',101),null);
 assert.equal(calendarReturnRequest(null,returned,'owner',900101),null);
 const malformed=calendarRequestFromUrl('https://crewfit.example/auth/google?calendar=1&calendar_user=owner');
 assert.equal(calendarReturnRequest({userId:'owner',at:100},malformed,'owner',101),null);
 assert.deepEqual(calendarReturnRequest({userId:'owner',at:100},null,'owner',101),{userId:'owner',at:100});
 assert.doesNotMatch(href,/access_token|provider_token|refresh_token/);
});
test('presence of a google token is not a verified calendar connection',async()=>{
 let calls=0;
 const api=async(path,options)=>{calls++;assert.equal(path,'/calendar/connection');assert.equal(options.token,'crewfit-token');assert.equal(options.body.providerToken,'google-token');throw Object.assign(Error('permission required'),{status:403});};
 assert.equal((await verifyCalendarConnection(api,{access_token:'crewfit-token'})).connected,false);assert.equal(calls,0);
 await assert.rejects(()=>verifyCalendarConnection(api,{access_token:'crewfit-token',provider_token:'google-token'}),{status:403});assert.equal(calls,1);
 assert.deepEqual(await verifyCalendarConnection(async()=>({connected:true}),{access_token:'crewfit-token',provider_token:'google-token'}),{connected:true});
});
