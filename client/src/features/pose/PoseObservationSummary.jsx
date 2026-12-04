export default function PoseObservationSummary({feedback}){
 return <div className="pose-observation-summary">
  <h3>측정 중 관찰 결과</h3>
  <p>{feedback?.summary}</p>
  {feedback?.items?.map(item=><article key={item.key} data-state={item.state}>
   <div><strong>{item.label}</strong><span>{item.state==='observe'?'확인할 변화':item.state==='steady'?'변화 신호 없음':'판단 어려움'}</span></div>
   <p>{item.message}</p>
  </article>)}
 </div>;
}
