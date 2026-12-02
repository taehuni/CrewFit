import {MUTATION_TIMEOUT_MS} from '../../shared/requestTimeout.js';

// Direct add/edit/delete of saved workout plans on the plan calendar.
// The confirmed server row is applied to already-cached month pages at once;
// the background list refresh is a separate step whose failure is not a save failure.

export function sortPlanRows(rows){
 return [...rows].sort((a,b)=>a.scheduled_on.localeCompare(b.scheduled_on)||String(a.start_time||'').localeCompare(String(b.start_time||''))||String(a.id).localeCompare(String(b.id)));
}
export function patchPlanMonth(rows,month,{saved,removedId}={}){
 if(!Array.isArray(rows))return rows;
 const dropId=saved?.id??removedId;
 const next=rows.filter(plan=>plan.id!==dropId);
 if(saved&&saved.scheduled_on.slice(0,7)===month)next.push(saved);
 return sortPlanRows(next);
}
// Only months already loaded completely are patched; an uncached month is
// fetched in full when it is shown, never filled with a single row.
export function applyPlanChange(cache,userId,change){
 for(const [key,rows] of cache.getQueriesData({queryKey:['workout-plans',userId]})){
  const month=key[2];
  if(typeof month!=='string'||!Array.isArray(rows))continue;
  cache.setQueryData(key,patchPlanMonth(rows,month,change));
 }
}
export function planMutationRequest({draft,editing,deleteId}){
 if(deleteId)return {path:'/coach/plans/'+deleteId,method:'DELETE',kind:'delete',deleteId};
 // A new plan carries its client ID; retries reuse the same draft so the server
 // returns the already-saved plan instead of adding a duplicate.
 return editing?{path:'/coach/plans/'+editing.id,method:'PUT',body:draft,kind:'update'}:{path:'/coach/plans/manual',method:'POST',body:draft,kind:'create'};
}
export function sendPlanMutation(api,token,request,signal){
 return api(request.path,{token,method:request.method,...(request.body?{body:request.body}:{}),timeoutMs:MUTATION_TIMEOUT_MS,...(signal?{signal}:{})});
}
export function validSavedPlan(row){
 return !!row&&typeof row.id==='string'&&!!row.id&&typeof row.scheduled_on==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.scheduled_on)&&typeof row.start_time==='string';
}
// Run the mutation, apply the confirmed result, then refresh in the background.
// `isCurrent` guards late responses after unmount or an account switch.
export async function runPlanMutation({send,isCurrent,apply,refresh}){
 const result=await send();
 if(!isCurrent())return {stale:true};
 apply(result);
 const refreshed=Promise.resolve().then(refresh).then(()=>true,()=>false);
 return {stale:false,result,refreshed};
}
export function planMutationFailure(error,kind){
 const pending=kind==='delete'?'삭제':kind==='update'?'수정':'저장';
 if(error?.code==='request_timeout'||error?.name==='TypeError'||error?.code==='saved_result_unknown'){
  const retry=kind==='create'?'같은 내용으로 다시 저장해도 중복으로 추가되지 않아요.':kind==='update'?'같은 내용으로 다시 저장하면 그대로 반영돼요.':'다시 삭제해도 다른 계획은 바뀌지 않아요.';
  return {uncertain:true,message:`${pending} 결과 확인이 필요해요. 목록을 다시 불러오거나 같은 요청으로 다시 시도해 주세요. ${retry}`};
 }
 return {uncertain:false,message:error?.message||`${pending}하지 못했어요. 다시 시도해 주세요.`};
}
