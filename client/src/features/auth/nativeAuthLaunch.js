const KEY = 'crewfit-native-auth-launch';

function isAuthLink(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'com.crewfit.app:' && url.hostname === 'auth' &&
      ['/google', '/email', '/recovery', '/calendar'].includes(url.pathname);
  } catch { return false; }
}

async function fingerprint(raw) {
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

// Capacitor returns the Activity's original Intent again after WebView reloads.
// Keep only its one-way fingerprint, never an authorization code or callback URL.
// Warm appUrlOpen events must not replace this marker: the original launch Intent
// remains unchanged even after a different authentication link opens the app.
export function createNativeAuthLaunch({ storage, receive, digest = fingerprint }) {
  return async raw => {
    if (!isAuthLink(raw)) return false;
    const mark = await digest(raw);
    if (storage.getItem(KEY) === mark) return true;
    // Fail closed if persistence is unavailable. Processing without this marker
    // would replay the same one-use code on every authentication navigation.
    storage.setItem(KEY, mark);
    if (storage.getItem(KEY) !== mark) throw new Error('앱 인증 상태를 보관하지 못했어요. 앱을 다시 열어 주세요.');
    return receive(raw);
  };
}

export async function initializeNativeAuthLinks({ app, storage, receive }) {
  let initializing = true, launchUrl;
  const queued = [];
  const listener = await app.addListener('appUrlOpen', ({ url }) => {
    if (initializing) queued.push(url);
    else if (url !== launchUrl) void receive(url);
  });
  try {
    launchUrl = (await app.getLaunchUrl())?.url;
    if (launchUrl) await createNativeAuthLaunch({ storage, receive })(launchUrl);
  } catch (error) {
    // Do not process a queued callback without first protecting its cold Intent.
    try { await listener.remove(); } catch { /* best effort */ }
    throw error;
  }
  initializing = false;
  for (const url of queued) {
    if (url !== launchUrl) await receive(url);
  }
}
