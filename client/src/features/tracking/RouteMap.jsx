import { useEffect, useMemo, useRef, useState } from 'react';
import {roundedDisplaySegments as displaySegments} from './routeDisplay.js';
import {disposeMapResources,getMapSdkLoader} from './mapSdk.js';
import {watchRouteViewport} from './routeViewport.js';
import './tracking.css';
const customStyleId = import.meta.env.VITE_NAVER_MAP_STYLE_ID?.trim();
function RouteOutline({ points }) {
  const segments = displaySegments(points), all = segments.flat();
  if (!all.length) return null;
  const xs = all.map(p => p[1] * Math.cos(all[0][0] * Math.PI / 180)), ys = all.map(p => -p[0]);
  const minX = Math.min(...xs), minY = Math.min(...ys), scale = 260 / Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 0.00001);
  const offsetX = (300 - (Math.max(...xs) - minX) * scale) / 2, offsetY = (300 - (Math.max(...ys) - minY) * scale) / 2;
  const xy = p => [offsetX + (p[1] * Math.cos(all[0][0] * Math.PI / 180) - minX) * scale, offsetY + (-p[0] - minY) * scale];
  return <svg className="route-outline" viewBox="0 0 300 300" role="img" aria-label="지도 배경 없는 GPS 경로 미리보기">{segments.map((segment, i) => <polyline key={i} points={segment.map(p => xy(p).join(',')).join(' ')} fill="none" stroke="#ff550a" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />)}<circle cx={xy(all[0])[0]} cy={xy(all[0])[1]} r="5" fill="#20252c" /><circle cx={xy(all.at(-1))[0]} cy={xy(all.at(-1))[1]} r="5" fill="#ff550a" /></svg>;
}
export default function RouteMap({ points }) {
  const target = useRef(null), [error, setError] = useState(false), [attempt, setAttempt] = useState(0), [ready, setReady] = useState(false);
  // Native polling returns fresh arrays even for the same finished route.
  // Only changed coordinates or an explicit retry should reload a failed map.
  const routeKey = JSON.stringify(points);
  const segments = useMemo(() => displaySegments(points), [routeKey]);
  const singlePoint = segments.length === 1 && segments[0].length === 1;
  useEffect(() => {
    let cancelled = false, viewport = null; const resources = {observer:null,map:null,overlays:[]}; setError(false);setReady(false);
    if (!segments.length) return;
    const sdk = getMapSdkLoader();
    function clearMap() { const current=viewport;viewport=null;try { current?.stop(); } finally { disposeMapResources(resources); } }
    function showFallback(reason = 'load') { if (!cancelled) { setError(reason); clearMap(); } }
    const unsubscribe = sdk.subscribe(() => showFallback());
    const request = sdk.load({key:import.meta.env.VITE_NAVER_MAP_CLIENT_ID,gl:Boolean(customStyleId)});
    request.then(maps => {
      if (cancelled || !sdk.isCurrent(request)) return;
      const first = segments[0][0]; const map = resources.map = new maps.Map(target.current, {
        center: new maps.LatLng(first[0], first[1]), zoom: 15,
        ...(customStyleId ? { gl: true, customStyleId } : {}),
      });
      if (!sdk.isCurrent(request)) { clearMap(); return; }
      for (const segment of segments) { const path = segment.map(p => new maps.LatLng(p[0], p[1])); resources.overlays.push(new maps.Polyline({ map, path, strokeWeight: 5, strokeColor: '#ff550a', strokeOpacity: 0.9 })); }
      const all = segments.flat(); for (const point of [all[0], all.at(-1)]) resources.overlays.push(new maps.Marker({ map, position: new maps.LatLng(point[0], point[1]) }));
      viewport = watchRouteViewport(maps, map, segments, {isActive:()=>!cancelled&&resources.map===map&&sdk.isCurrent(request),onVisible:()=>setReady(true),onUnavailable:()=>showFallback('coverage')});
      let previousSize = '';
      const fit = () => { if (cancelled || resources.map !== map || !sdk.isCurrent(request)) return; const { offsetWidth: width, offsetHeight: height } = target.current; if (!width || !height || previousSize === `${width}:${height}`) return; previousSize = `${width}:${height}`; map.setSize(new maps.Size(width, height)); viewport?.fit(); }; fit();
      if (resources.map !== map) return;
      resources.observer = new ResizeObserver(fit); resources.observer.observe(target.current);
    }).catch(() => showFallback());
    return () => { cancelled = true; unsubscribe(); clearMap(); };
  }, [segments, attempt]);
  if (!segments.length) return <div className="route-preview route-empty" role="status"><p>수집된 위치가 없어 지도를 표시할 수 없어요.</p></div>;
  const previewLabel = singlePoint ? '위치' : '경로';
  return <div className="route-preview" aria-busy={!ready&&!error}>{ready&&!error&&singlePoint&&<p className="route-location-note">수집된 위치 1개를 표시했어요. 이동 경로는 아직 없어요.</p>}<div ref={target} className="route-map" hidden={Boolean(error)} style={{visibility:ready?'visible':'hidden'}} role="img" aria-label={singlePoint ? 'GPS 수집 위치 지도' : 'GPS 운동 경로 지도'} />{error && <><p>{error === 'coverage' ? `이 위치의 지도를 표시할 수 없어 ${previewLabel}만 보여드려요.` : `지도를 불러오지 못해 ${previewLabel}만 표시해요.`}</p><RouteOutline points={points}/><button type="button" className="btn btn-ghost" onClick={() => setAttempt(n => n + 1)}>지도 다시 불러오기</button></>}</div>;
}
