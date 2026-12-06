import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@supabase/supabase-js';
import { useAuth } from '../auth/index.js';
import { queryKeys } from '../../shared/queryKeys.js';
import { SPORT_LABEL } from '../../shared/ui.jsx';
import useLeaveGuard from '../../shared/useLeaveGuard.jsx';
import useNativeSystemBars from '../../shared/useNativeSystemBars.js';
import { TRACKING_SPORTS } from './tracking.js';
import { nativeTracking } from './nativeTracking.js';
import { emptyNativeTrack } from './nativeTrackingClient.js';
import { saveGpsDraft, finalizeGpsDraft, loadGpsDraft } from './drafts.js';
import TrackingResultView from './TrackingResultView.jsx';
import TrackingDiscardDialog from './TrackingDiscardDialog.jsx';
import SportIcon from '../../shared/SportIcon.jsx';
import LiveRouteMap from './LiveRouteMap.jsx';
import './native-tracking.css';

export default function NativeTrackingPage() {
  const { user, token } = useAuth(), cache = useQueryClient(), navigate = useNavigate(), [params] = useSearchParams();
  const [sport, setSport] = useState(TRACKING_SPORTS.includes(params.get('sport')) ? params.get('sport') : '');
  const [track, setTrack] = useState(emptyNativeTrack), [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [snapshotError, setSnapshotError] = useState('');
  const [restoredSession, setRestoredSession] = useState(null), [restoreError, setRestoreError] = useState(false), [restoreAttempt, setRestoreAttempt] = useState(0);
  const [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [discard, setDiscard] = useState(false);
  const mounted = useRef(false), lock = useRef(false), polling = useRef(false), revision = useRef(0);
  const kept = useRef(false), savedId = useRef(null), discardConfirmed = useRef(false);
  const active = track.status === 'waiting' || track.status === 'running';
  const waiting = track.status === 'waiting', running = track.status === 'running';
  useNativeSystemBars(running ? '#182e25' : '#f5f7f4');
  const guardDialog = useLeaveGuard(() => !discardConfirmed.current && Boolean(note.trim()) && !kept.current,
    '경로는 기기에 남지만 작성 중인 메모는 사라져요. 이 화면에서 나갈까요?');

  async function refresh() {
    if (!mounted.current || polling.current || lock.current || document.hidden) return;
    polling.current = true;
    const current = revision.current;
    try {
      const result = await nativeTracking.snapshot(user.id);
      if (mounted.current && current === revision.current && !document.hidden) { setTrack(result); setReady(true); setSnapshotError(''); }
    } catch (cause) {
      if (mounted.current && current === revision.current && !document.hidden) { setReady(false); setSnapshotError(cause.message); }
    } finally { polling.current = false; }
  }
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = setInterval(refresh, 1000);
    const visibilityChanged = () => { setVisible(!document.hidden); void refresh(); };
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => { mounted.current = false; revision.current++; clearInterval(timer); document.removeEventListener('visibilitychange', visibilityChanged); };
  }, [user.id]);

  useEffect(() => {
    if (track.status !== 'done' || !token || restoredSession === track.sessionId) return;
    let disposed = false;
    const capturedToken = token, sessionId = track.sessionId;
    const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY,
      { accessToken: async () => capturedToken });
    setRestoreError(false);
    // A previous visit may have saved the draft but failed before clearing the local result.
    // Recover its memo before allowing finalize, whose note argument updates the stored memo.
    loadGpsDraft(db, user.id, sessionId).then(draft => {
      if (disposed || !mounted.current) return;
      kept.current = Boolean(draft);
      savedId.current = draft?.finalized_at && draft?.activity_id ? String(draft.activity_id) : null;
      setNote(draft?.note || '');
      setRestoredSession(sessionId);
    }).catch(() => { if (!disposed && mounted.current) setRestoreError(true); });
    return () => { disposed = true; };
  }, [track.status, track.sessionId, user.id, token, restoredSession, restoreAttempt]);

  async function action(kind) {
    if (lock.current || !ready) return;
    lock.current = true; revision.current++; setBusy(true); setError('');
    try {
      const result = kind === 'start'
        ? await nativeTracking.start(user.id, crypto.randomUUID(), sport)
        : await nativeTracking.stop(user.id);
      if (!mounted.current) return;
      if (kind === 'start') { kept.current = false; savedId.current = null; discardConfirmed.current = false; setDiscard(false); setNote(''); }
      setTrack(result);
    } catch (cause) { if (mounted.current) setError(cause.message); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  async function save(later) {
    if (lock.current || !token || !ready || !canSave || restoredSession !== track.sessionId) return;
    lock.current = true; revision.current++; setBusy(true); setError('');
    // The client keeps this operation tied to its original account, even after a session switch.
    const capturedToken = token;
    const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY,
      { accessToken: async () => capturedToken });
    try {
      if (!kept.current) {
        await saveGpsDraft(db, track.sessionId, track.sport, track, note);
        if (!mounted.current) return;
        kept.current = true;
      }
      if (!later && !savedId.current) {
        const id = await finalizeGpsDraft(db, track.sessionId, note);
        if (!mounted.current) return;
        savedId.current = id;
      }
      await cache.invalidateQueries({ queryKey: queryKeys.gpsDraftsRoot(user.id) });
      if (!later) await Promise.all([
        queryKeys.activitiesRoot(user.id), queryKeys.dashboardRoot(user.id),
        queryKeys.attachmentChoices(user.id), queryKeys.memberRoot(user.id),
      ].map(queryKey => cache.invalidateQueries({ queryKey })));
      if (!mounted.current) return;
      await nativeTracking.clear(user.id, track.sessionId);
      if (!mounted.current) return;
      discardConfirmed.current = true;
      navigate(later ? '/activities' : `/activities/${savedId.current}`, { replace: true });
    } catch {
      if (mounted.current) setError('저장 완료를 확인하지 못했어요. 기기의 측정 결과는 유지됩니다. 다시 시도해 주세요.');
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  async function discardLocal() {
    if (lock.current) return;
    lock.current = true; revision.current++; setBusy(true); setError('');
    try {
      await nativeTracking.clear(user.id, track.sessionId);
      if (!mounted.current) return;
      discardConfirmed.current = true;
      navigate('/activities', { replace: true });
    } catch (cause) { if (mounted.current) setError(cause.message); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  const seconds = Math.floor(track.elapsed / 1000), canSave = track.status === 'done' && track.points.length >= 2 && track.elapsed >= 1000;
  if (track.status === 'done') return <section className="tracking-page native-tracking tracking-result">
    {guardDialog}
    <TrackingResultView track={track} sport={track.sport} note={note} onNoteChange={setNote}
      onBack={() => navigate('/activities')} onDiscard={() => { setError(''); setDiscard(true); }}
      onSave={() => save(false)} onKeep={() => save(true)} busy={busy}
      saveDisabled={!canSave || !ready || restoredSession !== track.sessionId}
      keepDisabled={Boolean(savedId.current) || !canSave || !ready || restoredSession !== track.sessionId}
      noteDisabled={kept.current || restoredSession !== track.sessionId}
      noteReadOnlyReason={restoredSession !== track.sessionId ? '보관된 메모를 확인한 뒤 수정할 수 있어요.' : kept.current ? '계정에 보관된 메모예요. 운동 기록 저장을 마친 뒤 수정할 수 있어요.' : undefined}>
      {error && !discard && kept.current && !savedId.current && <p role="status">측정은 계정에 보관됐어요. 기록 저장을 다시 시도해 주세요.</p>}
      {error && !discard && savedId.current && <Link to={`/activities/${savedId.current}`}>저장된 운동 기록 확인</Link>}
      {restoredSession !== track.sessionId && <div role={restoreError ? 'alert' : 'status'}><p>{restoreError ? '보관한 메모를 확인하지 못했어요. 다시 확인해 주세요.' : '보관한 측정을 확인하고 있어요…'}</p>{restoreError && <button className="btn btn-ghost" onClick={() => setRestoreAttempt(value => value + 1)}>다시 확인</button>}</div>}
      {track.message && !['GPS 수집 중', '측정을 종료했어요. 기록을 저장해 주세요.'].includes(track.message) && <p role="status">{track.message}</p>}
      {!canSave && <p className="tracking-notice">이동 경로가 부족해 저장할 수 없어요. 야외에서 다시 측정해 주세요.</p>}
      {(error || snapshotError) && !discard && <div role="alert"><p>{error || snapshotError}</p><button className="btn btn-ghost" disabled={busy} onClick={() => { setError(''); void refresh(); }}>측정 상태 다시 확인</button></div>}
    </TrackingResultView>
    {discard && <TrackingDiscardDialog native kept={kept.current} busy={busy} onCancel={() => setDiscard(false)} onConfirm={discardLocal} error={error}/>}
  </section>;
  return <section className={`tracking-page native-tracking ${running ? 'tracking-active' : waiting ? 'tracking-preparing' : track.status === 'done' ? 'tracking-result' : ''}`}>
    {guardDialog}
    <header className="measurement-heading"><h1>{waiting ? '현재 위치 찾는 중' : track.status === 'idle' ? 'GPS 측정' : `${SPORT_LABEL[track.sport]} ${running ? '측정 중' : '측정 결과'}`}</h1></header>
    {!ready && <p role="status">{error || snapshotError ? '측정 상태를 다시 확인해 주세요.' : '기기에 남은 측정을 확인하고 있어요…'}</p>}
    {track.status === 'idle' && <>
      <fieldset className="tracking-sports" disabled={busy || !ready}><legend>운동 선택</legend>{TRACKING_SPORTS.map(value => <label key={value} data-selected={sport === value}><input type="radio" name="native-tracking-sport" checked={sport === value} onChange={() => setSport(value)}/><SportIcon sport={value}/><strong>{SPORT_LABEL[value]}</strong></label>)}</fieldset>
      <div className="measurement-prep"><p>야외에서 정확한 위치를 허용해 주세요. 위치가 확인되면 운동 시간과 경로 기록을 시작해요.</p><p><strong>시작한 뒤에는 화면을 잠그거나 다른 앱으로 이동해도 위치를 수집해요.</strong> 운동을 마치면 측정을 종료해 주세요.</p></div>
      <button className="btn btn-primary" disabled={!sport || busy || !ready} onClick={() => action('start')}>{busy ? '위치 확인 중…' : sport ? `${SPORT_LABEL[sport]} 위치 확인 후 시작` : '종목을 선택해 주세요'}</button>
    </>}
    {waiting && <><div className="tracking-location-prep" role="status"><p>{track.message || '위치가 확인되면 측정을 시작해요.'}</p><p className="tracking-help">탁 트인 야외에서 잠시 기다려 주세요.</p></div><button className="btn btn-ghost" disabled={busy || !ready} onClick={() => action('stop')}>{busy ? '취소 중…' : '취소'}</button></>}
    {running && <dl className="tracking-metrics"><div><dt>운동 시간</dt><dd>{String(Math.floor(seconds / 3600)).padStart(2, '0')}:{String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</dd></div><div><dt>이동 거리</dt><dd>{(track.distance / 1000).toFixed(2)} <small>km</small></dd></div></dl>}
    {running && <LiveRouteMap points={track.points} sessionId={track.sessionId} paused={!visible || !ready}/>}
    {!waiting && track.message && !['GPS 수집 중','측정을 종료했어요. 기록을 저장해 주세요.'].includes(track.message) && <p role="status">{track.message}</p>}
    {running && <div className="native-tracking-controls"><p className="tracking-status">화면을 꺼도 측정이 계속돼요.</p><button className="btn btn-primary" disabled={busy || !ready} onClick={() => action('stop')}>{busy ? '종료 중…' : '측정 종료'}</button><Link className="tracking-secondary" to="/home">측정은 계속하고 홈으로</Link></div>}
    {!active && <Link className="tracking-secondary" to="/activities">{track.status === 'done' ? '기기에 두고 나가기' : '기록 목록으로'}</Link>}
    {(error || snapshotError) && <div role="alert"><p>{error || snapshotError}</p><button className="btn btn-ghost" disabled={busy} onClick={() => { setError(''); void refresh(); }}>측정 상태 다시 확인</button></div>}
  </section>;
}
