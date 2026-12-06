import {visionCriteria} from './poseVision.js';

const invalidObservation=()=>{throw Object.assign(new Error('관찰 결과를 확인하지 못했어요.'),{code:'analysis_invalid_response'});};
export function validatePoseObservation(response,exercise){
 const criterion=visionCriteria(exercise);
 if(!criterion||response?.exercise!==exercise||typeof response.matched!=='boolean'||!Array.isArray(response.observations)
  ||response.reason!=null&&(typeof response.reason!=='string'||response.reason.length>1000))invalidObservation();
 const expected=criterion.observable.slice(0,2),seen=new Set();
 // An unmatched capture has no findings. A matched capture must return each
 // requested item, including an explicit uncertain state for obscured joints.
 // Silently filtering broken rows would look like successful analysis with no
 // feedback and could leave an unsaveable result at measurement end.
 if(!response.matched){if(response.observations.length)invalidObservation();return response;}
 if(response.observations.length!==expected.length)invalidObservation();
 for(const item of response.observations){
  const index=expected.findIndex((_,index)=>item?.key===`criterion_${index}`);
  if(index<0||seen.has(item.key)||item.source_id!==exercise||item.label!==expected[index]
   ||!['confirmed','improve','uncertain'].includes(item.status)||typeof item.message!=='string'
   ||!item.message.trim()||item.message.length>500)invalidObservation();
  seen.add(item.key);
 }
 return response;
}
// Read credentials after capture, never from the interval's render closure.
export async function requestPoseObservation({capture,request,getToken,exercise,signal,isCurrent}){
 let frames=[];
 try{
  frames=await capture({signal});
  if(signal.aborted||!isCurrent())return null;
  const result=await request({token:getToken(),body:{consent:true,frames,exercise},signal});
  return signal.aborted||!isCurrent()?null:result;
 }finally{frames.length=0;}
}
