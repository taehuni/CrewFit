import {useEffect,useState} from 'react';
import ChatDock from '../features/coach/ChatDock.jsx';
import { Link, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../features/auth/index.js';
import { api } from './api.js';
import { queryKeys } from './queryKeys.js';
import { bibNumber } from './ui.jsx';
import './workspace.css';
import './quality.css';
import './device-navigation.css';
import { isMobileTrackingDevice } from '../features/tracking/device.js';
import {NotificationLink} from '../features/social/index.js';
import {MemberAvatar} from './CommunityMedia.jsx';
import NativeTrackingBanner from '../features/tracking/NativeTrackingBanner.jsx';
import {NativeTrackingProvider} from '../features/tracking/NativeTrackingStatus.jsx';

const TABS = [
  { to: '/home', paths: ['/home', '/goals'], label: '홈', d: 'M3 11.5 12 4l9 7.5M5 10v10h14V10' },
  { to: '/activities', paths: ['/activities', '/meals'], label: '기록', d: 'M4 17h3l3-9 4 12 3-7h3' },
  { to: '/feed', paths: ['/feed','/crews'], label: '커뮤니티', d: 'M8 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20c0-3 2-5 5-5s5 2 5 5M13 20c0-3 2-5 5-5s3 1 3 5' },
  { to: '/coach', paths: ['/coach', '/feedback', '/pose'], label: '코칭', d: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5' },
  { to: '/store', label: '스토어', d: 'M5 8h14l2 12H3L5 8Zm3 0V6a4 4 0 0 1 8 0v2' },
];

export function Wordmark() {
  return (
    <span className="wordmark" translate="no" aria-label="CrewFit">
      <svg className="brand-mark" viewBox="0 0 240 240" fill="none" aria-hidden="true" focusable="false">
        <use href="/crewfit-mark.svg#crewfit-symbol" />
      </svg>
      <span className="brand-word">CREWFIT</span>
    </span>
  );
}

export default function AppShell() {
  const { user, token } = useAuth();
  const me = useQuery({ queryKey: queryKeys.me(user.id), queryFn: () => api('/me', { token }) });
  return <WorkspaceFrame key={user.id} nickname={me.data?.profile?.nickname} userId={user.id} number={bibNumber(user.id)} />;
}

// 하나의 nav를 데스크톱 상단 / 모바일 하단에 배치.
export function WorkspaceFrame({ nickname, number,userId }) {
  const { pathname } = useLocation();
  const [community,setCommunity]=useState(()=>{try{return localStorage.getItem('crewfit-community')==='/crews'?'/crews':'/feed';}catch{return '/feed';}});
  useEffect(()=>{if(pathname==='/crews'||pathname==='/feed'){setCommunity(pathname);try{localStorage.setItem('crewfit-community',pathname);}catch{}}},[pathname]);
  return (
    <NativeTrackingProvider key={userId} userId={userId}><div className="workspace" data-device={isMobileTrackingDevice(navigator) ? 'mobile' : 'desktop'}>
      <a href="#main" className="skip-link">본문으로 건너뛰기</a>
      <header className="ws-header">
        <Link to="/home" className="ws-brand" aria-label="CrewFit 홈"><Wordmark /></Link>
      <nav className="ws-nav" aria-label="주요 메뉴">
        <div className="ws-nav-links">
        {TABS.map((t) => {
          const active = (t.paths || [t.to]).some(path => pathname === path || pathname.startsWith(path + '/'));
          return <Link key={t.to} to={t.to==='/feed'?community:t.to} className="ws-nav-item" aria-current={active ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.d} /></svg>
            <span>{t.label}</span>
          </Link>;
        })}
        </div>
      </nav>
        <ChatDock key={userId}/><NotificationLink/>
        <Link to="/me" className="ws-account" aria-label="내 계정 관리" aria-current={pathname === "/me" ? "page" : undefined}>
          {userId?<MemberAvatar id={userId} name={nickname||'회원'}/>:number&&<span className="ws-bib" aria-hidden="true">{number}</span>}
          <span className="ws-account-name">{nickname || '내 계정'}</span>
        </Link>
      </header>
      <main id="main" className="ws-main" tabIndex={-1}><NativeTrackingBanner key={userId} userId={userId}/>{((pathname==='/feed'||pathname.startsWith('/feed/'))||pathname.startsWith('/crews'))&&<nav className="community-tabs" aria-label="커뮤니티 메뉴"><Link to="/feed" aria-current={(pathname==='/feed'||pathname.startsWith('/feed/'))?'page':undefined}>피드</Link><Link to="/crews" aria-current={pathname.startsWith('/crews')?'page':undefined}>크루</Link></nav>}<Outlet /></main>
    </div></NativeTrackingProvider>
  );
}



