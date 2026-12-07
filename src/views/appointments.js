/**
 * Staff appointment list and the two-stage pending-review workspace.
 */
import { riskOf } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { STATUSES } from '../config/constants.js';
import { addDays, daysBetween, dow, esc, fmtDate, fmtMins, fmtTime, peso, todayISO, weekStart } from '../core/utils.js';
import { apptFee, apptLabel, canComplete, chairMins, dentistShort, patientById, patientName } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { pageHead, riskPill, statusTag } from '../ui/components.js';
import { icon } from '../ui/icons.js';

export function apptTable(list, opt) {
  opt = opt || {};
  if (!list.length) return '<div class="empty">No appointments match these filters.</div>';
  const sortBtn = (k, label) => opt.sortable ? '<button class="sort" data-a="apptSort" data-k="' + k + '">' + label + (ui.appt.sort === k ? (ui.appt.dir > 0 ? ' ▲' : ' ▼') : '') + '</button>' : label;
  return '<div class="table-wrap"><table class="tbl"><thead><tr><th>' + sortBtn('date', 'Date &amp; time') + '</th><th>' + sortBtn('patient', 'Patient') + '</th><th>Services</th><th>Dentist</th><th>Status</th><th>' + sortBtn('risk', 'No-show risk') + '</th><th class="right">Est. fee</th><th>Reminder</th></tr></thead><tbody>' +
    list.map((a) => {
      const rm = a.reminder ? { pending: 'Draft ready', sent: 'Sent', called: 'Called', skipped: 'Skipped', failed: 'Failed', scheduled: 'Scheduled' }[a.reminder.state] : '—';
      const showRisk = a.status === 'Pending' || a.status === 'Confirmed';
      return '<tr class="clickable' + (ui.drawer && ui.drawer.id === a.id ? ' sel' : '') + '" data-a="openAppt" data-id="' + a.id + '" tabindex="0"><td class="mono nowrap small">' + fmtDate(a.date) + ' · ' + fmtTime(a.time) + '</td><td><b>' + esc(patientName(a.patientId)) + '</b><div class="xs faint mono">' + a.id + '</div></td><td class="small" style="max-width:280px">' + esc(apptLabel(a)) + '<div class="xs faint">' + fmtMins(chairMins(a.dur)) + ' chair</div></td><td class="nowrap small">' + dentistShort(a.dentistId) + '</td><td>' + statusTag(a.status) + (a.status === 'Pending' && canComplete(a) ? ' <span class="pill Medium" title="Visit time has passed">REVIEW</span>' : '') + '</td><td>' + (showRisk ? riskPill(a) : '<span class="muted small">—</span>') + '</td>' +
        '<td class="right mono small">' + peso(apptFee(a)) + '</td><td class="small nowrap muted">' + rm + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

export function filteredAppts() {
  const F = ui.appt; const t = todayISO(); const q = F.q.trim().toLowerCase();
  const ws = weekStart(dow(t) === 0 ? addDays(t, 1) : t);
  const list = DB.appts.filter((a) => {
    if (F.tab !== 'All' && a.status !== F.tab) return false;
    if (F.day) { if (a.date !== F.day) return false; }
    else if (F.range === 'Today' && a.date !== t) return false;
    else if (F.range === 'This week' && (a.date < ws || a.date > addDays(ws, 6))) return false;
    else if (F.range === 'Upcoming' && a.date < t) return false;
    else if (F.range === 'Past' && a.date >= t) return false;
    if (F.risk !== 'All' && riskOf(a).level !== F.risk) return false;
    if (q) { const p = patientById(a.patientId); if (!(p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || apptLabel(a).toLowerCase().includes(q) || a.id.toLowerCase().includes(q))) return false; }
    return true;
  });
  const key = { date: (a) => a.date + a.time, risk: (a) => String(riskOf(a).pct).padStart(3, '0'), patient: (a) => patientName(a.patientId) }[F.sort];
  list.sort((a, b) => key(a).localeCompare(key(b)) * F.dir);
  return list;
}

export function viewAppointments() {
  const F = ui.appt;
  const list = filteredAppts(); const shown = list.slice(0, 60 + F.page * 60);
  const counts = {}; STATUSES.forEach((s) => { counts[s] = DB.appts.filter((a) => a.status === s).length; });
  let html = pageHead('Appointments', list.length + ' shown', '<a class="btn primary" href="#/app/book" data-a="newBooking">' + icon('plus', 16) + 'New appointment</a>', 'Schedule');
  html += '<section class="card col"><div class="toolbar"><div class="search grow" style="max-width:380px">' + icon('search', 17) + '<input id="ap-q" class="input" type="search" placeholder="Search patient, PT code, service, APT id" value="' + esc(F.q) + '" data-in="apptQ" aria-label="Search appointments"></div>' +
    '<div class="seg" role="tablist" aria-label="Status">' + ['All'].concat(STATUSES).map((s) => '<button role="tab" data-a="apptTab" data-v="' + s + '" aria-selected="' + (F.tab === s) + '">' + s + (s !== 'All' ? ' <span class="mono faint">' + counts[s] + '</span>' : '') + '</button>').join('') + '</div></div>' +
    '<div class="toolbar filter-bar"><div class="chip-group" role="group" aria-label="When"><span class="eyebrow">When</span>' + ['Today', 'This week', 'Upcoming', 'Past', 'All'].map((r) => '<button class="chip" data-a="apptRange" data-v="' + r + '" aria-pressed="' + (!F.day && F.range === r) + '">' + r + '</button>').join('') +
    (F.day ? '<button class="chip" aria-pressed="true" data-a="apptRange" data-v="Upcoming">' + fmtDate(F.day) + ' ✕</button>' : '') + '</div>' +
    '<div class="chip-group" role="group" aria-label="Risk"><span class="eyebrow">Risk</span>' + ['All', 'High', 'Medium', 'Low'].map((r) => '<button class="chip" data-a="apptRisk" data-v="' + r + '" aria-pressed="' + (F.risk === r) + '">' + r + '</button>').join('') + '</div></div></section>';
  html += '<section class="card flush">' + apptTable(shown, { sortable: true }) + (list.length > shown.length ? '<div class="row" style="justify-content:center;padding:14px"><button class="btn sm" data-a="apptMore">Show more (' + (list.length - shown.length) + ' remaining)</button></div>' : '') + '</section>';
  return html;
}

export function viewReview() {
  const t = todayISO(); const R = ui.review;
  const pend = DB.appts.filter((a) => a.status === 'Pending');
  const due = pend.filter((a) => canComplete(a)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const upcoming = pend.filter((a) => !canComplete(a)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const upShown = R.showAllUp ? upcoming : upcoming.slice(0, 24);
  const selDue = due.filter((a) => R.sel[a.id]); const selUp = upcoming.filter((a) => R.selUp[a.id]);
  let html = pageHead('Pending review', 'Close out visits that already happened, then confirm the ones still ahead.', '', 'Workflow');
  html += '<div class="well row wrap small"><span class="eyebrow">Lifecycle</span>' + ['Pending', 'Confirmed', 'Completed'].map((s, i) => (i ? '<span class="faint">→</span>' : '') + statusTag(s)).join('') + '<span class="faint">or</span>' + statusTag('No-show') + '<span class="faint">/</span>' + statusTag('Cancelled') + '<span class="spacer"></span><span class="muted">Recorded outcomes feed the next model retrain (' + DB.model.outcomesSince + ' new).</span></div>';
  const card = (a, stage) => {
    const p = patientById(a.patientId); const od = daysBetween(a.date, t); const sel = stage === 1 ? R.sel[a.id] : R.selUp[a.id];
    return '<article class="acard' + (sel ? ' sel' : '') + (stage === 1 ? (od > 0 ? ' overdue' : ' urgent') : '') + '"><div class="row top"><input type="checkbox" id="rv-' + a.id + '" aria-label="Select ' + esc(p.name) + '" data-ch="' + (stage === 1 ? 'revSel' : 'revSelUp') + '" data-id="' + a.id + '"' + (sel ? ' checked' : '') + ' style="width:17px;height:17px;accent-color:var(--primary);margin-top:3px">' +
      '<div class="grow" style="min-width:0"><button class="link-btn" style="text-decoration:none;color:var(--ink);font-weight:600" data-a="openAppt" data-id="' + a.id + '">' + esc(p.name) + '</button><div class="when">' + fmtDate(a.date) + ' · ' + fmtTime(a.time) + '</div></div>' +
      (stage === 1 ? (od > 0 ? '<span class="pill High">' + od + 'D OVERDUE</span>' : '<span class="pill Medium">TODAY</span>') : riskPill(a)) + '</div>' +
      '<div class="xs muted ellipsis">' + esc(apptLabel(a)) + ' · ' + dentistShort(a.dentistId) + ' · via ' + esc(a.source) + '</div>' +
      '<div class="row wrap gap-6">' + (stage === 1 ? '<button class="btn xs success" data-a="setStatus" data-id="' + a.id + '" data-s="Completed">' + icon('check', 13) + 'Mark Attended / Completed</button><button class="btn xs danger" data-a="setStatus" data-id="' + a.id + '" data-s="No-show">' + icon('x', 13) + 'Mark No-Show</button>' :
        '<button class="btn xs success" data-a="setStatus" data-id="' + a.id + '" data-s="Confirmed">' + icon('check', 13) + 'Confirm</button><button class="btn xs" data-a="openAppt" data-id="' + a.id + '">Why ' + riskOf(a).pct + '%?</button>') + '<span class="spacer"></span><button class="btn xs ghost" data-a="cancelAppt" data-id="' + a.id + '">Cancel</button></div></article>';
  };
  html += '<section class="card flush"><div class="stage-head"><span class="stage-num" style="color:var(--hi);border-color:var(--hi-bd);background:var(--hi-bg)">01</span><div class="grow"><h2>Urgent close-outs <span class="mono faint">(' + due.length + ')</span></h2><span class="small muted">Visit time has passed but the record is still Pending.</span></div>' +
    '<label class="check small"><input type="checkbox" id="rv-all" data-ch="revAll"' + (due.length && selDue.length === due.length ? ' checked' : '') + (due.length ? '' : ' disabled') + '> Select all</label>' +
    '<button class="btn sm success" data-a="revBulk" data-s="Completed"' + (selDue.length ? '' : ' disabled') + '>' + icon('check', 14) + 'Bulk Complete (' + selDue.length + ')</button><button class="btn sm danger" data-a="revBulk" data-s="No-show"' + (selDue.length ? '' : ' disabled') + '>Bulk No-Show (' + selDue.length + ')</button></div>' +
    (due.length ? '<div class="acards">' + due.map((a) => card(a, 1)).join('') + '</div>' : '<div class="empty">' + icon('checkCircle', 22) + '<br>All past visits are closed out.</div>') + '</section>';
  html += '<section class="card flush"><div class="stage-head"><span class="stage-num" style="color:var(--cyan);border-color:rgba(var(--accent-rgb),.35);background:rgba(var(--accent-rgb),.08)">02</span><div class="grow"><h2>Upcoming unconfirmed <span class="mono faint">(' + upcoming.length + ')</span></h2><span class="small muted">Confirm once the patient replies or is reached by phone. Highest risk shows a glowing badge.</span></div>' +
    '<label class="check small"><input type="checkbox" id="rv-all-up" data-ch="revAllUp"' + (upShown.length && upShown.every((a) => R.selUp[a.id]) ? ' checked' : '') + (upShown.length ? '' : ' disabled') + '> Select all</label>' +
    '<button class="btn sm success" data-a="revBulkConfirm"' + (selUp.length ? '' : ' disabled') + '>' + icon('check', 14) + 'Bulk Confirm (' + selUp.length + ')</button></div>' +
    (upcoming.length ? '<div class="acards">' + upShown.map((a) => card(a, 2)).join('') + '</div>' + (upcoming.length > upShown.length ? '<div class="row" style="justify-content:center;padding:0 0 16px"><button class="btn sm" data-a="revShowAll">Show all ' + upcoming.length + '</button></div>' : '') : '<div class="empty">No upcoming bookings waiting for confirmation.</div>') + '</section>';
  return html;
}
