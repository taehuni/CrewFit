const READOUTS=new Set(['depth','angle']);
const BLOCKED_REASONS=new Set(['occluded','heel-baseline']);
const blocked=item=>item.state==='unknown'&&BLOCKED_REASONS.has(item.reason);
const copy=item=>({...item});
const liveMessage=item=>item.key==='torso'?'상체 기울기가 시작 자세보다 커졌어요. 카메라를 고정하고 천천히 한 번 더 확인해 주세요.':item.message;

// Display timing is independent of the detector thresholds. Session evidence survives
// a camera interruption, but a retained live cue must never survive lost tracking.
export function createFeedbackPresentation({holdMs=3500}={}){
 const duration=Number.isFinite(holdMs)&&holdMs>=0?holdMs:3500;
 const evidence=new Map();
 let recent=null,lastTime=null;
 function resetLive(){recent=null;lastTime=null;}
 function reset(){resetLive();evidence.clear();}
 function remember(items){
  for(const item of items){
   const row=evidence.get(item.key)||{};
   const kind=item.state==='observe'?'observe':item.state==='steady'?'steady':blocked(item)?'blocked':'waiting';
   if(kind==='observe'&&item.key==='bodyLine'&&['lower','higher'].includes(item.direction)){
    row.directions??=new Set();row.directions.add(item.direction);
   }
   row[kind]=copy(item);evidence.set(item.key,row);
  }
 }
 function update({feedback,trackingReady,time,fallback=''}={}){
  const items=(feedback?.items||[]).filter(item=>!READOUTS.has(item.key)).map(copy);
  const result=(kind,message,label,item=null,held=false)=>({kind,message,label,item:item?copy(item):null,items,held});
  if(!trackingReady||!feedback?.ready||!Number.isFinite(time)||time<0||(lastTime!==null&&time<=lastTime)){
   resetLive();return result('tracking',feedback?.summary||fallback||'몸 전체가 보이도록 촬영 위치를 확인해 주세요.','기준 자세 확인');
  }
  lastTime=time;remember(items);
  const current=items.find(item=>item.state==='observe');
  if(current){recent={item:copy(current),time};return result('observe',liveMessage(current),'다음 동작에서 확인',current);}
  // A hidden body part needs repositioning; do not keep its earlier cue over that advice.
  if(recent&&items.some(item=>item.key===recent.item.key&&blocked(item)))recent=null;
  // Do not instruct the previous direction while evidence for the opposite one is gathering.
  if(recent?.item.direction&&items.some(item=>item.key===recent.item.key&&item.direction&&item.direction!==recent.item.direction))recent=null;
  if(recent&&time-recent.time<duration)return result('observe',liveMessage(recent.item),'직전에 관찰한 움직임',recent.item,true);
  recent=null;
  const unavailable=items.find(blocked);
  if(unavailable)return result('blocked',unavailable.message,'촬영 위치 확인',unavailable);
  const steady=items.find(item=>item.state==='steady');
  if(steady)return result('steady',steady.message,'움직임 관찰 중',steady);
  return result('waiting',fallback||feedback?.summary||'움직임을 이어 가면 변화를 관찰해요.','움직임 관찰 중');
 }
 function summary(){
  const limitation=item=>!item?'':item.reason==='heel-baseline'?' 일부 구간은 뒤꿈치 기준을 확보하지 못해 비교하지 못했어요.':' 일부 구간은 발이 충분히 보이지 않아 비교하지 못했어요.';
  const items=[...evidence.values()].map(row=>{
   if(row.observe){
    const message=row.directions?.size===2?'골반이 시작 자세의 몸통 선보다 위아래로 벗어나는 모습이 보였어요. 어깨부터 발목까지 몸통 선을 유지하며 움직여 보세요.':row.observe.message;
    return {...row.observe,message:`측정 중 확인한 움직임이에요. ${message}${limitation(row.blocked)}`};
   }
   if(row.steady)return {...row.steady,message:`관찰할 수 있었던 구간: ${row.steady.message}${limitation(row.blocked)}`};
   if(row.blocked){const item=row.blocked;return {...item,message:item.reason==='heel-baseline'?'뒤꿈치의 기준 자세를 확보하지 못해 들림 여부를 판단하지 못했어요. 다음 측정에서는 발 전체가 보이는 선 자세를 잠시 유지해 주세요.':`${item.label} 위치가 충분히 보이지 않아 변화를 판단하지 못했어요. 다음 측정에서는 발 전체가 보이도록 촬영 위치를 조정해 주세요.`};}
   return {...row.waiting,message:`${row.waiting.label} 변화를 비교할 운동 구간이 충분하지 않아 판단을 보류했어요. 다음 측정에서는 몸 전체가 보이도록 천천히 움직여 주세요.`};
  });
  const observed=items.some(item=>item.state==='observe'),unknown=items.some(item=>item.state==='unknown'),steady=items.some(item=>item.state==='steady'),partial=[...evidence.values()].some(row=>row.blocked);
  const text=!items.length?'자세를 비교할 관찰 결과가 아직 없어요.':observed?`관찰한 변화와 다음 동작에서 확인할 점이에요.${unknown?' 관찰이 부족한 항목과 그 이유도 확인해 주세요.':partial?' 일부 구간에서 확인하지 못한 내용도 함께 남겼어요.':''}`:unknown?steady?'확인한 항목과 판단이 어려웠던 항목을 나눠 정리했어요.':'이번 측정에서는 자세 변화를 판단할 관찰이 부족했어요. 항목별 이유를 확인해 주세요.':'관찰한 구간에서는 뚜렷한 변화 신호가 없었어요. 올바른 자세라는 판정은 아니에요.';
  return {items,summary:text};
 }
 return {update,summary,resetLive,reset};
}
