import GpsPhoneDialog from './GpsPhoneDialog.jsx';
import { isMobileTrackingDevice } from './device.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/index.js';
import { createClient } from '@supabase/supabase-js';
import { queryKeys } from '../../shared/queryKeys.js';
import { SPORT_LABEL } from '../../shared/ui.jsx';
import { createTracker, TRACKING_SPORTS } from './tracking.js';
import { saveGpsDraft, finalizeGpsDraft } from './drafts.js';
import TrackingResultView from './TrackingResultView.jsx';
import TrackingDiscardDialog from './TrackingDiscardDialog.jsx';
import SportIcon from '../../shared/SportIcon.jsx';
import useLeaveGuard from '../../shared/useLeaveGuard.jsx';
import './tracking.css';
import NativeTrackingPage from './NativeTrackingPage.jsx';
import { isNativeTracking } from './nativeTracking.js';
export default function TrackingPage() {
  const { user } = useAuth();
  const navigate = useNavigate(), [params] = useSearchParams();
  if (isNativeTracking()) return <NativeTrackingPage key={user.id} />;
  if (!isMobileTrackingDevice(navigator)) return <GpsPhoneDialog sport={params.get('sport')} onClose={() => navigate('/activities', { replace: true })}/>;
  return <MobileTrackingPage key={user.id}/>;
}
function MobileTrackingPage() {
  const { user, token } = useAuth(), cache = useQueryClient(), navigate = useNavigate(), [params] = useSearchParams();
  const [sport, setSport] = useState(TRACKING_SPORTS.includes(params.get('sport')) ? params.get('sport') : '');
  const [track, setTrack] = useState({ status: 'idle', points: [], elapsed: 0, distance: 0, message: '', awake: false });
  const [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [discard, setDiscard] = useState(false);
  const tracker = useRef(null), lock = useRef(false), savedId = useRef(null), measurementId = useRef(null), kept = useRef(false), discardConfirmed = useRef(false);
  const mounted = useRef(false);
  const active = track.status === 'waiting' || track.status === 'running';
  const waiting = track.status === 'waiting', running = track.status === 'running';
  useEffect(() => {
    mounted.current = true;
    const engine = createTracker({ geo: navigator.geolocation, wakeLock: navigator.wakeLock, onChange: setTrack }); tracker.current = engine;
    const timer = setInterval(() => engine.tick(), 1000);
    return () => { mounted.current = false; clearInterval(timer); engine.dispose(); };
  }, [user.id]);
  useEffect(() => {
    const hide = () => { if (document.hidden && active) tracker.current.stop(waiting ? '화면을 벗어나 위치 확인을 취소했어요. 다시 시도해 주세요.' : '화면이 숨겨져 측정을 종료했어요. 수집된 구간을 저장해 주세요.'); };
    document.addEventListener('visibilitychange', hide); return () => document.removeEventListener('visibilitychange', hide);
  }, [active, waiting]);
  const guardDialog = useLeaveGuard(() => !discardConfirmed.current && (active || Boolean(track.points.length && !savedId.current && !kept.current)), waiting ? '화면을 나가면 위치 확인을 취소해요. 나갈까요?' : active ? '화면을 나가면 GPS 측정이 끝나고 저장하지 않은 경로는 사라져요. 나갈까요?' : '아직 저장하지 않은 측정 결과가 있어요. 저장하지 않고 나갈까요?');
  async function save(later = false) {
    if (lock.current || !token) return; lock.current = true; setBusy(true); setError('');
    // Keep both writes tied to the account that started saving.
    const capturedToken = token;
    const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY,
      { accessToken: async () => capturedToken });
    try {
      if (!measurementId.current) measurementId.current = crypto.randomUUID();
      if (!kept.current) {
        await saveGpsDraft(db, measurementId.current, sport, track, note);
        if (!mounted.current) return;
        kept.current = true;
      }
      if (!later && !savedId.current) {
        const id = await finalizeGpsDraft(db, measurementId.current, note);
        if (!mounted.current) return;
        savedId.current = id;
      }
      await cache.invalidateQueries({ queryKey: queryKeys.gpsDraftsRoot(user.id) });
      if (!mounted.current) return;
      if (later) { navigate('/activities', { replace: true }); return; }
      await Promise.all([cache.invalidateQueries({ queryKey: queryKeys.activitiesRoot(user.id) }), cache.invalidateQueries({ queryKey: queryKeys.dashboardRoot(user.id) }), cache.invalidateQueries({ queryKey: queryKeys.attachmentChoices(user.id) }), cache.invalidateQueries({ queryKey: queryKeys.memberRoot(user.id) })]);
      if (!mounted.current) return;
      navigate(`/activities/${savedId.current}`, { replace: true });
    } catch (cause) { if (mounted.current) setError(cause.message); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  const seconds = Math.floor(track.elapsed / 1000);
  const canSave = track.points.length >= 2 && track.elapsed >= 1000;
  if (track.status === 'done') return <main className="tracking-page tracking-result">
    {guardDialog}
    <TrackingResultView track={track} sport={sport} note={note} onNoteChange={setNote}
      onBack={() => navigate('/activities')} onDiscard={() => setDiscard(true)}
      onSave={() => save(false)} onKeep={() => save(true)} busy={busy}
      saveDisabled={!canSave} keepDisabled={Boolean(savedId.current) || !canSave} noteDisabled={kept.current}
      noteReadOnlyReason={kept.current ? '계정에 보관된 메모예요. 운동 기록 저장을 마친 뒤 수정할 수 있어요.' : undefined}>
      {error && kept.current && !savedId.current && <p role="status">측정은 계정에 보관됐어요. 기록 저장을 다시 시도해 주세요.</p>}
      {error && savedId.current && <Link to={`/activities/${savedId.current}`}>저장된 운동 기록 확인</Link>}
      {track.message && !['GPS 수집 중', '측정을 종료했어요. 기록을 저장해 주세요.'].includes(track.message) && <p role="status">{track.message}</p>}
      {!canSave && <p className="tracking-notice">이동 경로가 부족해 저장할 수 없어요. 야외에서 다시 측정해 주세요.</p>}
      {error && <div role="alert"><p>{error}</p><a href="/activities" target="_blank" rel="noreferrer">새 탭에서 운동 목록 확인</a></div>}
    </TrackingResultView>
    {discard && <TrackingDiscardDialog kept={kept.current} busy={busy} onCancel={() => setDiscard(false)} onConfirm={() => { discardConfirmed.current = true; navigate('/activities', { replace: true }); }}/>}
  </main>;
  return <main className={`tracking-page ${running ? 'tracking-active' : waiting ? 'tracking-preparing' : track.status === 'done' ? 'tracking-result' : ''}`}>
    {guardDialog}
    <header className="measurement-heading"><h1>{waiting ? '현재 위치 찾는 중' : track.status === 'idle' ? 'GPS 측정' : `${SPORT_LABEL[sport]} ${running ? '측정 중' : '측정 결과'}`}</h1></header>
    {track.status === 'idle' && <><fieldset className="tracking-sports"><legend>운동 선택</legend>{TRACKING_SPORTS.map(value=><label key={value} data-selected={sport===value}><input type="radio" name="tracking-sport" value={value} checked={sport===value} onChange={()=>setSport(value)} /><SportIcon sport={value}/><strong>{SPORT_LABEL[value]}</strong></label>)}</fieldset>
      <div className="measurement-prep"><p>야외에서 이용해 주세요. 위치가 확인되면 운동 시간과 경로 기록을 시작해요.</p><p><strong>화면을 잠그거나 다른 앱으로 이동하면 측정이 끝나요.</strong> 새로고침하거나 나가기 전에는 저장해 주세요.</p></div>
      <button className="btn btn-primary" disabled={!sport} onClick={() => { setError(''); measurementId.current = crypto.randomUUID(); kept.current = false; tracker.current.start(sport); }}>{sport ? `${SPORT_LABEL[sport]} 위치 확인 후 시작` : '종목을 선택해 주세요'}</button><Link className="tracking-secondary" to="/activities">기록 목록으로</Link></>}
    {waiting && <><div className="tracking-location-prep" role="status"><p>{track.message}</p><p className="tracking-help">탁 트인 야외에서 이 화면을 켜 두세요.</p></div><button className="btn btn-ghost" onClick={() => tracker.current.stop()}>취소</button></>}
    {running && <dl className="tracking-metrics"><div><dt>운동 시간</dt><dd>{String(Math.floor(seconds / 3600)).padStart(2, '0')}:{String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</dd></div><div><dt>이동 거리</dt><dd>{(track.distance / 1000).toFixed(2)} <small>km</small></dd></div></dl>}
    {!waiting && track.message && !['GPS 수집 중','측정을 종료했어요. 기록을 저장해 주세요.'].includes(track.message) && <p role="status">{track.message}</p>}
    {running && <><p>{track.awake ? '화면을 잠그거나 다른 앱으로 이동하면 측정이 끝나요.' : '화면이 자동으로 꺼지지 않게 켜 두고, 이 화면에 머물러 주세요.'}</p><button className="btn btn-primary" onClick={() => tracker.current.stop()}>측정 종료</button></>}
    {error && <div role="alert"><p>{error}</p><a href="/activities" target="_blank" rel="noreferrer">새 탭에서 운동 목록 확인</a></div>}
  </main>;
}
