/**
 * Hash router, page registry and navigation. Page access is declared as RBAC permissions,
 * so the sidebar, route guard and locked-page message all read the same rule.
 */
import { P, can, permissionsOf } from '../security/rbac.js';
import { render } from './render.js';
import { ui } from './state.js';

export const STAFF_PAGES = {
  dashboard: { title: 'Dashboard', icon: 'grid', perm: P.OPS_VIEW },
  appointments: { title: 'Appointments', icon: 'cal', perm: P.OPS_VIEW },
  review: { title: 'Pending review', icon: 'clipboard', perm: P.APPT_MANAGE },
  patients: { title: 'Patients', icon: 'users', perm: P.PATIENTS_MANAGE },
  reminders: { title: 'Reminder queue', icon: 'msg', perm: P.REMINDERS_SEND },
  waitlist: { title: 'Waitlist', icon: 'queue', perm: P.WAITLIST_MANAGE },
  feedback: { title: 'Patient feedback', icon: 'heart', perm: P.FEEDBACK_MANAGE },
  analytics: { title: 'Analytics', icon: 'chart', perm: P.ANALYTICS_VIEW },
  model: { title: 'Prediction model', icon: 'cpu', perm: P.MODEL_MANAGE },
  settings: { title: 'Settings', icon: 'sliders', perm: P.SETTINGS_MANAGE },
  book: { title: 'New appointment', icon: 'plus', perm: P.APPT_MANAGE, hidden: true }
};

export const PORTAL_PAGES = {
  home: { title: 'Dashboard', icon: 'home' },
  book: { title: 'Book / Reschedule', icon: 'cal' },
  history: { title: 'Appointment History', icon: 'receipt' },
  waitlist: { title: 'Waitlist', icon: 'queue' },
  account: { title: 'Feedback & Profile', icon: 'shield' }
};

export const PORTAL_ALIAS = { visits: ['history'], feedback: ['account', 'feedback'], profile: ['account', 'profile'] };

/** Roles that hold a page's permission (for the "restricted" message). */
export const rolesFor = (page) => ['Admin', 'Receptionist'].filter((r) => STAFF_PAGES[page] && permissionsOf(r).includes(STAFF_PAGES[page].perm));

// Route is tracked in memory and mirrored to location.hash when the host allows it
// (sandboxed previews and data: URLs can refuse hash navigation).
export let ROUTE_HASH = (typeof location !== 'undefined' && location.hash) || '';

export function parseRoute() {
  const h = (ROUTE_HASH || '').replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  if (parts[0] === 'app') return { area: 'app', page: parts[1] || 'dashboard' };
  if (parts[0] === 'portal') return { area: 'portal', page: parts[1] || 'home' };
  if (parts[0] === 'register') return { area: 'public', page: 'register' };
  return { area: 'public', page: 'login' };
}

export function onNav() { ui.drawer = ui.openAfterNav || null; ui.openAfterNav = null; ui.modal = null; ui.navOpen = false; ui.resetScroll = true; render(); }

export function go(hash, replace) {
  const changed = ROUTE_HASH !== hash; ROUTE_HASH = hash;
  try { if (location.hash !== hash) { if (replace) location.replace(hash); else location.hash = hash; } } catch (e) { /* host blocks hash navigation */ }
  if (changed) onNav(); else render();
}

/** Back/forward buttons and manual URL edits. */
export function initRouter() {
  window.addEventListener('hashchange', () => { if (location.hash === ROUTE_HASH) return; ROUTE_HASH = location.hash; onNav(); });
}

export const homeFor = (u) => (u.role === 'Patient' ? '#/portal/home' : '#/app/dashboard');

export const canSee = (u, page) => !!STAFF_PAGES[page] && can(u, STAFF_PAGES[page].perm);
