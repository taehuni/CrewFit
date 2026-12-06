import { useEffect, useRef, useState } from 'react';
import { getMapSdkLoader } from './mapSdk.js';
import { createLiveRouteMap } from './liveRouteMap.js';
import { routeSegments } from './tracking.js';

const customStyleId = import.meta.env.VITE_NAVER_MAP_STYLE_ID?.trim();

export default function LiveRouteMap({ points, paused = false, sessionId }) {
  const target = useRef(null), controller = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(() => ({ phase: routeSegments(points).length ? 'loading' : 'empty', following: true, error: null }));

  useEffect(() => {
    setState({ phase: 'empty', following: true, error: null });
    const current = createLiveRouteMap({
      element: target.current, sdk: getMapSdkLoader(),
      key: import.meta.env.VITE_NAVER_MAP_CLIENT_ID, customStyleId,
      onChange: setState, paused,
    });
    controller.current = current;
    current.update(points);
    return () => { controller.current = null; current.destroy(); };
    // Native snapshots change every second. Only a new session or explicit
    // retry owns a new controller; the effect below updates the existing map.
  }, [sessionId, attempt]);

  useEffect(() => {
    if (paused) controller.current?.setPaused(true);
    controller.current?.update(points);
    if (!paused) controller.current?.setPaused(false);
  }, [points, paused]);

  const ready = state.phase === 'ready', failed = state.phase === 'error';
  return <section className="native-live-map" data-state={state.phase} data-following={state.following} aria-label="측정 중 지도" aria-busy={state.phase === 'loading' && !paused}>
    <div ref={target} className="native-live-map-canvas" hidden={failed || state.phase === 'empty'} style={{ visibility: ready ? 'visible' : 'hidden' }} role="region" aria-label="현재 위치와 이동 경로 지도" />
    {failed ? <div className="native-live-map-fallback" role="status">
      <p>{state.error === 'coverage' ? '이 위치의 지도는 지원하지 않아요.' : '지도를 불러오지 못했어요.'}</p>
      <p>GPS 측정은 계속돼요.</p>
      <button type="button" className="btn btn-ghost" disabled={paused} onClick={() => setAttempt(value => value + 1)}>지도 다시 불러오기</button>
    </div> : <>
      <p className={ready ? 'sr-only' : 'native-live-map-status'} role="status">{state.phase === 'empty' ? '위치를 확인하면 지도에 표시해요.' : state.phase === 'loading' ? '지도를 불러오는 중…' : state.following ? '현재 위치를 따라가요.' : '이동 경로를 살펴보고 있어요.'}</p>
      {ready && <div className="native-live-map-actions"><button type="button" className="btn btn-ghost native-live-map-follow" title={state.following ? '현재 위치 따라가는 중' : '현재 위치로 돌아가기'} aria-pressed={state.following} disabled={paused} onClick={() => controller.current?.follow()}>현재 위치</button></div>}
    </>}
  </section>;
}
