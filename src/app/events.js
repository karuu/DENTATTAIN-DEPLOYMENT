/**
 * Delegated DOM event wiring. Every handler goes through `dispatch`, which
 *   1. records activity for the session idle timer,
 *   2. authorizes the handler against app/policy.js (fail-closed),
 *   3. runs it inside a try/catch (sync or async), reporting failures instead of failing silently.
 */
import { logError, logWarn } from '../core/logger.js';
import { currentUser, touch } from '../security/auth.js';
import { toast } from '../ui/toast.js';
import { A } from './actions.js';
import { FORM } from './forms.js';
import { CH, IN } from './inputs.js';
import { authorize } from './policy.js';
import { fitDeck, render } from './render.js';
import { go, parseRoute } from './router.js';
import { ui } from './state.js';
import { anMove, rqMove } from './workflows.js';

function failed(kind, name, err) {
  logError(kind + ':' + name, err);
  toast('Something went wrong, so that action was not completed. Please try again.', 'err');
  try { render(); } catch (e) { /* render has its own boundary */ }
}

/** Runs a registered handler if the current user is allowed to. Returns false when blocked. */
export function dispatch(kind, table, name, data, args) {
  const fn = Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null;
  if (typeof fn !== 'function') { logWarn('events', 'No ' + kind + ' handler named "' + name + '"'); return false; }
  const user = currentUser();
  if (!authorize(kind, name, user, data)) {
    logWarn('policy', 'Blocked ' + kind + ' "' + name + '" for ' + (user ? user.role : 'guest'));
    toast(user ? 'You don’t have permission to do that.' : 'Please sign in first.', 'err');
    render();
    return false;
  }
  try {
    const r = fn.apply(null, args);
    if (r && typeof r.then === 'function') r.catch((e) => failed(kind, name, e));
  } catch (e) { failed(kind, name, e); }
  return true;
}

export function initEvents() {
  ['pointerdown', 'keydown', 'scroll'].forEach((t) => document.addEventListener(t, touch, { passive: true, capture: true }));

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-a]');
    if (!el) {
      const ln = e.target.closest('a[href^="#/"]');
      if (ln && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); go(ln.getAttribute('href')); }
      return;
    }
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    dispatch('action', A, el.dataset.a, el.dataset, [el.dataset, el, e]);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (ui.drawer || ui.modal)) { dispatch('action', A, 'closeOverlay', {}, [{}]); return; }
    const t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.matches && t.matches('tr[data-a]')) { e.preventDefault(); t.click(); return; }
    if (ui.modal || ui.drawer || /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    const pg = parseRoute().page;
    try {
      if (pg === 'reminders') { if (e.key === 'ArrowRight') { e.preventDefault(); rqMove(ui.rq.idx + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); rqMove(ui.rq.idx - 1); } }
      if (pg === 'analytics') { if (e.key === 'ArrowRight') { e.preventDefault(); anMove(ui.an.slide + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); anMove(ui.an.slide - 1); } }
    } catch (err) { logError('keyboard-nav', err); }
  });

  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-in]');
    if (el && IN[el.dataset.in]) dispatch('input', IN, el.dataset.in, el.dataset, [el.value, el, e]);
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-ch]');
    if (el && CH[el.dataset.ch]) dispatch('change', CH, el.dataset.ch, el.dataset, [el.type === 'checkbox' ? el.checked : el.value, el, e]);
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    dispatch('form', FORM, f.dataset.form, f.dataset, [new FormData(f), f]);
  });

  window.addEventListener('resize', () => fitDeck(false));
}
