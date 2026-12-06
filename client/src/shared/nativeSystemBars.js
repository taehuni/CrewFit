export const DEFAULT_SYSTEM_BAR_COLOR = '#f5f6f5';

// Each mounted full-screen surface owns its override until it releases it.
// Serialize bridge requests so a slow previous screen cannot overwrite a newer one.
export function createSystemBarController(apply, onError = () => {}) {
  const overrides = new Map();
  let pending = Promise.resolve(), revision = 0;
  const update = () => {
    const current = ++revision;
    const color = [...overrides.values()].at(-1) || DEFAULT_SYSTEM_BAR_COLOR;
    pending = pending.then(() => current === revision ? apply(color) : undefined).catch(error => {
      // Reporting failures must not leave the queue rejected for every later screen.
      try { onError(error); } catch { /* The next appearance update can still run. */ }
    });
  };
  return {
    acquire(color) {
      if (color == null) return () => {};
      const owner = Symbol('system-bar-surface');
      overrides.set(owner, color);
      update();
      return () => { if (overrides.delete(owner)) update(); };
    },
  };
}
