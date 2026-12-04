import { safeAuthNext } from './googleAuth.js';
import {useState} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../../shared/api.js';
import {queryKeys} from '../../shared/queryKeys.js';
import {needsProfileCompletion} from './profileCompletion.js';
import {requiredProfileQuery,requiredProfileError} from './requiredProfile.js';
import CompleteProfile from './CompleteProfile.jsx';
import StartupScreen from '../../shared/StartupScreen.jsx';
import ProfileLoading from './ProfileLoading.jsx';

// 보호 라우트. 세션 확인 전엔 아무것도 안 그리고(깜빡임 방지), 없으면 /login으로.
export default function RequireAuth() {
  const { loading, session } = useAuth();
  const location = useLocation();
  if (loading) return <StartupScreen />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <ProfileGate key={session.user.id}/>;
}

function ProfileGate(){
 const {user,token,signOut}=useAuth(),cache=useQueryClient();
 const [stopped,setStopped]=useState(false);
 const google=user.identities?.some(i=>i.provider==='google')||user.app_metadata?.providers?.includes('google');
 const me=useQuery(requiredProfileQuery(api,{userId:user.id,token,enabled:!!google&&!stopped}));
 function stopCheck(){setStopped(true);void cache.cancelQueries({queryKey:queryKeys.me(user.id),exact:true});}
 function retry(){if(stopped)setStopped(false);else void me.refetch();}
 if(!google)return <Outlet/>;
 if(stopped||me.isError)return <ProfileLoading mode={stopped?'stopped':'error'} message={stopped?'가입 정보 확인을 멈췄어요. 다시 확인한 뒤 계속할 수 있어요.':requiredProfileError(me.error)} onRetry={retry} onSignOut={signOut} retrying={me.isFetching}/>;
 if(me.isPending)return <ProfileLoading onCancel={stopCheck}/>;
 return needsProfileCompletion(user,me.data)?<CompleteProfile me={me.data}/>:<Outlet/>;
}

// 로그인 상태에서 /login 등에 오면 홈으로.
export function GuestOnly() {
  const { loading, session } = useAuth();
  const location = useLocation();
  if (loading) return <StartupScreen />;
  if (session) return <Navigate to={safeAuthNext(location.state?.from)} replace />;
  return <Outlet />;
}
