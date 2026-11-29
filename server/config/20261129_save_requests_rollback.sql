-- 선택적 복구용입니다. 정상 설치 과정에서는 실행하지 마세요.
-- 문제가 생겨 이전 버전으로 돌아가기로 한 경우에만 사용합니다.
-- 먼저 웹/Android 앱도 이전 버전으로 되돌리세요. 새 버전은 함수가 없으면 직접 저장을 중단합니다.
-- 기존 운동·식단·세트, 요청 식별자 열, 중복 방지 인덱스는 지우지 않습니다.
-- 이전 클라이언트는 동작하지만, 응답이 끊겼을 때의 중복 저장 위험도 이전 상태로 돌아갑니다.
-- 다시 적용할 때는 식단 SQL→운동 SQL→상태 점검 SQL 순서로 실행한 뒤 새 클라이언트를 배포하세요.
begin;
drop function if exists public.create_activity_once(uuid,jsonb,jsonb);
drop function if exists public.create_meal_once(uuid,jsonb);
commit;
notify pgrst,'reload schema';
select to_regprocedure('public.create_meal_once(uuid,jsonb)') as meal_save,
 to_regprocedure('public.create_activity_once(uuid,jsonb,jsonb)') as activity_save;
-- 두 함수 결과가 모두 NULL이면 복구용 제거가 끝났습니다. 원래 기록은 유지됩니다.
