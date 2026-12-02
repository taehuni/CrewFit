import {recordDateError} from './record.js';
import {ACTIVITY_SPORTS} from './sports.js';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const activityId=value=>/^[1-9]\d{0,18}$/.test(String(value??''));
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
export function sourceWorkoutPlanId(state,userId){return userId&&state?.planOwnerId===userId&&uuid(state?.workoutPlan?.id)?state.workoutPlan.id:null;}
export async function recordWorkoutPlan(db,planId,payload,gpsDraftId){
 const {data,error}=await db.rpc(gpsDraftId?'record_workout_plan_gps':'record_workout_plan',gpsDraftId?{p_plan_id:planId,p_draft_id:gpsDraftId,p_note:payload.activity.note||null}:{p_plan_id:planId,p_activity:payload.activity,p_sets:payload.sets||[]});
 if(error){
  const dateError=recordDateError(error);
  if(dateError)throw dateError;
  if(!gpsDraftId&&payload.activity.sport==='gym'&&!payload.sets?.length&&error.code==='22023')throw Object.assign(new Error('세트 없이 저장하는 기능을 준비 중이에요. 세트를 입력하거나 잠시 후 다시 시도해 주세요.'),{code:'activity_save_unavailable'});
  throw new Error('계획에 연결한 기록을 저장하지 못했어요. 입력한 내용은 유지돼요. 잠시 후 다시 시도해 주세요.');
 }
 if(data===null||data===undefined)throw new Error('저장 결과를 확인하지 못했어요. 다시 눌러 확인해 주세요.');
 return data;
}

// Plans the user may explicitly mark as done with an already saved record:
// own, same day, same sport, not in the future, and not linked to any record yet.
export async function loadPlanLinkCandidates(db,userId,activity,today,signal){
 if(!userId||!activity||!activityId(activity.id)||!ACTIVITY_SPORTS.includes(activity.sport)||!day(activity.performed_on)||!day(today)||activity.performed_on>today)return [];
 const run=query=>signal?query.abortSignal(signal):query;
 const own=await run(db.from('workout_plan_records').select('plan_id').eq('user_id',userId).eq('activity_id',activity.id).maybeSingle());
 if(own.error)throw own.error;
 if(own.data)return [];
 const plans=await run(db.from('workout_plans').select('id,user_id,title,sport,scheduled_on,start_time').eq('user_id',userId).eq('scheduled_on',activity.performed_on).eq('sport',activity.sport).order('start_time',{ascending:true}).limit(10));
 if(plans.error)throw plans.error;
 const rows=(plans.data||[]).filter(plan=>uuid(plan.id)&&plan.user_id===userId&&plan.sport===activity.sport&&plan.scheduled_on===activity.performed_on);
 if(!rows.length)return [];
 const links=await run(db.from('workout_plan_records').select('plan_id').eq('user_id',userId).in('plan_id',rows.map(plan=>plan.id)));
 if(links.error)throw links.error;
 const linked=new Set((links.data||[]).map(row=>row.plan_id));
 return rows.filter(plan=>!linked.has(plan.id)).slice(0,3).map(({id,title,start_time})=>({id,title,start_time}));
}

export async function linkActivityToPlan(db,planId,id){
 if(!uuid(planId)||!activityId(id))throw new Error('연결할 계획을 확인해 주세요.');
 const {data,error}=await db.rpc('link_activity_to_plan',{p_plan_id:planId,p_activity_id:String(id)});
 if(error){
  if(['PGRST202','42883'].includes(error.code))throw Object.assign(new Error('계획 연결 기능을 준비 중이에요.'),{code:'plan_link_unavailable'});
  if(error.code==='23505')throw Object.assign(new Error('이미 다른 기록과 연결된 계획이에요.'),{code:'plan_link_conflict'});
  throw new Error('계획에 연결하지 못했어요. 날짜와 종목을 확인해 주세요.');
 }
 if(String(data)!==String(id))throw new Error('연결 결과를 확인하지 못했어요. 다시 확인해 주세요.');
 return data;
}
