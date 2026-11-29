// NAVER can clamp an overseas route to its supported map area. A successful
// tile load alone does not mean the recorded route is actually on screen.
export function fitRouteViewport(maps, map, segments) {
  const points = segments.flat().map(p => new maps.LatLng(p[0], p[1]));
  if (!points.length) return false;
  const first = points[0];
  const samePosition = points.every(p => p.equals(first));
  if (samePosition) {
    map.setCenter(first);
    map.setZoom(15, false);
  } else {
    const all = segments.flat();
    const bounds = new maps.LatLngBounds(
      new maps.LatLng(Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1]))),
      new maps.LatLng(Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))),
    );
    map.fitBounds(bounds, {top:24,right:24,bottom:24,left:24,maxZoom:18});
  }
  return routeIsVisible(maps, map, segments);
}

export function routeIsVisible(maps, map, segments) {
  const points = segments.flat();
  const visibleBounds = map.getBounds();
  return points.length > 0 && points.every(p => visibleBounds.hasLatLng(new maps.LatLng(p[0], p[1])));
}

// Position clamping can happen after setCenter/fitBounds returns, especially
// with GL maps. Check the settled camera once, not every time the user pans.
export function watchRouteViewport(maps, map, segments, {onVisible,onUnavailable,isActive}) {
  let pending = false, stopped = false, validated = false, scheduled = false;
  const settled = maps.Event.addListener(map, 'idle', () => {
    if (scheduled || stopped || !pending || !isActive()) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (stopped || !pending || !isActive()) return;
      pending = false;
      if (routeIsVisible(maps, map, segments)) { validated = true;onVisible(); }
      else onUnavailable();
    });
  });
  const fit = () => {
    if (stopped || !isActive()) return;
    pending = !validated;
    fitRouteViewport(maps, map, segments);
  };
  const initialized = maps.Event.once(map, 'init', () => { validated = false;fit(); });
  return {
    fit,
    stop() { stopped = true;pending = false;for (const handle of [settled,initialized]) { try { maps.Event.removeListener(handle); } catch { /* The SDK may already be disposed after authentication failure. */ } } },
  };
}
