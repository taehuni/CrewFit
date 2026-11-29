-- Direct meal creation: retry one save without inserting a second meal.
-- Additive migration. Existing meals, their IDs, and RLS policies are retained.
begin;

alter table public.meals add column if not exists client_request_id uuid;
create unique index if not exists meals_client_request_unique
 on public.meals(user_id, client_request_id) where client_request_id is not null;

-- The caller's JWT remains the authority. No service role or security definer.
-- A response may be lost after commit: return the existing row on the retry.
-- Never overwrite a previously committed meal with changed retry contents.
create or replace function public.create_meal_once(p_request_id uuid, p_meal jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_owner uuid := auth.uid();
 v_row public.meals%rowtype;
 v_source uuid;
 v_date date;
 v_item jsonb;
begin
 if v_owner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_request_id is null or jsonb_typeof(p_meal) is distinct from 'object' then
  raise exception 'Invalid meal save request' using errcode='22023';
 end if;
 -- This is a precondition, never an authority override. A session can change
 -- while a browser is preparing a request; reject before reading or writing.
 if (p_meal->>'expected_user_id')::uuid is distinct from v_owner then
  raise exception 'Account changed during meal save' using errcode='42501';
 end if;

 select * into v_row from public.meals
  where user_id=v_owner and client_request_id=p_request_id;
 if not found then
  if coalesce(p_meal->>'meal_type','') not in ('breakfast','lunch','dinner','snack')
     or coalesce(p_meal->>'eaten_on','') !~ '^\d{4}-\d{2}-\d{2}$'
     or jsonb_typeof(p_meal->'items') is distinct from 'array'
     or coalesce(jsonb_typeof(p_meal->'note'),'null') not in ('string','null')
     or coalesce(length(p_meal->>'note'),0)>1000 then
   raise exception 'Invalid meal' using errcode='22023';
  end if;
  v_date := (p_meal->>'eaten_on')::date;
  if v_date < date '1900-01-01' or v_date > date '9999-12-24'
     or jsonb_array_length(p_meal->'items') not between 1 and 30 then
   raise exception 'Invalid meal' using errcode='22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_meal->'items') loop
   if jsonb_typeof(v_item) is distinct from 'object'
      or jsonb_typeof(v_item->'name') is distinct from 'string'
      or length(btrim(v_item->>'name')) not between 1 and 100
      or (coalesce(jsonb_typeof(v_item->'amount'),'null') not in ('string','null'))
      or coalesce(length(v_item->>'amount'),0)>100 then
    raise exception 'Invalid meal item' using errcode='22023';
   end if;
   if coalesce(jsonb_typeof(v_item->'kcal'),'null') <> 'null' then
    if jsonb_typeof(v_item->'kcal') <> 'number' or (v_item->>'kcal') !~ '^\d+$' then
     raise exception 'Invalid meal calories' using errcode='22023';
    end if;
    if (v_item->>'kcal')::numeric > 100000 then
     raise exception 'Invalid meal calories' using errcode='22023';
    end if;
   end if;
  end loop;

  v_source := (p_meal->>'source_meal_plan_id')::uuid;
  -- A previously recorded/deleted plan can still be recovered by its source ID.
  if v_source is not null then
   select * into v_row from public.meals where user_id=v_owner and source_meal_plan_id=v_source;
   if not found and not exists(select 1 from public.meal_plans where id=v_source and user_id=v_owner) then
    raise exception 'Meal plan unavailable' using errcode='42501';
   end if;
  end if;

  if v_row.id is null then
   insert into public.meals(user_id,client_request_id,eaten_on,meal_type,items,note,source_meal_plan_id)
    values(v_owner,p_request_id,v_date,p_meal->>'meal_type',p_meal->'items',nullif(btrim(p_meal->>'note'),''),v_source)
    on conflict do nothing returning * into v_row;
   if not found then
    select * into v_row from public.meals
     where user_id=v_owner and (client_request_id=p_request_id or (v_source is not null and source_meal_plan_id=v_source))
     order by (client_request_id=p_request_id) desc nulls last limit 1;
   end if;
  end if;
 end if;

 if v_row.id is null then raise exception 'Meal save could not be confirmed' using errcode='40001'; end if;
 return jsonb_build_object('id',v_row.id::text,'user_id',v_row.user_id,
  'eaten_on',v_row.eaten_on,'meal_type',v_row.meal_type,'items',v_row.items,
  'note',v_row.note,'source_meal_plan_id',v_row.source_meal_plan_id);
end $$;
revoke all on function public.create_meal_once(uuid,jsonb) from public,anon;
grant execute on function public.create_meal_once(uuid,jsonb) to authenticated;
commit;
notify pgrst,'reload schema';

select to_regprocedure('public.create_meal_once(uuid,jsonb)') as meal_save;
