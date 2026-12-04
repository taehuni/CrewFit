import HomeTodayPlan from './HomeTodayPlan.jsx';
import HomeDayRecords from './HomeDayRecords.jsx';
import { Link } from 'react-router';
import { weekLabel } from './week.js';
import { GoalProgress } from '../goals/index.js';
import './home.css';

function durationLabel(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

export default function HomeView({ log, dayLog, days, today, selectedDate, onDayChange, offset, onWeekChange }) {
  const ready = !log.isPending && !log.isError && Boolean(log.data);
  const totals = ready ? log.data.totals : null;
  const streak = ready ? log.data.streak : null;
  const emptyWeek = ready && totals.activity_count === 0;
  return (
    <div className="home-workspace">
      <header className="home-heading">
        <div><h1>내 운동</h1></div>
        <Link to="/activities/new" className="btn btn-primary home-record-link"><span aria-hidden="true">＋</span> 운동 기록하기</Link>
      </header>

      <section className="home-week-section" aria-labelledby="week-title">
        <div className="home-section-head">
          <div><h2 id="week-title">{offset === 0 ? '이번 주 기록' : '주간 기록'}</h2><p>{weekLabel(days)}</p></div>
          <div className="week-controls">
            <button type="button" aria-label="이전 주" onClick={() => onWeekChange(offset - 1)}>‹</button>
            <button type="button" onClick={() => onWeekChange(0)} disabled={offset === 0}>이번 주</button>
            <button type="button" aria-label="다음 주" onClick={() => onWeekChange(offset + 1)} disabled={offset === 0}>›</button>
          </div>
        </div>
        {emptyWeek ? <div className="home-week-empty">
          <p>{offset === 0 ? '이번 주 운동 기록이 없어요.' : '이 주에 기록한 운동이 없어요.'}</p>
          {/* Goal progress is hidden here, so keep one small way to set a goal. */}
          {!log.data.goals?.length && <Link className="home-goal-link" to="/goals">목표 정하기<span aria-hidden="true"> ›</span></Link>}
        </div> : <dl className="home-totals" aria-label="주간 운동 합계" aria-busy={log.isPending}>
          <div><dt>운동 횟수</dt><dd><strong>{totals ? totals.activity_count : '—'}</strong><span>회</span></dd></div>
          <div><dt>총 거리</dt><dd><strong>{totals ? (totals.distance_m / 1000).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'}</strong><span>km</span></dd></div>
          <div><dt>운동 시간</dt><dd><strong>{totals ? durationLabel(totals.duration_sec) : '—'}</strong><span>시간:분</span></dd></div>
        </dl>}
        <ol className="home-week" aria-label="주간 운동 달력">
          {days.map((date, index) => {
            const count = ready ? (log.data.days.find(day => day.date === date)?.activity_count || 0) : null;
            return <li key={date} data-active={count > 0 || undefined}><button type="button" aria-current={date === today ? 'date' : undefined} aria-pressed={date === selectedDate} aria-controls="home-day-plans home-day-records" aria-label={`${date.slice(0, 4)}년 ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일${date === today ? ', 오늘' : ''}${count == null ? '' : `, 운동 ${count}회`}`} onClick={() => onDayChange(date)}>
              <span>{date === today ? '오늘' : ['월', '화', '수', '목', '금', '토', '일'][index]}</span>
              <strong>{Number(date.slice(8))}</strong>
              <span className="week-marks">{count > 0 ? `${count}회` : <span className="sr-only">{count == null ? (log.isPending ? '불러오는 중' : '조회 실패') : '운동 기록 없음'}</span>}</span>
            </button></li>;
          })}
        </ol>
        {log.isError && <div className="home-log-message" role="alert"><p>주간 기록을 불러오지 못했어요.</p><button type="button" className="home-text-button" disabled={log.isFetching} onClick={() => log.refetch()}>{log.isFetching ? '확인 중…' : '주간 기록 다시 확인'}</button></div>}
      </section>

      <section className="home-selected-day" aria-labelledby="selected-day-title">
        <h2 id="selected-day-title"><time dateTime={selectedDate}>{new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' }).format(new Date(`${selectedDate}T00:00:00Z`))}</time></h2>
        <HomeTodayPlan today={today} selectedDate={selectedDate}/>
        <HomeDayRecords log={dayLog} date={selectedDate} today={today}/>
      </section>

      {(!ready || streak?.best > 0 || streak?.current > 0) && <section className="home-streak" aria-labelledby="streak-title">
        <header><h2 id="streak-title">연속 운동</h2><span>하루에 운동 기록 1개 이상</span></header>
        <dl aria-busy={log.isPending}>
          <div><dt>현재 연속</dt><dd><strong>{streak ? streak.current : '—'}</strong><span>일</span></dd></div>
          <div><dt>최고 연속</dt><dd><strong>{streak ? streak.best : '—'}</strong><span>일</span></dd></div>
          <div><dt>오늘 운동</dt><dd className={`home-today-status${streak?.today_done ? ' is-done' : ''}`}><strong>{streak ? (streak.today_done ? '완료' : '기록 없음') : '—'}</strong></dd></div>
        </dl>
      </section>}

      {(!emptyWeek || log.data.goals?.length > 0) && <GoalProgress log={log} />}

      <Link to="/store?category=facilities" className="home-partners-link"><span><strong>운동할 곳 찾기</strong><small>헬스·PT·체험 수업 · 제휴 서비스 미리보기</small></span><span aria-hidden="true">↗</span></Link>
    </div>
  );
}



