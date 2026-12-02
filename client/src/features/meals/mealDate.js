// Actual meal records use the Korea (UTC+9, no DST) calendar day.
// Meal *plans* (scheduled_on) may be in the future and do not use this guard.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstToday(now = Date.now()) {
  return new Date(Number(now) + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isFutureMealDate(date, today = kstToday()) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today;
}

export const FUTURE_MEAL_MESSAGE = '아직 오지 않은 날짜에는 식사 기록을 남길 수 없어요. 오늘이나 지난 날짜를 선택해 주세요. 미리 정할 식단은 식단 계획에 저장할 수 있어요.';
export const FUTURE_MEAL_EDIT_HINT = '오늘 이후 날짜로 저장된 기록이에요. 수정하려면 실제로 먹은 날짜로 바꿔 주세요.';

export function futureMealError() {
  return Object.assign(new Error(FUTURE_MEAL_MESSAGE), { code: 'meal_future_date' });
}
