import GpsPhoneDialog from '../tracking/GpsPhoneDialog.jsx';
import { isMobileTrackingDevice } from '../tracking/device.js';
import {useNativeTrackingStatus} from '../tracking/NativeTrackingStatus.jsx';
import {nativeTrackingEntry} from '../tracking/nativeTrackingNotice.js';
import ActivityTimeline from './ActivityTimeline.jsx';
import ActivityMonthView from './ActivityMonthView.jsx';
import { Suspense, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, Field, SPORT_LABEL } from '../../shared/ui.jsx';
import { filterError, LIST_SPORTS, listURL } from './activityList.js';
import './activity-list.css';
import './exercise-merge.css';
import RecordTabs from '../../shared/RecordTabs.jsx';
import { GpsDraftList } from '../tracking/index.js';
import SportIcon from '../../shared/SportIcon.jsx';
import './record-polish.css';
import './record-library-polish.css';

function Filters({ filters, onFilter }) {
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState('');
  function submit(event) {
    event.preventDefault();
    const message = filterError(draft);
    setError(message);
    if (!message) onFilter(draft);
  }
  return <form className="activity-filters record-period-fields" onSubmit={submit} noValidate aria-label="운동 기록 필터">
    <Field id="filter-from" label="시작일" type="date" min="1900-01-01" max="9999-12-24" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} />
    <Field id="filter-to" label="종료일" type="date" min="1900-01-01" max="9999-12-24" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} error={error} />
    <div className="activity-filter-actions"><Button type="submit" variant="ghost">적용</Button><Button variant="ghost" onClick={() => { const empty = { sport: '', from: '', to: '' }; setDraft(empty); setError(''); onFilter(empty); }}>초기화</Button></div>
  </form>;
}

export default function ActivityListView({ filters, filterMessage, records, onFilter, month, monthLog, today, onMonthChange }) {
  const trackingStatus = useNativeTrackingStatus();
  const gpsEntry = nativeTrackingEntry(trackingStatus);
  const [phoneGuide, setPhoneGuide] = useState(false);
  const returnTo = listURL(filters);
  const items = records.data?.pages.flatMap(page => page.items) || [];
  const filtered = Boolean(filters.sport || filters.from || filters.to);
  const nextLock = useRef(false);
  const history = useRef(null);
  function showCalendarRecords(next) {
    onFilter(next);
    requestAnimationFrame(() => {
      history.current?.focus({ preventScroll: true });
      history.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  }
  async function more() {
    if (nextLock.current || records.isFetching) return;
    nextLock.current = true;
    try { await records.fetchNextPage(); } finally { nextLock.current = false; }
  }
  return <div className="activity-library">
    {phoneGuide && <GpsPhoneDialog onClose={() => setPhoneGuide(false)}/>}
    <header className="activity-library-heading"><h1>운동 기록</h1>
      <RecordTabs active="activities" />
    </header>
    <div className="record-entry-grid">
      <Link className="record-entry record-entry-gps" to="/activities/track" onClick={e => { if (!isMobileTrackingDevice(navigator)) { e.preventDefault(); setPhoneGuide(true); } }}>
        <span className="record-entry-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>
        <div className="record-entry-copy">{['done','waiting','running'].includes(trackingStatus)&&<span className="record-entry-tag">{gpsEntry.tag}</span>}<strong>{gpsEntry.title}</strong></div><span className="record-entry-arrow" aria-hidden="true">›</span>
      </Link>
      <Link className="record-entry record-entry-manual" to="/activities/new" state={{activitiesReturnTo:returnTo}}>
        <span className="record-entry-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M15 3l6 6M11 13l-1 4 4-1 8-8a2 2 0 0 0-6-6l-5 11Z"/></svg></span>
        <div className="record-entry-copy"><strong>직접 기록하기</strong></div><span className="record-entry-arrow" aria-hidden="true">›</span>
      </Link>
    </div>
    {!filterMessage && monthLog && <ActivityMonthView month={month} log={monthLog} today={today} filters={filters} onMonthChange={onMonthChange} onFilter={showCalendarRecords}/>}
    <div className="record-sport-filters" role="group" aria-label="종목 빠른 선택">{['',...LIST_SPORTS].map(sport=><button type="button" key={sport} aria-pressed={filters.sport===sport} onClick={()=>onFilter({...filters,sport})}>{sport&&<SportIcon sport={sport}/>}<span>{SPORT_LABEL[sport]||'전체'}</span></button>)}</div>
    <section className="record-date-filter" aria-label="기간으로 찾기"><Filters key={returnTo} filters={filters} onFilter={onFilter} /></section>
    <section ref={history} tabIndex={-1} id="activity-history" className="activity-library-results" aria-label="운동 기록 목록" aria-busy={records.isFetching}>
      <div className="activity-library-caption"><h2>{filters.from && filters.from === filters.to ? `${Number(filters.from.slice(5,7))}월 ${Number(filters.from.slice(8))}일 기록` : filters.from || filters.to ? '선택한 기간의 기록' : '전체 기록'}</h2><span role="status">{!filterMessage && records.data ? items.length + '개' + (records.hasNextPage ? ' · 더 있음' : '') : ''}</span></div>
      {filterMessage ? <p className="activity-list-message" role="alert">{filterMessage}</p>
        : records.isPending ? <p className="activity-list-message" role="status">운동 기록을 불러오고 있어요.</p>
        : !records.data && records.isError ? <div className="activity-list-message" role="alert"><p>기록을 불러오지 못했어요.</p><Button variant="ghost" onClick={() => records.refetch()}>다시 불러오기</Button></div>
        : <>
          {items.length ? <ActivityTimeline items={items} returnTo={returnTo}/> : <div className="activity-list-message"><h2>{filtered ? '조건에 맞는 기록이 없어요.' : '아직 운동 기록이 없어요.'}</h2><p>{filtered ? '종목이나 날짜 범위를 바꿔 확인해 보세요.' : '첫 운동을 기록하면 이곳에 차곡차곡 모입니다.'}</p>
            {filtered ? <Button variant="ghost" onClick={() => onFilter({ sport: '', from: '', to: '' })}>전체 기록 보기</Button> : <Link className="btn btn-ghost" to="/activities/new" state={{ activitiesReturnTo: returnTo }}>첫 운동 기록하기</Link>}</div>}
          {records.isError && records.data && <div className="activity-list-message" role="alert"><p>{records.isFetchNextPageError ? '다음 기록을 불러오지 못했어요. 현재 목록은 유지됩니다.' : '최신 기록을 확인하지 못했어요. 이전 조회 결과입니다.'}</p>
            <Button variant="ghost" disabled={records.isFetching} onClick={records.isFetchNextPageError ? more : () => records.refetch()}>다시 불러오기</Button></div>}
          {records.hasNextPage && !records.isFetchNextPageError && <Button className="activity-list-more" variant="ghost" disabled={records.isFetching} onClick={more}>{records.isFetchingNextPage ? '불러오는 중…' : '더 보기'}</Button>}
        </>}
    </section>
    <Suspense fallback={<p>보관한 측정 확인 중…</p>}><GpsDraftList /></Suspense>
    <nav className="record-history-tools" aria-label="기록 관리"><Link to="/pose#pose-history-title">자세 결과</Link><Link to="/activities/exercises" state={{activitiesReturnTo:returnTo}}>운동명 관리</Link></nav>
  </div>;
}
