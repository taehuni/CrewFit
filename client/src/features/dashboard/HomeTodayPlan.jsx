import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/index.js';
import { supabase } from '../../shared/supabaseClient.js';
import { SPORT_LABEL } from '../../shared/ui.jsx';
import { loadHomeTodayPlans } from './homeTodayPlans.js';
import './home-plan-status.css';
export default function HomeTodayPlan({ today, selectedDate = today }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['coach', user.id, 'today', selectedDate],
    queryFn: () => loadHomeTodayPlans(supabase, user.id, selectedDate),
    retry: false,
  });
  const unavailable = query.data?.plans.some(plan => plan.completion_available === false);
  const empty = query.isSuccess && !query.data.plans.length;
  const plansUrl = '/coach?view=plans&date=' + encodeURIComponent(selectedDate);
  const dayLabel = selectedDate === today ? '오늘' : `${Number(selectedDate.slice(5, 7))}월 ${Number(selectedDate.slice(8))}일`;

  return (
    <section id="home-day-plans" className={`home-today-plan${empty ? ' home-today-plan-empty' : ''}`} aria-label={`${dayLabel} 운동 계획`}>
      <h3 className="sr-only">운동 계획</h3>

      {query.isPending ? <p className="home-plan-message" role="status">계획 불러오는 중…</p>
        : query.isError ? <div className="home-plan-empty">
          <p role="alert">{dayLabel} 계획을 불러오지 못했어요.</p>
          <button type="button" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching ? '확인 중…' : '다시 확인'}</button>
        </div>
          : query.data.plans.length ? <ul className="home-plan-list">
            {query.data.plans.map(plan => (
              <li key={plan.id}><Link className="home-plan-row" to={plan.completion_available !== false && plan.activity_id ? '/activities/' + encodeURIComponent(plan.activity_id) : plansUrl}>
                <time dateTime={`${selectedDate}T${plan.start_time.slice(0, 5)}+09:00`}>{plan.start_time.slice(0, 5)}</time>
                <div className="home-plan-detail">
                  <strong>{plan.title}</strong>
                  <span>{SPORT_LABEL[plan.sport] || '운동'} · {plan.minutes}분</span>
                </div>
                <div className="home-plan-progress">
                  {plan.completion_available === false ? <span className="home-plan-status">완료 여부 확인 필요</span>
                    : plan.activity_id ? <>
                      <span className="home-plan-status home-plan-complete">완료</span>
                    </> : <>
                      {/* Opens the existing plan day view; nothing is linked or recorded automatically. */}
                      <span className="home-plan-status">예정</span>
                    </>}
                  <span aria-hidden="true">›</span>
                  <span className="sr-only">{plan.completion_available !== false && plan.activity_id ? '기록 보기' : '계획 보기'}</span>
                </div>
              </Link></li>
            ))}
          </ul> : <div className="home-plan-empty">
            <Link to={plansUrl}>계획 추가</Link>
          </div>}

      {query.isSuccess && query.data.count > query.data.plans.length && <Link className="home-plan-more" to={plansUrl}>계획 전체 보기<span aria-hidden="true"> ›</span></Link>}

      {query.isSuccess && unavailable && <div className="home-plan-empty home-plan-connection-error">
        <p role="status">운동 기록 연결을 확인하지 못했어요.</p>
        <button type="button" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching ? '확인 중…' : '완료 여부 다시 확인'}</button>
      </div>}
    </section>
  );
}
