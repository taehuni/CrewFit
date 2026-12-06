import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { listenForLeaveGuardBack } from '../../shared/leaveGuardBack.js';
import { lockBodyScroll } from '../../shared/bodyScrollLock.js';
import './tracking-discard.css';

export default function TrackingDiscardDialog({ native = false, kept = false, busy, onCancel, onConfirm, error }) {
  const dialog = useRef(null), cancel = useRef(null);
  const cancelRef = useRef(onCancel), busyRef = useRef(busy);
  cancelRef.current = onCancel; busyRef.current = busy;
  useEffect(() => {
    const node = dialog.current, previous = document.activeElement;
    node.showModal(); cancel.current?.focus();
    const releaseScroll = lockBodyScroll();
    const release = listenForLeaveGuardBack(window, () => { if (!busyRef.current) cancelRef.current(); });
    const historyBack = () => { node.close(); cancelRef.current(); };
    window.addEventListener('popstate', historyBack);
    return () => { release(); releaseScroll(); window.removeEventListener('popstate', historyBack); node.close(); previous?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(<dialog ref={dialog} className="tracking-discard-dialog" aria-labelledby="tracking-discard-title" aria-describedby="tracking-discard-description"
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="tracking-discard-title">측정 결과를 삭제할까요?</h2>
    <p id="tracking-discard-description">{native ? '기기에 남은 경로와 메모를 삭제해요. 계정에 저장한 기록은 유지돼요.' : kept ? '이 화면의 측정 결과를 닫아요. 계정에 보관한 결과는 유지돼요.' : '저장하지 않은 경로와 메모는 다시 볼 수 없어요.'}</p>
    {error && <p role="alert">{error}</p>}
    <div><button ref={cancel} type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>계속 보기</button><button type="button" className="btn tracking-discard-confirm" disabled={busy} onClick={onConfirm}>{busy ? '삭제 중…' : native ? '기기에서 삭제' : '삭제하고 나가기'}</button></div>
  </dialog>, document.body);
}
