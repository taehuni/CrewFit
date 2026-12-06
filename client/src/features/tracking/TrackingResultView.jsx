import { Children, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SportIcon from '../../shared/SportIcon.jsx';
import { SPORT_LABEL } from '../../shared/ui.jsx';
import { listenForLeaveGuardBack } from '../../shared/leaveGuardBack.js';
import { lockBodyScroll } from '../../shared/bodyScrollLock.js';
import RouteMap from './RouteMap.jsx';
import { trackingResultMetrics, trackingResultDate } from './trackingResult.js';
import './tracking-result.css';

function ResultIcon({ name }) {
  // Heroicons 24/outline (MIT); license: ../pose/vendor/heroicons/LICENSE.
  // Chevron geometry matches the existing vendored chevron-right.svg.
  const paths = {
    back: 'm8.25 4.5 7.5 7.5-7.5 7.5',
    next: 'm8.25 4.5 7.5 7.5-7.5 7.5',
    trash: 'm14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0',
    edit: 'm16.862 4.487 1.687-1.688a1.875 1.875 0 0 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13L2.25 21.75l.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125',
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} transform={name === 'back' ? 'rotate(180 12 12)' : undefined}/></svg>;
}

function MemoDialog({ note, readOnly, readOnlyReason, onNoteChange, onClose }) {
  const dialog = useRef(null), id = useId();
  const initialNote = useRef(note);
  const close = useRef(null);
  close.current = reason => {
    if (reason !== 'history' && reason !== 'confirm' && !readOnly) onNoteChange(initialNote.current);
    onClose();
  };
  useEffect(() => {
    const node = dialog.current, previous = document.activeElement;
    node.showModal();
    const releaseScroll = lockBodyScroll();
    const releaseBack = listenForLeaveGuardBack(window, () => close.current());
    // A browser history change can open the route's leave confirmation. Release
    // the native dialog top layer first so that confirmation stays operable.
    const historyBack = () => { node.close(); close.current('history'); };
    window.addEventListener('popstate', historyBack);
    return () => { releaseBack(); releaseScroll(); window.removeEventListener('popstate', historyBack); node.close(); previous?.focus?.({preventScroll:true}); };
  }, []);
  return createPortal(<dialog ref={dialog} className="tracking-result-memo-dialog" aria-labelledby={id} onCancel={event => { event.preventDefault(); close.current(); }} onClick={event => { if (event.target === event.currentTarget) close.current(); }}>
    <h2 id={id}>{readOnly ? '운동 메모' : '메모 추가'}</h2>
    {readOnly ? <p className="tracking-result-memo-content">{note || '작성한 메모가 없어요.'}</p> : <textarea autoFocus aria-label="운동 메모" maxLength={1000} value={note} onChange={event => onNoteChange(event.target.value)} placeholder="오늘 운동은 어땠나요?"/>}
    {readOnly && readOnlyReason && <p className="muted">{readOnlyReason}</p>}
    <div className="tracking-result-memo-buttons">
      <button type="button" className="btn btn-ghost" autoFocus={readOnly} onClick={() => close.current()}>{readOnly ? '닫기' : '취소'}</button>
      {!readOnly && <button type="button" className="btn btn-primary" onClick={() => close.current('confirm')}>메모 반영</button>}
    </div>
  </dialog>, document.body);
}

export default function TrackingResultView({ track, sport, note = '', onNoteChange, onBack, onDiscard, onSave, onKeep, busy, saveDisabled, keepDisabled, noteDisabled, noteReadOnlyReason, children }) {
  const [memoOpen, setMemoOpen] = useState(false);
  const metrics = trackingResultMetrics(track, sport);
  const feedback = Children.toArray(children);
  return <div className="tracking-result-view">
    <div className="tracking-result-brand" aria-label="CrewFit" translate="no"><svg viewBox="0 0 240 240" fill="none" aria-hidden="true"><use href="/crewfit-mark.svg#crewfit-symbol"/></svg><span>CREWFIT</span></div>
    <header className="tracking-result-toolbar">
      <button type="button" aria-label="뒤로 가기" disabled={busy} onClick={onBack}><ResultIcon name="back"/></button>
      <h1>운동 결과</h1>
      <button type="button" aria-label="측정 기록 삭제" disabled={busy} onClick={onDiscard}><ResultIcon name="trash"/></button>
    </header>
    <p className="tracking-result-meta"><SportIcon sport={sport}/><span>{SPORT_LABEL[sport] || '운동'} · {trackingResultDate(track)}</span></p>
    <dl className="tracking-result-distance"><dt className="sr-only">이동 거리</dt><dd>{metrics.distance}<small>km</small></dd></dl>
    <dl className="tracking-result-pair">
      <div><dt>운동 시간</dt><dd><span>{metrics.durationLabel}</span></dd></div>
      <div><dt>{metrics.rateLabel}</dt><dd><span>{metrics.rateDisplay}</span><small>{metrics.rateDisplayUnit}</small></dd></div>
    </dl>
    <div className="tracking-result-route"><RouteMap points={track.points}/></div>
    <button type="button" className="tracking-result-memo" aria-haspopup="dialog" disabled={busy} onClick={() => setMemoOpen(true)}><ResultIcon name="edit"/><span>{note ? '메모 보기' : noteDisabled ? '운동 메모' : '메모 추가'}</span><ResultIcon name="next"/></button>
    {feedback.length > 0 && <div className="tracking-result-feedback">{feedback}</div>}
    <div className="tracking-result-save">
      <button type="button" className="btn btn-primary" disabled={busy || saveDisabled} onClick={onSave}>{busy ? '저장 중…' : '기록 저장하기'}</button>
      <button type="button" className="btn btn-ghost" disabled={busy || keepDisabled} onClick={onKeep}>나중에 작성</button>
    </div>
    {memoOpen && <MemoDialog note={note} readOnly={busy || noteDisabled} readOnlyReason={busy ? '저장을 마칠 때까지 기다려 주세요.' : noteReadOnlyReason} onNoteChange={value => { if (!busy && !noteDisabled) onNoteChange(value); }} onClose={() => setMemoOpen(false)}/>}
  </div>;
}
