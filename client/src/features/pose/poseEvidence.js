// Product timing heuristic: keep the existing five samples at 120 ms, while
// preventing a faster detector from treating a brief spike as sustained evidence.
export function createSustainedSignal(){
 let previous=null,started=null,last=null,frames=0;
 function reset(){previous=null;started=null;last=null;frames=0;}
 return {reset,update(value,time){
  if(value===null||value===undefined||!Number.isFinite(time)||time<0||(last!==null&&time<=last)){reset();return false;}
  if(value!==previous||last===null||time-last>700){previous=value;started=time;frames=0;}
  last=time;frames++;
  return frames>=5&&time-started>=480;
 }};
}

// Provisional calibration heuristics, not validated clinical tolerances. They
// reject a moving starting posture without changing any correction threshold.
export const SIDE_BASELINE_SPREAD={torso:15,heel:.1};
export function appendStableBaseline(samples,value,limits){
 const next=[...samples,value];
 const stable=Object.entries(limits).every(([key,limit])=>{
  const values=next.map(row=>row[key]);
  return values.every(Number.isFinite)&&Math.max(...values)-Math.min(...values)<=limit;
 });
 return stable?next:[value];
}
