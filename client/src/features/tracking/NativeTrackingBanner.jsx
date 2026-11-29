import { Link, useLocation } from 'react-router';
import { useNativeTrackingStatus } from './NativeTrackingStatus.jsx';
import { nativeTrackingNotice } from './nativeTrackingNotice.js';
import './native-tracking.css';

export default function NativeTrackingBanner() {
  const { pathname } = useLocation();
  const status = useNativeTrackingStatus();
  const notice = nativeTrackingNotice(status, pathname);
  if (!notice) return null;
  return <Link className="native-gps-banner" data-state={notice.kind} to="/activities/track"><strong>{notice.title}</strong><span>{notice.action} <span aria-hidden="true">→</span></span></Link>;
}
