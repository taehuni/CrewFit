import useUnsavedForm from '../../shared/useUnsavedForm.js';
import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router';
import {useQueryClient} from '@tanstack/react-query';
import {useAuth} from '../auth/index.js';
import {api} from '../../shared/api.js';
import {koreaToday} from '../../shared/calendar.js';
import CoachPage from './CoachPage.jsx';
import {starterPrompt,firstWeekLabel,starterDestination} from './starterPlan.js';
import './coach-entry.css';
import './coach-hub.css';
import '../pose/pose.css';
import './coach-workspace.css';

function StarterPlan(){
 const {user,token}=useAuth(),cache=useQueryClient(),navigate=useNavigate(),pending=useRef(null),lock=useRef(false);
 const alive=useRef(true),currentOwner=useRef(user?.id);currentOwner.current=user?.id;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const [form,setForm]=useState({sport:'걷기',goal:'운동 습관 만들기',place:'집 근처 야외',minutes:'20',weeks:'2',days:[],date:koreaToday(),time:'19:00',note:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const {leaveGuard,markSaved}=useUnsavedForm(form);
 const set=(key,value)=>setForm(old=>({...old,[key]:value}));
 // The request text keeps the server/parser format; the conversation shows only starterSummary().
 async function submit(e){e.preventDefault();if(lock.current)return;setError('');let message;try{message=starterPrompt(form);}catch(err){setError(err.message);return;}lock.current=true;setBusy(true);if(pending.current?.message!==message)pending.current={id:crypto.randomUUID(),message};const owner=user.id;try{const turn=await api('/coach/chat',{token,body:pending.current});if(!alive.current||currentOwner.current!==owner)return;
  // Same recent-conversation key as CoachPage.send; the refetch below confirms it.
  cache.setQueryData(['coach',owner,'recent'],old=>({...old,plans:old?.plans||[],turns:[...(old?.turns||[]).filter(t=>t.id!==turn.id),turn].slice(-30)}));
  void cache.invalidateQueries({queryKey:['coach',owner]});void cache.invalidateQueries({queryKey:['coach-history',owner]});
  markSaved();const next=starterDestination(turn);
  // Replace: Back returns to the coaching menu, not to an already submitted form.
  navigate(next.to,{replace:true,state:next.reviewId?{coachReviewId:next.reviewId}:null});}catch(err){if(alive.current&&currentOwner.current===owner)setError(err.message);}finally{lock.current=false;if(alive.current&&currentOwner.current===owner)setBusy(false);}}
 return <div className="coach-starter">{leaveGuard}<Link className="coach-entry-back" to="/coach">← 코칭 선택으로</Link><header><h1>어떤 시작을 해볼까요?</h1><p>하고 싶은 운동과 가능한 시간을 알려주세요.</p></header><form onSubmit={submit}><fieldset disabled={busy}><section><h2>해보고 싶은 운동</h2><div className="starter-options" role="group" aria-label="시작할 운동">{['헬스','러닝','걷기','자전거','수영','아직 모르겠어요'].map(sport=><button key={sport} type="button" aria-pressed={form.sport===sport} onClick={()=>set('sport',sport)}>{sport}</button>)}</div><div className="starter-fields"><label>시작하는 이유<select value={form.goal} onChange={e=>set('goal',e.target.value)}>{['운동 습관 만들기','기초 체력 기르기','기분 전환하기','근력 기르기','아직 정하지 않았어요'].map(x=><option key={x}>{x}</option>)}</select></label><label>운동할 장소<select value={form.place} onChange={e=>set('place',e.target.value)}>{['집 근처 야외','집 · 기구 없음','헬스장','수영장','아직 정하지 않았어요'].map(x=><option key={x}>{x}</option>)}</select></label></div></section><section><h2>나에게 맞는 일정</h2><div className="starter-fields"><label>한 번에 쓸 수 있는 시간<select value={form.minutes} onChange={e=>set('minutes',e.target.value)}>{[10,20,30,45,60].map(x=><option key={x} value={x}>{x}분</option>)}</select></label><div className="starter-period"><label>전체 계획 기간<select value={form.weeks} aria-describedby="starter-plan-period" onChange={e=>set('weeks',e.target.value)}>{[1,2,4].map(x=><option key={x} value={x}>{x}주</option>)}</select></label><p id="starter-plan-period" className="starter-scope" aria-live="polite">{firstWeekLabel(form.date,form.weeks)||'시작 날짜를 선택해 주세요'}</p></div><label>시작 날짜<input required type="date" value={form.date} min={koreaToday()} max="2100-12-31" onChange={e=>set('date',e.target.value)}/></label><label>운동 시작 시각<input required type="time" value={form.time} onChange={e=>set('time',e.target.value)}/></label></div><p className="starter-label">가능한 요일 · 여러 개 선택</p><div className="starter-days" role="group" aria-label="운동 가능한 요일">{['월','화','수','목','금','토','일'].map(day=><button type="button" key={day} aria-pressed={form.days.includes(day)} onClick={()=>set('days',form.days.includes(day)?form.days.filter(x=>x!==day):[...form.days,day])}>{day}</button>)}</div></section><section><h2>고려했으면 하는 점</h2><label>시간 제약이나 피하고 싶은 운동 등 · 선택<textarea maxLength={500} rows={3} value={form.note} onChange={e=>set('note',e.target.value)} placeholder="예: 야근이 잦아서 짧게 하고 싶어요. 달리기보다는 걷기가 좋아요."/></label></section></fieldset><div className="starter-submit"><p>선택한 내용과 최근 기록 일부가 AI에 전달돼요.</p>{error&&<p role="alert">{error}</p>}<button className="btn btn-primary" disabled={busy}>{busy?'나에게 맞는 시작을 설계하고 있어요…':'계획 제안받기 →'}</button><p role="status">{busy?'잠시만 기다려 주세요. 제안이 준비되면 바로 확인할 수 있어요.':''}</p></div></form></div>;
}
export default function CoachEntry(){
 const location=useLocation();const mode=new URLSearchParams(location.search).get('view');
 if(mode==='start')return <StarterPlan/>;
 if(mode==='chat'||mode==='plans'||location.state?.coachPrompt)return <CoachPage initialView={mode==='plans'?'plans':'conversation'}/>;
 return <CoachHub/>;
}

function HubIcon({kind}) {
 const paths={
  pose:<><path d="M8 6l2-3h4l2 3h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/></>,
  report:<><path d="M4 4v16h16M8 15l4-5 4 3 4-7"/><path d="M16 6h4v4"/></>,
  chat:<><path d="M20 11a8 8 0 0 1-8 8H5l-3 3v-9a10 10 0 0 1 18-6"/><path d="M8 9h8M8 13h5"/></>,
  plans:<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 5 2 2 5-4"/></>,
 };
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}

export function CoachHub() {
 return <div className="coach-hub">
  <header className="coach-hub-heading">
   <div><h1>코칭</h1><p>오늘 나에게 필요한 도움을 선택하세요.</p></div>
   <Link className="coach-hub-plan-shortcut" to="/coach?view=plans"><HubIcon kind="plans"/>내 계획 보기<span aria-hidden="true">↗</span></Link>
  </header>
  <div className="coach-hub-grid">
   <Link className="coach-hub-start" to="/coach?view=start">
    <div className="coach-hub-start-content">
     <span className="coach-hub-tag">새로운 시작, 새로운 루틴</span>
     <h2>내 생활에 맞는 <br/>운동 계획</h2>
     <p>하고 싶은 운동과 가능한 시간을 고르면<br className="coach-hub-desktop-break"/> 1·2·4주 계획을 제안해요.</p>
     <span className="coach-hub-primary-action">맞춤 계획 만들기 <span aria-hidden="true">→</span></span>
    </div>
   </Link>
   <Link className="coach-hub-route coach-hub-report" to="/feedback">
    <span className="coach-hub-icon"><HubIcon kind="report"/></span>
    <div className="coach-hub-route-body"><h2>운동 리포트</h2><p>내 기록을 돌아보고 다음 운동을 정해요.</p></div><span className="coach-hub-chevron" aria-hidden="true">›</span>
   </Link>
   <Link className="coach-hub-route coach-hub-chat" to="/coach?view=chat">
    <span className="coach-hub-icon"><HubIcon kind="chat"/></span>
    <div className="coach-hub-route-body"><h2>코칭 대화</h2><p>운동·식단을 물어보고 계획을 조정해요.</p></div><span className="coach-hub-chevron" aria-hidden="true">›</span>
   </Link>
   <Link className="coach-hub-route" to="/pose">
    <span className="coach-hub-icon"><HubIcon kind="pose"/></span>
    <div className="coach-hub-route-body"><h2>운동 자세 확인</h2><p>카메라로 내 움직임과 자세를 확인해요.</p></div><span className="coach-hub-chevron" aria-hidden="true">›</span>
   </Link>
  </div>
 </div>;
}
