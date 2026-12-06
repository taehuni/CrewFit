import {useLayoutEffect} from 'react';
import {lockBodyScroll} from '../../shared/bodyScrollLock.js';
import useNativeSystemBars from '../../shared/useNativeSystemBars.js';
import './pose-camera-live.css';

export function useCameraFocus(active, cameraRef, phase){
 useNativeSystemBars(active ? '#111111' : null);
 useLayoutEffect(()=>{
  const camera=cameraRef.current;
  if(!active||!camera)return;
  const previous=document.activeElement,restored=[];
  // Keep the visible measurement controls in the keyboard/accessibility tree.
  for(let node=camera;node?.parentElement&&node!==document.body;node=node.parentElement){
   for(const sibling of node.parentElement.children)if(sibling!==node){restored.push([sibling,sibling.inert]);sibling.inert=true;}
  }
  const releaseScroll=lockBodyScroll(document.body);
  return()=>{
   restored.forEach(([node,value])=>{node.inert=value;});
   releaseScroll();
   if(previous?.isConnected&&!previous.closest('[inert]')&&!document.querySelector('[role="alertdialog"][aria-modal="true"]'))previous.focus?.({preventScroll:true});
  };
 },[active,cameraRef]);
 useLayoutEffect(()=>{
  const camera=cameraRef.current;
  if(!active||!camera)return;
  const visible=element=>element&&element.getClientRects().length>0&&!element.disabled;
  const focusControls=()=>{
   // Leave confirmation owns focus while its portal is open.
   if(document.querySelector('[role="alertdialog"][aria-modal="true"]'))return false;
   if(camera.isConnected&&!(camera.contains(document.activeElement)&&visible(document.activeElement))){
    const cancel=camera.querySelector('.pose-countdown button, .pose-recognition-overlay button');
    const next=visible(cancel)?cancel:Array.from(camera.querySelectorAll('button')).find(visible);
    next?.focus({preventScroll:true});
   }
   return true;
  };
  if(focusControls())return;
  // The leave-guard portal is a body child; resume after dismissal if the phase changed underneath it.
  const observer=new MutationObserver(()=>{if(focusControls())observer.disconnect();});
  observer.observe(document.body,{childList:true});
  return()=>observer.disconnect();
 },[active,cameraRef,phase]);
}

export default function PoseCameraOverlay({label,detail,metric,unit='회',feedback,notice,busy=false,switchDisabled=false,onSwitch,onFinish,children,feedbackLabel,feedbackKind,recording=false,hidden=false}){
 return <div className="pose-camera-ui" hidden={hidden}>
  <div className="pose-camera-toolbar"><div><strong>{label}</strong>{detail&&<span>{detail}</span>}</div>
   <button type="button" className="pose-camera-flip" onClick={onSwitch} disabled={busy||switchDisabled} aria-label={busy?'카메라 전환 중':'전면·후면 카메라 전환'}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8v-4m0 4h4M21 16v4m0-4h-4M4.2 7a9 9 0 0 1 15 0M19.8 17a9 9 0 0 1-15 0"/><path d="M9 9h6v6H9z"/></svg>
   </button>
  </div>
  <div className="pose-camera-readout">
   {metric!==undefined&&<div className="pose-camera-count" aria-label={`${metric}${unit}`}><strong>{metric}</strong><span>{unit}</span></div>}
   <div className="pose-camera-feedback" data-kind={busy?'tracking':feedbackKind} role="status" aria-live="polite" aria-atomic="true">{feedbackLabel&&<strong>{busy?'카메라 전환 중':feedbackLabel}</strong>}<p>{busy?'카메라를 바꾸고 있어요':feedback}</p></div>
  </div>
  <div className="pose-camera-actions">
   {notice&&<p className="pose-camera-notice" role="status">{notice}</p>}
   {recording&&<span className="pose-camera-recording">● 녹화 중</span>}
   {children}
   {onFinish&&<button type="button" className="pose-camera-finish" onClick={onFinish}><span aria-hidden="true">■</span> 종료하고 결과 보기</button>}
  </div>
 </div>;
}
