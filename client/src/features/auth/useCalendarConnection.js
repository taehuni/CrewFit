import {useRef,useState} from 'react';
import {useAuth} from './AuthContext.jsx';
import {supabase} from '../../shared/supabaseClient.js';
import {Capacitor} from '@capacitor/core';
import {CALENDAR_SCOPE,calendarRedirect,calendarAccountAccess,calendarProblemMessage} from './calendarConnection.js';
import {beginCalendarAppReturn,calendarWebHandoffUrl,cancelCalendarAppReturn} from './calendarAppReturn.js';

const REQUEST_KEY='crewfit-calendar-connect';
export function useCalendarConnection({next='',appReturn=''}={}){
 const {user}=useAuth(),lock=useRef(false);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const native=Capacitor.isNativePlatform();
 const {eligible,linkable,reason}=calendarAccountAccess(user);
 async function openWeb(){
  if(!eligible&&!linkable){setError(reason);return;}
  if(lock.current)return;lock.current=true;setBusy('web');setError('');
  let nonce;
  try{
   nonce=beginCalendarAppReturn({storage:localStorage,userId:user.id,next:next||'/coach?view=plans'});
   const {Browser}=await import('@capacitor/browser');
   await Browser.open({url:calendarWebHandoffUrl({nonce,userId:user.id,next:next||'/coach?view=plans'})});
  }catch{if(nonce)cancelCalendarAppReturn(localStorage,nonce);setError('웹을 열지 못했어요. 연결 상태를 확인한 뒤 다시 눌러 주세요.');}
  finally{lock.current=false;setBusy(false);}
 }
 // kind 'google': existing Google account re-consents to calendar access.
 // kind 'link': the signed-in email account adds a Google identity to itself.
 // Both start only from an explicit button press.
 async function start(kind){
  if(kind==='google'&&!eligible){setError(reason);return;}
  if(kind==='link'&&!linkable){setError(eligible?'':reason);return;}
  if(lock.current)return;lock.current=true;setBusy(kind);setError('');
  try{
   const at=Date.now();
   try{sessionStorage.setItem(REQUEST_KEY,JSON.stringify({userId:user.id,at}));}catch{/* URL context also supports storage-restricted browser returns. */}
   const redirectTo=calendarRedirect(location.origin,user.id,at,{link:kind==='link',next,appReturn});
   const result=kind==='link'
    ?await supabase.auth.linkIdentity({provider:'google',options:{redirectTo,scopes:CALENDAR_SCOPE,queryParams:{prompt:'consent'}}})
    :await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo,scopes:CALENDAR_SCOPE,queryParams:{prompt:'consent',login_hint:user.email||''}}});
   if(result.error)throw result.error;
  }catch(failure){
   try{sessionStorage.removeItem(REQUEST_KEY);}catch{}
   setError(kind==='link'?calendarProblemMessage(failure?.code||(failure?.name==='AuthSessionMissingError'?'session_not_found':''),{link:true}):'캘린더 연결을 시작하지 못했어요. 다시 시도해 주세요.');
  }finally{lock.current=false;setBusy(false);}
 }
 return {connect:native?openWeb:()=>start('google'),link:()=>start('link'),openWeb,error,busy,native,eligible,linkable,reason};
}
