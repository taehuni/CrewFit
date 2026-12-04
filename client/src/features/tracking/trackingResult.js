export function trackingResultDate(track) {
  const timestamp = track.startedAt ?? track.points?.[0]?.[2];
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(new Date(timestamp).getTime())) return '측정 날짜 없음';
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(timestamp));
}

export function trackingResultMetrics(track, sport) {
  const seconds = Math.max(0, Math.floor((Number.isFinite(track.elapsed) ? track.elapsed : 0) / 1000));
  const distance = Number.isFinite(track.distance) && track.distance > 0 ? track.distance : 0;
  const hasRoute = track.points?.length >= 2 && distance >= 1 && seconds > 0;
  const paceSeconds = hasRoute ? Math.round(seconds / (distance / 1000)) : null;
  return {
    duration: `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
    durationLabel: [seconds >= 3600 && `${Math.floor(seconds / 3600)}시간`, seconds >= 60 && `${Math.floor(seconds / 60) % 60}분`, `${seconds % 60}초`].filter(Boolean).join(' '),
    distance: (distance / 1000).toFixed(2),
    rateLabel: sport === 'cycling' ? '평균 속도' : '평균 페이스',
    rate: !hasRoute ? '—' : sport === 'cycling' ? (distance / seconds * 3.6).toFixed(1) : `${Math.floor(paceSeconds / 60)}:${String(paceSeconds % 60).padStart(2, '0')}`,
    rateUnit: sport === 'cycling' ? 'km/h' : '분/km',
    rateDisplay: !hasRoute ? '—' : sport === 'cycling' ? (distance / seconds * 3.6).toFixed(1) : `${Math.floor(paceSeconds / 60)}′${String(paceSeconds % 60).padStart(2, '0')}″`,
    rateDisplayUnit: sport === 'cycling' ? 'km/h' : '/km',
  };
}
