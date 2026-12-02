import {safeAuthNext} from './googleAuth.js';
import {isAppReturnNonce} from './calendarConnection.js';

// Android app → same-account web → Google → web plan → app.
// The app hands off to the fixed production web origin only. The nonce below is
// a one-time navigation binding, never a credential: it lets the app accept a
// single user-initiated return to a path it stored itself, for the same owner.
export const CALENDAR_WEB_ORIGIN='https://crewfit-akvt.onrender.com';
export const NATIVE_CALENDAR_RETURN='com.crewfit.app://auth/calendar';
export const CALENDAR_APP_RETURN_KEY='crewfit-calendar-app-return';
export const CALENDAR_APP_RETURN_TTL=30*60*1000;
export const CALENDAR_APP_RETURN_FAILED='/me/settings?calendar=app_return_failed#profile-connections';
const DEFAULT_NEXT='/coach?view=plans';

function randomNonce(source=globalThis.crypto){
 const bytes=source.getRandomValues(new Uint8Array(24));
 return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

export function beginCalendarAppReturn({storage,userId,next,now=Date.now,nonce=randomNonce()}){
 if(typeof userId!=='string'||!userId||!isAppReturnNonce(nonce))throw new Error('invalid_app_return');
 const record=JSON.stringify({nonce,userId,next:safeAuthNext(next||DEFAULT_NEXT),at:now()});
 storage.setItem(CALENDAR_APP_RETURN_KEY,record);
 // Fail closed: without the stored binding a later return could not be verified.
 if(storage.getItem(CALENDAR_APP_RETURN_KEY)!==record)throw new Error('app_return_storage');
 return nonce;
}
export function cancelCalendarAppReturn(storage,nonce){
 try{if(JSON.parse(storage.getItem(CALENDAR_APP_RETURN_KEY))?.nonce===nonce)storage.removeItem(CALENDAR_APP_RETURN_KEY);}catch{/* nothing pending */}
}
export function calendarWebHandoffUrl({nonce,userId,next}){
 const url=new URL('/me/settings',CALENDAR_WEB_ORIGIN);
 url.searchParams.set('calendar','settings');
 url.searchParams.set('calendar_next',safeAuthNext(next||DEFAULT_NEXT));
 url.searchParams.set('app_return',nonce);
 url.searchParams.set('calendar_owner',userId);
 url.hash='profile-connections';
 return url.href;
}
// Link shown on the web plan. Only the nonce travels; the destination is the
// path the app stored before opening the browser.
export function calendarAppReturnLink(nonce){
 return isAppReturnNonce(nonce)?NATIVE_CALENDAR_RETURN+'?return='+nonce:'';
}
export function isCalendarReturnLink(raw){
 try{const url=new URL(raw);return url.protocol==='com.crewfit.app:'&&url.hostname==='auth'&&url.pathname==='/calendar';}catch{return false;}
}
// Ignore unrelated/replayed links. Only a matching pending return may navigate.
export function consumeCalendarAppReturn({raw,storage,userId,now=Date.now}){
 if(!isCalendarReturnLink(raw))return null;
 const url=new URL(raw),values=url.searchParams.getAll('return'),keys=[...url.searchParams.keys()];
 let pending;try{pending=JSON.parse(storage.getItem(CALENDAR_APP_RETURN_KEY));}catch{/* invalid pending state */}
 const nonce=values.length===1?values[0]:'';
 const matches=!!pending&&isAppReturnNonce(nonce)&&pending.nonce===nonce;
 if(!matches)return null;
 // One use only: a matching link is consumed whether or not it is still valid.
 if(matches)storage.removeItem(CALENDAR_APP_RETURN_KEY);
 const time=now();
 const valid=matches&&!url.username&&!url.password&&!url.port&&!url.hash&&keys.length===1&&
  typeof userId==='string'&&!!userId&&pending.userId===userId&&Number.isFinite(pending.at)&&time>=pending.at&&time-pending.at<=CALENDAR_APP_RETURN_TTL;
 return valid?safeAuthNext(pending.next):CALENDAR_APP_RETURN_FAILED;
}
