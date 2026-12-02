// Source checks only. Apply 20261201_activity_minimal_record.sql to a test DB separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../20261201_activity_minimal_record.sql',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const body=name=>source.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?end \\$\\$;`))?.[0]||'';

test('migration is additive and never rewrites existing rows',()=>{
 assert.doesNotMatch(source,/drop table|truncate|delete from public\.(activities|meals)|update public\.meals/i);
 assert.doesNotMatch(source,/alter table public\.(activities|meals)/i);
 assert.match(source,/^begin;/m);assert.match(source,/^commit;/m);
});

test('future dates are rejected for new rows and date changes only, in KST, for activities and meals',()=>{
 for(const [fn,column,table] of [['guard_activity_record_date','performed_on','activities'],['guard_meal_record_date','eaten_on','meals']]){
  const text=source.match(new RegExp(`create or replace function public\\.${fn}\\(\\)[\\s\\S]*?end \\$\\$;`))?.[0]||'';
  assert.match(text,new RegExp(`tg_op='UPDATE' and new\\.${column} is not distinct from old\\.${column} then return new`));
  assert.match(text,new RegExp(`new\\.${column}>\\(now\\(\\) at time zone 'Asia/Seoul'\\)::date`));
  assert.match(text,/record_date_in_future/);
  assert.match(source,new RegExp(`before insert or update of ${column} on public\\.${table}`));
 }
 assert.match(source,/guard_meal_record_date\(\) from public, anon, authenticated/);
});

test('gym saves allow time-only records but keep full set validation and request idempotency',()=>{
 const sets=body('crewfit_gym_sets_valid');
 assert.match(sets,/jsonb_array_length\(p_sets\)>100/);
 assert.doesNotMatch(sets,/jsonb_array_length\(p_sets\)(<1| not between)/);
 assert.match(sets,/\(v_item->>'reps'\)::numeric not between 1 and 32767/);
 assert.match(sets,/jsonb_typeof\(v_item->'weight_kg'\) is distinct from 'number'/);
 const create=body('create_activity_once');
 assert.match(create,/expected_user_id'\)::uuid is distinct from v_owner/);
 assert.match(create,/on conflict\(user_id,client_request_id\) where client_request_id is not null do nothing/);
 assert.match(create,/crewfit_gym_sets_valid\(p_sets\)/);
 assert.match(create,/v_sport<>'gym' and v_details \? 'exercise_label'/);
 assert.match(create,/security invoker set search_path=''/);
});

test('plan completion keeps the owner lock and idempotent return before validating',()=>{
 const plan=body('record_workout_plan');
 assert.ok(plan.indexOf('for update')<plan.indexOf('if found then return v_id'));
 assert.ok(plan.indexOf('if found then return v_id')<plan.indexOf('crewfit_gym_sets_valid'));
 assert.match(plan,/insert into public\.workout_plan_records\(plan_id,user_id,activity_id\)/);
 assert.doesNotMatch(plan,/save_gym_activity/);
});

test('explicit plan link checks owner, duplicate, same day, same sport and not-future plan',()=>{
 const link=body('link_activity_to_plan');
 assert.match(link,/where id=p_plan_id and user_id=v_owner for update/);
 assert.match(link,/from public\.activities where id=p_activity_id and user_id=v_owner/);
 assert.match(link,/plan_already_recorded/);assert.match(link,/activity_already_linked/);
 assert.match(link,/v_plan_sport is distinct from v_sport or v_plan_date is distinct from v_date/);
 assert.match(link,/v_plan_date>\(now\(\) at time zone 'Asia\/Seoul'\)::date/);
});

test('every new RPC is invoker-only and limited to signed-in users',()=>{
 for(const signature of ['create_activity_once\\(uuid,jsonb,jsonb\\)','record_workout_plan\\(uuid,jsonb,jsonb\\)','update_gym_activity_record\\(bigint,date,integer,text,jsonb,jsonb\\)','link_activity_to_plan\\(uuid,bigint\\)']){
  assert.match(source,new RegExp(`revoke all on function public\\.${signature} from public,anon`));
  assert.match(source,new RegExp(`grant execute on function public\\.${signature} to authenticated`));
 }
 assert.doesNotMatch(source,/security definer/);
});
