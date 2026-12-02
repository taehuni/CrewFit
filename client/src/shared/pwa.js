// Only the offline shell and explicit static assets are cached. Navigations
// always fetch fresh HTML, so reopening/reloading gets the current application
// bundle even while an older worker waits for its existing clients to close.
// No update overlay, forced reload, skipWaiting or controller takeover can
// interrupt an open form, camera or GPS session.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export function shouldRegisterServiceWorker({ prod, native, protocol, hostname, supported }) {
  if (!prod || native || !supported) return false;
  return protocol === 'https:' || (protocol === 'http:' && LOCAL_HOSTS.includes(hostname));
}

export function registerServiceWorker({ prod, native, win = window }) {
  const nav = win.navigator;
  if (!shouldRegisterServiceWorker({ prod, native, protocol: win.location.protocol, hostname: win.location.hostname, supported: !!nav?.serviceWorker })) return;
  const start = () => nav.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .catch(() => { /* The online app remains usable when offline setup fails. */ });
  if (win.document.readyState === 'complete') start();
  else win.addEventListener('load', start, { once: true });
}
