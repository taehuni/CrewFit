-- Additive: protect direct workout saves against response loss and session changes.
-- Existing activities, GPS/plan RPCs, and RLS policies remain intact.
begin;
alter table public.activities add column if not exists client_request_id uuid;
create unique index if not exists activities_client_request_unique
 on public.activities(user_id,client_request_id) where client_request_id is not null;

create or replace function public.create_activity_once(p_request_id uuid,p_activity jsonb,p_sets jsonb default '[]')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_owner uuid:=auth.uid(); v_row public.activities%rowtype;
 v_date date; v_sport text; v_item jsonb; v_sets jsonb;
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
  if coalesce(v_sport,'') not in ('running','walking','cycling','swimming','gym','other')
     or coalesce(p_activity->>'performed_on','') !~ '^\d{4}-\d{2}-\d{2}$'
     or jsonb_typeof(p_activity->'duration_sec') is distinct from 'number'
     or (p_activity->>'duration_sec') !~ '^\d+$'
     or coalesce(jsonb_typeof(p_activity->'note'),'null') not in ('string','null')
     or coalesce(length(p_activity->>'note'),0)>1000
     or jsonb_typeof(coalesce(p_activity->'details','{}'::jsonb)) is distinct from 'object'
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
   if jsonb_array_length(p_sets) not between 1 and 100 then raise exception 'Invalid sets' using errcode='22023'; end if;
   for v_item in select value from jsonb_array_elements(p_sets) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or jsonb_typeof(v_item->'exercise_name') is distinct from 'string'
       or length(btrim(v_item->>'exercise_name')) not between 1 and 100
       or jsonb_typeof(v_item->'set_no') is distinct from 'number' or (v_item->>'set_no') !~ '^\d+$'
       or jsonb_typeof(v_item->'reps') is distinct from 'number' or (v_item->>'reps') !~ '^\d+$'
       or jsonb_typeof(v_item->'weight_kg') is distinct from 'number' then
     raise exception 'Invalid set' using errcode='22023';
    end if;
    if (v_item->>'set_no')::numeric not between 1 and 32767
       or (v_item->>'reps')::numeric not between 1 and 32767
       or (v_item->>'weight_kg')::numeric not between 0 and 9999.99
       or (v_item->>'weight_kg')::numeric<>round((v_item->>'weight_kg')::numeric,2) then
     raise exception 'Invalid set values' using errcode='22023';
    end if;
   end loop;
  elsif jsonb_array_length(p_sets)<>0 then raise exception 'Unexpected sets' using errcode='22023';
  end if;
  insert into public.activities(user_id,client_request_id,sport,performed_on,duration_sec,distance_m,note,details)
   values(v_owner,p_request_id,v_sport,v_date,(p_activity->>'duration_sec')::integer,
    (p_activity->>'distance_m')::integer,nullif(btrim(p_activity->>'note'),''),coalesce(p_activity->'details','{}'::jsonb))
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
commit;
notify pgrst,'reload schema';
select to_regprocedure('public.create_activity_once(uuid,jsonb,jsonb)') as activity_save;
