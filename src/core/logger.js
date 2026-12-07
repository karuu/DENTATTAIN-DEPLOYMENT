/**
 * Central error reporting and defensive wrappers.
 * Nothing here touches the DOM, so the worker and tests can import it too.
 */
const MAX = 100;
const entries = [];
const listeners = new Set();

function record(level, scope, err, extra) {
  const e = {
    at: new Date().toISOString(), level: level, scope: scope,
    message: err && err.message ? err.message : String(err),
    stack: err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : '',
    extra: extra
  };
  entries.push(e);
  if (entries.length > MAX) entries.shift();
  const out = level === 'error' ? console.error : console.warn;
  out('[DentAttain:' + scope + ']', err, extra === undefined ? '' : extra);
  listeners.forEach((fn) => { try { fn(e); } catch (x) { /* a broken listener must not recurse */ } });
  return e;
}

export const logError = (scope, err, extra) => record('error', scope, err, extra);
export const logWarn = (scope, msg, extra) => record('warn', scope, msg, extra);
export const errorLog = () => entries.slice();
export function onError(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Runs fn; on throw, logs and returns the fallback (a value, or a function of the error). */
export function guard(scope, fn, fallback) {
  try { return fn(); } catch (e) {
    logError(scope, e);
    return typeof fallback === 'function' ? fallback(e) : fallback;
  }
}
export async function guardAsync(scope, fn, fallback) {
  try { return await fn(); } catch (e) {
    logError(scope, e);
    return typeof fallback === 'function' ? fallback(e) : fallback;
  }
}
