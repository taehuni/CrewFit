// Navigation-state draft from a pose measurement or a camera failure into a gym record.
// It only suggests the date, exercise name and measured time. Reps/weight are never invented,
// and nothing is saved until the user submits the form.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const RETURNS=new Set(['/pose','/pose?view=history#pose-history-title']);
export const EXERCISE_RECORD_STATE='exerciseRecordDraft';

export function cleanExerciseName(value){
 if(typeof value!=='string')return '';
 const name=value.normalize('NFC').trim();
 return name&&name.length<=100&&!/[\u0000-\u001f\u007f]/.test(name)?name:'';
}
const validDay=value=>{
 if(typeof value!=='string'||!DAY.test(value))return false;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value&&value>='2000-01-01';
};

export function exerciseRecordState({owner,name,date=null,durationSeconds=null,sessionId=null,returnTo='/pose',selection=null}){
 return {[EXERCISE_RECORD_STATE]:{owner,name,date,durationSeconds,sessionId,returnTo,selection}};
}

// Only same-app measurement destinations are allowed; custom names stay in history state.
function measurementReturn(value){
 if(RETURNS.has(value))return value;
 return typeof value==='string'&&/^\/pose\?view=local&exercise=(squat|lunge|pushup)$/.test(value)?value:'/pose';
}
export function exerciseReturnSelection(state,userId){
 const draft=state?.[EXERCISE_RECORD_STATE],selection=draft?.selection;
 if(!userId||draft?.owner!==userId||!selection||typeof selection.exercise!=='string'||!/^([a-z][a-z0-9_]{0,79}|other)$/.test(selection.exercise))return null;
 const name=cleanExerciseName(draft.name);
 return name?{exercise:selection.exercise,name,timerOnly:selection.timerOnly===true}:null;
}

export function exerciseRecordDraft(state,userId,today){
 const draft=state?.[EXERCISE_RECORD_STATE];
 if(!userId||!draft||typeof draft!=='object'||draft.owner!==userId)return null;
 const name=cleanExerciseName(draft.name);
 if(!name)return null;
 const date=validDay(draft.date)&&draft.date<=today?draft.date:today;
 const seconds=Number.isInteger(draft.durationSeconds)&&draft.durationSeconds>=1&&draft.durationSeconds<=86400?draft.durationSeconds:null;
 return {
  // A measurement ID makes re-entry from the same result reuse one idempotent save request.
  requestId:typeof draft.sessionId==='string'&&UUID.test(draft.sessionId)?draft.sessionId.toLowerCase():null,
  returnTo:measurementReturn(draft.returnTo),
  values:{sport:'gym',date,minutes:seconds===null?'':String(Math.floor(seconds/60)),seconds:seconds===null?'0':String(seconds%60),
   distance:'',lapCount:'',note:'',sets:[{name,reps:'',weight:''}]},
 };
}
