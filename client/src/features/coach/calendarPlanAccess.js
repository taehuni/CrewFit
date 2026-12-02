const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
export function calendarPlanAccess(plan,exports,hasToken){
 const saved=exports?.find(row=>row.plan_id===plan.id);
 return saved?{mode:'saved',saved}:hasToken?{mode:'add'}:{mode:'connect'};
}
// The plan to come back to after connecting. Only a date and plan ID are kept;
// both are validated so the path cannot carry arbitrary content.
export function planCalendarNext(plan){
 const params=new URLSearchParams({view:'plans'});
 if(DATE.test(plan?.scheduled_on||''))params.set('date',plan.scheduled_on);
 if(UUID.test(plan?.id||''))params.set('calendar_plan',plan.id);
 return '/coach?'+params.toString();
}
export function planCalendarSettingsPath(plan){
 return '/me/settings?calendar=settings&calendar_next='+encodeURIComponent(planCalendarNext(plan))+'#profile-connections';
}
// Return context read once from the plan page URL.
export function planReturnFocus(search){
 const params=new URLSearchParams(search||''),plan=params.get('calendar_plan'),appReturn=params.get('app_return');
 return {planId:UUID.test(plan||'')?plan:'',appReturn:/^[A-Za-z0-9_-]{22,64}$/.test(appReturn||'')?appReturn:''};
}
