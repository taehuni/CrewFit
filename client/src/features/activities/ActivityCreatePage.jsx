import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { loadGpsDraft, finalizeGpsDraft } from '../tracking/index.js';
import { useAuth } from '../auth/index.js';
import { supabase } from '../../shared/supabaseClient.js';
import { queryKeys } from '../../shared/queryKeys.js';
import ActivityForm from './ActivityForm.jsx';
import { saveActivity, activityFormValues, recordToday } from './record.js';
import { exerciseRecordDraft } from './exerciseRecordDraft.js';
import { activitiesReturnTo } from './activityList.js';
import { initialActivitySport } from './sports.js';
import { useExerciseNames } from './useExerciseNames.js';
import { planActivityDraft,requestedWorkoutPlan,loadActivityPlan,activityPlanSearch } from './planActivity.js';
import {recordWorkoutPlan} from './planCompletion.js';
import {useEffect,useRef} from 'react';

export default function ActivityCreatePage() {
  const { user } = useAuth();
  const pending=useRef(null),alive=useRef(true),currentOwner=useRef(user?.id);currentOwner.current=user?.id;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const exerciseNames = useExerciseNames();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const planRequest=requestedWorkoutPlan(search,location.state,user.id);
  const plan=useQuery({queryKey:['workout-plan-record-source',user.id,planRequest.id],queryFn:({signal})=>loadActivityPlan(supabase,user.id,planRequest.id,signal),enabled:!!planRequest.id,staleTime:0,refetchOnWindowFocus:false,retry:false});
  const planDraft=plan.data?planActivityDraft({workoutPlan:plan.data,planOwnerId:user.id},user.id):null;
  const planId=planDraft?plan.data.id:null;
  const draftId = search.get('gpsDraft');
  const today = recordToday();
  // Pose measurement / camera-failure name draft. Ignored with a plan or GPS draft, or another account.
  const exerciseDraft = !planRequest.requested && !draftId ? exerciseRecordDraft(location.state,user.id,today) : null;
  const returnTo = planDraft?.returnTo || (planRequest.requested?'/coach?view=plans':exerciseDraft?.returnTo||activitiesReturnTo(location.state));
  const draft = useQuery({queryKey:queryKeys.gpsDraft(user.id,draftId),queryFn:({signal})=>loadGpsDraft(supabase,user.id,draftId,signal),enabled:Boolean(draftId),gcTime:0});
  const sport = planDraft?.values.sport || exerciseDraft?.values.sport || initialActivitySport(search.get('sport'));
  async function save(payload, markSaved) {
    const owner=user.id;
    if(!planId&&!draftId&&(!pending.current||pending.current.owner!==user.id))pending.current={owner:user.id,id:exerciseDraft?.requestId||crypto.randomUUID()};
    const activityId = planId ? await recordWorkoutPlan(supabase,planId,payload,draftId)
      : draftId ? await finalizeGpsDraft(supabase,draftId,payload.activity.note || '')
      : await saveActivity(supabase,user.id,payload,pending.current.id);
    if(!alive.current||currentOwner.current!==owner)return;
    markSaved();
    await Promise.allSettled([
      cache.invalidateQueries({ queryKey: queryKeys.activitiesRoot(user.id) }),
      cache.invalidateQueries({ queryKey: queryKeys.dashboardRoot(user.id) }),
      cache.invalidateQueries({ queryKey: queryKeys.gpsDraftsRoot(user.id) }),
      cache.invalidateQueries({ queryKey: queryKeys.attachmentChoices(user.id) }),
      cache.invalidateQueries({ queryKey: queryKeys.memberRoot(user.id) }),
      cache.invalidateQueries({queryKey:['workout-plans',user.id]}),
      cache.invalidateQueries({queryKey:['workout-plan-record-source',user.id],refetchType:'none'}),
      cache.invalidateQueries({queryKey:['coach',user.id]}),
    ]);
    if(!alive.current||currentOwner.current!==owner)return;
    navigate(planId?planDraft.returnTo:activityId ? `/activities/${activityId}` : returnTo || '/activities', {
      replace:true,
      state: { performedOn: payload.activity.performed_on,recordedPlanId:planId,recordedActivityId:activityId,activitiesReturnTo:activitiesReturnTo(location.state)||'/activities' },
    });
  }
  if(planRequest.requested&&!planRequest.id)return <div role="alert"><p>계획 주소가 올바르지 않아요.</p><Link className="btn btn-ghost" to="/coach?view=plans">계획 목록으로</Link></div>;
  if(planRequest.id&&plan.isPending)return <p role="status">운동 계획을 불러오는 중…</p>;
  if(planRequest.id&&plan.isError)return <div role="alert"><p>운동 계획을 불러오지 못했어요. 잠시 후 다시 확인해 주세요.</p><button className="btn btn-ghost" onClick={()=>plan.refetch()}>다시 시도</button> <Link to="/coach?view=plans">계획 목록으로</Link></div>;
  if(planRequest.id&&!planDraft)return <div role="alert"><p>이 계정에서 볼 수 없거나 삭제된 계획이에요.</p><Link className="btn btn-ghost" to="/coach?view=plans">내 계획 보기</Link></div>;
  if(plan.data?.activity_id)return <div><p>이미 운동 기록을 남긴 계획이에요.</p><Link className="btn btn-primary" to={`/activities/${plan.data.activity_id}`}>저장한 기록 보기</Link> <Link className="btn btn-ghost" to={returnTo}>계획으로 돌아가기</Link></div>;
  if (draftId && draft.isPending) return <p role="status">보관한 GPS 측정을 불러오는 중…</p>;
  if (draftId && (draft.isError || !draft.data)) return <div role="alert"><p>보관한 측정을 불러오지 못했어요.</p><button onClick={()=>draft.refetch()}>다시 시도</button> <Link to="/activities">기록 목록으로</Link></div>;
  if (draftId && draft.data.finalized_at) return <div><p>이미 운동 기록으로 저장한 측정이에요.</p>{draft.data.activity_id && <Link to={`/activities/${draft.data.activity_id}`}>저장한 기록 보기</Link>} <Link to="/activities">기록 목록으로</Link></div>;
  return <ActivityForm {...exerciseNames} key={`${user.id}:${planId||(exerciseDraft?'measured':'manual')}:${draftId||sport}`} initialSport={sport} today={today} cancelTo={returnTo || '/activities'} onSave={save}
    planTitle={!draftId ? planDraft?.title : undefined}
    planNote={!draftId ? planDraft?.note : undefined}
    gpsDraft={draftId ? draft.data : null} initialValues={draftId ? activityFormValues({activity:draft.data,sets:[]}) : planDraft?.values || exerciseDraft?.values}
    onSelectDraft={id=>setSearch(activityPlanSearch({planId,gpsDraftId:id}),{state:location.state})} onClearDraft={()=>setSearch(activityPlanSearch({planId,sport:planDraft?.values.sport||draft.data.sport}),{state:location.state})} />;
}
