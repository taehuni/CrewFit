import { useLocation, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/index.js';
import { api } from '../../shared/api.js';
import { queryKeys } from '../../shared/queryKeys.js';
import HomeView from './HomeView.jsx';
import { kstToday, weekDates } from './week.js';
import { selectedHomeDay, restoreHomeDay, loadHomeDayRecords } from './homeDaySelection.js';
import { supabase } from '../../shared/supabaseClient.js';

export default function HomePage() {
  const { user, token } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const today = kstToday();
  const selectedDate = restoreHomeDay(params.get('date'), location.state?.performedOn, today);
  const offset = (Date.parse(weekDates(selectedDate)[0]) - Date.parse(weekDates(today)[0])) / (7 * 86400000);
  const days = weekDates(today, offset);
  function changeDay(date) {
    const next = new URLSearchParams(params);
    next.set('date', date);
    setParams(next, { replace: true, state: location.state, preventScrollReset: true });
  }
  function changeWeek(nextOffset) {
    changeDay(selectedHomeDay(weekDates(today, nextOffset), today));
  }
  const log = useQuery({
    queryKey: queryKeys.dashboard(user.id, 'week', days[0]),
    queryFn: () => api(`/dashboard?period=week&date=${days[0]}`, { token }),
  });
  const dayLog = useQuery({
    queryKey: queryKeys.activities(user.id, { homeDay: selectedDate }),
    queryFn: () => loadHomeDayRecords(supabase, user.id, selectedDate),
  });
  return <HomeView log={log} dayLog={dayLog} days={days} today={today} selectedDate={selectedDate} onDayChange={changeDay} offset={offset} onWeekChange={changeWeek} />;
}
