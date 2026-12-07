/**
 * Patient portal views.
 */
import { stats } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { CLINIC, SERVICE_CATS, TOD, condLabel } from '../config/constants.js';
import { DOW, MON, dateTime, daysBetween, esc, fmtDate, fmtDateLong, fmtDateY, fmtSpan, fmtStamp, fmtTime, fromMin, parseISO, peso, stampToMs, sum, toMin, todayISO } from '../core/utils.js';
import { apptById, apptFee, apptLabel, apptShort, chairMins, dentistById, dentistShort, isMinor, patientAge, patientById, svcById, svcList } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { wlPosition, wlSvcName } from '../domain/waitlist.js';
import { currentUser } from '../security/auth.js';
import { P, can } from '../security/rbac.js';
import { ring } from '../ui/charts.js';
import { alertBox, countdownEl, dAvatar, errMsg, originBadge, pageHead, starsRO, statusTag } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { viewBooking } from './booking.js';

export function myAppts() { const u = currentUser(); return DB.appts.filter((a) => a.patientId === u.patientId); }

export function statusExplain(a) {
  return { Pending: 'Waiting for the clinic to confirm your request (usually within 1 business day).', Confirmed: 'You’re all set. We’ll remind you before your visit.', Completed: 'Visit completed. Thank you!', 'No-show': 'This visit was missed. Please rebook if you still need care.', Cancelled: 'This appointment was cancelled.' }[a.status];
}

export function canPatientCancel(a) { return (a.status === 'Pending' || a.status === 'Confirmed') && dateTime(a.date, a.time).getTime() - Date.now() > DB.rules.patientCancelHours * 3600e3; }

export function apptActions(a) {
  const canC = canPatientCancel(a);
  return '<div class="row wrap">' + (a.status === 'Pending' ? '<button class="btn sm success" data-a="ptConfirm" data-id="' + a.id + '">' + icon('check', 15) + 'I’ll be there</button>' : '') +
    '<button class="btn sm" data-a="ptReschedule" data-id="' + a.id + '"' + (canC ? '' : ' disabled') + '>' + icon('cal', 14) + 'Reschedule</button><button class="btn sm danger" data-a="cancelAppt" data-id="' + a.id + '"' + (canC ? '' : ' disabled') + '>Cancel</button>' +
    (!canC ? '<span class="xs muted">Within ' + DB.rules.patientCancelHours + ' h of your visit, please call ' + CLINIC.landline + ' to change it.</span>' : '') + '</div>';
}

export function viewPortalHome() {
  const u = currentUser(); const p = patientById(u.patientId); const t = todayISO(); const s = stats()[p.id];
  const mine = myAppts(); const up = mine.filter((a) => a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed')).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const toRate = mine.filter((a) => a.status === 'Completed' && !DB.feedback.some((f) => f.apptId === a.id)).sort((a, b) => b.date.localeCompare(a.date));
  const wl = DB.waitlist.filter((w) => w.patientId === p.id && (w.status === 'Waiting' || w.status === 'Offered'));
  let html = pageHead('Hi, ' + esc(p.first) + '!', 'Your Ngiti Dental overview', '', 'Patient dashboard');
  wl.filter((w) => w.status === 'Offered').forEach((w) => { html += '<div class="card glow-lo row wrap"><span class="ic" style="width:40px;height:40px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:var(--lo-bg);color:var(--lo);border:1px solid var(--lo-bd)">' + icon('bell', 20) + '</span><div class="grow"><b>A slot opened up for you!</b><div class="small muted">' + esc(wlSvcName(w)) + ' · ' + fmtDateLong(w.offer.date) + ' at ' + fmtTime(w.offer.time) + ' with ' + dentistShort(w.offer.dentistId) + '</div></div><div class="col gap-4" style="align-items:flex-end"><span class="xs muted">Held for</span>' + countdownEl(w.offer.expires) + '</div><a class="btn sm success" href="#/portal/waitlist">Review offer</a></div>'; });
  const nx = up[0];
  if (nx) {
    const d = dentistById(nx.dentistId); const dd = parseISO(nx.date); const inDays = daysBetween(t, nx.date);
    html += '<section class="card col gap-16"><div class="row"><span class="eyebrow grow">Next visit · ' + (inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : 'in ' + inDays + ' days') + '</span>' + statusTag(nx.status) + '</div><div class="next-visit"><div class="datebox"><span>' + MON[dd.getMonth()].toUpperCase() + '</span><b>' + dd.getDate() + '</b><span>' + DOW[dd.getDay()].toUpperCase() + '</span></div>' +
      '<div class="col gap-6" style="min-width:0"><h2 style="font-size:20px" class="mono">' + fmtTime(nx.time) + ' – ' + fmtTime(fromMin(toMin(nx.time) + chairMins(nx.dur))) + '</h2><div class="ntags">' + svcList(nx.services).map((x) => '<span class="ntag" style="padding-right:10px"><span>' + esc(x.name) + '</span></span>').join('') + '</div><span class="small muted">with ' + esc(d.name) + ' · ' + nx.id + ' · est. ' + peso(apptFee(nx)) + '</span><span class="small muted">' + statusExplain(nx) + '</span></div>' +
      '<div class="col" style="align-items:center">' + dAvatar(d, 'lg') + '</div></div>' + apptActions(nx) + '</section>';
  } else html += '<section class="card col" style="align-items:flex-start"><span class="eyebrow">Next visit</span><h2>No upcoming visits</h2><p class="small muted">Book a check-up, cleaning or treatment in a few taps.</p><a class="btn primary" href="#/portal/book" data-a="ptBook">' + icon('plus', 16) + 'Book an appointment</a></section>';
  html += '<div class="qa">' + [['#/portal/book', 'cal', 'Book / Reschedule', 'Multi-service booking', 'ptBook'], ['#/portal/history', 'receipt', 'History & receipts', mine.filter((a) => a.date < t).length + ' past visits', ''], ['#/portal/waitlist', 'queue', 'Waitlist', wl.length ? wl.length + ' active request' + (wl.length > 1 ? 's' : '') : 'Get earlier slots', ''], ['#/portal/account', 'heart', 'Feedback & profile', toRate.length ? toRate.length + ' visit to rate' : 'Consent & details', '']]
    .map((q) => '<a href="' + q[0] + '"' + (q[4] ? ' data-a="' + q[4] + '"' : '') + '><span class="ic">' + icon(q[1], 18) + '</span><b>' + q[2] + '</b><span class="xs muted">' + q[3] + '</span></a>').join('') + '</div>';
  html += '<div class="grid split-a"><div class="col gap-20">' + (up.length > 1 ? '<section class="card col"><span class="eyebrow">Also upcoming</span>' + up.slice(1).map((a) => '<div class="well col gap-6"><div class="row wrap"><b class="mono grow">' + fmtDate(a.date) + ' · ' + fmtTime(a.time) + '</b>' + statusTag(a.status) + '</div><span class="small muted">' + esc(apptLabel(a)) + ' · ' + dentistShort(a.dentistId) + '</span>' + apptActions(a) + '</div>').join('') + '</section>' : '') +
    (toRate.length ? '<section class="card col"><div class="row"><span class="ic" style="width:40px;height:40px;border-radius:11px;background:var(--md-bg);color:var(--md);border:1px solid var(--md-bd);display:flex;align-items:center;justify-content:center">' + icon('star', 20) + '</span><div class="grow"><b>How was your ' + esc(apptShort(toRate[0]).toLowerCase()) + ' on ' + fmtDate(toRate[0].date) + '?</b><div class="small muted">Your feedback goes straight to the clinic team.</div></div><a class="btn sm primary" href="#/portal/account" data-a="fbStart" data-id="' + toRate[0].id + '">Rate visit</a></div></section>' : '') +
    '<section class="card col"><span class="eyebrow">Attendance record</span><div class="row wrap">' + ring(s.visits ? s.attended / s.visits * 100 : 0, 'var(--chart-green)', 74) + '<div class="col gap-6"><div class="dots">' + s.dots.map((d) => '<i class="' + d + '" title="' + (d === 'a' ? 'Attended' : d === 'n' ? 'Missed' : 'Cancelled') + '"></i>').join('') + '</div><span class="small muted">' + s.attended + ' attended · ' + s.noShows + ' missed · ' + s.late + ' cancelled</span></div></div></section></div>' +
    '<div class="col gap-20"><section class="card col"><span class="eyebrow">Waitlist</span>' + (wl.length ? wl.map((w) => { const ps = wlPosition(w); return '<div class="well col gap-4"><div class="row"><b class="grow small">' + esc(wlSvcName(w)) + '</b>' + (w.status === 'Offered' ? '<span class="pill Low">OFFER</span>' : '<span class="pill info">#' + ps.pos + ' / ' + ps.of + '</span>') + '</div><span class="xs muted">' + (w.dentistId === 'any' ? 'Any dentist' : dentistShort(w.dentistId)) + ' · ' + w.days.map((d) => DOW[d]).join(', ') + ' · ' + TOD[w.tod] + '</span></div>'; }).join('') : '<p class="small muted">You’re not on the waitlist.</p>') + '<a href="#/portal/waitlist" class="small">Manage waitlist →</a></section>' +
    '<section class="card col gap-6"><span class="eyebrow">Clinic information</span><span class="small row gap-6">' + icon('pin', 15) + CLINIC.addr2 + '</span><span class="small row gap-6">' + icon('phone', 15) + CLINIC.landline + ' · ' + CLINIC.mobile + '</span>' + CLINIC.hours.map((h) => '<span class="small row gap-6">' + icon('clock', 15) + h[0] + ': ' + h[1] + '</span>').join('') + '</section></div></div>';
  return html;
}

export function viewPortalBook() {
  const b = ui.booking; const t = todayISO();
  const up = myAppts().filter((a) => a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed')).sort((a, b2) => (a.date + a.time).localeCompare(b2.date + b2.time));
  let html = pageHead(b.rescheduleId ? 'Reschedule appointment' : 'Book an appointment', b.rescheduleId ? 'Pick a new date and time; your services stay the same' : 'Select services, then a dentist, date and time that work for you', b.rescheduleId ? '<button class="btn" data-a="ptBook">Start a new booking instead</button>' : '', 'Book / Reschedule');
  if (!b.rescheduleId && up.length) html += '<div class="well row wrap small"><span class="eyebrow">Move an existing visit</span>' + up.map((a) => '<button class="chip" data-a="ptReschedule" data-id="' + a.id + '"' + (canPatientCancel(a) ? '' : ' disabled title="Within ' + DB.rules.patientCancelHours + ' h: please call the clinic"') + '>' + icon('cal', 13) + fmtDate(a.date) + ' · ' + fmtTime(a.time) + ' · ' + esc(apptShort(a)) + '</button>').join('') + '</div>';
  return html + viewBooking();
}

export function viewPortalHistory() {
  const t = todayISO(); const mine = myAppts().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const past = mine.filter((a) => !(a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed')));
  const paid = sum(past.filter((a) => a.status === 'Completed').map((a) => a.quote != null ? a.quote : apptFee(a)));
  let html = pageHead('Appointment History', past.length + ' past visits · receipts and ratings', '', 'Records');
  html += '<div class="grid g-3"><div class="card hud"><span class="eyebrow">Completed visits</span><span class="val">' + past.filter((a) => a.status === 'Completed').length + '</span></div><div class="card hud"><span class="eyebrow">Total billed (est.)</span><span class="val" style="color:var(--cyan)">' + peso(paid) + '</span></div><div class="card hud"><span class="eyebrow">Missed / cancelled</span><span class="val">' + past.filter((a) => a.status === 'No-show' || a.status === 'Cancelled').length + '</span></div></div>';
  html += '<section class="card flush">' + (past.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Services</th><th>Dentist</th><th>Status</th><th class="right">Amount</th><th>Receipt</th><th>Feedback</th></tr></thead><tbody>' +
    past.map((a) => { const fb = DB.feedback.find((f) => f.apptId === a.id); return '<tr><td class="mono nowrap small">' + fmtDate(a.date) + ' · ' + fmtTime(a.time) + '</td><td class="small">' + esc(apptLabel(a)) + '</td><td class="small nowrap">' + dentistShort(a.dentistId) + '</td><td>' + statusTag(a.status) + '</td><td class="right mono small">' + (a.status === 'Completed' ? peso(a.quote != null ? a.quote : apptFee(a)) : '—') + '</td><td>' + (a.status === 'Completed' ? '<button class="btn xs" data-a="receipt" data-id="' + a.id + '">' + icon('receipt', 13) + 'View</button>' : '<span class="muted">—</span>') + '</td><td>' + (fb ? starsRO(fb.rating) : a.status === 'Completed' ? '<a href="#/portal/account" data-a="fbStart" data-id="' + a.id + '">Rate visit</a>' : '<span class="muted">—</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">No past visits yet.</div>') + '</section>';
  return html;
}

export function viewPortalWaitlist() {
  const u = currentUser(); const mine = DB.waitlist.filter((w) => w.patientId === u.patientId).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const J = ui.wlJoin || (ui.wlJoin = { dentistId: 'any', serviceId: '', days: [], tod: 'Any', note: '', errors: {} });
  const e = J.errors;
  let html = pageHead('Waitlist', 'Get offered earlier slots when other patients cancel', '', 'Active queue');
  html += '<div class="grid split-b"><div class="col gap-20">';
  if (!mine.length) html += '<div class="card empty">You have no waitlist requests yet.</div>';
  mine.forEach((w) => {
    const ps = wlPosition(w); const active = w.status === 'Waiting' || w.status === 'Offered'; const s = svcById(w.serviceId);
    html += '<section class="card col gap-16' + (w.status === 'Offered' ? ' glow-lo' : '') + '"><div class="row wrap"><div class="grow"><span class="eyebrow">' + w.id + '</span><h2 class="mt-4">' + esc(wlSvcName(w)) + '</h2><span class="small muted">' + (w.dentistId === 'any' ? 'Any dentist' : esc(dentistById(w.dentistId).name)) + (s ? ' · est. <span class="mono" style="color:var(--cyan)">' + peso(s.fee) + '</span>' : '') + '</span></div>' +
      (w.status === 'Offered' ? '<span class="pill Low">SLOT OFFERED</span>' : w.status === 'Waiting' ? '<span class="pill info">POSITION ' + ps.pos + ' / ' + ps.of + '</span>' : '<span class="pill gray">' + w.status.toUpperCase() + '</span>') + '</div>';
    if (w.status === 'Offered') {
      html += '<div class="alert ok col" style="align-items:stretch"><div class="row wrap"><b class="grow">' + icon('bell', 16) + ' ' + fmtDateLong(w.offer.date) + ' at ' + fmtTime(w.offer.time) + ' with ' + esc(dentistShort(w.offer.dentistId)) + '</b><span class="xs">Held for</span>' + countdownEl(w.offer.expires) + '</div><span class="small">This slot opened because another patient cancelled. Accept before the timer runs out or it goes to the next patient.</span><div class="row"><button class="btn sm success" data-a="wlAccept" data-w="' + w.id + '">' + icon('check', 15) + 'Accept slot</button><button class="btn sm" data-a="wlDecline" data-w="' + w.id + '">Decline</button></div></div>';
    }
    html += '<div class="kv"><div><span>Origin</span><b>' + originBadge(w.origin) + '</b></div><div><span>Added by</span><b>' + esc(w.origin.by) + '</b></div><div><span>Waiting for</span><b class="mono">' + fmtSpan(Date.now() - stampToMs(w.addedAt)) + '</b></div><div><span>Preferred days &amp; time</span><b>' + w.days.map((d) => DOW[d]).join(', ') + ' · ' + TOD[w.tod] + '</b></div></div>' +
      '<div class="well small"><b>Reason recorded:</b> ' + esc(w.origin.reason) + '</div>' +
      (active ? '<details><summary class="small b" style="cursor:pointer;color:var(--primary-2)">How your position is decided</summary><p class="small muted mt-8">Requests are ordered by the date they were added. When a slot opens, we score each request for compatibility (service and chair time fit, dentist, preferred day, preferred time) and dispatch it to the best match. You are #' + ps.pos + ' among ' + ps.of + ' active requests that can see ' + (w.dentistId === 'any' ? 'any dentist' : dentistShort(w.dentistId)) + '. Offers are held for 24 hours.</p></details>' : '') +
      '<div><span class="eyebrow">Activity</span><ul class="timeline mt-8">' + w.log.slice().reverse().map((l, i) => '<li class="' + (i ? 'muted' : '') + '"><span class="small">' + esc(l.text) + '</span><div class="xs muted mono">' + fmtStamp(l.at) + '</div></li>').join('') + '</ul></div>' +
      (w.status === 'Waiting' ? '<div><button class="btn sm danger" data-a="wlRemove" data-w="' + w.id + '">Leave waitlist</button></div>' : '') + '</section>';
  });
  const svcs = DB.services.filter((s) => s.active && (J.dentistId === 'any' || dentistById(J.dentistId).cats.includes(s.category)));
  html += '</div><section class="card col gap-16" aria-labelledby="wj-h"><span class="eyebrow">New request</span><h2 id="wj-h">Join the waitlist</h2><p class="small muted">We’ll notify you when a matching slot is freed by a cancellation.</p>' +
    (e.form ? alertBox('error', esc(e.form)) : '') +
    '<div class="field"><span class="label">Dentist</span><div class="seg">' + [['any', 'Any']].concat(DB.dentists.map((d) => [d.id, d.short])).map((o) => '<button type="button" data-a="wjDentist" data-v="' + o[0] + '" aria-pressed="' + (J.dentistId === o[0]) + '">' + o[1] + '</button>').join('') + '</div></div>' +
    '<div class="field"><label for="wj-svc">Service <span class="req">*</span></label><select id="wj-svc" class="select' + (e.serviceId ? ' invalid' : '') + '" data-ch="wjSvc"><option value="">Select a service…</option>' + SERVICE_CATS.map((c) => { const L = svcs.filter((s) => s.category === c); return L.length ? '<optgroup label="' + esc(c) + '">' + L.map((s) => '<option value="' + s.id + '"' + (J.serviceId === s.id ? ' selected' : '') + '>' + esc(s.name) + ' · ' + peso(s.fee) + '</option>').join('') + '</optgroup>' : ''; }).join('') + '</select>' + errMsg(e.serviceId) + '</div>' +
    '<div class="field"><span class="label">Preferred days <span class="req">*</span></span><div class="row wrap">' + [1, 2, 3, 4, 5, 6].map((w) => { const ok = J.dentistId === 'any' || dentistById(J.dentistId).days.includes(w); return '<button type="button" class="chip" data-a="wjDay" data-v="' + w + '" aria-pressed="' + J.days.includes(w) + '"' + (ok ? '' : ' disabled title="Not a clinic day for this dentist"') + '>' + DOW[w] + '</button>'; }).join('') + '</div>' + errMsg(e.days) + '</div>' +
    '<div class="field"><span class="label">Preferred time</span><div class="seg">' + Object.keys(TOD).map((k) => '<button type="button" data-a="wjTod" data-v="' + k + '" aria-pressed="' + (J.tod === k) + '">' + TOD[k] + '</button>').join('') + '</div></div>' +
    '<div class="field"><label for="wj-note">Why do you need an earlier slot? <span class="req">*</span></label><textarea id="wj-note" class="textarea' + (e.note ? ' invalid' : '') + '" maxlength="200" data-in="wjNote" placeholder="e.g. Tooth pain, need treatment sooner">' + esc(J.note) + '</textarea>' + errMsg(e.note) + '<span class="hint">Shown to the front desk and saved as this request’s origin note.</span></div>' +
    '<button class="btn primary" data-a="wjSubmit">' + icon('queue', 16) + 'Join waitlist</button></section></div>';
  return html;
}

export function feedbackPanel() {
  const u = currentUser(); const D = ui.fb.draft; const e = ui.fb.errors;
  const eligible = myAppts().filter((a) => a.status === 'Completed' && !DB.feedback.some((f) => f.apptId === a.id)).sort((a, b) => b.date.localeCompare(a.date));
  if (D.apptId && !eligible.some((a) => a.id === D.apptId)) D.apptId = '';
  const mine = DB.feedback.filter((f) => f.patientId === u.patientId).sort((a, b) => b.at.localeCompare(a.at));
  const TAGS = ['Staff courtesy', 'Cleanliness', 'Explanation of treatment', 'Pain management', 'Booking experience', 'Short waiting time'];
  let html = '<div class="grid split-c"><section class="card col gap-16" aria-labelledby="fb-h"><h2 id="fb-h">Rate a visit</h2>';
  if (!eligible.length) html += '<div class="empty">' + icon('checkCircle', 22) + '<br>You’ve rated all your completed visits. Thank you!</div>';
  else {
    html += (e.form ? alertBox('error', esc(e.form)) : '') +
      '<div class="field"><label for="fb-appt">Which visit? <span class="req">*</span></label><select id="fb-appt" class="select' + (e.apptId ? ' invalid' : '') + '" data-ch="fbAppt"><option value="">Select a completed visit…</option>' + eligible.map((a) => '<option value="' + a.id + '"' + (D.apptId === a.id ? ' selected' : '') + '>' + fmtDate(a.date) + ' · ' + esc(apptShort(a)) + ' · ' + dentistShort(a.dentistId) + '</option>').join('') + '</select>' + errMsg(e.apptId) + '</div>' +
      '<div class="field"><span class="label" id="fb-r">Overall rating <span class="req">*</span></span><div class="stars" role="radiogroup" aria-labelledby="fb-r">' + [1, 2, 3, 4, 5].map((n) => '<button type="button" role="radio" aria-checked="' + (D.rating === n) + '" aria-label="' + n + ' star' + (n > 1 ? 's' : '') + '" class="' + (D.rating >= n ? 'on' : '') + '" data-a="fbStar" data-v="' + n + '">' + icon(D.rating >= n ? 'starFill' : 'star', 30) + '</button>').join('') + '<span class="small muted" style="align-self:center;margin-left:8px">' + (['Tap to rate', 'Poor', 'Fair', 'Okay', 'Good', 'Excellent'][D.rating]) + '</span></div>' + errMsg(e.rating) + '</div>' +
      '<div class="field"><span class="label">What went well?</span><div class="row wrap">' + TAGS.map((t) => '<button type="button" class="chip" data-a="fbTag" data-v="' + t + '" aria-pressed="' + D.liked.includes(t) + '">' + t + '</button>').join('') + '</div></div>' +
      '<div class="field"><span class="label">Would you recommend us to family and friends? <span class="req">*</span></span><div class="seg">' + [['yes', 'Yes'], ['no', 'No']].map((o) => '<button type="button" data-a="fbRec" data-v="' + o[0] + '" aria-pressed="' + (D.recommend === o[0]) + '">' + o[1] + '</button>').join('') + '</div>' + errMsg(e.recommend) + '</div>' +
      '<div class="field"><label for="fb-c">Comments' + (D.rating && D.rating <= 2 ? ' <span class="req">*</span>' : '') + '</label><textarea id="fb-c" class="textarea' + (e.comment ? ' invalid' : '') + '" maxlength="500" data-in="fbComment" placeholder="' + (D.rating && D.rating <= 2 ? 'Please tell us what went wrong so we can fix it' : 'Optional') + '">' + esc(D.comment) + '</textarea><span class="hint mono" id="fb-cnt">' + D.comment.length + '/500</span>' + errMsg(e.comment) + '</div>' +
      '<p class="xs muted">Your feedback is linked to your patient record and handled under RA 10173. Only clinic staff can see it.</p><button class="btn primary" data-a="fbSubmit">' + icon('send', 16) + 'Submit feedback</button>';
  }
  html += '</section><section class="card flush"><div class="card-head"><h2>My feedback</h2></div>' + (mine.length ? mine.map((f) => { const a = apptById(f.apptId); return '<div class="fb-item"><div class="row">' + starsRO(f.rating) + '<span class="small muted grow">' + (a ? esc(apptShort(a)) + ' · ' + fmtDate(a.date) : '') + '</span><span class="pill ' + (f.status === 'New' ? 'info' : 'gray') + '">' + (f.status === 'New' ? 'RECEIVED' : 'READ BY CLINIC') + '</span></div>' + (f.comment ? '<p class="small">' + esc(f.comment) + '</p>' : '') + (f.reply ? '<div class="reply"><b>Ngiti Dental replied</b><br>' + esc(f.reply) + '</div>' : '') + '</div>'; }).join('') : '<div class="empty">No feedback submitted yet.</div>') + '</section></div>';
  return html;
}

export function profilePanel() {
  const u = currentUser(); const p = patientById(u.patientId); const M = p.medical || { conditions: [] };
  const minor = isMinor(p); const canEditPrefs = can(u, P.OWN_PROFILE_EDIT, { patient: p });
  return '<div class="grid g-2"><section class="card col gap-16"><h2>My details</h2><div class="kv"><div><span>Name</span><b>' + esc(p.name) + '</b></div><div><span>Patient code</span><b class="mono">' + p.code + '</b></div><div><span>Date of birth</span><b>' + fmtDateY(p.dob) + ' · ' + patientAge(p) + ' yrs' + (isMinor(p) ? ' <span class="pill violet">MINOR</span>' : '') + '</b></div><div><span>Mobile</span><b>' + esc(p.phone) + '</b></div><div><span>Email</span><b style="word-break:break-all">' + esc(p.email) + '</b></div><div><span>Location</span><b>' + esc(p.area) + '</b></div><div><span>Patient since</span><b>' + fmtDateY(p.since) + '</b></div>' + (p.guardian ? '<div><span>Guardian on file</span><b>' + esc(p.guardian.name) + ' · ' + esc(p.guardian.relation) + '</b></div>' : '') + '</div>' +
    '<div class="well col gap-6"><span class="eyebrow">Medical declarations on file</span>' + (M.conditions.length ? '<div class="row wrap gap-6">' + M.conditions.map((k) => '<span class="pill Medium">' + esc(condLabel(k)) + '</span>').join('') + '</div><span class="xs muted">Updated each time you sign a booking waiver' + (M.updated ? ' · last ' + fmtStamp(M.updated) : '') + '.</span>' : '<span class="small muted">None declared. You’ll be asked again at your next booking.</span>') + '</div>' +
    '<p class="small muted">To correct your details, call the front desk or email ' + CLINIC.email + '.</p></section>' +
    '<section class="card col gap-16"><h2>Consent &amp; data privacy</h2>' +
    '<label class="check"><input type="checkbox" checked disabled><span><b>Data processing consent (RA 10173)</b><br><span class="small muted">Given ' + fmtDateY(p.dpaDate) + '. Required to keep an active patient record.</span></span></label>' +
    '<label class="check"><input type="checkbox" id="pt-sms" data-ch="ptSms"' + (p.smsConsent ? ' checked' : '') + (canEditPrefs ? '' : ' disabled') + '><span><b>SMS reminders</b><br><span class="small muted">' + (canEditPrefs ? 'If off, reminders are sent by email only.' : 'Managed by your parent or guardian. Ask them to call the clinic to change this.') + '</span></span></label>' +
    '<div class="row wrap"><button class="btn sm" data-a="ptDataRequest" data-v="access">Request a copy of my data</button><button class="btn sm danger" data-a="ptDataRequest" data-v="erasure">Request deletion</button></div>' +
    (minor ? '<p class="xs muted">Because you are under 18, data requests are confirmed with your parent or guardian before we act on them.</p>' : '') +
    '<p class="xs muted">Requests are handled by our Data Protection Officer (' + CLINIC.dpo + ') within 15 working days. You may also file a complaint with the National Privacy Commission.</p></section></div>';
}

export function viewPortalAccount() {
  const tab = ui.acct.tab;
  return pageHead('Feedback & Profile', 'Rate your visits, manage your details and consent', '<div class="seg" role="tablist">' + [['feedback', 'Feedback'], ['profile', 'Profile & consent']].map((o) => '<button role="tab" data-a="acctTab" data-v="' + o[0] + '" aria-selected="' + (tab === o[0]) + '">' + o[1] + '</button>').join('') + '</div>', 'Account') +
    (tab === 'profile' ? profilePanel() : feedbackPanel());
}
