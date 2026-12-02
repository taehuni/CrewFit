import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/index.js';
import { supabase } from '../../shared/supabaseClient.js';
import { queryKeys } from '../../shared/queryKeys.js';
import { recordToday } from './record.js';
import { linkActivityToPlan, loadPlanLinkCandidates } from './planCompletion.js';

// Shown only when an unlinked plan exists for the same day and sport. Linking is always the user's choice.
export default function PlanLinkChoice({ activity }) {
  const { user } = useAuth();
  return <PlanLinkChoiceForActivity key={`${user?.id}:${activity.id}:${activity.performed_on}:${activity.sport}`} activity={activity} userId={user?.id}/>;
}
function PlanLinkChoiceForActivity({ activity, userId }) {
  const cache = useQueryClient();
  const today = recordToday();
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [done, setDone] = useState(false);
  const key = ['workout-plan-link-candidates', userId, String(activity.id), activity.performed_on, activity.sport];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => loadPlanLinkCandidates(supabase, userId, activity, today, signal),
    enabled: Boolean(userId) && activity.performed_on <= today, retry: false, staleTime: 30000 });
  async function link(plan) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage('');
    try {
      await linkActivityToPlan(supabase, plan.id, activity.id);
      if (!alive.current) return;
      setDone(true); setMessage(`‘${plan.title}’ 계획을 완료로 표시했어요.`);
      // A refresh failure must not turn a committed link into an apparent save failure.
      await Promise.allSettled([
        cache.invalidateQueries({ queryKey: ['workout-plans', userId] }),
        cache.invalidateQueries({ queryKey: ['coach', userId] }),
        cache.invalidateQueries({ queryKey: queryKeys.dashboardRoot(userId) }),
        cache.invalidateQueries({ queryKey: ['workout-plan-link-candidates', userId] }),
      ]);
    } catch (error) { if (alive.current) setMessage(error.message); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  const plans = query.data || [];
  if (!plans.length && !message && !query.isError) return null;
  return <section className="activity-plan-link" aria-label="계획 연결">
    {!done && query.isError && <p role="status">연결할 계획을 확인하지 못했어요. <button type="button" className="btn btn-ghost" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching?'확인 중…':'다시 확인'}</button></p>}
    {!done && plans.length > 0 && <><p>같은 날 계획이 있어요. 이 기록으로 완료할까요?</p>
      <div>{plans.map(plan => <button key={plan.id} type="button" className="btn btn-ghost" disabled={busy} onClick={() => link(plan)}>{plan.start_time?.slice(0, 5)} {plan.title} 완료</button>)}</div></>}
    {message && <p role="status">{message}</p>}
  </section>;
}
