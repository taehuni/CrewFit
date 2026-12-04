// Live status takes precedence over an earlier observation while a new one is unavailable.
export function visionLiveFeedback({phase,paused=false,items=[],message='',observedAt=null}){
 if(paused||phase==='paused')return {label:'사진 관찰 중단',message:message||'사진 관찰이 멈췄어요. 촬영 위치와 연결을 확인한 뒤 다시 시도해 주세요.'};
 if(phase==='retrying')return {label:'분석 연결 재시도 대기',message:message||'분석 연결을 다시 확인하고 있어요. 카메라와 시간 기록은 계속돼요.'};
 if(phase==='capturing')return {label:'동작 촬영 중',message:'몸 전체와 기구가 보이게 동작을 보여 주세요.'};
 if(phase==='analyzing')return {label:'자세 관찰 확인 중',message:'피드백을 확인하고 있어요.'};
 const observation=items.find(item=>item.status==='improve')||items[0];
 if(observation){
  const time=Number.isFinite(observedAt)&&observedAt>=0?` · ${Math.floor(observedAt/60)}분 ${Math.floor(observedAt%60)}초`:'';
  return {label:`최근 관찰${time}`,message:observation.message};
 }
 return {label:'첫 관찰 대기',message:message||'몸 전체가 보이게 준비해 주세요.'};
}
