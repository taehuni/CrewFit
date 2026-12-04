import {Link} from 'react-router';
import {SPORT_LABEL} from '../../shared/ui.jsx';
import SportIcon from '../../shared/SportIcon.jsx';
import {detailDuration} from './activityDetail.js';
import {distanceFactor,distanceUnit} from './sports.js';
import './activity-timeline.css';

const recordDate = new Intl.DateTimeFormat('ko-KR', {
 year:'numeric',month:'numeric',day:'numeric',weekday:'short',timeZone:'Asia/Seoul',
});

export default function ActivityTimeline({items,returnTo}){
 return <ul className="activity-timeline" role="list" aria-label="날짜순 운동 기록">
  {items.map(record=><li key={record.id}>
   <Link to={'/activities/'+record.id} state={{activitiesReturnTo:returnTo}} className="activity-timeline-card" data-sport={record.sport}>
    <div className="activity-timeline-heading">
     <div className="activity-timeline-title"><SportIcon sport={record.sport}/><h3>{SPORT_LABEL[record.sport]||'운동'}</h3></div>
     <time dateTime={record.performed_on}>{recordDate.format(new Date(record.performed_on+'T12:00:00+09:00'))}</time>
    </div>
    <div className="activity-timeline-result">
     {record.distance_m != null && record.distance_m > 0 ? <>
      <strong className="activity-timeline-distance">{(record.distance_m/distanceFactor(record.sport)).toLocaleString('ko-KR',{maximumFractionDigits:2})}<small>{distanceUnit(record.sport)}</small></strong>
      <span>{detailDuration(record.duration_sec)}</span>
     </> : <strong className="activity-timeline-duration">{detailDuration(record.duration_sec)}</strong>}
     <span className="activity-timeline-open" aria-hidden="true">›</span>
    </div>
    {record.note?.trim()&&<p className="activity-timeline-note">{record.note.trim().split(/\r?\n/)[0]}</p>}
   </Link>
  </li>)}
 </ul>;
}
