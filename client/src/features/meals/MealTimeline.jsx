import { Link } from 'react-router';
import { MEAL_LABEL, visibleMealItems } from './mealRecord.js';
const symbols = { breakfast: '☀', lunch: '◒', dinner: '☾', snack: '✦' };
export default function MealTimeline({ items }) {
  return <ul className="meal-timeline" aria-label="날짜순 식사 기록" role="list">{items.map(meal => {
      const foods = visibleMealItems(meal.items), known = foods.filter(food => food.kcal !== null);
      return <li key={meal.id}><Link className="meal-entry" to={'/meals/' + meal.id} data-meal={meal.meal_type}>
        <div className="meal-entry-heading"><span className="meal-entry-symbol" aria-hidden="true">{symbols[meal.meal_type] || '◒'}</span><div><h3>{MEAL_LABEL[meal.meal_type] || '식사'}</h3><time dateTime={meal.eaten_on}>{new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' }).format(new Date(meal.eaten_on + 'T12:00:00+09:00'))}</time></div><span className="meal-entry-arrow" aria-hidden="true">›</span></div>
        <ul className="meal-entry-foods">{foods.slice(0, 3).map((food, i) => <li key={i}><strong>{food.name}</strong><span>{food.amount || '양 미입력'}</span></li>)}</ul>
        {foods.length > 3 && <p className="meal-entry-extra">외 {foods.length - 3}개 음식</p>}
        {!foods.length && <p className="meal-entry-extra">저장된 음식 없음</p>}
        {meal.note && <p className="meal-entry-note">{meal.note}</p>}
        <footer><span>{known.length ? <><strong>{known.reduce((sum, food) => sum + food.kcal, 0).toLocaleString('ko-KR')}</strong> kcal <small>· {known.length < foods.length ? '일부 음식 입력값' : '직접 입력값'}</small></> : '칼로리 미입력'}</span></footer>
      </Link></li>;
    })}</ul>;
}
