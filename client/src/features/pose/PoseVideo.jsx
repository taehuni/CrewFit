import {useEffect,useId,useRef,useState} from 'react';
import {useAuth} from '../auth/index.js';
import {api} from '../../shared/api.js';

export async function uploadPoseVideo(id,clip,token,signal){
 const response=await fetch(`${import.meta.env.VITE_API_URL||''}/api/pose/sessions/${encodeURIComponent(id)}/video`,{method:'PUT',signal,headers:{Authorization:`Bearer ${token}`,'Content-Type':clip.mimeType,'X-Video-Duration-Seconds':String(clip.durationSeconds)},body:clip.blob});
 if(!response.ok)throw new Error('영상을 보관하지 못했어요. 결과는 저장되어 있으며 다시 시도할 수 있어요.');
 return response.json();
}
const emptyVideoState=scope=>({scope,video:null,message:'',busy:null,deletionPending:false,confirming:false});
export default function PoseVideo({sessionId,compact=false}){
 const {user,token}=useAuth();
 const confirmationId=useId();
 const scope=`${user?.id||''}:${sessionId}`;
 const [state,setState]=useState(()=>emptyVideoState(scope));
 // Hide a previous account's video and confirmation during the render itself.
 const view=state.scope===scope?state:emptyVideoState(scope);
 const job=useRef(null),currentScope=useRef(scope),deleteButton=useRef(null),cancelButton=useRef(null),viewButton=useRef(null),returnFocus=useRef(null);
 currentScope.current=scope;
 const canDelete=Boolean(view.video?.url||view.deletionPending);
 function update(change){if(currentScope.current===scope)setState(previous=>({...((previous.scope===scope)?previous:emptyVideoState(scope)),...change}));}
 useEffect(()=>{
  job.current?.controller.abort();job.current=null;returnFocus.current=null;setState(emptyVideoState(scope));
  return()=>{job.current?.controller.abort();job.current=null;};
 },[scope]);
 useEffect(()=>{
  if(view.busy)return;
  if(view.confirming)cancelButton.current?.focus();
  else if(returnFocus.current?.scope===scope){
   (returnFocus.current.target==='delete'?deleteButton:viewButton).current?.focus();
   returnFocus.current=null;
  }
 },[scope,view.confirming,view.busy]);
 async function load(remove=false){
  if(!user?.id||!token||job.current||currentScope.current!==scope||(remove&&(!view.confirming||!canDelete)))return;
  const controller=new AbortController();job.current={controller,scope};
  update({busy:remove?'delete':'load',message:''});
  try{
   const data=await api(`/pose/sessions/${encodeURIComponent(sessionId)}/video`,{token,method:remove?'DELETE':'GET',signal:controller.signal});
   if(controller.signal.aborted||currentScope.current!==scope)return;
   if(remove&&!data?.deletionPending)returnFocus.current={scope,target:'view'};
   update({video:data?.video||null,deletionPending:Boolean(data?.deletionPending),confirming:remove&&Boolean(data?.deletionPending),message:data?.deletionPending?'영상 삭제를 마치지 못했어요. 삭제를 다시 시도해 주세요.':remove?'영상을 삭제했어요. 측정 결과는 유지돼요.':data?.video?'':'보관한 영상이 없거나 직접 삭제한 영상이에요.'});
  }catch{
   if(!controller.signal.aborted&&currentScope.current===scope)update({message:remove?'삭제 여부를 확인하지 못했어요. 다시 시도해 주세요.':'영상을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'});
  }finally{
   if(job.current?.controller===controller){job.current=null;update({busy:null});}
  }
 }
 function cancelDelete(){
  if(job.current||currentScope.current!==scope)return;
  returnFocus.current={scope,target:'delete'};update({confirming:false});
 }
 return <div className="pose-video-box">
  <button ref={viewButton} className="btn" disabled={!user?.id||!token||Boolean(view.busy)||view.confirming} onClick={()=>load()}>{view.busy==='load'?'확인 중…':'보관 영상 보기'}</button>
  {(!compact||view.video?.url)&&<small>본인만 재생 · 직접 삭제할 때까지 보관</small>}
  {view.video?.url&&<video key={view.video.url} src={view.video.url} controls playsInline onError={()=>update({message:'재생 링크가 만료됐을 수 있어요. 보관 영상 보기를 다시 눌러 주세요.'})}/>}
  {canDelete&&(view.confirming?<div className="pose-video-delete-confirm" role="group" aria-label="영상 삭제 확인" aria-describedby={confirmationId}>
   <p id={confirmationId}>보관한 영상을 삭제할까요?<small>영상만 삭제하며 측정 결과는 유지돼요. 삭제한 영상은 되돌릴 수 없어요.</small></p>
   <div><button ref={cancelButton} className="btn btn-ghost" disabled={Boolean(view.busy)} onClick={cancelDelete}>취소</button><button className="btn btn-ghost" disabled={Boolean(view.busy)} onClick={()=>load(true)}>{view.busy==='delete'?'삭제 중…':'삭제 확인'}</button></div>
  </div>:<button ref={deleteButton} className="btn btn-ghost" disabled={Boolean(view.busy)} onClick={()=>update({confirming:true,message:''})}>{view.deletionPending?'영상 삭제 다시 시도':'영상 삭제'}</button>)}
  {view.message&&<p role="status">{view.message}</p>}
 </div>;
}
