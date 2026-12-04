import { useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/index.js';
import { supabase } from '../../shared/supabaseClient.js';
import { queryKeys } from '../../shared/queryKeys.js';
import { filterError, listFilters, listURL, loadActivityPage } from './activityList.js';
import ActivityListView from './ActivityListView.jsx';
import { loadActivityMonth, monthRange } from './activityMonth.js';

export default function ActivitiesPage() {
  const { user } = useAuth();
  const [search, setSearch] = useSearchParams();
  const filters = listFilters(search);
  const error = filterError(filters);
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const month = (!error && (filters.from || filters.to) || today).slice(0, 7);
  const monthLog = useQuery({
    queryKey: queryKeys.activityMonth(user.id, month, filters.sport),
    queryFn: ({ signal }) => loadActivityMonth(supabase, user.id, month, filters.sport, signal),
    enabled: !error,
  });
  function changeMonth(next) {
    const range = monthRange(next);
    setSearch(listURL({ ...filters, from: range.from, to: range.to > '9999-12-24' ? '9999-12-24' : range.to }).split('?')[1] || '');
  }
  const records = useInfiniteQuery({
    queryKey: queryKeys.activityList(user.id, filters),
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => loadActivityPage(supabase, user.id, filters, pageParam, signal),
    getNextPageParam: page => page.nextCursor,
    enabled: !error,
  });
  return <ActivityListView filters={filters} filterMessage={error} records={records}
    month={month} monthLog={monthLog} today={today} onMonthChange={changeMonth}
    onFilter={next => setSearch(listURL(next).split('?')[1] || '')} />;
}
