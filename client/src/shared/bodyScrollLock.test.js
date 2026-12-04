import test from 'node:test';
import assert from 'node:assert/strict';
import {lockBodyScroll} from './bodyScrollLock.js';

const bodyWith = overflow => ({style: {overflow}});

test('closing the camera before its leave confirmation keeps the page locked until both close', () => {
  const body = bodyWith('auto');
  const closeCamera = lockBodyScroll(body);
  const closeConfirmation = lockBodyScroll(body);
  closeCamera();
  assert.equal(body.style.overflow, 'hidden');
  closeConfirmation();
  assert.equal(body.style.overflow, 'auto');
});

test('dismissing leave confirmation first keeps the camera lock and restores the original value last', () => {
  const body = bodyWith('scroll');
  const closeCamera = lockBodyScroll(body);
  const closeConfirmation = lockBodyScroll(body);
  closeConfirmation();
  assert.equal(body.style.overflow, 'hidden');
  closeCamera();
  assert.equal(body.style.overflow, 'scroll');
});

test('duplicate cleanup cannot release another open surface', () => {
  const body = bodyWith('');
  const closeCamera = lockBodyScroll(body);
  const closeConfirmation = lockBodyScroll(body);
  const closeNotice = lockBodyScroll(body);
  closeCamera();
  closeCamera();
  closeConfirmation();
  closeConfirmation();
  assert.equal(body.style.overflow, 'hidden');
  closeNotice();
  closeNotice();
  assert.equal(body.style.overflow, '');
});

test('a stale cleanup cannot unlock a later mounting cycle', () => {
  const body = bodyWith('auto');
  const oldCleanup = lockBodyScroll(body);
  oldCleanup();
  body.style.overflow = 'clip';
  const currentCleanup = lockBodyScroll(body);
  oldCleanup();
  assert.equal(body.style.overflow, 'hidden');
  currentCleanup();
  assert.equal(body.style.overflow, 'clip');
});

test('different bodies have independent owners and original overflow values', () => {
  const firstBody = bodyWith('auto'), secondBody = bodyWith('scroll');
  const releaseFirst = lockBodyScroll(firstBody);
  const releaseSecond = lockBodyScroll(secondBody);
  const releaseSecondModal = lockBodyScroll(secondBody);
  releaseSecond();
  releaseFirst();
  assert.equal(firstBody.style.overflow, 'auto');
  assert.equal(secondBody.style.overflow, 'hidden');
  releaseSecondModal();
  assert.equal(secondBody.style.overflow, 'scroll');
});

test('the last owner restores empty, already hidden, and explicit overflow values', () => {
  for (const overflow of ['', 'hidden', 'visible', 'auto', 'scroll', 'clip']) {
    const body = bodyWith(overflow);
    const release = lockBodyScroll(body);
    assert.equal(body.style.overflow, 'hidden');
    release();
    assert.equal(body.style.overflow, overflow);
  }
});

test('an existing inline overflow priority is preserved across nested owners', () => {
  const style = {
    overflow: 'scroll', priority: 'important',
    getPropertyPriority(name) { assert.equal(name, 'overflow'); return this.priority; },
    setProperty(name, value, priority) { assert.equal(name, 'overflow'); this.overflow = value; this.priority = priority; },
  };
  const body = {style};
  const closeCamera = lockBodyScroll(body), closeModal = lockBodyScroll(body);
  closeCamera();
  assert.equal(style.overflow, 'hidden');
  closeModal();
  assert.equal(style.overflow, 'scroll');
  assert.equal(style.priority, 'important');
});

test('a missing body has a harmless, repeatable cleanup', () => {
  const release = lockBodyScroll(null);
  assert.doesNotThrow(() => { release(); release(); });
});
