// Build-time generator for /sw.js plus the cache policy it embeds.
// The policy functions are serialized into the worker with toString(), so they
// must stay self-contained (no references to module scope).
//
// Safety rules:
// - Only an explicit local shell (offline page, manifest, icons) and this
//   build's hashed /assets files are ever cached, keyed by path without query.
// - Navigations (HTML) are never cached; offline they show the static shell.
// - API, auth/OAuth callbacks, cross-origin (Supabase, Google, CDN), requests
//   with Authorization, non-GET and anything unknown bypass the worker.
// - No skipWaiting on install and no clients.claim(): an update waits for the
//   next start after its existing clients close.

export const PWA_CACHE_PREFIX = 'crewfit-shell-';
export const PWA_OFFLINE_PAGE = '/offline.html';
export const PWA_SHELL = ['/offline.html', '/manifest.webmanifest', '/pwa-icon.svg', '/pwa-maskable.svg', '/crewfit-mark.svg', '/pwa-192.png', '/pwa-512.png', '/pwa-maskable-512.png', '/apple-touch-icon.png'];

const BUILD_ASSET = /^assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|svg|png|webp)$/;
export function cacheableAssets(fileNames) {
  return [...new Set(fileNames.filter(name => BUILD_ASSET.test(name)).map(name => '/' + name))].sort();
}

export function cacheDecision(request, origin, shell, assets) {
  if (!request || request.method !== 'GET') return 'bypass';
  let url;
  try { url = new URL(request.url); } catch (error) { return 'bypass'; }
  if (url.origin !== origin) return 'bypass';
  if (request.hasAuthorization) return 'bypass';
  if (url.username || url.password || url.hash) return 'bypass';
  const authKeys = /^(?:code|token|token_hash|access_token|refresh_token|provider_token|provider_refresh_token|error|error_code|error_description)$/i;
  if ([...url.searchParams.keys()].some(key => authKeys.test(key))) return 'bypass';
  const path = url.pathname;
  if (/^\/(?:api|auth)(?:\/|$)/.test(path) || path === '/reset-password' || path === '/sw.js') return 'bypass';
  if (request.mode === 'navigate') return 'navigate';
  if (url.search || url.username || url.password) return 'bypass';
  if (shell.indexOf(path) !== -1) return 'shell';
  if (assets.indexOf(path) !== -1) return 'asset';
  return 'bypass';
}

export function cacheableResponse(response) {
  if (!response || !response.ok || response.status !== 200 || response.type !== 'basic' || response.redirected) return false;
  const control = (response.headers && response.headers.get('cache-control')) || '';
  return !/no-store|private/i.test(control);
}

export function buildServiceWorker({ version, shell = PWA_SHELL, assets = [] }) {
  if (!/^[a-z0-9-]{4,64}$/.test(version)) throw new Error('invalid service worker version');
  return `/* CrewFit service worker ${version}. Generated at build time; do not edit. */
'use strict';
const CACHE = ${JSON.stringify(PWA_CACHE_PREFIX + version)};
const PREFIX = ${JSON.stringify(PWA_CACHE_PREFIX)};
const SHELL = ${JSON.stringify(shell)};
const ASSETS = ${JSON.stringify(assets)};
const OFFLINE = ${JSON.stringify(PWA_OFFLINE_PAGE)};
${cacheDecision.toString()}
${cacheableResponse.toString()}
function describe(request) {
  return { method: request.method, url: request.url, mode: request.mode, hasAuthorization: request.headers.has('authorization') };
}
self.addEventListener('install', event => {
  // Intentionally no skipWaiting(): never take over an open form, camera or GPS session.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      for (const path of SHELL) {
        const request = new Request(new URL(path, self.location.origin).href, { cache: 'reload', credentials: 'omit' });
        const response = await fetch(request);
        // Allowlisted shell URLs still must not persist a redirected login
        // page, private/no-store response, or an unexpected origin/path.
        if (!cacheableResponse(response) || response.url !== request.url) throw new Error('invalid_offline_shell');
        await cache.put(path, response);
      }
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
});
self.addEventListener('activate', event => {
  // Remove older CrewFit shell caches only. Intentionally no clients.claim().
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.indexOf(PREFIX) === 0 && key !== CACHE).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const decision = cacheDecision(describe(request), self.location.origin, SHELL, ASSETS);
  if (decision === 'bypass') return;
  if (decision === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.open(CACHE).then(cache => cache.match(OFFLINE)).then(page => page || Response.error())));
    return;
  }
  const key = new URL(request.url).pathname;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(key).then(hit => {
    if (hit) return hit;
    return fetch(request).then(response => {
      if (decision === 'asset' && cacheableResponse(response)) event.waitUntil(cache.put(key, response.clone()));
      return response;
    });
  })));
});
`;
}
