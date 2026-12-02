import useUnsavedForm from '../../shared/useUnsavedForm.js';
import { Suspense, useRef, useState } from 'react';
import { GpsDraftList, GpsRouteMap } from '../tracking/index.js';
import { Link, useLocation } from 'react-router';
import { Button, Field, FormMessage, SPORT_LABEL } from '../../shared/ui.jsx';
import { activityPayload, recordToday } from './record.js';
import { ACTIVITY_SPORTS, distanceUnit, hasDistance, initialActivitySport } from './sports.js';
import ExerciseNameInput from './ExerciseNameInput.jsx';
import './activities.css';
import SportIcon from '../../shared/SportIcon.jsx';
import {useNativeTrackingStatus} from '../tracking/NativeTrackingStatus.jsx';

const emptySet = () => ({ name: '', reps: '', weight: '' });

export default function ActivityForm({ today, onSave, initialSport = 'running', initialValues, editing = false, cancelTo = '/home', gpsDraft, onSelectDraft, onClearDraft, planTitle, planNote,
  exerciseNames = [], exerciseNamesPending = false, exerciseNamesError = false, onExerciseNameFocus, onExerciseNamesRetry }) {
  const location = useLocation();
  const gpsStatus = useNativeTrackingStatus();
  const [form, setForm] = useState(() => initialValues || { sport: initialActivitySport(initialSport), date: today, minutes: '', seconds: '0', distance: '', lapCount: '', note: '', sets: [emptySet()] });
  const [sportDistances, setSportDistances] = useState({});
  const { leaveGuard, markSaved } = useUnsavedForm({
    form,
    otherSportDistances: Object.fromEntries(Object.entries(sportDistances)
      .filter(([sport, distance]) => sport !== form.sport && distance !== '')
      .sort(([a], [b]) => a.localeCompare(b))),
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [savedConflict,setSavedConflict]=useState(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const formRef = useRef(null);
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const maxDate = recordToday();
  const durationError = errors.minutes || errors.seconds;
  const changeSet = (index, key, value) => setForm(previous => ({ ...previous, sets: previous.sets.map((row, i) => i === index ? { ...row, [key]: value } : row) }));
  function changeSport(sport) {
    setSportDistances(previous => ({ ...previous, [form.sport]: form.distance }));
    setForm(previous => ({ ...previous, sport, distance: sportDistances[sport] ?? '' }));
    setErrors({});
    setMessage('');
    setSavedConflict(null);
  }
  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    const limit = recordToday();
    const payload = activityPayload(form, { editing, today: limit, originalDate: editing ? initialValues?.date : null });
    if (planTitle && !gpsDraft && form.date > limit) payload.errors.date = '아직 오지 않은 계획 날짜예요. 실제 운동한 날짜로 바꿔 주세요.';
    setErrors(payload.errors);
    setMessage('');
    setSavedConflict(null);
    if (Object.keys(payload.errors).length) {
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      await onSave(payload, markSaved);
    } catch (error) {
      if(error?.code==='activity_save_conflict'){setMessage(error.message);setSavedConflict(error.existingId);}
      else if(['activity_save_unavailable','activity_date_future'].includes(error?.code))setMessage(error.message);
      else setMessage(gpsDraft ? error.message : editing
        ? error.code === 'PGRST202' ? '헬스 기록 수정 기능을 준비 중이에요. 입력 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.'
          : error.code === 'not_found' || error.code === 'P0002' ? '기록이 삭제되었거나 수정할 수 없어요. 입력 내용은 유지됩니다.'
          : '수정 결과를 확인하지 못했어요. 입력 내용은 유지됩니다. 연결 상태를 확인하고 다시 시도해 주세요.'
        : '저장을 확인하지 못했어요. 입력 내용은 유지됩니다. 연결 상태를 확인하고 다시 시도해 주세요.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <div className="activity-page">{leaveGuard}
    <header className="activity-heading"><Link to={cancelTo} state={location.state}>{editing ? '기록 상세로' : cancelTo.startsWith('/coach?') ? '내 계획으로' : cancelTo.startsWith('/pose') ? '자세 측정으로' : cancelTo === '/home' ? '홈으로' : '기록 목록으로'}</Link><h1>{editing ? '운동 기록 수정' : '운동 기록하기'}</h1></header>
    <form ref={formRef} onSubmit={submit} noValidate>
      <fieldset disabled={busy} className="activity-fields">
        <legend className="sr-only">운동 기록</legend>
        {!editing && !gpsDraft && !busy && gpsStatus === 'done' && <div className="activity-gps-recovery"><span>저장 대기 중인 GPS 측정</span><Link className="btn btn-ghost" to="/activities/track">결과 확인</Link></div>}
        {planTitle && !gpsDraft && <section className="gps-drafts"><strong>계획을 참고해 기록해요 · {planTitle}</strong><p>계획의 날짜·운동 시간을 미리 넣었어요. 실제 운동한 날짜와 시간으로 수정하고, 거리나 세트도 직접 입력해 주세요. 저장 전에는 운동 기록으로 남지 않아요.</p>{planNote && <p>계획 메모 · {planNote}</p>}</section>}
        {gpsDraft && <section className="gps-drafts"><strong>보관한 GPS 측정을 불러왔어요.</strong><p>종목·날짜·시간·거리는 측정값을 사용합니다. 메모를 남기고 저장해 주세요.</p><Button variant="ghost" onClick={onClearDraft}>불러오기 취소</Button></section>}
        {gpsDraft && <Suspense fallback={<p>경로를 불러오는 중…</p>}><GpsRouteMap points={gpsDraft.points} /></Suspense>}
        <fieldset className="activity-sports" disabled={editing || Boolean(gpsDraft)}><legend>{editing || gpsDraft ? '종목 · 변경할 수 없어요' : '종목'}</legend>
          {ACTIVITY_SPORTS.map(value => <label key={value} data-selected={form.sport === value}>
            <input type="radio" name="sport" value={value} checked={form.sport === value} onChange={() => changeSport(value)} /><SportIcon sport={value}/><span>{SPORT_LABEL[value]}</span>
          </label>)}
        </fieldset>
        {!editing && !gpsDraft && onSelectDraft && <Suspense fallback={<p>보관한 GPS 측정 확인 중…</p>}><GpsDraftList date={form.date} sport={form.sport} onSelect={onSelectDraft} /></Suspense>}
        <fieldset className="activity-basics" disabled={Boolean(gpsDraft)}><legend className="sr-only">운동 측정값</legend>
          <Field id="activity-date" label="운동 날짜" type="date" required min="1900-01-01" max={editing && initialValues?.date > maxDate ? undefined : maxDate} value={form.date} onChange={e => change('date', e.target.value)} error={errors.date} />
          {/* One shared error line keeps both inputs on the same top line at any width or text size. */}
          <fieldset className="activity-duration"><legend>운동 시간</legend><div className="activity-duration-fields field">
            <label htmlFor="activity-minutes"><input id="activity-minutes" type="number" inputMode="numeric" required min="0" step="1" placeholder="30" value={form.minutes} onChange={e => change('minutes', e.target.value)} aria-invalid={errors.minutes ? 'true' : undefined} aria-describedby={durationError ? 'activity-duration-error' : undefined} /><span>분</span></label>
            <label htmlFor="activity-seconds"><input id="activity-seconds" type="number" inputMode="numeric" required min="0" max="59" step="1" value={form.seconds ?? '0'} onChange={e => change('seconds', e.target.value)} aria-invalid={errors.seconds ? 'true' : undefined} aria-describedby={durationError ? 'activity-duration-error' : undefined} /><span>초</span></label>
          </div>{durationError && <p id="activity-duration-error" className="field-error">{durationError}</p>}</fieldset>
          {hasDistance(form.sport) && <Field id="activity-distance" label={<>거리 ({distanceUnit(form.sport)})<span className="activity-optional">선택</span></>} type="number" inputMode={form.sport === 'swimming' ? 'numeric' : 'decimal'} min="0" step={form.sport === 'swimming' ? '1' : '0.001'} placeholder={form.sport === 'swimming' ? '1000' : '5.2'} value={form.distance} onChange={e => change('distance', e.target.value)} error={errors.distance} />}
          {form.sport === 'swimming' && <Field id="activity-laps" label="랩 수 (선택)" type="number" inputMode="numeric" min="0" max="10000" step="1" placeholder="20" hint="편도 한 번이 1랩입니다. 총 거리는 위에 직접 입력해 주세요." value={form.lapCount ?? ''} onChange={e => change('lapCount', e.target.value)} error={errors.lapCount} />}
        </fieldset>
        {form.sport === 'gym' && <section className="activity-sets" aria-labelledby="sets-title">
          <div className="activity-sets-head"><h2 id="sets-title">운동 세트</h2><span>{editing && form.originalHadSets ? '빈 횟수·중량은 미입력으로 저장' : '세트는 선택 · 맨몸은 0kg'}</span></div>
          <div className="exercise-history-status" role="status">
            {exerciseNamesPending && <span>내 기록의 운동 이름을 불러오는 중…</span>}
            {exerciseNamesError && <span>내 기록을 불러오지 못했어요. 기본 추천과 직접 입력은 사용할 수 있어요. {onExerciseNamesRetry && <button type="button" onClick={onExerciseNamesRetry}>다시 불러오기</button>}</span>}
          </div>
          {form.sets.map((row, index) => <fieldset className="activity-set" key={index}><legend>세트 {index + 1}</legend>
            <ExerciseNameInput id={'name-' + index} value={row.name} onChange={value => changeSet(index, 'name', value)} error={errors['name-' + index]} history={exerciseNames} onHistoryRequest={onExerciseNameFocus} />
            <Field id={'reps-' + index} label="횟수" type="number" inputMode="numeric" min={editing && form.originalHadSets ? '0' : '1'} step="1" value={row.reps} onChange={e => changeSet(index, 'reps', e.target.value)} error={errors['reps-' + index]} />
            <Field id={'weight-' + index} label="중량 (kg)" type="number" inputMode="decimal" min="0" step="0.01" value={row.weight} onChange={e => changeSet(index, 'weight', e.target.value)} error={errors['weight-' + index]} />
            <Button variant="ghost" aria-label={'세트 ' + (index + 1) + ' 삭제'} disabled={form.sets.length === 1} onClick={() => { change('sets', form.sets.filter((_, i) => i !== index)); setErrors({}); }}>삭제</Button>
          </fieldset>)}
          {errors.sets && <FormMessage>{errors.sets}</FormMessage>}
          <Button variant="ghost" disabled={form.sets.length >= 100} onClick={() => change('sets', [...form.sets, emptySet()])}>＋ 세트 추가</Button>
        </section>}
        <div className="field"><label htmlFor="activity-note">메모 <span className="activity-optional">선택</span></label>
          <textarea id="activity-note" rows="3" maxLength={1000} value={form.note} onChange={e => change('note', e.target.value)} aria-invalid={errors.note ? true : undefined} aria-describedby={errors.note ? 'activity-note-error' : undefined} placeholder="운동 중 느낀 점이나 남겨둘 내용" />
          {errors.note && <p id="activity-note-error" className="field-error">{errors.note}</p>}
        </div>
        <FormMessage>{message}</FormMessage>
        {savedConflict&&<Link className="btn btn-ghost" to={'/activities/'+savedConflict}>저장된 기록 확인·수정</Link>}
        <div className="activity-actions"><Button type="submit" disabled={busy}>{busy ? '저장 중…' : editing ? '수정 저장하기' : '기록 저장하기'}</Button>{!busy && <Link to={cancelTo} state={location.state}>취소</Link>}</div>
      </fieldset>
    </form>
  </div>;
}
