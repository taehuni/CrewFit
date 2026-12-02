import {safeAuthNext} from './googleAuth.js';

export const CALENDAR_SCOPE='https://www.googleapis.com/auth/calendar.events.owned';
const APP_RETURN=/^[A-Za-z0-9_-]{22,64}$/;

export function calendarAccountAccess(user){
 const eligible=Boolean(user?.identities?.some(identity=>identity.provider==='google'));
 if(eligible)return {eligible:true,linkable:false,reason:''};
 // Only an email account the user is signed in to may add Google to itself.
 const linkable=Boolean(user?.id&&user?.identities?.some(identity=>identity.provider==='email'));
 return {eligible:false,linkable,reason:linkable
  ?'이메일로 가입한 계정이라 아직 Google이 연결되어 있지 않아요. 기존 계정에 Google을 연결하면 웹과 앱 모두 캘린더를 사용할 수 있어요. 연결해도 저장한 운동 계획과 기록은 그대로예요.'
  :'웹과 앱 모두 현재 CrewFit 계정에 Google 로그인 연결이 필요해요. 저장한 운동 계획은 계속 이용할 수 있어요.'};
}
export function validCalendarRequest(request,userId,now=Date.now()){
 return !!request && request.userId===userId && Number.isFinite(request.at) && now>=request.at && now-request.at<=900000;
}
export function isAppReturnNonce(value){return typeof value==='string'&&APP_RETURN.test(value);}
// A destination inside CrewFit only. Unknown or external values are dropped
// instead of silently becoming /home.
export function calendarNext(value){
 if(typeof value!=='string'||!value)return '';
 const safe=safeAuthNext(value);
 return safe==='/home'&&!value.startsWith('/home')?'':safe;
}
export function calendarRedirect(origin,userId,now=Date.now(),{link=false,next='',appReturn=''}={}){
 const url=new URL('/auth/google',origin);
 url.searchParams.set('calendar','1');
 // Return context only, never credentials. iOS PWA may return in Safari where
 // the initiating sessionStorage does not exist. Actual session/Google owner
 // must still match this ID before the server verifies calendar permission.
 url.searchParams.set('calendar_user',userId);
 url.searchParams.set('calendar_at',String(now));
 if(link)url.searchParams.set('calendar_link','1');
 const destination=calendarNext(next);
 if(destination)url.searchParams.set('calendar_next',destination);
 if(isAppReturnNonce(appReturn))url.searchParams.set('app_return',appReturn);
 return url.href;
}
export function calendarRequestFromUrl(href){
 const url=new URL(href),userId=url.searchParams.get('calendar_user'),time=url.searchParams.get('calendar_at');
 if(url.searchParams.get('calendar')!=='1'||(!url.searchParams.has('calendar_user')&&!url.searchParams.has('calendar_at')))return null;
 return {userId,at:time&&/^\d+$/.test(time)?Number(time):NaN};
}
// Non-secret navigation context that survives the OAuth round trip.
export function calendarReturnContext(href){
 const url=new URL(href),appReturn=url.searchParams.get('app_return');
 return {link:url.searchParams.get('calendar_link')==='1',next:calendarNext(url.searchParams.get('calendar_next')),appReturn:isAppReturnNonce(appReturn)?appReturn:''};
}
export function calendarReturnRequest(stored,returned,userId,now=Date.now()){
 // Explicit URL context must match; do not silently fall back after tampering.
 const request=returned||stored;
 return validCalendarRequest(request,userId,now)?request:null;
}
export function calendarReturnProblem({calendar,authLink,stored,returned,session},now=Date.now()){
 if(session?.user?.id&&stored?.rejectedUserId===session.user.id)return stored.problem==='invalid_request'?'invalid_request':'account_mismatch';
 if(!calendar||!authLink.present||authLink.error||!session?.user?.id)return null;
 const request=returned||stored;
 if(request?.userId&&request.userId!==session.user.id)return 'account_mismatch';
 return validCalendarRequest(request,session.user.id,now)?null:'invalid_request';
}
export async function verifyCalendarConnection(api,session){
 if(!session?.provider_token)return {connected:false,reason:'구글 캘린더를 연결해 주세요.'};
 return api('/calendar/connection',{token:session.access_token,body:{providerToken:session.provider_token}});
}
// After linkIdentity, read the account again instead of trusting the callback:
// the same signed-in owner must now carry a Google identity.
export async function verifyLinkedGoogle(auth,ownerId){
 try{
  const {data,error}=await auth.getUser();
  if(error||!data?.user)return 'session_expired';
  if(data.user.id!==ownerId)return 'account_mismatch';
  return data.user.identities?.some(identity=>identity.provider==='google')?null:'not_linked';
 }catch{return 'unreachable';}
}
const EXPIRED=['flow_state_expired','flow_state_not_found','bad_oauth_state','bad_oauth_callback','bad_code_verifier','session_expired','session_not_found','refresh_token_not_found','otp_expired','invalid_request'];
export function calendarProblemMessage(code,{link=false}={}){
 const kept=' 지금 계정과 저장한 기록·계획은 그대로예요.';
 if(code==='manual_linking_disabled')return '지금은 서비스 설정상 기존 계정에 Google을 연결할 수 없어요.'+kept+' 관리자에게 Google 계정 연결을 요청해 주세요.';
 if(code==='identity_already_exists')return '선택한 Google 계정은 이미 다른 CrewFit 계정에 연결되어 있어요. 두 계정은 합쳐지지 않아요.'+kept+' 다른 Google 계정을 선택해 다시 연결해 주세요.';
 if(['access_denied','user_cancelled','consent_required'].includes(code))return (link?'Google 연결을 취소했어요.':'캘린더 연결을 취소했어요.')+kept+' 필요할 때 다시 연결할 수 있어요.';
 if(EXPIRED.includes(code))return '연결 요청이 만료됐어요.'+kept+' 연결 설정에서 다시 시작해 주세요.';
 if(code==='account_mismatch')return '연결을 시작한 CrewFit 계정과 지금 로그인한 계정이 달라요. 처음 시작한 계정으로 로그인해 다시 연결해 주세요.';
 if(code==='not_linked')return 'Google 연결이 완료되지 않았어요.'+kept+' 연결 설정에서 다시 시도해 주세요.';
 if(code==='unreachable')return '연결 결과를 확인하지 못했어요. 네트워크를 확인한 뒤 다시 확인해 주세요.';
 return link?'Google 연결을 완료하지 못했어요.'+kept+' 연결 설정에서 다시 시도해 주세요.':'캘린더 연결이 취소되었거나 완료되지 않았어요. 같은 CrewFit 계정으로 연결 설정에서 다시 시작해 주세요.';
}
export function calendarSettingsPath({next='',appReturn='',owner='',status='settings'}={}){
 const url=new URL('/me/settings','https://crewfit.invalid');
 url.searchParams.set('calendar',status);
 const destination=calendarNext(next);
 if(destination)url.searchParams.set('calendar_next',destination);
 if(isAppReturnNonce(appReturn)&&typeof owner==='string'&&owner){url.searchParams.set('app_return',appReturn);url.searchParams.set('calendar_owner',owner);}
 return url.pathname+url.search+'#profile-connections';
}
// Where a verified connection continues: the original plan (keeping the
// app-return nonce for the Android handoff), or the settings status.
export function calendarConnectedPath({next='',appReturn=''}={}){
 const destination=calendarNext(next);
 if(!destination)return '/me/settings?calendar=connected#profile-connections';
 const url=new URL(destination,'https://crewfit.invalid');
 if(isAppReturnNonce(appReturn))url.searchParams.set('app_return',appReturn);
 return url.pathname+url.search+url.hash;
}
