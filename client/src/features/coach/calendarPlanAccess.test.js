import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarPlanAccess,planCalendarNext,planCalendarSettingsPath,planReturnFocus} from './calendarPlanAccess.js';
const id='12345678-1234-4234-8234-123456789abc';
test('connect link keeps the plan date and ID through settings and OAuth',()=>{
 assert.equal(planCalendarNext({id,scheduled_on:'2026-12-03'}),'/coach?view=plans&date=2026-12-03&calendar_plan='+id);
 assert.equal(planCalendarNext({id:'"><script>',scheduled_on:'tomorrow'}),'/coach?view=plans');
 const path=new URL(planCalendarSettingsPath({id,scheduled_on:'2026-12-03'}),'https://crewfit.example');
 assert.equal(path.pathname,'/me/settings');assert.equal(path.hash,'#profile-connections');
 assert.equal(path.searchParams.get('calendar_next'),'/coach?view=plans&date=2026-12-03&calendar_plan='+id);
});
test('plan page reads only a valid plan ID and app-return nonce',()=>{
 assert.deepEqual(planReturnFocus('?view=plans&calendar_plan='+id+'&app_return=abcdefghijklmnopqrstuvwxyz012345'),{planId:id,appReturn:'abcdefghijklmnopqrstuvwxyz012345'});
 assert.deepEqual(planReturnFocus('?calendar_plan=bad&app_return=com.crewfit.app://x'),{planId:'',appReturn:''});
});
test('an already exported plan remains openable after the Google provider token expires',()=>{
 const saved={plan_id:'mine',event_url:'https://calendar.google.com/calendar/event?eid=example'};
 assert.deepEqual(calendarPlanAccess({id:'mine'},[saved],false),{mode:'saved',saved});
 assert.deepEqual(calendarPlanAccess({id:'new'},[saved],false),{mode:'connect'});
});
test('token permits new export but does not replace an existing event link',()=>{
 const saved={plan_id:'mine',event_url:'https://calendar.google.com/'};
 assert.equal(calendarPlanAccess({id:'mine'},[saved],true).mode,'saved');
 assert.equal(calendarPlanAccess({id:'new'},[saved],true).mode,'add');
 assert.equal(calendarPlanAccess({id:'new'},undefined,false).mode,'connect');
});
