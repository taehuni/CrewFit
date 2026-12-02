import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/index.js';
import { supabase } from '../../shared/supabaseClient.js';
import { SPORT_LABEL } from '../../shared/ui.jsx';
import { loadHomeTodayPlans } from './homeTodayPlans.js';
import './home-plan-status.css';
export default function HomeTodayPlan({ today }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['coach', user.id, 'today', today],
    queryFn: () => loadHomeTodayPlans(supabase, user.id, today),
    retry: false,
  });
  const unavailable = query.data?.plans.some(plan => plan.completion_available === false);
  const empty = query.isSuccess && !query.data.plans.length;
  const plansUrl = '/coach?view=plans&date=' + encodeURIComponent(today);

  return (
    <section className={`home-today-plan${empty ? ' home-today-plan-empty' : ''}`} aria-label="오늘의 운동 계획">
      <header>
        <div>
          <h2>오늘의 계획</h2>
          <time dateTime={today}>{Number(today.slice(5, 7))}월 {Number(today.slice(8))}일</time>
        </div>
        {query.isSuccess && query.data.count > 0 && (
          <Link to={plansUrl}>전체 보기{query.data.count > 2 ? ` · ${query.data.count}개` : ''}<span aria-hidden="true"> ›</span></Link>
        )}
      </header>

      {query.isPending ? <p className="home-plan-message" role="status">오늘 일정을 확인하고 있어요.</p>
        : query.isError ? <div className="home-plan-empty">
          <p role="alert">오늘 계획을 불러오지 못했어요.</p>
          <button type="button" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching ? '확인 중…' : '다시 확인'}</button>
        </div>
          : query.data.plans.length ? <ul className="home-plan-list">
            {query.data.plans.map(plan => (
              <li key={plan.id}>
                <time dateTime={`${today}T${plan.start_time.slice(0, 5)}+09:00`}>{plan.start_time.slice(0, 5)}</time>
                <div className="home-plan-detail">
                  <strong>{plan.title}</strong>
                  <span>{SPORT_LABEL[plan.sport] || '운동'} · {plan.minutes}분</span>
                </div>
                <div className="home-plan-progress">
                  {plan.completion_available === false ? <span className="home-plan-status">완료 여부 확인 필요</span>
                    : plan.activity_id ? <>
                      <span className="home-plan-status home-plan-complete">완료</span>
                      <Link to={'/activities/' + encodeURIComponent(plan.activity_id)}>기록 보기<span aria-hidden="true"> ›</span></Link>
                    </> : <>
                      {/* Opens the existing plan day view; nothing is linked or recorded automatically. */}
                      <span className="home-plan-status">예정</span>
                      <Link to={plansUrl} aria-label={`${plan.title} 계획 보기`}>계획 보기<span aria-hidden="true"> ›</span></Link>
                    </>}
                </div>
              </li>
            ))}
          </ul> : <div className="home-plan-empty">
            <p>오늘 예정된 운동이 없어요.</p>
            <Link to={plansUrl}>계획 추가</Link>
          </div>}

      {query.isSuccess && unavailable && <div className="home-plan-empty home-plan-connection-error">
        <p role="status">운동 기록 연결을 확인하지 못했어요.</p>
        <button type="button" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching ? '확인 중…' : '완료 여부 다시 확인'}</button>
      </div>}
    </section>
  );
}
