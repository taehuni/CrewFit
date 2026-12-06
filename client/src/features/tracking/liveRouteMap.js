import { routeSegments } from './tracking.js';
import { roundedDisplaySegments } from './routeDisplay.js';
import { disposeMapResources } from './mapSdk.js';
import { routeIsVisible } from './routeViewport.js';

// Timestamps decide where a signal gap starts, but never trigger a redraw by
// themselves. Native snapshots contain fresh arrays on every elapsed-time tick.
function routeGeometry(points) {
  return routeSegments(points).map(segment => segment
    .filter((point, index) => !index || point[0] !== segment[index - 1][0] || point[1] !== segment[index - 1][1])
    .map(point => point.slice(0, 2)));
}

export function createLiveRouteMap({
  element, sdk, key, customStyleId, onChange, paused = false,
  ResizeObserver: Observer = globalThis.ResizeObserver,
  queueMicrotask: enqueue = globalThis.queueMicrotask,
  setTimeout: schedule = globalThis.setTimeout,
  clearTimeout: cancel = globalThis.clearTimeout,
}) {
  const resources = { observer: null, map: null, overlays: [] };
  let disposed = false, maps, request, unsubscribe, handles = [], lines = [], marker;
  let points = [], geometry = [], geometryKey = '[]', renderedKey, markerKey, previousSize = '';
  let state = { phase: 'empty', following: true, error: null };
  let pendingPoint = null, viewportRevision = 0, viewportTimer, cameraUpdating = false;

  const active = () => !disposed && !paused && state.phase !== 'error' && Boolean(resources.map) && sdk.isCurrent(request);
  function publish(next) {
    if (disposed) return;
    const value = { ...state, ...next };
    if (value.phase === state.phase && value.following === state.following && value.error === state.error) return;
    state = value;
    onChange(value);
  }
  function cancelViewport() {
    viewportRevision++;
    pendingPoint = null;
    cancel(viewportTimer);
    viewportTimer = undefined;
  }
  function clearMap() {
    cancelViewport();
    const previousHandles = handles;
    handles = [];
    for (const handle of previousHandles) {
      try { maps.Event.removeListener(handle); } catch { /* Authentication failure can already have detached it. */ }
    }
    disposeMapResources(resources);
    lines = [];
    marker = null;
    renderedKey = markerKey = undefined;
    previousSize = '';
  }
  function fail(error = 'load') {
    if (disposed) return;
    publish({ phase: 'error', error });
    clearMap();
  }
  // SDK exceptions stay in this presentation layer; GPS collection is separate.
  function safely(action) {
    if (disposed) return;
    try { action(); } catch { fail(); }
  }
  function checkViewport() {
    if (!active() || !pendingPoint) return;
    const revision = viewportRevision, map = resources.map;
    enqueue(() => safely(() => {
      if (!active() || revision !== viewportRevision || resources.map !== map || !pendingPoint) return;
      const point = pendingPoint;
      cancelViewport();
      // Only the current position must be visible: an accumulated route can
      // extend beyond this neighborhood view without implying a coverage error.
      if (routeIsVisible(maps, map, [[point]])) publish({ phase: 'ready', error: null });
      else fail('coverage');
    }));
  }
  function centerCurrent() {
    if (!active() || !state.following || !geometry.length) return;
    cancelViewport();
    pendingPoint = geometry.at(-1).at(-1);
    cameraUpdating = true;
    try { resources.map.setCenter(new maps.LatLng(...pendingPoint)); }
    finally { cameraUpdating = false; }
    if (!active() || !pendingPoint) return;
    // setCenter at an unchanged position need not produce idle. Still validate
    // the settled bounds, including a GL camera clamped outside map coverage.
    viewportTimer = schedule(checkViewport, 1000);
  }
  function stopFollowing() {
    if (!active() || cameraUpdating || state.phase !== 'ready') return;
    cancelViewport();
    publish({ following: false });
  }
  function ownOverlay(overlay) {
    if (!active()) {
      try { overlay.setMap(null); } catch { /* Ignore a resource already destroyed by the SDK. */ }
      return null;
    }
    resources.overlays.push(overlay);
    return overlay;
  }
  function drawRoute() {
    if (renderedKey === geometryKey) return false;
    const segments = roundedDisplaySegments(points);
    for (let index = 0; index < segments.length; index++) {
      if (!active()) return false;
      const segment = segments[index], segmentKey = JSON.stringify(segment.map(point => point.slice(0, 2)));
      if (lines[index]?.key === segmentKey) continue;
      const path = segment.map(point => new maps.LatLng(point[0], point[1]));
      if (lines[index]) {
        lines[index].overlay.setPath(path);
        lines[index].key = segmentKey;
      } else {
        const overlay = ownOverlay(new maps.Polyline({ map: resources.map, path, strokeWeight: 5, strokeColor: '#ff550a', strokeOpacity: 0.9 }));
        if (!overlay) return false;
        lines.push({ overlay, key: segmentKey });
      }
    }
    for (const { overlay } of lines.splice(segments.length)) {
      resources.overlays = resources.overlays.filter(item => item !== overlay);
      overlay.setMap(null);
    }
    if (!active()) return false;
    const latest = geometry.at(-1).at(-1), nextMarkerKey = latest.join(':');
    if (nextMarkerKey !== markerKey) {
      const position = new maps.LatLng(...latest);
      if (marker) marker.setPosition(position);
      else marker = ownOverlay(new maps.Marker({
        map: resources.map, position, title: '최근 수집 위치', zIndex: 10,
        icon: {
          content: '<span aria-hidden="true" style="display:block;box-sizing:border-box;width:22px;height:22px;border:4px solid white;border-radius:50%;background:#ff550a;box-shadow:0 1px 5px #20252c66"></span>',
          size: new maps.Size(22, 22), anchor: new maps.Point(11, 11),
        },
      }));
      markerKey = nextMarkerKey;
    }
    renderedKey = geometryKey;
    return true;
  }
  function resizeMap() {
    const { offsetWidth: width, offsetHeight: height } = element;
    if (!width || !height || previousSize === `${width}:${height}`) return false;
    previousSize = `${width}:${height}`;
    resources.map.setSize(new maps.Size(width, height));
    return true;
  }
  function sync(forceCenter = false) {
    if (disposed || paused || state.phase === 'error') return;
    if (!geometry.length) {
      clearMap();
      publish({ phase: 'empty', error: null });
      return;
    }
    if (!maps) {
      if (request) return;
      publish({ phase: 'loading', error: null });
      unsubscribe = sdk.subscribe(() => fail());
      request = sdk.load({ key, gl: Boolean(customStyleId) });
      request.then(loaded => {
        if (disposed || !sdk.isCurrent(request) || state.phase === 'error') return;
        maps = loaded;
        safely(() => sync());
      }).catch(() => fail());
      return;
    }
    if (!sdk.isCurrent(request)) return;
    if (!resources.map) {
      publish({ phase: 'loading', error: null });
      resources.map = new maps.Map(element, {
        center: new maps.LatLng(...geometry.at(-1).at(-1)), zoom: 16,
        ...(customStyleId ? { gl: true, customStyleId } : {}),
      });
      // Authentication can fail synchronously in the constructor.
      if (!active()) { clearMap(); return; }
      handles.push(maps.Event.addListener(resources.map, 'idle', checkViewport));
      handles.push(maps.Event.addListener(resources.map, 'dragstart', stopFollowing));
      handles.push(maps.Event.addListener(resources.map, 'zoom_changed', stopFollowing));
      handles.push(maps.Event.once(resources.map, 'init', () => safely(centerCurrent)));
      if (Observer) {
        resources.observer = new Observer(() => safely(() => {
          if (active() && resizeMap()) centerCurrent();
        }));
        resources.observer.observe(element);
      }
    }
    if (!active()) return;
    const changed = drawRoute();
    if (!active()) return;
    const resized = resizeMap();
    if (changed || resized || forceCenter) centerCurrent();
  }
  return {
    update(nextPoints) {
      safely(() => {
        const nextGeometry = routeGeometry(nextPoints), nextKey = JSON.stringify(nextGeometry);
        if (nextKey === geometryKey) return;
        points = nextPoints;
        geometry = nextGeometry;
        geometryKey = nextKey;
        sync();
      });
    },
    setPaused(value) {
      safely(() => {
        if (paused === value) return;
        paused = value;
        if (paused) cancelViewport();
        else sync(true);
      });
    },
    follow() {
      safely(() => {
        if (!active()) return;
        publish({ following: true });
        centerCurrent();
      });
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      clearMap();
      points = geometry = [];
    },
  };
}
