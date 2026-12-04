import { Button, SPORT_LABEL } from '../../shared/ui.jsx';
import SportIcon from '../../shared/SportIcon.jsx';
import { detailDuration } from './activityDetail.js';
import { monthRange, shiftMonth, summarizeActivityMonth } from './activityMonth.js';
import './activity-month.css';

export default function ActivityMonthView({ month, log, today, filters, onMonthChange, onFilter }) {
  const range = monthRange(month);
  const ready = !log.isPending && !log.isError && Boolean(log.data);
  const summary = ready ? summarizeActivityMonth(log.data) : null;
  const selected = filters.from && filters.from === filters.to ? filters.from : '';
  const title = `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`;
  const count = summary?.count || 0;
  return <section className="activity-month" aria-labelledby="activity-month-title" aria-busy={log.isFetching}>
    <header className="activity-month-heading">
      <h2 id="activity-month-title">{title}<span>{SPORT_LABEL[filters.sport] || '운동'} 모아보기</span></h2>
      <div className="activity-month-controls">
        <button type="button" aria-label="이전 달" disabled={month === '1900-01'} onClick={() => onMonthChange(shiftMonth(month, -1))}>‹</button>
        <button type="button" disabled={month === today.slice(0, 7)} onClick={() => onMonthChange(today.slice(0, 7))}>이번 달</button>
        <button type="button" aria-label="다음 달" disabled={month >= today.slice(0, 7)} onClick={() => onMonthChange(shiftMonth(month, 1))}>›</button>
      </div>
    </header>
    <div className="activity-month-body">
      <div className="activity-month-progress">
        <dl className="activity-month-totals">
          <div><dt>운동한 날</dt><dd><strong>{summary ? summary.activeDays : '—'}</strong><span>일</span></dd></div>
          <div><dt>운동 시간</dt><dd className="activity-month-duration">{summary ? detailDuration(summary.durationSec) : '—'}</dd></div>
        </dl>
        {summary && count > 0 && <ul className="activity-month-sports" aria-label={`${title} 종목별 운동 횟수`}>
          {summary.sports.map(item => <li key={item.sport} data-sport={item.sport}>
            <SportIcon sport={item.sport}/><span>{SPORT_LABEL[item.sport] || '운동'}</span>
            <span className="activity-month-bar" aria-hidden="true"><i style={{ width: `${item.count / count * 100}%` }}/></span>
            <strong>{item.count}<small>회</small></strong>
          </li>)}
        </ul>}
        {summary && count === 0 && <p className="activity-month-message">이 달에 남긴 {filters.sport ? SPORT_LABEL[filters.sport] + ' ' : ''}기록이 없어요.</p>}
        {log.isPending && <p className="activity-month-message" role="status">운동한 날을 모으고 있어요.</p>}
        {log.isError && <div className="activity-month-message" role="alert"><p>월별 기록을 불러오지 못했어요.</p><Button variant="ghost" disabled={log.isFetching} onClick={() => log.refetch()}>다시 불러오기</Button></div>}
      </div>
      <div className="activity-month-calendar">
        <div className="activity-month-weekdays" aria-hidden="true">{['월', '화', '수', '목', '금', '토', '일'].map(day => <span key={day}>{day}</span>)}</div>
        <div className="activity-month-days" role="group" aria-label={`${title} 운동 달력`}>
          {Array.from({ length: range.offsetMonday }, (_, i) => <span key={'empty-' + i} aria-hidden="true"/>)}
          {range.dates.map(date => {
            const day = summary?.days[date];
            return <button key={date} type="button" disabled={date > today || !ready} aria-pressed={selected === date} aria-current={date === today ? 'date' : undefined}
              data-active={Boolean(day?.count)} aria-controls="activity-history" aria-label={`${date}, ${ready ? day?.count ? `운동 ${day.count}회` : '운동 기록 없음' : log.isError ? '기록 조회 실패' : '기록 확인 중'}`}
              onClick={() => onFilter({ ...filters, from: date, to: date })}>
              <span>{Number(date.slice(8))}</span><small aria-hidden="true">{day?.count ? '●' : date === today ? '오늘' : ''}</small>
            </button>;
          })}
        </div>
        <div className="activity-month-legend"><span><i/> 운동한 날</span><button type="button" onClick={() => onFilter({ ...filters, from: range.from, to: range.to > '9999-12-24' ? '9999-12-24' : range.to })}>이 달 기록 보기</button></div>
      </div>
    </div>
  </section>;
}
