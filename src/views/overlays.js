/**
 * Drawers and modals.
 */
import { riskOf, stats } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { CLINIC, CONSENTS, RISK_PLAN, SERVICE_CATS, TOD, condLabel } from '../config/constants.js';
import { DOW, esc, fmtDate, fmtDateLong, fmtDateY, fmtMins, fmtStamp, fmtTime, fromMin, initials, peso, toMin, todayISO } from '../core/utils.js';
import { apptById, apptFee, apptLabel, apptShort, canComplete, chairMins, dentistById, dentistShort, isMinor, patientAge, patientById, patientName, svcById, svcList } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { wlSvcName } from '../domain/waitlist.js';
import { currentUser, isStaff } from '../security/auth.js';
import { P, can, canActOn } from '../security/rbac.js';
import { alertBox, errMsg, originBadge, starsRO, statusTag } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { statusExplain } from './portal.js';

export function apptDrawer(a) {
  const u = currentUser(); const p = patientById(a.patientId); const d = dentistById(a.dentistId); const r = riskOf(a);
  const staff = isStaff(u); const cc = canComplete(a);
  const btn = (s, label, cls, ok, why) => '<button class="btn sm ' + (cls || '') + '" data-a="' + (s === 'Cancelled' ? 'cancelAppt' : 'setStatus') + '" data-id="' + a.id + '" data-s="' + s + '"' + (ok === false ? ' disabled title="' + esc(why) + '"' : '') + '>' + label + '</button>';
  let actions = '';
  if (staff) {
    if (a.status === 'Pending') actions = btn('Confirmed', icon('check', 15) + 'Confirm', 'primary') + btn('Completed', 'Mark completed', 'success', cc, 'Available after the visit time') + btn('No-show', 'No-show', 'danger', cc, 'Available after the visit time') + btn('Cancelled', 'Cancel', 'ghost');
    else if (a.status === 'Confirmed') actions = btn('Completed', 'Mark completed', 'success', cc, 'Available after the visit time') + btn('No-show', 'No-show', 'danger', cc, 'Available after the visit time') + btn('Cancelled', 'Cancel', 'ghost');
    else actions = btn('Pending', 'Reopen as Pending', '');
  }
  const maxW = Math.max.apply(null, r.factors.map((f) => Math.abs(f.w)).concat([0.5]));
  const showRisk = staff && (a.status === 'Pending' || a.status === 'Confirmed');
  const W = a.waiver;
  return '<div class="scrim" data-a="closeOverlay"></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-t"><div class="drawer-head"><span class="avatar soft">' + initials(p.name) + '</span><div class="grow"><h2 id="dr-t">' + esc(p.name) + '</h2><span class="small muted mono">' + a.id + ' · ' + p.code + '</span></div><button class="icon-btn" id="dr-close" data-a="closeOverlay" aria-label="Close">' + icon('x') + '</button></div>' +
    '<div class="drawer-body"><div class="kv"><div><span>Date</span><b>' + fmtDateLong(a.date) + '</b></div><div><span>Time</span><b class="mono">' + fmtTime(a.time) + ' – ' + fmtTime(fromMin(toMin(a.time) + chairMins(a.dur))) + '</b></div><div><span>Dentist</span><b>' + esc(d.name) + '</b></div><div><span>Booked</span><b>' + fmtDateY(a.bookedOn) + ' via ' + esc(a.source) + '</b></div><div><span>Contact</span><b class="mono">' + esc(p.phone) + '</b></div><div><span>Age</span><b>' + patientAge(p) + (isMinor(p) ? ' · minor' : '') + '</b></div></div>' +
    '<div class="well receipt">' + svcList(a.services).map((s) => '<div class="ln"><span>' + esc(s.name) + '</span><span>' + peso(s.fee) + '</span></div>').join('') + '<div class="ln tot"><span>Est. total · ' + fmtMins(chairMins(a.dur)) + ' chair</span><span style="color:var(--cyan)">' + peso(apptFee(a)) + '</span></div></div>' +
    '<div class="well col gap-6"><div class="row"><span class="small b grow">Status</span>' + statusTag(a.status) + '</div><span class="small muted">' + statusExplain(a) + '</span>' + (actions ? '<div class="row wrap">' + actions + '</div>' : '') + '</div>' +
    (W ? '<section class="col gap-6"><h3>Waiver &amp; declarations</h3><span class="small">' + (W.conditions && W.conditions.length ? '<span class="pill Medium">' + esc(W.conditions.map(condLabel).join(' · ')) + '</span> <span class="xs muted">precautions / clearance required</span>' : 'No systemic conditions declared') + '</span>' + (W.consents || []).map((c) => '<span class="small">' + icon('check', 13) + ' ' + esc(CONSENTS[c] ? CONSENTS[c].title : c) + '</span>').join('') + (W.guardian ? '<span class="small">' + icon('baby', 13) + ' Guardian: ' + esc(W.guardian.name) + ' (' + esc(W.guardian.relation) + ') · ' + esc(W.guardian.phone) + '</span>' : '') + '<span class="small">' + icon('pen', 13) + ' Signed <span class="sig" style="font-size:16px">' + esc(W.signName) + '</span> <span class="xs muted mono">' + fmtStamp(W.signedAt) + '</span></span></section>' : '') +
    (showRisk ? '<section class="col"><div class="row"><h3 class="grow">Why ' + r.pct + '%?</h3><span class="pill ' + r.level + '">' + r.level.toUpperCase() + ' RISK</span></div><span class="small muted">Bars to the right raise the no-show risk; bars to the left lower it.</span>' +
      r.factors.map((f) => { const w = Math.abs(f.w) / maxW * 50; return '<div class="factor"><span>' + esc(f.label) + '<div class="xs muted">' + esc(f.detail) + '</div></span><div class="fb"><i style="' + (f.w >= 0 ? 'left:50%;width:' + w + '%;background:var(--hi)' : 'right:50%;width:' + w + '%;background:var(--lo)') + '"></i></div><span class="mono small right" style="color:' + (f.w >= 0 ? 'var(--hi)' : 'var(--lo)') + '">' + (f.w >= 0 ? '+' : '−') + Math.abs(f.w).toFixed(2) + '</span></div>'; }).join('') +
      '<span class="small muted">Reminder plan: ' + RISK_PLAN[r.level].join(' · ') + '</span></section>' : '') +
    (a.reminder ? '<div class="small"><b>Reminder:</b> ' + ({ pending: 'Draft ready in the reminder queue', sent: 'Sent via ' + a.reminder.channel + (a.reminder.at ? ' · ' + fmtStamp(a.reminder.at) : ''), called: 'Front-desk call logged · ' + fmtStamp(a.reminder.at), skipped: 'Skipped by front desk', scheduled: 'Scheduled (queues 7 days before)', failed: 'Failed' }[a.reminder.state] || '') + '</div>' : '') +
    (a.notes ? '<div class="small"><b>Notes:</b> ' + esc(a.notes) + '</div>' : '') +
    '<section><h3>History</h3><ul class="timeline mt-8">' + a.history.slice().reverse().map((h, i) => '<li class="' + (i ? 'muted' : '') + '"><span class="small">' + esc(h.text) + '</span><div class="xs muted mono">' + fmtStamp(h.at) + (h.by ? ' · ' + esc(h.by) : '') + '</div></li>').join('') + '</ul></section></div>' +
    (staff ? '<div class="drawer-foot"><button class="btn sm" data-a="openPatient" data-id="' + p.id + '">' + icon('user', 15) + 'Patient profile</button></div>' : '') + '</aside>';
}

export function patientDrawer(p) {
  const s = stats()[p.id]; const t = todayISO();
  const list = DB.appts.filter((a) => a.patientId === p.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const up = list.filter((a) => a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed'));
  const wl = DB.waitlist.filter((w) => w.patientId === p.id && w.status !== 'Removed');
  const fb = DB.feedback.filter((f) => f.patientId === p.id);
  return '<div class="scrim" data-a="closeOverlay"></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-t"><div class="drawer-head"><span class="avatar">' + initials(p.name) + '</span><div class="grow"><h2 id="dr-t">' + esc(p.name) + '</h2><span class="small muted mono">' + p.code + ' · ' + patientAge(p) + ' yrs · ' + (p.sex === 'F' ? 'Female' : 'Male') + '</span></div><button class="icon-btn" id="dr-close" data-a="closeOverlay" aria-label="Close">' + icon('x') + '</button></div>' +
    '<div class="drawer-body"><div class="kv"><div><span>Mobile</span><b class="mono">' + esc(p.phone) + '</b></div><div><span>Email</span><b style="word-break:break-all">' + esc(p.email) + '</b></div><div><span>Location</span><b>' + esc(p.area) + ' (' + p.dist + ' km)</b></div><div><span>Patient since</span><b>' + fmtDateY(p.since) + '</b></div>' + (p.guardian ? '<div><span>Guardian</span><b>' + esc(p.guardian.name) + ' · ' + esc(p.guardian.relation) + '</b></div><div><span>Guardian contact</span><b class="mono">' + esc(p.guardian.phone) + '</b></div>' : '') + '</div>' +
    '<div class="row wrap">' + (isMinor(p) ? '<span class="pill violet">MINOR · GUARDIAN REQUIRED</span>' : '') + (p.smsConsent ? '<span class="pill Low">' + icon('check', 12) + 'SMS CONSENT</span>' : '<span class="pill gray">EMAIL ONLY</span>') + '<span class="pill info">' + icon('shield', 12) + 'RA 10173 · ' + fmtDateY(p.dpaDate) + '</span>' + (p.medical && p.medical.conditions.length ? p.medical.conditions.map((k) => '<span class="pill Medium">' + esc(condLabel(k)) + '</span>').join('') : '') + '</div>' +
    '<div class="well col gap-6"><div class="row"><b class="grow">Attendance ' + (s.visits ? Math.round(s.attended / s.visits * 100) + '%' : '—') + '</b><span class="small muted">' + s.attended + ' attended · ' + s.noShows + ' no-show · ' + s.late + ' cancelled</span></div><div class="dots">' + s.dots.map((d) => '<i class="' + d + '"></i>').join('') + '</div></div>' +
    '<section><h3>Upcoming</h3>' + (up.length ? up.map((a) => '<button class="list-row" style="padding:10px 0" data-a="openAppt" data-id="' + a.id + '"><span class="mono small" style="width:150px">' + fmtDate(a.date) + ' · ' + fmtTime(a.time) + '</span><span class="grow small">' + esc(apptShort(a)) + ' · ' + dentistShort(a.dentistId) + '</span>' + statusTag(a.status) + '</button>').join('') : '<p class="small muted">None</p>') + '</section>' +
    (wl.length ? '<section><h3>Waitlist</h3>' + wl.map((w) => '<div class="small mt-4 row gap-6">' + esc(wlSvcName(w)) + ' · ' + w.status + ' ' + originBadge(w.origin) + '</div>').join('') + '</section>' : '') +
    (fb.length ? '<section><h3>Feedback</h3>' + fb.map((f) => '<div class="small mt-4">' + starsRO(f.rating) + ' ' + esc(f.comment || '') + '</div>').join('') + '</section>' : '') +
    '<section><h3>Recent visits</h3>' + list.filter((a) => !up.includes(a)).slice(0, 8).map((a) => '<button class="list-row" style="padding:8px 0" data-a="openAppt" data-id="' + a.id + '"><span class="mono small" style="width:150px">' + fmtDate(a.date) + '</span><span class="grow small">' + esc(apptShort(a)) + '</span>' + statusTag(a.status) + '</button>').join('') + '</section></div></aside>';
}

export function modalHTML(M) {
  const close = '<button class="icon-btn" data-a="closeOverlay" aria-label="Close">' + icon('x') + '</button>';
  const wrap = (title, body) => '<div class="scrim" data-a="closeOverlay"></div><div class="modal" role="dialog" aria-modal="true" aria-labelledby="md-t"><div class="row"><h2 id="md-t" class="grow">' + title + '</h2>' + close + '</div>' + body + '</div>';
  if (M.m === 'privacy') return wrap('Privacy notice', '<div class="col small" style="gap:10px"><p><b>' + CLINIC.name + '</b> is the personal information controller for data processed in DentAttain, in accordance with the <b>Data Privacy Act of 2012 (RA 10173)</b>, its Implementing Rules and Regulations, and NPC issuances.</p>' +
    '<p><b>What we collect:</b> name, birth date, contact details, location (barangay/city), appointment history, attendance outcomes, dental procedure records, medical declarations and consent waivers, guardian details for minors, reminder preferences and feedback you submit.</p>' +
    '<p><b>Why:</b> to schedule and confirm appointments, send reminders, provide safe treatment, offer waitlist slots, improve service, and estimate no-show likelihood so staff can prioritize follow-ups. Predictions never deny you care.</p>' +
    '<p><b>Lawful basis:</b> your consent, the provision of health services you request, and the clinic’s legitimate interests, under Sections 12 and 13 of RA 10173.</p>' +
    '<p><b>Sharing:</b> only with our SMS/email gateway (to deliver reminders) under a data sharing agreement. We never sell your data. Model training uses anonymized records.</p>' +
    '<p><b>Retention:</b> dental records and signed waivers are kept for at least 10 years after your last visit, then securely disposed of. Feedback is kept for 3 years.</p>' +
    '<p><b>Security:</b> role-based access, encrypted storage and transport, audit logs of staff actions.</p>' +
    '<p><b>Contact our DPO:</b> <a href="mailto:' + CLINIC.dpo + '">' + CLINIC.dpo + '</a> · ' + CLINIC.landline + ' · ' + CLINIC.addr1 + ', ' + CLINIC.addr2 + '</p></div>');
  if (M.m === 'rights') return wrap('Your rights as a data subject', '<p class="small">Under RA 10173 you have the right to:</p><ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">' +
    ['Be informed that your data is being processed', 'Access your personal data', 'Object to processing, including automated risk scoring', 'Rectify inaccurate or incomplete data', 'Erasure or blocking of data, where allowed by law', 'Data portability (get a copy in a common format)', 'Be indemnified for damages from inaccurate or unauthorized use', 'File a complaint with the National Privacy Commission (privacy.gov.ph)'].map((x) => '<li>' + x + '</li>').join('') +
    '</ul><p class="small">Patients can file requests from <b>Feedback &amp; Profile</b> in the portal, or email <a href="mailto:' + CLINIC.dpo + '">' + CLINIC.dpo + '</a>.</p>');
  if (M.m === 'cancel') {
    const a = apptById(M.id); if (!a) return '';
    const reasons = ['Schedule conflict', 'Feeling unwell', 'Financial reasons', 'Transportation', 'Clinic rescheduled', 'Other'];
    return wrap('Cancel appointment', '<p class="small">' + esc(patientName(a.patientId)) + ' · ' + esc(apptLabel(a)) + ' · ' + fmtDateLong(a.date) + ' at ' + fmtTime(a.time) + '</p>' +
      '<div class="field"><span class="label">Reason <span class="req">*</span></span><div class="row wrap">' + reasons.map((r) => '<button class="chip" data-a="cancelReason" data-v="' + r + '" aria-pressed="' + (M.reason === r) + '">' + r + '</button>').join('') + '</div>' + errMsg(M.err) + '</div>' +
      '<div class="field"><label for="cx-note">Note</label><textarea id="cx-note" class="textarea" maxlength="200" data-in="cancelNote" placeholder="Optional">' + esc(M.note || '') + '</textarea></div>' +
      (a.date >= todayISO() ? alertBox('info', 'The freed chair time will be matched to compatible waitlist patients.') : '') +
      '<div class="row"><span class="spacer"></span><button class="btn" data-a="closeOverlay">Keep appointment</button><button class="btn danger" data-a="cancelConfirm">Cancel appointment</button></div>');
  }
  if (M.m === 'receipt') {
    const a = apptById(M.id); if (!a) return '';
    const p = patientById(a.patientId); const L = svcList(a.services); const total = a.quote != null ? a.quote : apptFee(a);
    return wrap('Visit receipt', '<div class="row"><div class="grow"><span class="eyebrow">' + CLINIC.name + '</span><div class="small muted">' + CLINIC.addr1 + '<br>' + CLINIC.addr2 + '</div></div><span class="pill Low">PAID · EST.</span></div>' +
      '<div class="kv"><div><span>Receipt no.</span><b class="mono">OR-' + a.id.split('-')[1] + '</b></div><div><span>Visit</span><b>' + fmtDateY(a.date) + ' · ' + fmtTime(a.time) + '</b></div><div><span>Patient</span><b>' + esc(p.name) + ' · ' + p.code + '</b></div><div><span>Dentist</span><b>' + esc(dentistById(a.dentistId).name) + '</b></div></div>' +
      '<div class="well receipt">' + L.map((s) => '<div class="ln"><span>' + esc(s.name) + '</span><span>' + peso(s.fee) + '</span></div>').join('') + '<div class="ln tot"><span>Total</span><span style="color:var(--cyan)">' + peso(total) + '</span></div></div>' +
      '<p class="xs muted">Prototype receipt based on the fee quoted at booking. Official receipts are issued at the front desk.</p><div class="row"><span class="spacer"></span><button class="btn" data-a="printPage">' + icon('doc', 15) + 'Print</button><button class="btn primary" data-a="closeOverlay">Done</button></div>');
  }
  if (M.m === 'addPatient') {
    const e = M.errors || {}; const v = M.values || {};
    const f = (n, l, type, ph, extra) => '<div class="field"><label for="ap-' + n + '">' + l + ' <span class="req">*</span></label><input id="ap-' + n + '" name="' + n + '" class="input' + (e[n] ? ' invalid' : '') + '" type="' + type + '" placeholder="' + ph + '" value="' + esc(v[n] || '') + '"' + (extra || '') + '>' + errMsg(e[n]) + '</div>';
    return wrap('Add patient', '<form data-form="addPatient" class="col gap-16" novalidate><div class="grid g-2" style="gap:12px">' + f('name', 'Full name', 'text', 'Juan Dela Cruz') + f('dob', 'Date of birth', 'date', '', ' max="' + todayISO() + '"') + f('mobile', 'Mobile', 'tel', '0917 123 4567') + f('email', 'Email', 'email', 'name@email.com') + '</div>' + f('area', 'Barangay / City', 'text', 'Molino III, Bacoor') +
      '<label class="check"><input type="checkbox" name="dpa"' + (v.dpa ? ' checked' : '') + '><span>Patient (or guardian, if under 18) signed the RA 10173 consent form <span class="req">*</span></span></label>' + errMsg(e.dpa) +
      '<label class="check"><input type="checkbox" name="sms" checked><span>Patient agrees to SMS reminders</span></label><div class="row"><span class="spacer"></span><button class="btn" type="button" data-a="closeOverlay">Cancel</button><button class="btn primary" type="submit">Add patient</button></div></form>');
  }
  if (M.m === 'addWaitlist') {
    const e = M.errors || {};
    return wrap('Add to waitlist', '<form data-form="addWaitlist" class="col gap-16" novalidate><div class="field"><label for="aw-p">Patient <span class="req">*</span></label><select id="aw-p" name="patientId" class="select' + (e.patientId ? ' invalid' : '') + '"><option value="">Select…</option>' + DB.patients.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => '<option value="' + p.id + '">' + esc(p.name) + ' · ' + p.code + '</option>').join('') + '</select>' + errMsg(e.patientId) + '</div>' +
      '<div class="grid g-2" style="gap:12px"><div class="field"><label for="aw-pr">Service <span class="req">*</span></label><select id="aw-pr" name="serviceId" class="select' + (e.serviceId ? ' invalid' : '') + '"><option value="">Select…</option>' + SERVICE_CATS.map((c) => '<optgroup label="' + esc(c) + '">' + DB.services.filter((s) => s.active && s.category === c).map((s) => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('') + '</optgroup>').join('') + '</select>' + errMsg(e.serviceId) + '</div>' +
      '<div class="field"><label for="aw-d">Dentist</label><select id="aw-d" name="dentistId" class="select"><option value="any">Any dentist</option>' + DB.dentists.map((d) => '<option value="' + d.id + '">' + d.short + '</option>').join('') + '</select></div></div>' +
      '<div class="field"><span class="label">Preferred days <span class="req">*</span></span><div class="row wrap">' + [1, 2, 3, 4, 5, 6].map((w) => '<label class="check"><input type="checkbox" name="days" value="' + w + '">' + DOW[w] + '</label>').join('') + '</div>' + errMsg(e.days) + '</div>' +
      '<div class="grid g-2" style="gap:12px"><div class="field"><label for="aw-t">Preferred time</label><select id="aw-t" name="tod" class="select">' + Object.keys(TOD).map((k) => '<option value="' + k + '">' + TOD[k] + '</option>').join('') + '</select></div>' +
      '<div class="field"><label for="aw-o">Origin</label><select id="aw-o" name="origin" class="select"><option value="Front desk">Phone Walk-in</option><option value="Auto: no-show follow-up">Auto-Recovery (no-show follow-up)</option></select></div></div>' +
      '<div class="field"><label for="aw-r">Reason / origin note <span class="req">*</span></label><input id="aw-r" name="reason" class="input' + (e.reason ? ' invalid' : '') + '" maxlength="200" placeholder="e.g. Walk-in, wants earlier slot">' + errMsg(e.reason) + '</div>' +
      '<div class="row"><span class="spacer"></span><button class="btn" type="button" data-a="closeOverlay">Cancel</button><button class="btn primary" type="submit">Add to waitlist</button></div></form>');
  }
  if (M.m === 'svcDelete') {
    const s = svcById(M.id); if (!s) return '';
    const used = DB.appts.filter((a) => a.services.includes(s.id)).length + DB.waitlist.filter((w) => w.serviceId === s.id && (w.status === 'Waiting' || w.status === 'Offered')).length;
    return wrap('Delete service?', '<p class="small"><b>' + esc(s.name) + '</b> · ' + esc(s.category) + ' · ' + peso(s.fee) + '</p>' +
      (used ? alertBox('warn', 'This service is referenced by <b>' + used + '</b> appointment or waitlist record' + (used > 1 ? 's' : '') + '. It cannot be deleted without breaking history; archive it instead so it disappears from booking but stays on past records.') + '<div class="row"><span class="spacer"></span><button class="btn" data-a="closeOverlay">Keep</button><button class="btn warn" data-a="svcArchive" data-id="' + s.id + '" data-force="archive">' + icon('archive', 15) + 'Archive instead</button></div>' :
        '<p class="small muted">This service has never been booked. Deleting it removes it permanently from the catalogue.</p><div class="row"><span class="spacer"></span><button class="btn" data-a="closeOverlay">Keep</button><button class="btn danger" data-a="svcDeleteConfirm" data-id="' + s.id + '">' + icon('trash', 15) + 'Delete permanently</button></div>'));
  }
  if (M.m === 'reset') return wrap('Reset demo data?', '<p class="small">This regenerates all sample patients, appointments, waitlist entries and feedback. Changes made during this demo will be lost.</p><label class="check"><input type="checkbox" id="rs-keep" data-ch="resetKeep"' + (ui.resetKeepServices ? ' checked' : '') + '><span>Keep my edited services &amp; fee catalogue</span></label><div class="row"><span class="spacer"></span><button class="btn" data-a="closeOverlay">Keep data</button><button class="btn danger" data-a="resetConfirm">Reset</button></div>');
  return '';
}

/**
 * Drawers and modals re-check access at render time, so a stale drawer cannot leak another
 * patient's record after a sign-out/sign-in or a crafted state change.
 */
export function overlays() {
  let h = '';
  const u = currentUser();
  if (ui.drawer) {
    const isAppt = ui.drawer.type === 'appt';
    const it = isAppt ? apptById(ui.drawer.id) : patientById(ui.drawer.id);
    const allowed = it && (isAppt ? canActOn(u, it, P.APPT_MANAGE, P.OWN_APPOINTMENTS) : can(u, P.PATIENTS_MANAGE));
    if (allowed) h += isAppt ? apptDrawer(it) : patientDrawer(it);
    else ui.drawer = null; // record gone or not accessible: close instead of rendering a broken drawer
  }
  if (ui.modal) {
    const M = ui.modal;
    const record = M.id ? (M.m === 'svcDelete' ? svcById(M.id) : apptById(M.id)) : true;
    const ok = record && (!M.id || M.m === 'svcDelete' ? true : canActOn(u, record, P.APPT_MANAGE, P.OWN_APPOINTMENTS));
    if (ok) h += modalHTML(M); else ui.modal = null;
  }
  return h;
}
