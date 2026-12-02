const LOCAL_EXERCISES=new Set(['squat','lunge','pushup']);
// Photo criteria that are the very same movement as an on-device evaluator.
// Forward lunge stays a photo criterion: the local evaluator only supports a stationary lunge.
const LOCAL_FOR_CRITERION={bodyweight_squat:'squat',floor_pushup:'pushup'};

// Keep existing shared links working while making exercise selection the default.
export function poseRoute(search='',hash=''){
 const params=new URLSearchParams(search),view=params.get('view');
 if(view==='criteria')return 'criteria';
 if(view==='history')return 'history';
 if(view==='auto')return 'auto';
 if(view==='local'&&LOCAL_EXERCISES.has(params.get('exercise')))return 'local';
 if(hash==='#pose-history-title')return 'history';
 return 'selection';
}

// "Without sending photos" keeps the chosen exercise: the same local evaluator when one
// exists, otherwise the same name as a time-only record (no camera, no pose evaluation).
export function poseNoPhotoChoice(exerciseId){
 const local=LOCAL_EXERCISES.has(exerciseId)?exerciseId:LOCAL_FOR_CRITERION[exerciseId];
 return local?{kind:'local',href:`/pose?view=local&exercise=${local}`}:{kind:'timer'};
}

// Explicit time-only mode for a photo-capable exercise, e.g. /pose?exercise=lat_pulldown&record=time.
export function poseTimerRequested(search=''){return new URLSearchParams(search).get('record')==='time';}
