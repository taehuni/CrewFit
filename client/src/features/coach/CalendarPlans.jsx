import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth,calendarAppReturnLink} from '../auth/index.js';
import {Link} from 'react-router';
import {api} from '../../shared/api.js';
import {calendarPlanAccess,planCalendarSettingsPath} from './calendarPlanAccess.js';
import {useCalendarStatus} from '../auth/useCalendarStatus.js';
export function useCalendarPlans(){
 const {user,token,session}=useAuth(),cache=useQueryClient(),lock=useRef(false);
 const connection=useCalendarStatus();
 const [error,setError]=useState(''),[busy,setBusy]=useState(null),[confirm,setConfirm]=useState(null);
 const exports=useQuery({queryKey:['calendar-exports',user.id],queryFn:()=>api('/calendar/exports',{token}),retry:false});
 async function add(plan){if(lock.current)return;lock.current=true;setBusy(plan.id);setError('');
  try{await api('/calendar/plans/'+plan.id,{token,body:{providerToken:session?.provider_token}});await cache.invalidateQueries({queryKey:['calendar-exports',user.id]});setConfirm(null);}catch(e){setError(e.message);if([401,403].includes(e.status))connection.recheck();}finally{lock.current=false;setBusy(null);}
 }
 return {exports,error,busy,confirm,setConfirm,add,hasToken:connection.connected,connection};
}
export function CalendarPlanAction({plan,calendar}){
 const access=calendarPlanAccess(plan,calendar.exports.data,calendar.hasToken);
 if(access.mode==='saved')return <a className="btn btn-ghost calendar-added" href={access.saved.event_url} target="_blank" rel="noreferrer">✓ 캘린더에 추가됨 · 열기 ↗</a>;
 if(calendar.connection?.checking)return <span role="status">캘린더 연결 확인 중…</span>;
 // Keep this plan's date and ID so the connection flow can bring the user back here.
 if(access.mode==='connect')return <Link className="btn btn-ghost calendar-settings-link" to={planCalendarSettingsPath(plan)}>캘린더 연결 설정 ↗</Link>;
 return <div className="calendar-action">{calendar.confirm===plan.id?<div><p>{plan.scheduled_on} {plan.start_time.slice(0,5)} · {plan.minutes}분<br/>이 계획을 구글 캘린더에 추가할까요?</p><button type="button" className="btn btn-primary" aria-label={`${plan.start_time.slice(0,5)} ${plan.title} 구글 캘린더 일정 추가 확인`} disabled={!!calendar.busy} onClick={()=>calendar.add(plan)}>{calendar.busy===plan.id?'추가 중…':'일정 추가 확인'}</button><button className="btn btn-ghost" disabled={!!calendar.busy} onClick={()=>calendar.setConfirm(null)}>취소</button></div>:<button type="button" className="btn btn-ghost" aria-label={`${plan.start_time.slice(0,5)} ${plan.title} 구글 캘린더에 추가`} disabled={!!calendar.busy} onClick={()=>calendar.setConfirm(plan.id)}>구글 캘린더에 추가</button>}</div>;
}


export function CalendarPlanTools({plans,calendar,date,focusPlanId='',appReturn=''}){
 // Coming back from the connection flow opens the list for the original plan;
 // adding still requires the user's own confirmation.
 const [open,setOpen]=useState(()=>!!focusPlanId);
 const returnLink=calendarAppReturnLink(appReturn);
 return <div className="calendar-plan-tools"><button type="button" className="btn btn-ghost" aria-expanded={open} onClick={()=>setOpen(!open)}>구글 캘린더 추가 목록 <span aria-hidden="true">{open?'−':'+'}</span></button>{returnLink&&<a className="btn btn-ghost calendar-app-return" href={returnLink}>앱으로 돌아가기</a>}{open&&<section className="calendar-export-panel" aria-label={`${date} 계획을 구글 캘린더에 추가`}>{calendar.exports.isPending?<p role="status">추가 내역을 확인하고 있어요.</p>:calendar.exports.isError?<button type="button" onClick={()=>calendar.exports.refetch()}>추가 내역 다시 확인</button>:!plans.length?<p>선택한 날짜에는 저장한 계획이 없어요.</p>:plans.map(plan=><div className="calendar-export-item" key={plan.id} data-return-focus={plan.id===focusPlanId||undefined} aria-current={plan.id===focusPlanId?'true':undefined}><strong>{plan.start_time.slice(0,5)} · {plan.title}</strong>{plan.id===focusPlanId&&<small>연결을 시작한 계획</small>}<CalendarPlanAction plan={plan} calendar={calendar}/></div>)}{calendar.error&&<p role="alert">{calendar.error}</p>}{returnLink&&<p className="muted small">일정을 추가한 뒤 ‘앱으로 돌아가기’를 누르면 앱의 같은 계획으로 돌아가요.</p>}</section>}</div>;
}
