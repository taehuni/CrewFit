const lockedBodies = new WeakMap();

function setOverflow(body, value, priority = '') {
  if (body.style.setProperty) body.style.setProperty('overflow', value, priority);
  else body.style.overflow = value;
}

// Every mounted surface owns one release function; cleanup order must not matter.
export function lockBodyScroll(body = globalThis.document?.body) {
  if (!body?.style) return () => {};
  let lock = lockedBodies.get(body);
  if (!lock) {
    lock = { owners: 0, overflow: body.style.overflow, priority: body.style.getPropertyPriority?.('overflow') || '' };
    lockedBodies.set(body, lock);
    setOverflow(body, 'hidden', lock.priority);
  }
  lock.owners++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--lock.owners > 0) return;
    setOverflow(body, lock.overflow, lock.priority);
    lockedBodies.delete(body);
  };
}
