// Opt-in request deadline. Without timeoutMs the caller's signal is used as-is,
// so long AI requests keep their existing behaviour (no global deadline).
export const MUTATION_TIMEOUT_MS = 30000;

export function requestTimeoutError() {
  return Object.assign(new Error('응답이 늦어지고 있어요. 결과를 확인한 뒤 다시 시도해 주세요.'), { name: 'TimeoutError', code: 'request_timeout' });
}

function abortReason(signal) {
  return signal?.reason ?? new DOMException('요청을 취소했어요.', 'AbortError');
}

export function isRequestTimeout(error) { return error?.code === 'request_timeout'; }

export function createRequestSignal(callerSignal, timeoutMs, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (!(Number.isFinite(timeoutMs) && timeoutMs > 0)) {
    return { signal: callerSignal, timedOut: () => false, cleanup() {}, check() { if (callerSignal?.aborted) throw abortReason(callerSignal); } };
  }
  const controller = new AbortController();
  let timedOut = false;
  const forward = () => controller.abort(abortReason(callerSignal));
  if (callerSignal?.aborted) forward();
  else callerSignal?.addEventListener('abort', forward, { once: true });
  const timer = setTimer(() => {
    if (controller.signal.aborted) return; // caller cancellation wins
    timedOut = true;
    controller.abort(requestTimeoutError());
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup() { clearTimer(timer); callerSignal?.removeEventListener('abort', forward); },
    check() { if (controller.signal.aborted) throw timedOut ? requestTimeoutError() : abortReason(callerSignal); },
  };
}
