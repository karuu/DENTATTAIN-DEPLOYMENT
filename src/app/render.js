/**
 * Render loop with per-region error boundaries and route guards.
 *
 * Each region (header, sidebar, page, footer, overlays) renders inside its own boundary: a failure
 * in one chart or drawer is logged and replaced by a recoverable error card while the rest of the
 * app keeps working. DOM mount points are verified before use, and post-render hooks (focus,
 * carousels, deck height) tolerate elements that are missing.
 */
import { PORTAL_ALIAS, PORTAL_PAGES, STAFF_PAGES, canSee, go, homeFor, parseRoute, rolesFor } from './router.js';
import { ui } from './state.js';
import { housekeeping } from './workflows.js';
import { CLINIC } from '../config/constants.js';
import { guard, logError } from '../core/logger.js';
import { esc } from '../core/utils.js';
import { DB } from '../data/store.js';
import { currentUser, isStaff } from '../security/auth.js';
import { ROLES } from '../security/rbac.js';
import { pageHead } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { updateLenses } from '../ui/liquid.js';
import { morph } from '../ui/morph.js';
import { footer, header, sidebar } from '../ui/shell.js';
import { viewAnalytics } from '../views/analytics.js';
import { viewAppointments, viewReview } from '../views/appointments.js';
import { viewLogin, viewRegister } from '../views/auth.js';
import { startBooking, viewBooking } from '../views/booking.js';
import { viewDashboard } from '../views/dashboard.js';
import { viewFeedbackAdmin } from '../views/feedback.js';
import { viewModel } from '../views/model.js';
import { overlays } from '../views/overlays.js';
import { viewPatients } from '../views/patients.js';
import { viewPortalAccount, viewPortalBook, viewPortalHistory, viewPortalHome, viewPortalWaitlist } from '../views/portal.js';
import { viewReminders } from '../views/reminders.js';
import { viewSettings } from '../views/settings.js';
import { viewWaitlistAdmin } from '../views/waitlist.js';

const STAFF_VIEWS = {
  dashboard: viewDashboard, appointments: viewAppointments, review: viewReview, patients: viewPatients, reminders: viewReminders,
  waitlist: viewWaitlistAdmin, feedback: viewFeedbackAdmin, analytics: viewAnalytics, model: viewModel, settings: viewSettings,
  book: () => pageHead('New appointment', 'Front-desk booking · multi-service', '<a class="btn" href="#/app/appointments">Cancel</a>', 'Book') + viewBooking()
};
const PORTAL_VIEWS = { home: viewPortalHome, book: viewPortalBook, history: viewPortalHistory, waitlist: viewPortalWaitlist, account: viewPortalAccount };

/** Fallback shown in place of a region that threw while rendering. */
export function errorCard(region, err) {
  return '<section class="card error-card" role="alert"><div class="row">' + icon('warn', 20) + '<div class="grow"><h2>' + esc(region) + ' could not be displayed</h2>' +
    '<p class="small muted">The rest of DentAttain is still working. Your data has not been changed.</p></div>' +
    '<button class="btn sm" data-a="retryRender">' + icon('refresh', 15) + 'Try again</button></div>' +
    (err && err.message ? '<details class="small muted"><summary>Technical details</summary><code>' + esc(err.message) + '</code></details>' : '') + '</section>';
}
const boundary = (region, fn) => guard('render:' + region, fn, (e) => errorCard(region, e));

export function lockedView(page) {
  const u = currentUser();
  return '<div class="card locked-page"><span class="lock-badge">' + icon('lock', 26) + '</span><h1>' + esc(STAFF_PAGES[page].title) + ' is restricted</h1><p class="muted">Your role (' + esc(u ? u.role : 'guest') + ') does not have access. Allowed: ' + rolesFor(page).join(', ') + '.</p><a class="btn primary" href="#/app/dashboard">Back to dashboard</a></div>';
}

export function glide(trackId, from, to) {
  const track = document.getElementById(trackId); if (!track || from == null) return;
  track.style.transition = 'none'; track.style.transform = 'translateX(-' + from * 100 + '%)'; void track.offsetWidth;
  track.style.transition = ''; track.style.transform = 'translateX(-' + to * 100 + '%)';
}
export function fitDeck(animate) {
  const vp = document.getElementById('deck-vp'); const slide = document.getElementById('deck-' + ui.an.slide); if (!vp || !slide) return;
  const h = slide.offsetHeight;
  if (animate && ui.an.vpH) { vp.style.transition = 'none'; vp.style.height = ui.an.vpH + 'px'; void vp.offsetHeight; vp.style.transition = ''; }
  vp.style.height = h + 'px'; ui.an.vpH = h;
}

function mountPoint() {
  let el = document.getElementById('app');
  if (!el) {
    el = document.createElement('div'); el.id = 'app';
    document.body.prepend(el);
    logError('render', new Error('#app mount point was missing and has been recreated'));
  }
  return el;
}

function pageContent(u, route) {
  let page = route.page;
  if (isStaff(u)) {
    if (!STAFF_PAGES[page]) page = 'dashboard';
    if (!canSee(u, page)) return { page: page, title: STAFF_PAGES[page].title, html: lockedView(page) };
    if (page === 'book' && (!ui.booking || ui.booking.mode !== 'staff')) startBooking('staff');
    return { page: page, title: STAFF_PAGES[page].title, html: boundary(STAFF_PAGES[page].title, STAFF_VIEWS[page]) };
  }
  if (PORTAL_ALIAS[page]) { const al = PORTAL_ALIAS[page]; if (al[1]) ui.acct.tab = al[1]; page = al[0]; }
  if (!PORTAL_PAGES[page]) page = 'home';
  if (page === 'book' && (!ui.booking || ui.booking.mode !== 'patient')) startBooking('patient');
  return { page: page, title: PORTAL_PAGES[page].title, html: boundary(PORTAL_PAGES[page].title, PORTAL_VIEWS[page]) };
}

let rendering = false;
let again = false;

export function render() {
  if (!DB) return;
  if (rendering) { again = true; return; } // a render requested from inside a render runs right after
  rendering = true;
  try { renderOnce(); } catch (e) {
    logError('render', e);
    mountPoint().innerHTML = '<main class="page">' + errorCard('This page', e) + '</main>';
  } finally {
    rendering = false;
    if (again) { again = false; render(); }
  }
}

let frame = 0;
/** Coalesces background updates (analytics results, timers) into one render per frame. */
export function requestRender() {
  if (frame) return;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 16);
  frame = raf(() => { frame = 0; render(); });
}

function renderOnce() {
  const route = parseRoute(); let u = currentUser();
  if (u && !isStaff(u) && u.role !== ROLES.PATIENT) u = null;
  if (!u && route.area !== 'public') { go('#/login', true); return; }
  if (u && route.area === 'public') { go(homeFor(u), true); return; }
  if (u && u.role === ROLES.PATIENT && route.area === 'app') { go('#/portal/home', true); return; }
  if (u && isStaff(u) && route.area === 'portal') { go('#/app/dashboard', true); return; }
  guard('housekeeping', housekeeping);
  const ae = document.activeElement; const focus = ae && ae.id ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const sy = ui.resetScroll ? 0 : window.scrollY; ui.resetScroll = false;
  let html; let title;
  if (!u) {
    title = route.page === 'register' ? 'Create account' : 'Sign in';
    html = boundary('Header', () => header(null)) + boundary(title, route.page === 'register' ? viewRegister : viewLogin) + boundary('Footer', footer);
  } else {
    const pc = pageContent(u, route);
    title = pc.title;
    // The page wrapper is keyed by route: the morph replaces it (and its entrance plays) only on navigation.
    html = boundary('Header', () => header(u)) + '<div class="shell">' + boundary('Navigation', () => sidebar(u, pc.page)) +
      '<main class="main" id="main"><div class="page" data-key="' + route.area + '/' + pc.page + '">' + pc.html + '</div></main></div>' + boundary('Footer', footer);
  }
  const ov = u || ui.modal ? boundary('Dialog', overlays) : '';
  morph(mountPoint(), html + ov);
  document.title = title + ' · DentAttain · ' + CLINIC.name;
  afterRender(focus, sy);
}

function afterRender(focus, sy) {
  // An overlay the state says is open but that failed to mount is closed, so focus is not trapped.
  // (.is-leaving overlays are the previous dialog playing its exit animation; they never count as open)
  if (ui.drawer && !document.querySelector('.drawer:not(.is-leaving)')) ui.drawer = null;
  if (ui.modal && !document.querySelector('.modal:not(.is-leaving)')) ui.modal = null;
  guard('render:focus', () => {
    if (focus) {
      const el = document.getElementById(focus.id);
      if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); try { if (focus.s != null) el.setSelectionRange(focus.s, focus.e); } catch (e) { /* not a text input */ } }
    } else if (ui.drawer || ui.modal) {
      const box = document.querySelector('.drawer:not(.is-leaving), .modal:not(.is-leaving)');
      const c = document.querySelector('.drawer:not(.is-leaving) [data-a="closeOverlay"], .modal:not(.is-leaving) [data-a="closeOverlay"].icon-btn');
      if (c && !(box && box.contains(document.activeElement))) c.focus({ preventScroll: true });
    }
  });
  if (window.scrollY !== sy) window.scrollTo(0, sy);
  guard('render:lens', updateLenses);
  guard('render:carousel', () => {
    if (ui.rq.animFrom != null) { glide('rq-track', ui.rq.animFrom, ui.rq.idx); ui.rq.animFrom = null; }
    if (document.getElementById('deck-track')) { const anim = ui.an.animFrom != null; if (anim) { glide('deck-track', ui.an.animFrom, ui.an.slide); ui.an.animFrom = null; } fitDeck(anim); }
  });
  guard('render:svc-focus', () => {
    if (ui.svc.focus) { const el = document.getElementById('sv-name-' + ui.svc.focus); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); el.select(); } ui.svc.focus = null; }
  });
}
