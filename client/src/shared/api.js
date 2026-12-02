// Express /api 호출. 개발은 Vite 프록시(/api → 4000), 배포는 VITE_API_URL.
// 서버 에러 형식 { error: { code, message } } → Error(message)로 변환.
import { createRequestSignal, requestTimeoutError } from './requestTimeout.js';
export { MUTATION_TIMEOUT_MS, isRequestTimeout } from './requestTimeout.js';

// Keep the exact `import.meta.env.VITE_API_URL` expression: the Android build
// replaces it with a define. Outside Vite (unit tests) it falls back to ''.
function apiBase() { try { return import.meta.env.VITE_API_URL || ''; } catch { return ''; } }
const BASE = apiBase();

// timeoutMs is opt-in (e.g. MUTATION_TIMEOUT_MS for saves). Requests without it,
// such as AI coaching that may take up to 120 seconds, have no client deadline.
export async function api(path, { token, body, timeoutMs, signal, ...init } = {}) {
  const request = createRequestSignal(signal, timeoutMs);
  try {
    const res = await fetch(`${BASE}/api${path}`, {
      ...init,
      ...(request.signal ? { signal: request.signal } : {}),
      method: init.method || (body ? 'POST' : 'GET'),
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    // An abort while reading the body is not a success; other parse failures
    // keep the previous behaviour (null body).
    try { data = await res.json(); } catch { request.check(); }
    if (!res.ok) {
      const err = new Error(data?.error?.message || `요청에 실패했어요 (${res.status})`);
      err.code = data?.error?.code;
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (error) {
    if (request.timedOut()) throw requestTimeoutError();
    throw error;
  } finally {
    request.cleanup();
  }
}
