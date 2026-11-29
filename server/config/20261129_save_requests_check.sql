-- 적용 순서: ① 20261129_meal_save_requests.sql ② 20261129_activity_save_requests.sql
-- 두 파일을 각각 실행한 다음 이 파일을 실행하세요. 결과 14행이 모두 '정상'이어야 합니다.
-- '확인 필요'가 있으면 새 웹/앱 배포를 멈추고 해당 항목을 확인하세요.
-- 읽기 전용 점검입니다. 함수·권한·인덱스 설정만 읽으며 실제 사용자 기록은 조회하지 않습니다.
-- SQL 점검 성공 후에도 개발/승인된 계정의 저장→재조회 검증은 별도로 필요합니다.
with targets(label,signature,table_name,index_name) as (values
 ('식단','public.create_meal_once(uuid,jsonb)','meals','meals_client_request_unique'),
 ('운동','public.create_activity_once(uuid,jsonb,jsonb)','activities','activities_client_request_unique')
), inspected as (
 select t.*,p.oid as function_oid,p.prosecdef,c.relrowsecurity,i.indisunique,i.indisvalid,
  exists(select 1 from information_schema.columns col where col.table_schema='public'
   and col.table_name=t.table_name and col.column_name='client_request_id' and col.udt_name='uuid') as has_request_id
 from targets t
 left join pg_proc p on p.oid=to_regprocedure(t.signature)
 left join pg_class c on c.oid=to_regclass('public.'||t.table_name)
 left join pg_index i on i.indexrelid=to_regclass('public.'||t.index_name)
), checks as (
 select label||' 저장 함수' as item,function_oid is not null as ok from inspected
 union all select label||' 사용자 권한 유지',function_oid is not null and not prosecdef from inspected
 union all select label||' 로그인 회원 실행',coalesce(has_function_privilege('authenticated',function_oid,'EXECUTE'),false) from inspected
 union all select label||' 비로그인 실행 차단',function_oid is not null and not coalesce(has_function_privilege('anon',function_oid,'EXECUTE'),true) from inspected
 union all select label||' 본인 기록 접근 제한',coalesce(relrowsecurity,false) from inspected
 union all select label||' 저장 요청 식별자',has_request_id from inspected
 union all select label||' 중복 저장 방지 인덱스',coalesce(indisunique and indisvalid,false) from inspected
)
select item as "확인 항목",case when ok then '정상' else '확인 필요' end as "결과" from checks order by item;
