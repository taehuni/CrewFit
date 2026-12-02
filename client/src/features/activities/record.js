import { ACTIVITY_SPORTS, distanceFactor, hasDistance } from './sports.js';

// Actual workouts are recorded by Korea date; the same boundary is enforced in the DB.
export const recordToday = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);

const blank = value => !String(value ?? '').trim();

// Gym rows: an empty row is ignored, a name-only row is the exercise name of a
// time-only record, and any row with reps or weight must be a complete set.
function gymRows(form, editing, errors) {
  const rows = Array.isArray(form.sets) ? form.sets : [];
  const sets = [], numbers = new Map(), labels = [];
  const legacyEdit = editing && form.originalHadSets === true;
  if (rows.length > 100) errors.sets = '세트는 100개까지 입력할 수 있어요.';
  if (legacyEdit && !rows.length) errors.sets = '세트를 1개 이상 입력해 주세요.';
  for (const [index, row] of rows.entries()) {
    const name = String(row?.name ?? '').trim(), repsText = String(row?.reps ?? '').trim(), weightText = String(row?.weight ?? '').trim();
    if (!legacyEdit && !name && !repsText && !weightText) continue;
    if (!legacyEdit && !repsText && !weightText) {
      if (name.length > 100) errors['name-' + index] = '운동 이름은 100자 이내로 입력해 주세요.';
      else if (/[\u0000-\u001f\u007f]/.test(name)) errors['name-' + index] = '운동 이름에 쓸 수 없는 문자가 있어요.';
      else labels.push({ name, index });
      continue;
    }
    // Saved records that already had sets keep the earlier edit rule: blank numbers stay unrecorded.
    const reps = legacyEdit && !repsText ? null : Number(repsText);
    const weight = legacyEdit && !weightText ? null : Number(weightText);
    if (!name) errors['name-' + index] = '운동 이름을 입력해 주세요.';
    else if (name.length > 100) errors['name-' + index] = '운동 이름은 100자 이내로 입력해 주세요.';
    if (reps !== null) {
      if (!repsText) errors['reps-' + index] = '횟수를 입력해 주세요.';
      else if (!Number.isInteger(reps) || reps < (legacyEdit ? 0 : 1) || reps > 32767) errors['reps-' + index] = '횟수는 1 이상 정수로 입력해 주세요.';
    }
    if (weight !== null) {
      if (!weightText) errors['weight-' + index] = '중량을 입력해 주세요. 맨몸은 0';
      else if (!Number.isFinite(weight) || weight < 0 || weight > 9999.99 || Math.abs(weight * 100 - Math.round(weight * 100)) > .000001) errors['weight-' + index] = '중량은 0~9999.99kg로 입력해 주세요.';
    }
    const key = name.toLowerCase();
    const setNo = (numbers.get(key) || 0) + 1;
    numbers.set(key, setNo);
    sets.push({ exercise_name: name, set_no: setNo, reps, weight_kg: weight });
  }
  let exerciseLabel = null;
  if (sets.length) {
    for (const { index } of labels) errors['reps-' + index] = '횟수·중량을 입력하거나 이 세트를 삭제해 주세요.';
  } else if (labels.length) {
    const unique = [...new Map(labels.map(item => [item.name.toLowerCase(), item.name])).values()];
    exerciseLabel = unique.join(', ');
    if (exerciseLabel.length > 100) { errors['name-' + labels[0].index] = '운동 이름을 100자 이내로 줄여 주세요.'; exerciseLabel = null; }
  }
  return { sets, exerciseLabel, legacyEdit };
}

export function activityPayload(form, { editing = false, today = null, originalDate = null } = {}) {
  const errors = {};
  if (!ACTIVITY_SPORTS.includes(form.sport)) errors.sport = '종목을 선택해 주세요.';
  const date = new Date(form.date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !Number.isFinite(date.getTime())
    || date.toISOString().slice(0, 10) !== form.date || form.date < '1900-01-01' || form.date > '9999-12-24') errors.date = '올바른 운동 날짜를 입력해 주세요.';
  // An already future-dated saved record may keep its date while other fields are corrected.
  else if (today && form.date > today && !(editing && form.date === originalDate)) errors.date = '오늘 이후 날짜는 기록할 수 없어요.';
  const minutesText = String(form.minutes ?? '').trim(), secondsText = String(form.seconds ?? '0').trim();
  const minutes = Number(minutesText);
  const seconds = Number(secondsText);
  if (!minutesText) errors.minutes = '분을 입력해 주세요.';
  else if (!Number.isInteger(minutes) || minutes < 0) errors.minutes = '분은 0 이상 정수로 입력해 주세요.';
  else if (minutes > 35791394 || minutes * 60 + (Number.isInteger(seconds) ? seconds : 0) > 2147483647) errors.minutes = '운동 시간이 너무 길어요.';
  if (!secondsText || !Number.isInteger(seconds) || seconds < 0 || seconds > 59) errors.seconds = '초는 0~59로 입력해 주세요.';
  if (!editing && !errors.minutes && !errors.seconds && minutes * 60 + seconds === 0) errors.minutes = '1초 이상 입력해 주세요.';
  // Distance is optional: blank is "not measured" (null), 0 is a real value.
  const distance = Number(form.distance);
  const noDistance = blank(form.distance);
  const factor = distanceFactor(form.sport);
  if (hasDistance(form.sport) && !noDistance &&
    (!Number.isFinite(distance) || distance < 0 || distance * factor > 2147483647 ||
      Math.abs(distance * factor - Math.round(distance * factor)) > .000001)) {
    errors.distance = form.sport === 'swimming' ? '거리는 0 이상 정수(m)로 입력해 주세요.' : '거리는 0 이상, 소수 셋째 자리까지 입력해 주세요.';
  }
  let details;
  if (form.sport === 'swimming') {
    const lapText = String(form.lapCount ?? '').trim(), lapCount = Number(lapText);
    if (lapText && (!Number.isInteger(lapCount) || lapCount < 0 || lapCount > 10000)) errors.lapCount = '랩 수는 0~10,000의 정수로 입력해 주세요.';
    if (!editing || lapText !== String(form.originalLapCount ?? '').trim()) {
      const original = form.originalDetails ?? {};
      if (typeof original !== 'object' || Array.isArray(original)) errors.lapCount = '기존 세부 정보 형식을 확인해야 랩 수를 수정할 수 있어요.';
      else {
        details = { ...original };
        if (lapText) details.lap_count = lapCount;
        else delete details.lap_count;
      }
    }
  }
  if ((form.note || '').length > 1000) errors.note = '메모는 1,000자 이내로 입력해 주세요.';
  let sets = [];
  if (form.sport === 'gym') {
    const gym = gymRows(form, editing, errors);
    sets = gym.sets;
    if (!gym.legacyEdit) {
      const original = editing && form.originalDetails && typeof form.originalDetails === 'object' && !Array.isArray(form.originalDetails) ? form.originalDetails : {};
      const next = { ...original };
      if (!sets.length && gym.exerciseLabel) next.exercise_label = gym.exerciseLabel;
      else delete next.exercise_label;
      // New records only send details when there is a name; edits always send the full object.
      if (editing || Object.keys(next).length) details = next;
    }
  }
  return { errors, activity: { sport: form.sport, performed_on: form.date, duration_sec: minutes * 60 + seconds,
    distance_m: hasDistance(form.sport) && !noDistance ? Math.round(distance * factor) : null,
    ...(details === undefined ? {} : { details }), note: form.note?.trim() || null }, sets };
}

export function activityFormValues({ activity, sets }) {
  return {
    sport: activity.sport, date: activity.performed_on,
    minutes: String(Math.floor(activity.duration_sec / 60)), seconds: String(activity.duration_sec % 60),
    distance: activity.distance_m == null ? '' : String(activity.distance_m / distanceFactor(activity.sport)),
    lapCount: activity.details?.lap_count == null ? '' : String(activity.details.lap_count),
    originalLapCount: activity.details?.lap_count == null ? '' : String(activity.details.lap_count),
    originalDetails: activity.details,
    note: activity.note ?? '',
    originalHadSets: sets.length > 0,
    sets: sets.length ? sets.map(row => ({ name: row.exercise_name, reps: row.reps == null ? '' : String(row.reps), weight: row.weight_kg == null ? '' : String(row.weight_kg) }))
      : [{ name: activity.sport === 'gym' ? exerciseLabel(activity) : '', reps: '', weight: '' }],
  };
}

export function exerciseLabel(activity) {
  const label = activity?.sport === 'gym' ? activity.details?.exercise_label : null;
  return typeof label === 'string' && label.trim() && label.length <= 100 ? label.trim() : '';
}

// The DB trigger (20261201) uses this marker for KST future dates on create, edit and plan saves.
export function recordDateError(error) {
  const text = `${error?.message || ''} ${error?.details || ''}`;
  return text.includes('record_date_in_future') ? Object.assign(new Error('오늘 이후 날짜는 기록할 수 없어요.'), { code: 'activity_date_future' }) : null;
}

// Direct-save DB error wording. Input is always kept by the form.
export function recordSaveError(error, { gymWithoutSets = false } = {}) {
  const dateError = recordDateError(error);
  if (dateError) return dateError;
  if (['PGRST202', '42883'].includes(error?.code) || (gymWithoutSets && error?.code === '22023'))
    return Object.assign(new Error(gymWithoutSets ? '세트 없이 저장하는 기능을 준비 중이에요. 세트를 입력하거나 잠시 후 다시 시도해 주세요.' : '운동 기록 저장 연결을 준비 중이에요. 입력 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.'), { code: 'activity_save_unavailable' });
  return error;
}

function comparableActivity({activity,sets}) {
  return {activity:{sport:activity.sport,performed_on:activity.performed_on,duration_sec:activity.duration_sec,
    distance_m:activity.distance_m??null,note:activity.note?.trim()||null,
    details:Object.fromEntries(Object.entries(activity.details||{}).sort(([a],[b])=>a.localeCompare(b)))},
    sets:activity.sport==='gym'?(sets||[]).map(row=>({exercise_name:row.exercise_name.trim(),set_no:Number(row.set_no),reps:Number(row.reps),weight_kg:Number(row.weight_kg)})):[]};
}

// One request survives an uncertain response. Ownership is checked by the RPC
// before insertion as well as on confirmation; a switched session cannot take it.
export async function saveActivity(db, userId, payload, requestId) {
  if(!userId||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId||''))throw new Error('운동 저장 요청을 확인하지 못했어요. 기록 목록에서 다시 시작해 주세요.');
  const input=comparableActivity(payload);
  const {data,error}=await db.rpc('create_activity_once',{p_request_id:requestId,p_activity:{...input.activity,expected_user_id:userId},p_sets:input.sets});
  if(error)throw recordSaveError(error,{gymWithoutSets:input.activity.sport==='gym'&&!input.sets.length});
  if(!data?.activity||!(/^[1-9]\d*$/.test(String(data.activity.id)))||data.activity.user_id!==userId||!Array.isArray(data.sets))throw new Error('운동 저장 결과를 확인하지 못했어요.');
  if(JSON.stringify(comparableActivity(data))!==JSON.stringify(input))throw Object.assign(new Error('앞선 저장이 완료된 기록이 있어요. 저장된 기록에서 확인하고 수정해 주세요.'),{code:'activity_save_conflict',existingId:String(data.activity.id)});
  return data.activity.id;
}
