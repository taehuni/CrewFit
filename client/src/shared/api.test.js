import test from 'node:test';
import assert from 'node:assert/strict';
import { api, MUTATION_TIMEOUT_MS } from './api.js';
import { createRequestSignal } from './requestTimeout.js';

function withFetch(impl, run) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  return Promise.resolve().then(run).finally(() => { globalThis.fetch = original; });
}
// Resolves only when the request signal aborts, like a stalled network.
const stalled = (_url, init) => new Promise((_, reject) => {
  if (init.signal.aborted) return reject(init.signal.reason);
  init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
});

test('mutation timeout is explicit and 30 seconds; requests without timeoutMs get no deadline', async () => {
  assert.equal(MUTATION_TIMEOUT_MS, 30000);
  let seen;
  await withFetch(async (_url, init) => { seen = init; return Response.json({ reply: 'ok' }); }, async () => {
    assert.deepEqual(await api('/coach/chat', { token: 't', body: { message: 'hi' } }), { reply: 'ok' });
  });
  // AI coaching (server allows up to 120s) must not inherit a short client deadline.
  assert.equal(seen.signal, undefined);
  const timers = [];
  const plain = createRequestSignal(undefined, undefined, { setTimer: (...args) => timers.push(args) });
  assert.equal(plain.signal, undefined); assert.equal(timers.length, 0);
});

test('timeout is reported as a retryable timeout, distinct from caller cancellation', async () => {
  await withFetch(stalled, async () => {
    await assert.rejects(api('/coach/plans/manual', { body: { id: 'x' }, timeoutMs: 15 }), error => error.code === 'request_timeout' && /늦어지고/.test(error.message));
    const caller = new AbortController();
    const pending = api('/coach/plans/manual', { body: { id: 'x' }, timeoutMs: 1000, signal: caller.signal });
    caller.abort();
    await assert.rejects(pending, error => error.name === 'AbortError' && error.code !== 'request_timeout');
    const before = new AbortController(); before.abort();
    await assert.rejects(api('/x', { timeoutMs: 1000, signal: before.signal }), error => error.name === 'AbortError');
  });
});

test('timer and caller listener are cleaned up after completion', async () => {
  let cleared = 0, removed = 0;
  const caller = new AbortController();
  const original = caller.signal.removeEventListener.bind(caller.signal);
  caller.signal.removeEventListener = (...args) => { removed++; return original(...args); };
  const request = createRequestSignal(caller.signal, 1000, { setTimer: () => 7, clearTimer: id => { assert.equal(id, 7); cleared++; } });
  request.cleanup();
  assert.equal(cleared, 1); assert.equal(removed, 1);
  caller.abort();
  assert.equal(request.signal.aborted, false, 'a finished request no longer follows the caller signal');
});

test('server errors keep their message, code and status', async () => {
  await withFetch(async () => Response.json({ error: { code: 'conflict', message: '이미 다른 내용으로 저장됐어요.' } }, { status: 409 }), async () => {
    await assert.rejects(api('/coach/plans/manual', { body: {}, timeoutMs: 1000 }), { status: 409, code: 'conflict', message: '이미 다른 내용으로 저장됐어요.' });
  });
});
