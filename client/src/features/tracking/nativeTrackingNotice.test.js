import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeTrackingNotice, nativeTrackingEntry } from './nativeTrackingNotice.js';

test('finished GPS stays in the record entry instead of a page-wide banner', () => {
  for (const path of ['/home', '/activities', '/coach', '/pose', '/store', '/feed', '/meals', '/activities/new']) {
    assert.equal(nativeTrackingNotice('done', path), null);
  }
  assert.equal(nativeTrackingEntry('done').action, '이어서 저장하기');
  assert.equal(nativeTrackingEntry('idle').action, '종목 선택하기');
  for (const status of ['running','waiting']) assert.equal(nativeTrackingEntry(status).action, '측정 화면 열기');
});

test('active GPS is visible across tasks, but does not duplicate the measurement screen', () => {
  for (const status of ['waiting', 'running']) {
    assert.equal(nativeTrackingNotice(status, '/coach')?.kind, 'active');
    assert.equal(nativeTrackingNotice(status, '/activities/track'), null);
  }
  assert.notEqual(nativeTrackingNotice('waiting', '/home')?.title, nativeTrackingNotice('running', '/home')?.title);
  for (const status of ['idle', undefined, 'unknown']) assert.equal(nativeTrackingNotice(status, '/home'), null);
});
