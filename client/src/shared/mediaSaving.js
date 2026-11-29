const unavailable = () => new Error('저장 결과를 확인하지 못했어요. 선택한 사진과 입력 내용은 유지됩니다. 다시 시도해 주세요.');

function targetOf({ userId, crewId }) {
  if (!userId) throw unavailable();
  return crewId == null
    ? { table: 'member_cards', field: 'user_id', id: userId, columns: 'avatar_path,bio' }
    : { table: 'crew_covers', field: 'crew_id', id: crewId, columns: 'image_path' };
}

async function readMetadata(db, target) {
  try {
    const result = await db.from(target.table).select(target.columns).eq(target.field, target.id).maybeSingle();
    if (result.error) throw unavailable();
    return result.data || null;
  } catch { throw unavailable(); }
}

function matches(actual, values) {
  if (values === null) return actual === null;
  return actual !== null && Object.keys(values).every(key => actual[key] === values[key]);
}

// Re-read the owner-scoped target before choosing insert/update. A preceding
// request may have committed even if its response never reached the editor.
// Storage cleanup is deliberately not performed after an uncertain write:
// a late commit could still point at that image after a cleanup read finishes.
export async function saveMediaMetadata(db, options) {
  const target = targetOf(options);
  const allowed = options.crewId == null ? ['avatar_path', 'bio'] : ['image_path'];
  const values = options.values === null && options.crewId != null ? null : Object.fromEntries(
    Object.entries(options.values || {}).filter(([key]) => allowed.includes(key)),
  );
  if (values !== null && !Object.keys(values).length) throw unavailable();
  const current = await readMetadata(db, target);
  if (matches(current, values)) return current;
  try {
    let query;
    if (values === null) query = db.from(target.table).delete().eq(target.field, target.id);
    else if (current) query = db.from(target.table).update(values).eq(target.field, target.id);
    else query = db.from(target.table).insert({ [target.field]: target.id, ...values });
    const result = await query.select(target.columns).maybeSingle();
    if (result.error || (values !== null && !matches(result.data || null, values))) throw unavailable();
    if (values === null) {
      // An RLS-filtered DELETE can succeed with zero affected rows. Confirm
      // absence before clearing the user's draft or announcing success.
      if (await readMetadata(db, target)) throw unavailable();
      return null;
    }
    return result.data;
  } catch {
    // If read-back confirms the intended contents, report success rather than
    // making a second upload. If it cannot confirm them, retain the upload.
    const saved = await readMetadata(db, target);
    if (matches(saved, values)) return saved;
    throw unavailable();
  }
}

export async function removeUnusedMedia(db, path) {
  if (!path) return;
  try {
    const [cards, covers] = await Promise.all([
      db.from('member_cards').select('user_id').eq('avatar_path', path).limit(1),
      db.from('crew_covers').select('crew_id').eq('image_path', path).limit(1),
    ]);
    if (!cards.error && !covers.error && Array.isArray(cards.data) && Array.isArray(covers.data) && !cards.data.length && !covers.data.length) {
      await db.storage.from('community-media').remove([path]);
    }
  } catch { /* Cleanup must not turn a confirmed profile save into a failure. */ }
}
