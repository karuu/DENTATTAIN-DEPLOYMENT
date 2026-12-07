/**
 * Storage adapters. The store talks to this interface only, so the browser backend can later be
 * swapped for a server API without touching views.
 *
 *   get(key) -> string | null      set(key, value) -> { ok, error? }      remove(key)
 *
 * localStorage can be missing (privacy modes), throw on access (blocked site data) or run out of
 * quota. In each case we degrade to memory and report it instead of crashing.
 */
function memoryAdapter(kind) {
  const m = new Map();
  return {
    kind: kind || 'memory',
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => { m.set(k, String(v)); return { ok: true }; },
    remove: (k) => { m.delete(k); }
  };
}

function webAdapter(store, kind) {
  const shadow = memoryAdapter(); // keeps the latest value readable after a failed write
  return {
    kind: kind,
    get(k) {
      try { const v = store.getItem(k); return v != null ? v : shadow.get(k); } catch (e) { return shadow.get(k); }
    },
    set(k, v) {
      shadow.set(k, v);
      try { store.setItem(k, v); return { ok: true }; } catch (e) {
        const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
        return { ok: false, error: quota ? 'quota' : 'blocked' };
      }
    },
    remove(k) { shadow.remove(k); try { store.removeItem(k); } catch (e) { /* nothing to remove */ } }
  };
}

function probe(store) {
  try { const k = '__dentattain_probe__'; store.setItem(k, '1'); store.removeItem(k); return true; } catch (e) { return false; }
}

export function createStorage() {
  try { if (typeof localStorage !== 'undefined' && probe(localStorage)) return webAdapter(localStorage, 'local'); } catch (e) { /* fall through */ }
  return memoryAdapter('memory');
}
export function createSessionStorage() {
  try { if (typeof sessionStorage !== 'undefined' && probe(sessionStorage)) return webAdapter(sessionStorage, 'session'); } catch (e) { /* fall through */ }
  return memoryAdapter('memory');
}

export function parseJSON(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
