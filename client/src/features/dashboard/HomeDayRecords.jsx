import { Link } from 'react-router';
import { SPORT_LABEL } from '../../shared/ui.jsx';
import { distanceFactor, distanceUnit } from '../activities/index.js';
import { shortDate } from './week.js';
import SportIcon from '../../shared/SportIcon.jsx';

export default function HomeDayRecords({ log, date, today }) {
  const ready = !log.isPending && !log.isError && Boolean(log.data);
  const records = ready ? log.data.records : [];
  return (
      <section id="home-day-records" className="home-records" aria-labelledby="records-title">
        <h3 id="records-title" className="sr-only">운동 기록</h3>
        {log.isPending ? <div className="home-log-message" role="status">운동 기록을 불러오고 있어요.</div>
          : log.isError ? <div className="home-log-message" role="alert"><p>기록을 불러오지 못했어요. 연결 상태를 확인해 주세요.</p><button type="button" className="home-text-button" onClick={log.refetch}>다시 불러오기</button></div>
          : records.length ? <ul className="home-record-list">{records.map(record => (
            <li key={record.id}>
              <Link to={`/activities/${record.id}`} className="home-record-row" aria-label={`${shortDate(record.performed_on)} ${SPORT_LABEL[record.sport] || '운동'} 기록 상세`}>
              <div className="record-title"><SportIcon sport={record.sport}/><strong>{SPORT_LABEL[record.sport] || '운동'}</strong></div>
              <p>{record.distance_m != null && <span>{(record.distance_m / distanceFactor(record.sport)).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}<small>{distanceUnit(record.sport)}</small></span>}<span>{Math.floor(record.duration_sec / 60)}<small>분</small></span></p>
              <span className="record-open" aria-hidden="true">›</span>
              </Link>
            </li>
          ))}</ul>
          : <p className="home-day-empty">운동 기록 없음</p>}
        {ready && log.data.count > records.length && <Link className="home-text-button" to={`/activities?from=${date}&to=${date}`}>이 날짜 기록 전체 보기</Link>}
      </section>
  );
}
