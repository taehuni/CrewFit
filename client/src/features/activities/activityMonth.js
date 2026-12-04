import { validActivityId } from './activityDetail.js';
import { ACTIVITY_SPORTS } from './sports.js';

function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-31') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function monthRange(anchor) {
  if (typeof anchor !== 'string' || !/^\d{4}-\d{2}(-\d{2})?$/.test(anchor)) throw new Error('invalid_activity_month');
  const month = anchor.slice(0, 7);
  const from = `${month}-01`;
  if (!validDay(from) || (anchor.length === 10 && !validDay(anchor))) throw new Error('invalid_activity_month');
  const [year, monthNumber] = month.split('-').map(Number);
  const dayCount = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dates = Array.from({ length: dayCount }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`);
  return { month, from, to: dates.at(-1), dates, offsetMonday: (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7 };
}

export function shiftMonth(month, delta) {
  const range = monthRange(month);
  if (!Number.isSafeInteger(delta)) throw new Error('invalid_month_shift');
  const [year, monthNumber] = range.month.split('-').map(Number);
  const shifted = Math.max(1900 * 12, Math.min(9999 * 12 + 11, year * 12 + monthNumber - 1 + delta));
  return `${Math.floor(shifted / 12)}-${String(shifted % 12 + 1).padStart(2, '0')}`;
}

function rowId(value) {
  if ((typeof value !== 'string' && typeof value !== 'number') || (typeof value === 'number' && !Number.isSafeInteger(value)) || !validActivityId(String(value))) {
    throw new Error('invalid_month_cursor');
  }
  return String(value);
}

// Keep monthly summaries small and private; a short page may reflect the server's row cap.
export async function loadActivityMonth(db, userId, month, sport = '', signal) {
  const { from, to } = monthRange(month);
  if (typeof userId !== 'string' || !userId.trim() || (sport !== '' && !ACTIVITY_SPORTS.includes(sport))) throw new Error('invalid_month_filters');
  const rows = [];
  let cursor = null;
  for (;;) {
    signal?.throwIfAborted();
    let query = db.from('activities').select('id,sport,performed_on,duration_sec,distance_m')
      .eq('user_id', userId).gte('performed_on', from).lte('performed_on', to)
      .order('id', { ascending: true }).limit(500);
    if (sport) query = query.eq('sport', sport);
    if (cursor !== null) query = query.gt('id', cursor);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    signal?.throwIfAborted();
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('invalid_month_response');
    if (!data.length) return rows;
    for (const row of data) {
      const next = rowId(row?.id);
      if (cursor !== null && BigInt(next) <= BigInt(cursor)) throw new Error('invalid_month_order');
      if (!validDay(row.performed_on) || row.performed_on < from || row.performed_on > to
        || !ACTIVITY_SPORTS.includes(row.sport) || (sport && row.sport !== sport)) throw new Error('invalid_month_row');
      const { id, sport: rowSport, performed_on, duration_sec, distance_m } = row;
      rows.push({ id, sport: rowSport, performed_on, duration_sec, distance_m });
      cursor = next;
    }
  }
}

const nonnegative = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

export function summarizeActivityMonth(rows = []) {
  const summary = { count: 0, activeDays: 0, durationSec: 0, distanceM: 0, days: {}, sports: [] };
  const sports = new Map();
  for (const row of rows) {
    if (!validDay(row?.performed_on) || !ACTIVITY_SPORTS.includes(row.sport)) throw new Error('invalid_month_row');
    const durationSec = nonnegative(row.duration_sec);
    const distanceM = nonnegative(row.distance_m);
    summary.count += 1;
    summary.durationSec += durationSec;
    summary.distanceM += distanceM;
    const day = summary.days[row.performed_on] ??= { count: 0, durationSec: 0, sports: [] };
    day.count += 1;
    day.durationSec += durationSec;
    if (!day.sports.includes(row.sport)) day.sports.push(row.sport);
    if (!sports.has(row.sport)) sports.set(row.sport, { sport: row.sport, count: 0, durationSec: 0, distanceM: 0 });
    const group = sports.get(row.sport);
    group.count += 1;
    group.durationSec += durationSec;
    group.distanceM += distanceM;
  }
  summary.activeDays = Object.keys(summary.days).length;
  summary.sports = [...sports.values()].sort((a, b) => b.count - a.count || ACTIVITY_SPORTS.indexOf(a.sport) - ACTIVITY_SPORTS.indexOf(b.sport));
  return summary;
}
