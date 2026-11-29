import { ACTIVITY_SPORTS } from './sports.js';
import {sourceWorkoutPlanId} from './planCompletion.js';

const validPlanId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function requestedWorkoutPlan(search,state,userId){
 const fromUrl=new URLSearchParams(search).get('plan');
 if(fromUrl!==null)return {requested:true,id:validPlanId(fromUrl)?fromUrl:null};
 const id=sourceWorkoutPlanId(state,userId);
 return {requested:!!id,id};
}

// URL/state identifies the plan; only an owner-scoped database read supplies its data.
export async function loadActivityPlan(db,userId,planId,signal){
 if(!userId||!validPlanId(planId))throw new Error('계획 주소를 확인해 주세요.');
 const {data:auth,error:authError}=await db.auth.getUser();
 if(authError||auth?.user?.id!==userId)throw new Error('로그인 계정이 바뀌었어요. 계획을 다시 열어 주세요.');
 const run=query=>signal?query.abortSignal(signal):query;
 const {data:plan,error}=await run(db.from('workout_plans').select('id,user_id,title,sport,scheduled_on,start_time,minutes,note').eq('id',planId).eq('user_id',userId).maybeSingle());
 if(error)throw error;
 if(!plan||plan.id!==planId||plan.user_id!==userId)return null;
 if(!planActivityDraft({workoutPlan:plan,planOwnerId:userId},userId))throw new Error('계획 내용을 확인하지 못했어요. 계획 목록에서 다시 확인해 주세요.');
 const completion=await run(db.from('workout_plan_records').select('activity_id').eq('plan_id',planId).eq('user_id',userId).maybeSingle());
 if(completion.error)throw completion.error;
 return {...plan,activity_id:completion.data?.activity_id??null};
}

export function activityPlanSearch({planId,sport,gpsDraftId}){
 const search=new URLSearchParams();
 if(validPlanId(planId))search.set('plan',planId);
 if(gpsDraftId)search.set('gpsDraft',gpsDraftId);
 else if(ACTIVITY_SPORTS.includes(sport))search.set('sport',sport);
 return search;
}

// Navigation state is only a suggested draft, never proof of a completed workout.
export function planActivityDraft(state, userId) {
  if (!userId || state?.planOwnerId !== userId) return null;
  const plan = state?.workoutPlan;
  if (!plan || !ACTIVITY_SPORTS.includes(plan.sport)
    || typeof plan.scheduled_on !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(plan.scheduled_on)
    || plan.scheduled_on < '2000-01-01' || plan.scheduled_on > '2100-12-31'
    || !Number.isInteger(plan.minutes) || plan.minutes < 5 || plan.minutes > 240
    || typeof plan.title !== 'string' || !plan.title.trim() || plan.title.length > 100
    || (plan.note != null && (typeof plan.note !== 'string' || plan.note.length > 1000))) return null;
  const date = new Date(plan.scheduled_on + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== plan.scheduled_on) return null;
  return {
    title: plan.title,
    note: plan.note || '',
    returnTo: '/coach?view=plans&date=' + plan.scheduled_on,
    values: {
      sport: plan.sport, date: plan.scheduled_on, minutes: String(plan.minutes), seconds: '0',
      distance: '', lapCount: '', note: '', sets: [{ name: '', reps: '', weight: '' }],
    },
  };
}
