import {Link,useSearchParams} from 'react-router';
import {useCalendarStatus} from '../auth/useCalendarStatus.js';
import {useAuth,useCalendarConnection,calendarAppReturnLink,calendarConnectedPath,calendarNext,isAppReturnNonce} from '../auth/index.js';
export default function ConnectedServices(){
 const {user}=useAuth(),[params]=useSearchParams();
 const next=calendarNext(params.get('calendar_next')),rawReturn=params.get('app_return');
 const appHandoff=isAppReturnNonce(rawReturn);
 // A handoff from the app must continue on the same CrewFit account.
 const appOwnerMismatch=appHandoff&&params.get('calendar_owner')!==user.id;
 const appReturn=appHandoff&&!appOwnerMismatch?rawReturn:'';
 const {connect,link,error,busy,native,eligible,linkable,reason}=useCalendarConnection({next,appReturn});const status=useCalendarStatus();
 const connected=eligible&&!native&&status.connected;
 const planPath=next?calendarConnectedPath({next,appReturn}):'/coach?view=plans';
 const appReturnFailed=native&&params.get('calendar')==='app_return_failed';
 if(appOwnerMismatch)return <div className="connected-service-card"><div className="connected-service-body"><h3>Google Calendar</h3><p className="connected-service-error" role="alert">앱과 다른 CrewFit 계정으로 로그인되어 있어요. 웹에서 로그아웃하고 앱과 같은 계정으로 로그인한 뒤 다시 시작해 주세요.</p><a href={calendarAppReturnLink(rawReturn)}>앱으로 돌아가기</a></div></div>;
 return <div className="connected-service-card">
  <div className="connected-service-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6M17 2v6M3 11h18M8 15h3M14 15h2"/></svg></div>
  <div className="connected-service-body">
   <h3>Google Calendar</h3>
   <p>{native?'CrewFit 웹에서 연결하고, 원하는 운동 계획을 내 캘린더에 추가해요.':'선택한 운동 계획을 내 캘린더에 추가해요.'}</p>
   {appReturnFailed&&<p className="connected-service-error" role="alert">웹에서 돌아오는 요청을 확인하지 못했어요. 같은 계정으로 로그인했는지 확인하고 여기서 다시 시작해 주세요.</p>}
   {!eligible?<p className="connected-service-notice" data-tone="neutral" role="status"><strong>{linkable?'Google 연결 필요':'연결할 수 없는 계정'}</strong><span>{reason}</span></p>:!native&&<p className="connected-service-notice" data-tone={status.tone||'neutral'} role="status"><strong>{status.checking?'연결 확인 중':connected?'✓ 연결됨':status.tone==='warning'?'연결 확인 필요':'연결 안 됨'}</strong>{!connected&&<span>{status.checking?'잠시만 기다려 주세요.':status.message}</span>}</p>}
   <div className="connected-service-actions">
    {native&&(eligible||linkable)?<>
     <button type="button" className="btn btn-primary" disabled={!!busy} onClick={connect}>{busy?'웹 여는 중…':'웹에서 연결·일정 추가'}</button>
     <Link to="/coach?view=plans">저장한 계획 보기 ↗</Link>
    </>:eligible?<>
     {connected?<Link className="btn btn-primary" to={planPath}>{next?'계획으로 돌아가 일정 추가':'저장한 계획에서 일정 추가'}</Link>:<button type="button" className="btn btn-primary" disabled={!!busy||status.checking} onClick={connect}>{busy?'연결 중…':status.checking?'연결 확인 중…':'Google 캘린더 연결'}</button>}
     {connected?<button type="button" className="btn btn-ghost" disabled={!!busy} onClick={connect}>{busy?'연결 중…':'다시 연결'}</button>:<button type="button" className="btn btn-ghost" disabled={status.checking||!!busy} onClick={status.recheck}>{status.checking?'확인 중…':'연결 상태 다시 확인'}</button>}
    </>:linkable?<>
     <button type="button" className="btn btn-primary" disabled={!!busy} onClick={link}>{busy?'Google로 이동 중…':'기존 계정에 Google 연결'}</button>
     <Link to={planPath}>저장한 계획 보기 ↗</Link>
    </>:<Link to="/coach?view=plans">저장한 계획 보기 ↗</Link>}
    {appReturn&&!native&&<a href={calendarAppReturnLink(appReturn)}>앱으로 돌아가기</a>}
   </div>
   {native&&(eligible||linkable)&&<small>브라우저가 열려요. 앱과 같은 CrewFit 계정으로 로그인한 뒤 연결하고, 웹의 계획에서 일정을 추가해 주세요. 마친 뒤 ‘앱으로 돌아가기’를 누르면 이 계획으로 돌아와요.</small>}
   {!native&&eligible&&<small>CrewFit에 로그인한 것과 같은 Google 계정을 선택해 주세요. 다른 계정을 선택하면 연결을 중단하고 이 브라우저에서 로그아웃해요. 브라우저나 홈 화면 앱을 바꾸면 연결 상태를 다시 확인해 주세요.</small>}
   {!native&&!eligible&&linkable&&<small>Google 화면에서 이 계정에 연결할 Google 계정을 고르고 캘린더 권한을 허용해 주세요. 이미 다른 CrewFit 계정에 연결된 Google 계정은 사용할 수 없어요. 연결 후에도 이메일 로그인은 그대로 사용할 수 있어요.</small>}
   {error&&<p className="connected-service-error" role="alert">{error}</p>}
  </div>
 </div>;
}
