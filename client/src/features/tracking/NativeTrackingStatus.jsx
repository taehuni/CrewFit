import {createContext, useContext, useEffect, useState} from 'react';
import {isNativeTracking, nativeTracking} from './nativeTracking.js';

const TrackingStatus = createContext('idle');
export const useNativeTrackingStatus = () => useContext(TrackingStatus);

// One subscription keeps the measurement entry and active indicator in sync.
// Only the status is shared; route data stays in the measurement flow.
export function NativeTrackingProvider({userId, children}) {
  const [status, setStatus] = useState('idle');
  useEffect(() => {
    setStatus('idle');
    if (!isNativeTracking() || !userId) return;
    let disposed = false, pending = false;
    const refresh = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const result = await nativeTracking.snapshot(userId, true);
        if (!disposed) setStatus(result.status);
      } catch { /* Keep the last known recovery entry on a transient failure. */ }
      finally { pending = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener('crewfit:gps-change', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('crewfit:gps-change', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [userId]);
  return <TrackingStatus.Provider value={status}>{children}</TrackingStatus.Provider>;
}
