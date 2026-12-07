/**
 * Application shell: global header, role-aware sidebar and footer.
 */
import { PORTAL_PAGES, STAFF_PAGES, canSee, homeFor, parseRoute, rolesFor } from '../app/router.js';
import { P, can } from '../security/rbac.js';
import { ui } from '../app/state.js';
import { CLINIC } from '../config/constants.js';
import { addDays, dateTime, esc, fmtDate, initials, todayISO } from '../core/utils.js';
import { canComplete } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { currentUser, isStaff } from '../security/auth.js';
import { icon } from './icons.js';
import { themeToggleButton } from './theme.js';

export function countPendingReview() { return DB.appts.filter((a) => a.status === 'Pending' && canComplete(a)).length; }

export function reminderItems() {
  const t = todayISO(); const end = addDays(t, 7);
  return DB.appts.filter((a) => a.date >= t && a.date <= end && (a.status === 'Pending' || a.status === 'Confirmed') && a.reminder && a.reminder.state === 'pending' && dateTime(a.date, a.time).getTime() > Date.now());
}

export const newFeedbackCount = () => DB.feedback.filter((f) => f.status === 'New').length;

export function header(u) {
  const route = parseRoute();
  let right = '';
  if (!u) {
    right = '<a class="btn ghost sm" href="tel:' + CLINIC.mobile.replace(/\s/g, '') + '">' + icon('phone', 16) + '<span class="hide-sm">' + CLINIC.mobile + '</span></a>' +
      (route.page === 'register' ? '<a class="btn sm" href="#/login">Sign in</a>' : '<a class="btn sm" href="#/register"><span>Create<span class="hide-sm"> patient</span> account</span></a>');
  } else {
    let bell = '';
    if (isStaff(u)) {
      const n = reminderItems().length;
      bell = '<a class="icon-btn" href="#/app/reminders" aria-label="' + n + ' reminders due">' + icon('bell', 20) + (n ? '<span class="dot">' + n + '</span>' : '') + '</a>';
    } else {
      const offers = DB.waitlist.filter((w) => w.patientId === u.patientId && w.status === 'Offered').length;
      bell = '<a class="icon-btn" href="#/portal/waitlist" aria-label="' + offers + ' slot offers">' + icon('bell', 20) + (offers ? '<span class="dot">' + offers + '</span>' : '') + '</a>';
    }
    right = bell +
      '<div class="user-chip"><span class="avatar">' + esc(initials(u.name)) + '</span>' +
      '<span class="who"><b>' + esc(u.name) + '</b><span class="role-badge">' + esc(u.role) + '</span></span>' +
      '<button class="icon-btn" data-a="logout" aria-label="Sign out" title="Sign out">' + icon('logout', 19) + '</button></div>';
  }
  const ctx = !u ? '' : '<span class="h-divider"></span><span class="h-context">' + (isStaff(u) ? 'Clinic operations · <b>' + fmtDate(todayISO()) + '</b>' : 'Patient portal · <b>' + fmtDate(todayISO()) + '</b>') + '</span>';
  return '<header class="g-header" role="banner">' +
    (u ? '<button class="icon-btn menu-toggle" data-a="toggleNav" aria-label="Open navigation" aria-expanded="' + ui.navOpen + '">' + icon('menu', 20) + '</button>' : '') +
    '<a class="brand" href="' + (u ? homeFor(u) : '#/login') + '"><span class="brand-mark">' + icon('tooth', 19) + '</span><span class="brand-name"><b>DentAttain</b><span>Ngiti Dental Clinic · Molino, Cavite</span></span></a>' +
    ctx + '<span class="spacer"></span>' + themeToggleButton() + right + '</header>';
}

export function sidebar(u, page) {
  let html = '<nav class="sidebar' + (ui.navOpen ? ' open' : '') + '" aria-label="Main">';
  if (isStaff(u)) {
    const counts = { review: countPendingReview(), reminders: reminderItems().length, feedback: newFeedbackCount(), waitlist: DB.waitlist.filter((w) => w.status === 'Waiting').length };
    html += '<span class="nav-label">OPERATIONS</span>';
    Object.keys(STAFF_PAGES).forEach((k) => {
      const pg = STAFF_PAGES[k]; if (pg.hidden) return;
      if (k === 'analytics') html += '<span class="nav-label">INTELLIGENCE</span>';
      const ok = canSee(u, k);
      const c = ok && counts[k] ? '<span class="count' + (k === 'review' ? ' warn' : k === 'reminders' ? ' hot' : '') + '">' + counts[k] + '</span>' : '';
      html += '<a class="nav-item' + (k === page ? ' active' : '') + (ok ? '' : ' locked') + '" href="#/app/' + k + '"' + (k === page ? ' aria-current="page"' : '') + '>' + icon(pg.icon) + pg.title + (ok ? c : '<span class="lock" title="Restricted to ' + rolesFor(k).join(', ') + '">' + icon('lock', 15) + '</span>') + '</a>';
    });
    html += '<div class="side-foot col gap-6"><span class="sys-ok"><i></i>MODEL ONLINE · ' + esc(DB.model.algo.toUpperCase()) + '</span><span>Signed in as ' + esc(u.role) + ' · clinic-wide view</span></div>';
  } else {
    html += '<span class="nav-label">PATIENT PORTAL</span>';
    const offers = DB.waitlist.filter((w) => w.patientId === u.patientId && w.status === 'Offered').length;
    Object.keys(PORTAL_PAGES).forEach((k) => {
      const pg = PORTAL_PAGES[k];
      html += '<a class="nav-item' + (k === page ? ' active' : '') + '" href="#/portal/' + k + '"' + (k === page ? ' aria-current="page"' : '') + '>' + icon(pg.icon) + pg.title + (k === 'waitlist' && offers ? '<span class="count hot">' + offers + '</span>' : '') + '</a>';
    });
    html += '<div class="side-foot">Need help? Call ' + CLINIC.landline + '</div>';
  }
  return html + '</nav>';
}

export function footer() {
  const u = currentUser();
  return '<footer class="g-footer" role="contentinfo"><div class="cols">' +
    '<div class="col"><div class="row"><span class="brand-mark">' + icon('tooth', 18) + '</span><div><b style="color:var(--ink);font-size:16px">' + CLINIC.name + '</b><div class="small">' + CLINIC.tagline + '</div></div></div>' +
    '<p class="small">DentAttain predicts appointment no-shows and helps our team remind, confirm and refill chairs, so every patient gets seen on time.</p>' +
    '<div class="row wrap"><span class="dpa">' + icon('shield', 14) + 'RA 10173 compliant</span><span class="dpa">' + icon('lock', 14) + 'Data encrypted at rest</span></div></div>' +
    '<div><h4>Visit us</h4><ul><li class="fi">' + icon('pin', 16) + '<span>' + CLINIC.addr1 + '<br>' + CLINIC.addr2 + '</span></li>' +
    CLINIC.hours.map((h) => '<li class="fi">' + icon('clock', 16) + '<span><b style="color:var(--ink)">' + h[0] + '</b> · ' + h[1] + '</span></li>').join('') + '</ul></div>' +
    '<div><h4>Contact</h4><ul><li class="fi">' + icon('phone', 16) + '<span>Landline: <a href="tel:' + CLINIC.landline.replace(/\D/g, '') + '">' + CLINIC.landline + '</a></span></li>' +
    '<li class="fi">' + icon('phone', 16) + '<span>Mobile / Viber: <a href="tel:' + CLINIC.mobile.replace(/\s/g, '') + '">' + CLINIC.mobile + '</a></span></li>' +
    '<li class="fi">' + icon('mail', 16) + '<a href="mailto:' + CLINIC.email + '">' + CLINIC.email + '</a></li>' +
    '<li class="fi">' + icon('pin', 16) + '<a href="https://maps.google.com/?q=Molino+Boulevard+Bacoor+Cavite" target="_blank" rel="noopener">Get directions</a></li></ul></div>' +
    '<div><h4>Data privacy</h4><p class="small">We process personal and sensitive personal information (including dental records) only for scheduling, reminders, treatment and attendance analytics, in line with the <b style="color:var(--ink)">Data Privacy Act of 2012 (Republic Act No. 10173)</b>, its IRR, and National Privacy Commission issuances.</p>' +
    '<ul class="mt-8"><li><button class="btn-ft" data-a="modal" data-m="privacy">Privacy notice</button></li><li><button class="btn-ft" data-a="modal" data-m="rights">Your rights as a data subject</button></li>' +
    '<li class="small">Data Protection Officer: <a href="mailto:' + CLINIC.dpo + '">' + CLINIC.dpo + '</a></li></ul></div>' +
    '</div><div class="bottom"><span>© ' + new Date().getFullYear() + ' ' + CLINIC.name + ', Molino, Bacoor City, Cavite. All rights reserved.</span>' +
    '<span>DentAttain v5.0 · Prototype: patient data is simulated, no messages are actually sent.' + (can(u, P.DATA_RESET) ? ' · <button class="btn-ft" data-a="resetData">Reset demo data</button>' : '') + '</span></div></footer>';
}
