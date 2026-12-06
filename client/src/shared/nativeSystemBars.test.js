import test from 'node:test';
import assert from 'node:assert/strict';
import { createSystemBarController, DEFAULT_SYSTEM_BAR_COLOR } from './nativeSystemBars.js';

const settle = () => new Promise(resolve => setImmediate(resolve));

test('closing a camera restores the mounted screen and closing that screen restores the app', async () => {
  const colors = [], bars = createSystemBarController(color => colors.push(color));
  const releaseScreen = bars.acquire('#182e25');
  await settle();
  const releaseCamera = bars.acquire('#111111');
  await settle();
  releaseCamera();
  await settle();
  releaseScreen();
  await settle();
  assert.deepEqual(colors, ['#182e25', '#111111', '#182e25', DEFAULT_SYSTEM_BAR_COLOR]);
});

test('releasing an older owner cannot reset the current screen, and null takes no ownership', async () => {
  const colors = [], bars = createSystemBarController(color => colors.push(color));
  const releaseOld = bars.acquire('#182e25');
  const releaseCurrent = bars.acquire('#111111');
  const releaseInactive = bars.acquire(null);
  releaseOld(); releaseInactive(); releaseOld();
  await settle();
  assert.deepEqual(colors, ['#111111']);
  releaseCurrent();
  await settle();
  assert.equal(colors.at(-1), DEFAULT_SYSTEM_BAR_COLOR);
});

test('slow bridge updates finish before restoration and superseded updates are skipped', async () => {
  const colors = [];
  let finish;
  const bars = createSystemBarController(color => {
    colors.push(color);
    if (colors.length === 1) return new Promise(resolve => { finish = resolve; });
  });
  const release = bars.acquire('#182e25');
  await settle();
  release();
  const releaseResult = bars.acquire('#f5f7f4');
  await settle();
  assert.deepEqual(colors, ['#182e25']);
  finish();
  await settle();
  assert.deepEqual(colors, ['#182e25', '#f5f7f4']);
  releaseResult();
  await settle();
  assert.equal(colors.at(-1), DEFAULT_SYSTEM_BAR_COLOR);
});

test('a rejected bridge request does not prevent later screens from restoring bars', async () => {
  const colors = [], failures = [];
  const bars = createSystemBarController(color => {
    colors.push(color);
    if (color === '#182e25') return Promise.reject(new Error('bridge unavailable'));
  }, error => failures.push(error.message));
  const release = bars.acquire('#182e25');
  await settle();
  release();
  await settle();
  assert.deepEqual(failures, ['bridge unavailable']);
  assert.deepEqual(colors, ['#182e25', DEFAULT_SYSTEM_BAR_COLOR]);
});

test('a failed error reporter cannot block subsequent screen updates', async () => {
  const colors = [];
  const bars = createSystemBarController(color => {
    colors.push(color);
    if (colors.length === 1) throw new Error('bridge unavailable');
  }, () => { throw new Error('reporter unavailable'); });
  const release = bars.acquire('#182e25');
  await settle();
  release();
  await settle();
  assert.deepEqual(colors, ['#182e25', DEFAULT_SYSTEM_BAR_COLOR]);
});
