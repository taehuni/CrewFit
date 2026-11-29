import { isRouteErrorResponse, useRouteError } from 'react-router';
import './route-error.css';

export default function RouteErrorPage() {
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return <main className="route-error-page">
    <a className="route-error-brand" href="/home" aria-label="CrewFit 홈">
      <svg viewBox="0 0 240 240" aria-hidden="true"><use href="/crewfit-mark.svg#crewfit-symbol" /></svg>
      <span>CREWFIT</span>
    </a>
    <section aria-labelledby="route-error-title">
      <h1 id="route-error-title">{missing ? '페이지를 찾을 수 없어요.' : '화면을 불러오지 못했어요.'}</h1>
      <p>{missing ? '주소를 확인하거나 홈에서 다시 찾아보세요.' : '다시 불러오거나 홈으로 이동해 주세요. 저장한 기록은 그대로 유지돼요.'}</p>
      <div className="route-error-actions">
        {!missing && <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>다시 불러오기</button>}
        <a className="btn btn-ghost" href="/home">홈으로 이동</a>
      </div>
    </section>
  </main>;
}
