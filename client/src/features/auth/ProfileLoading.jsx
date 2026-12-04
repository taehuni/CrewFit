import { useEffect, useRef, useState } from 'react';
import BrandLoader from '../../shared/BrandLoader.jsx';
import './profile-loading.css';

export default function ProfileLoading({ onCancel, mode = 'loading', message, onRetry, onSignOut, retrying = false }) {
  const [canCancel, setCanCancel] = useState(false);
  const retryButton = useRef(null);
  const loading = mode === 'loading', cancellable = Boolean(onCancel);
  useEffect(() => {
    setCanCancel(false);
    if (!loading || !cancellable) return;
    const timer = setTimeout(() => setCanCancel(true), 5000);
    return () => clearTimeout(timer);
  }, [loading, cancellable]);
  useEffect(() => {
    if (!loading && !retrying) retryButton.current?.focus();
  }, [loading, retrying]);

  return <BrandLoader animated={loading || retrying} status="가입 정보를 확인하고 있어요.">
    {loading ? <div className="profile-loading-cancel-slot">
      {canCancel && onCancel && <button type="button" className="profile-loading-cancel" onClick={onCancel}>확인 중단</button>}
    </div> : <div className="profile-loading-recovery">
      <p role={mode === 'stopped' ? 'status' : 'alert'}>{message}</p>
      <button ref={retryButton} type="button" className="btn btn-primary" disabled={retrying} onClick={onRetry}>{retrying ? '다시 확인 중…' : '다시 확인'}</button>
      <button type="button" className="btn btn-ghost" onClick={onSignOut}>로그아웃</button>
    </div>}
  </BrandLoader>;
}
