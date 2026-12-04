export function selectedHomeDay(days, today, selected) {
  return days.includes(selected) ? selected : days.includes(today) ? today : days[0];
}

export function restoreHomeDay(urlDate, savedDate, today) {
  for (const value of [urlDate, savedDate]) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-24') continue;
    const parsed = new Date(`${value}T00:00:00Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) return value;
  }
  return today;
}

export async function loadHomeDayRecords(db, userId, date) {
  const { data, count, error } = await db.from('activities')
    .select('id,sport,performed_on,duration_sec,distance_m', { count: 'exact' })
    .eq('user_id', userId).eq('performed_on', date)
    .order('id', { ascending: false }).limit(10);
  if (error) throw error;
  return { records: data || [], count: count ?? data?.length ?? 0 };
}
