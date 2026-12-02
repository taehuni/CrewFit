-- Review and run separately on a test DB first. Additive only:
-- no table/row is dropped, deleted or rewritten. Existing future-dated rows are left untouched.
-- 1) KST "today" guard for real records (activities.performed_on, meals.eaten_on).
--    Only new rows and updates that change the date are checked. Meal plans (scheduled_on) stay unrestricted.
-- 2) Gym records may be saved with time only (0 sets) and an optional details.exercise_label.
--    Partial sets are still rejected: every saved set needs name, reps (1+) and weight (0+).
-- 3) Explicit, owner-checked linking of an already saved activity to a same-day, same-sport plan.
begin;

create or replace function public.crewfit_exercise_label_valid(p_details jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(p_details)='object' and (not (p_details ? 'exercise_label') or (
  jsonb_typeof(p_details->'exercise_label')='string'
  and length(p_details->>'exercise_label') between 1 and 100
  and p_details->>'exercise_label'=btrim(p_details->>'exercise_label')
  and p_details->>'exercise_label' !~ '[[:cntrl:]]')),false)
$$;

create or replace function public.crewfit_gym_sets_valid(p_sets jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare v_item jsonb;
begin
 if jsonb_typeof(p_sets) is distinct from 'array' or jsonb_array_length(p_sets)>100 then return false; end if;
 for v_item in select value from jsonb_array_elements(p_sets) loop
  if jsonb_typeof(v_item) is distinct from 'object'
     or jsonb_typeof(v_item->'exercise_name') is distinct from 'string'
     or length(btrim(v_item->>'exercise_name')) not between 1 and 100
     or jsonb_typeof(v_item->'set_no') is distinct from 'number' or (v_item->>'set_no') !~ '^\d+$'
     or jsonb_typeof(v_item->'reps') is distinct from 'number' or (v_item->>'reps') !~ '^\d+$'
     or jsonb_typeof(v_item->'weight_kg') is distinct from 'number' then
   return false;
  end if;
  if (v_item->>'set_no')::numeric not between 1 and 32767
     or (v_item->>'reps')::numeric not between 1 and 32767
     or (v_item->>'weight_kg')::numeric not between 0 and 9999.99
     or (v_item->>'weight_kg')::numeric<>round((v_item->>'weight_kg')::numeric,2) then
   return false;
  end if;
 end loop;
 return true;
end $$;
revoke all on function public.crewfit_exercise_label_valid(jsonb), public.crewfit_gym_sets_valid(jsonb) from public, anon;
grant execute on function public.crewfit_exercise_label_valid(jsonb), public.crewfit_gym_sets_valid(jsonb) to authenticated;

-- 1) Date guard. Unchanged dates pass so other fields of an existing row stay editable.
create or replace function public.guard_activity_record_date()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.performed_on is not distinct from old.performed_on then return new; end if;
 if new.performed_on>(now() at time zone 'Asia/Seoul')::date then
  raise exception 'record_date_in_future' using errcode='22008';
 end if;
 return new;
end $$;
create or replace function public.guard_meal_record_date()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.eaten_on is not distinct from old.eaten_on then return new; end if;
 if new.eaten_on>(now() at time zone 'Asia/Seoul')::date then
  raise exception 'record_date_in_future' using errcode='22008';
 end if;
 return new;
end $$;
revoke execute on function public.guard_activity_record_date(), public.guard_meal_record_date() from public, anon, authenticated;
drop trigger if exists activities_guard_record_date on public.activities;
create trigger activities_guard_record_date before insert or update of performed_on on public.activities
 for each row execute function public.guard_activity_record_date();
drop trigger if exists meals_guard_record_date on public.meals;
create trigger meals_guard_record_date before insert or update of eaten_on on public.meals
 for each row execute function public.guard_meal_record_date();

-- 2a) Idempotent direct save: same request/owner checks as 20261129, gym sets now 0..100.
create or replace function public.create_activity_once(p_request_id uuid,p_activity jsonb,p_sets jsonb default '[]')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_owner uuid:=auth.uid(); v_row public.activities%rowtype;
 v_date date; v_sport text; v_sets jsonb; v_details jsonb;
begin
 if v_owner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_request_id is null or jsonb_typeof(p_activity) is distinct from 'object' then
  raise exception 'Invalid activity request' using errcode='22023';
 end if;
 if (p_activity->>'expected_user_id')::uuid is distinct from v_owner then
  raise exception 'Account changed during activity save' using errcode='42501';
 end if;
 select * into v_row from public.activities where user_id=v_owner and client_request_id=p_request_id;
 if not found then
  v_sport:=p_activity->>'sport';
  v_details:=coalesce(p_activity->'details','{}'::jsonb);
  if coalesce(v_sport,'') not in ('running','walking','cycling','swimming','gym','other')
     or coalesce(p_activity->>'performed_on','') !~ '^\d{4}-\d{2}-\d{2}$'
     or jsonb_typeof(p_activity->'duration_sec') is distinct from 'number'
     or (p_activity->>'duration_sec') !~ '^\d+$'
     or coalesce(jsonb_typeof(p_activity->'note'),'null') not in ('string','null')
     or coalesce(length(p_activity->>'note'),0)>1000
     or jsonb_typeof(v_details) is distinct from 'object'
     or not public.crewfit_exercise_label_valid(v_details)
     or (v_sport<>'gym' and v_details ? 'exercise_label')
     or jsonb_typeof(p_sets) is distinct from 'array' then
   raise exception 'Invalid activity' using errcode='22023';
  end if;
  v_date:=(p_activity->>'performed_on')::date;
  if v_date<date '1900-01-01' or v_date>date '9999-12-24'
     or (p_activity->>'duration_sec')::numeric not between 1 and 2147483647 then
   raise exception 'Invalid activity values' using errcode='22023';
  end if;
  if coalesce(jsonb_typeof(p_activity->'distance_m'),'null')<>'null' then
   if jsonb_typeof(p_activity->'distance_m')<>'number' or (p_activity->>'distance_m') !~ '^\d+$'
      or (p_activity->>'distance_m')::numeric>2147483647 then
    raise exception 'Invalid activity distance' using errcode='22023';
   end if;
  end if;
  if v_sport='gym' then
   if not public.crewfit_gym_sets_valid(p_sets) then raise exception 'Invalid sets' using errcode='22023'; end if;
  elsif jsonb_array_length(p_sets)<>0 then raise exception 'Unexpected sets' using errcode='22023';
  end if;
  insert into public.activities(user_id,client_request_id,sport,performed_on,duration_sec,distance_m,note,details)
   values(v_owner,p_request_id,v_sport,v_date,(p_activity->>'duration_sec')::integer,
    (p_activity->>'distance_m')::integer,nullif(btrim(p_activity->>'note'),''),v_details)
   on conflict(user_id,client_request_id) where client_request_id is not null do nothing returning * into v_row;
  if found then
   if v_sport='gym' then
    insert into public.exercise_sets(activity_id,user_id,exercise_name,set_no,reps,weight_kg)
     select v_row.id,v_owner,btrim(s->>'exercise_name'),(s->>'set_no')::smallint,
      (s->>'reps')::smallint,(s->>'weight_kg')::numeric from jsonb_array_elements(p_sets) s;
   end if;
  else
   select * into v_row from public.activities where user_id=v_owner and client_request_id=p_request_id;
  end if;
 end if;
 if v_row.id is null then raise exception 'Activity save could not be confirmed' using errcode='40001'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('exercise_name',exercise_name,'set_no',set_no,'reps',reps,'weight_kg',weight_kg) order by id),'[]'::jsonb)
  into v_sets from public.exercise_sets where activity_id=v_row.id and user_id=v_owner;
 return jsonb_build_object('activity',jsonb_build_object('id',v_row.id::text,'user_id',v_row.user_id,'sport',v_row.sport,
  'performed_on',v_row.performed_on,'duration_sec',v_row.duration_sec,'distance_m',v_row.distance_m,'details',v_row.details,'note',v_row.note),'sets',v_sets);
end $$;
revoke all on function public.create_activity_once(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.create_activity_once(uuid,jsonb,jsonb) to authenticated;

-- 2b) Plan completion: same plan lock and idempotent return as 20261118, same validation as 2a.
create or replace function public.record_workout_plan(p_plan_id uuid,p_activity jsonb,p_sets jsonb default '[]')
returns bigint language plpgsql security invoker set search_path='' as $$
declare v_id bigint; v_owner uuid:=auth.uid(); v_sport text; v_date date; v_details jsonb;
begin
 if v_owner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 perform 1 from public.workout_plans where id=p_plan_id and user_id=v_owner for update;
 if not found then raise exception 'Plan unavailable' using errcode='42501'; end if;
 select activity_id into v_id from public.workout_plan_records where plan_id=p_plan_id and user_id=v_owner;
 if found then return v_id; end if;
 if jsonb_typeof(p_activity) is distinct from 'object' or jsonb_typeof(p_sets) is distinct from 'array' then
  raise exception 'Invalid workout' using errcode='22023';
 end if;
 v_sport:=p_activity->>'sport';
 v_details:=coalesce(p_activity->'details','{}'::jsonb);
 if coalesce(v_sport,'') not in ('running','walking','cycling','swimming','gym','other')
    or coalesce(p_activity->>'performed_on','') !~ '^\d{4}-\d{2}-\d{2}$'
    or jsonb_typeof(p_activity->'duration_sec') is distinct from 'number'
    or (p_activity->>'duration_sec') !~ '^\d+$'
    or coalesce(jsonb_typeof(p_activity->'note'),'null') not in ('string','null')
    or coalesce(length(p_activity->>'note'),0)>1000
    or jsonb_typeof(v_details) is distinct from 'object'
    or not public.crewfit_exercise_label_valid(v_details)
    or (v_sport<>'gym' and v_details ? 'exercise_label') then
  raise exception 'Invalid workout' using errcode='22023';
 end if;
 v_date:=(p_activity->>'performed_on')::date;
 if v_date<date '1900-01-01' or v_date>date '9999-12-24'
    or (p_activity->>'duration_sec')::numeric not between 1 and 2147483647 then
  raise exception 'Invalid workout values' using errcode='22023';
 end if;
 if coalesce(jsonb_typeof(p_activity->'distance_m'),'null')<>'null' then
  if jsonb_typeof(p_activity->'distance_m')<>'number' or (p_activity->>'distance_m') !~ '^\d+$'
     or (p_activity->>'distance_m')::numeric>2147483647 then
   raise exception 'Invalid workout distance' using errcode='22023';
  end if;
 end if;
 if v_sport='gym' then
  if not public.crewfit_gym_sets_valid(p_sets) then raise exception 'Invalid sets' using errcode='22023'; end if;
 elsif jsonb_array_length(p_sets)<>0 then raise exception 'Unexpected sets' using errcode='22023';
 end if;
 insert into public.activities(user_id,sport,performed_on,duration_sec,distance_m,note,details)
  values(v_owner,v_sport,v_date,(p_activity->>'duration_sec')::integer,
   (p_activity->>'distance_m')::integer,nullif(btrim(p_activity->>'note'),''),v_details) returning id into v_id;
 if v_sport='gym' then
  insert into public.exercise_sets(activity_id,user_id,exercise_name,set_no,reps,weight_kg)
   select v_id,v_owner,btrim(s->>'exercise_name'),(s->>'set_no')::smallint,
    (s->>'reps')::smallint,(s->>'weight_kg')::numeric from jsonb_array_elements(p_sets) s;
 end if;
 insert into public.workout_plan_records(plan_id,user_id,activity_id) values(p_plan_id,v_owner,v_id);
 return v_id;
end $$;
revoke all on function public.record_workout_plan(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.record_workout_plan(uuid,jsonb,jsonb) to authenticated;

-- 2c) Gym edit with details. The legacy update_gym_activity stays for records that already have sets.
create or replace function public.update_gym_activity_record(
 p_activity_id bigint,p_performed_on date,p_duration_sec integer,p_note text,p_sets jsonb,p_details jsonb
) returns bigint language plpgsql security invoker set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_performed_on is null or p_performed_on<date '1900-01-01' or p_performed_on>date '9999-12-24'
    or p_duration_sec is null or p_duration_sec<0 or coalesce(length(p_note),0)>1000
    or not public.crewfit_gym_sets_valid(p_sets) or not public.crewfit_exercise_label_valid(p_details) then
  raise exception 'Invalid gym activity' using errcode='22023';
 end if;
 perform 1 from public.activities where id=p_activity_id and user_id=v_owner and sport='gym' for update;
 if not found then raise exception 'activity not found' using errcode='P0002'; end if;
 update public.activities
  set performed_on=p_performed_on,duration_sec=p_duration_sec,note=nullif(btrim(p_note),''),details=p_details
  where id=p_activity_id and user_id=v_owner and sport='gym';
 delete from public.exercise_sets where activity_id=p_activity_id and user_id=v_owner;
 insert into public.exercise_sets(activity_id,user_id,exercise_name,set_no,reps,weight_kg)
  select p_activity_id,v_owner,btrim(s->>'exercise_name'),(s->>'set_no')::smallint,
   (s->>'reps')::smallint,(s->>'weight_kg')::numeric from jsonb_array_elements(p_sets) s;
 return p_activity_id;
end $$;
revoke all on function public.update_gym_activity_record(bigint,date,integer,text,jsonb,jsonb) from public,anon;
grant execute on function public.update_gym_activity_record(bigint,date,integer,text,jsonb,jsonb) to authenticated;

-- 3) User-chosen link of a saved activity to one plan. Never called automatically.
create or replace function public.link_activity_to_plan(p_plan_id uuid,p_activity_id bigint)
returns bigint language plpgsql security invoker set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_plan_sport text; v_plan_date date; v_sport text; v_date date; v_existing bigint;
begin
 if v_owner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select sport,scheduled_on into v_plan_sport,v_plan_date from public.workout_plans
  where id=p_plan_id and user_id=v_owner for update;
 if not found then raise exception 'Plan unavailable' using errcode='42501'; end if;
 select sport,performed_on into v_sport,v_date from public.activities where id=p_activity_id and user_id=v_owner;
 if not found then raise exception 'Activity unavailable' using errcode='42501'; end if;
 select activity_id into v_existing from public.workout_plan_records where plan_id=p_plan_id and user_id=v_owner;
 if found then
  if v_existing=p_activity_id then return v_existing; end if;
  raise exception 'plan_already_recorded' using errcode='23505';
 end if;
 if exists(select 1 from public.workout_plan_records where activity_id=p_activity_id and user_id=v_owner) then
  raise exception 'activity_already_linked' using errcode='23505';
 end if;
 if v_plan_sport is distinct from v_sport or v_plan_date is distinct from v_date
    or v_plan_date>(now() at time zone 'Asia/Seoul')::date then
  raise exception 'plan_link_mismatch' using errcode='22023';
 end if;
 insert into public.workout_plan_records(plan_id,user_id,activity_id) values(p_plan_id,v_owner,p_activity_id);
 return p_activity_id;
end $$;
revoke all on function public.link_activity_to_plan(uuid,bigint) from public,anon;
grant execute on function public.link_activity_to_plan(uuid,bigint) to authenticated;

commit;
notify pgrst,'reload schema';
select to_regprocedure('public.create_activity_once(uuid,jsonb,jsonb)') as activity_save,
 to_regprocedure('public.update_gym_activity_record(bigint,date,integer,text,jsonb,jsonb)') as gym_update,
 to_regprocedure('public.link_activity_to_plan(uuid,bigint)') as plan_link;
