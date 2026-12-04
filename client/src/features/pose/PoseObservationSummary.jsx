export default function PoseObservationSummary({feedback}){
 return <div className="pose-observation-summary">
  <h3>측정 중 관찰 결과</h3>
  <p>{feedback?.summary}</p>
  {feedback?.items?.map(item=><article key={item.key} data-state={item.state}>
   <div><strong>{item.label}</strong><span>{item.state==='observe'?'확인해 보세요':item.state==='steady'?'관찰됨':'확인 어려움'}</span></div>
   <p>{item.message}</p>
  </article>)}
 </div>;
}
