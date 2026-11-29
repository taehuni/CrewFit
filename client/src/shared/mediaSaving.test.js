import test from 'node:test';
import assert from 'node:assert/strict';
import { saveMediaMetadata, removeUnusedMedia } from './mediaSaving.js';

function mediaDb({ initial = null, fail = null, readBackFails = false } = {}) {
  let row = initial && { ...initial }, written = false, failed = false;
  const calls = [], removed = [];
  return { calls, removed, current: () => row, from(table) {
    const call = { table, filters: [] }; calls.push(call);
    return {
      select(columns) { call.columns = columns; return this; },
      eq(key, value) { call.filters.push([key, value]); return this; },
      insert(values) { call.kind = 'insert'; call.values = values; return this; },
      update(values) { call.kind = 'update'; call.values = values; return this; },
      delete() { call.kind = 'delete'; return this; },
      async maybeSingle() {
        if (!call.kind) {
          if (readBackFails && written) { readBackFails = false; return { error: new Error('read-back offline') }; }
          return { data: row && { ...row } };
        }
        if (fail === 'before' && !failed) { failed = true; return { error: { code: '42501' } }; }
        if (fail === 'zero-delete' && call.kind === 'delete') return { data: null, error: null };
        const previous = row;
        if (call.kind === 'delete') row = null;
        else row = { ...row, ...call.values };
        written = true;
        if (fail === 'after' && !failed) { failed = true; return { error: new Error('response lost after commit') }; }
        return { data: call.kind === 'delete' ? previous : { ...row } };
      },
    };
  }, storage: { from() { return { async remove(paths) { removed.push(...paths); return { error: null }; } }; } } };
}

test('a photo reference committed before response loss is verified and the uploaded image is retained', async () => {
  const db = mediaDb({ initial: { user_id: 'me', avatar_path: 'me/old.webp', bio: '' }, fail: 'after' });
  const result = await saveMediaMetadata(db, { userId: 'me', values: { avatar_path: 'me/new.webp' } });
  assert.equal(result.avatar_path, 'me/new.webp');
  assert.equal(db.current().avatar_path, 'me/new.webp');
  assert.deepEqual(db.removed, []);
  assert.equal(db.calls.filter(call => call.kind).length, 1);
});

test('an uncertain first insert can be retried with edits without a duplicate insert or photo cleanup', async () => {
  const db = mediaDb({ fail: 'after', readBackFails: true });
  await assert.rejects(saveMediaMetadata(db, { userId: 'me', values: { avatar_path: 'me/new.webp', bio: '처음 소개' } }), /저장 결과/);
  assert.equal(db.current().avatar_path, 'me/new.webp');
  const retried = await saveMediaMetadata(db, { userId: 'me', values: { avatar_path: 'me/new.webp', bio: '수정 소개' } });
  assert.equal(retried.bio, '수정 소개');
  assert.deepEqual(db.calls.filter(call => call.kind).map(call => call.kind), ['insert', 'update']);
  assert.deepEqual(db.removed, []);
});

test('failed metadata writes keep the previous photo and allow retry', async () => {
  const db = mediaDb({ initial: { avatar_path: 'me/old.webp', bio: '' }, fail: 'before' });
  await assert.rejects(saveMediaMetadata(db, { userId: 'me', values: { avatar_path: 'me/new.webp' } }), /저장 결과/);
  assert.equal(db.current().avatar_path, 'me/old.webp');
  assert.deepEqual(db.removed, []);
  await saveMediaMetadata(db, { userId: 'me', values: { avatar_path: 'me/new.webp' } });
  assert.equal(db.current().avatar_path, 'me/new.webp');
});

test('retry after crew cover removal is confirmed without recreating the cover', async () => {
  const db = mediaDb({ initial: { crew_id: 4, image_path: 'me/old.webp' }, fail: 'after' });
  assert.equal(await saveMediaMetadata(db, { userId: 'me', crewId: 4, values: null }), null);
  assert.equal(await saveMediaMetadata(db, { userId: 'me', crewId: 4, values: null }), null);
  assert.equal(db.calls.filter(call => call.kind).length, 1);
  assert.ok(db.calls.every(call => call.table === 'crew_covers' && call.filters.some(([key, value]) => key === 'crew_id' && value === 4)));
});

test('RLS-filtered zero-row cover removal cannot announce success while the cover still exists', async () => {
  const db = mediaDb({ initial: { crew_id: 4, image_path: 'me/old.webp' }, fail: 'zero-delete' });
  await assert.rejects(saveMediaMetadata(db, { userId: 'me', crewId: 4, values: null }), /저장 결과/);
  assert.equal(db.current().image_path, 'me/old.webp');
  assert.deepEqual(db.removed, []);
});

test('metadata writes allowlist fields and use the authenticated editor identity', async () => {
  const db = mediaDb();
  await saveMediaMetadata(db, { userId: 'me', values: { user_id: 'other', avatar_path: 'me/new.webp', bio: '' } });
  assert.equal(db.current().user_id, 'me');
  assert.ok(db.calls.filter(call => !call.kind).every(call => call.filters.some(([key, value]) => key === 'user_id' && value === 'me')));
});

function cleanupDb(cards, covers) {
  const removed = [];
  return { removed, from: table => ({ select() { return this; }, eq() { return this; }, async limit() { return table === 'member_cards' ? cards : covers; } }), storage: { from: () => ({ async remove(paths) { removed.push(...paths); } }) } };
}
test('old image cleanup skips referenced paths or uncertain reference lookups', async () => {
  for (const [cards, covers] of [[{ data: [{ user_id: 'me' }] }, { data: [] }], [{ data: [] }, { data: [{ crew_id: 4 }] }], [{ error: {} }, { data: [] }], [{ data: null }, { data: [] }]]) {
    const db = cleanupDb(cards, covers); await removeUnusedMedia(db, 'me/old.webp'); assert.deepEqual(db.removed, []);
  }
  const unused = cleanupDb({ data: [] }, { data: [] });
  await removeUnusedMedia(unused, 'me/old.webp');
  assert.deepEqual(unused.removed, ['me/old.webp']);
});
