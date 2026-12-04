import RouteMap from './RouteMap.jsx';
import { trackingResultMetrics } from './trackingResult.js';

export default function TrackingResultSummary({ track, sport }) {
  const metrics = trackingResultMetrics(track, sport);
  return <div className="tracking-result-summary">
    <RouteMap points={track.points}/>
    <dl className="tracking-result-metrics" aria-label="측정 결과 요약">
      <div className="tracking-result-time"><dt>운동 시간</dt><dd><span>{metrics.duration}</span><small>시간:분:초</small></dd></div>
      <div><dt>이동 거리</dt><dd><span>{metrics.distance}</span><small>km</small></dd></div>
      <div><dt>{metrics.rateLabel}</dt><dd><span>{metrics.rate}</span><small>{metrics.rateUnit}</small></dd></div>
    </dl>
  </div>;
}
