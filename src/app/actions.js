/**
 * Click-action handlers. Every handler is authorized by app/policy.js before it runs.
 */
import { riskOf } from '../analytics/client.js';
import { render } from './render.js';
import { go, parseRoute } from './router.js';
import { ui } from './state.js';
import { anMove, bkTouch, makeOffer, rqHandle, rqMove, setStatus, submitBooking, svcUniqueName, wlAccept } from './workflows.js';
import { SERVICE_CATS } from '../config/constants.js';
import { clamp, fmtDate, fmtTime, nowStamp, pad, todayISO } from '../core/utils.js';
import { apptById, canComplete, dentistById, dentistOffers, isMinor, patientById, svcById, svcList, svcTotals } from '../data/selectors.js';
import { DB, audit, resetDB, saveDB } from '../data/store.js';
import { firstOpenDay, validateBooking, validateWaiver } from '../domain/scheduling.js';
import { bestSlotFor, compat } from '../domain/waitlist.js';
import { currentUser, sealAccounts, signOut } from '../security/auth.js';
import { reminderItems } from '../ui/shell.js';
import { toast } from '../ui/toast.js';
import { DEMO } from '../views/auth.js';
import { logError } from '../core/logger.js';
import { blankWaiver, startBooking } from '../views/booking.js';
import { canPatientCancel } from '../views/portal.js';
import { rqDraft } from '../views/reminders.js';

export const A = {
  logout() { signOut(); ui.booking = null; ui.drawer = null; ui.modal = null; ui.login.err = null; go('#/login'); toast('You have been signed out.'); },
  toggleNav() { ui.navOpen = !ui.navOpen; render(); },
  modal(d) { ui.modal = { m: d.m }; render(); },
  closeOverlay() { ui.drawer = null; ui.modal = null; render(); },
  retryRender() { render(); },
  resetData() { ui.modal = { m: 'reset' }; render(); },
  async resetConfirm() {
    resetDB({ keepServices: !!ui.resetKeepServices });
    ui.modal = null; ui.rq = { lane: 'All', idx: 0, drafts: {}, handled: {}, rank: {} }; ui.review = { sel: {}, selUp: {}, showAllUp: false }; ui.booking = null;
    try { await sealAccounts(); } catch (e) { logError('reset.seal', e); }
    toast('Demo data regenerated.', 'ok'); render();
  },
  printPage() { window.print(); },
  loginView(d) { ui.login.reset = d.v === 'reset'; ui.login.resetSent = false; ui.login.err = null; render(); },
  /** Fills the email only. Demo passwords are documented in README.md, never shipped in code. */
  demoFill(d) {
    const x = DEMO[+d.i]; if (!x) return;
    ui.login.email = x.email; ui.login.err = null; render();
    const pw = document.getElementById('li-pw'); if (pw) pw.focus();
  },
  newBooking() { startBooking('staff'); go('#/app/book'); },
  ptBook() { startBooking('patient'); go('#/portal/book'); },
  ptReschedule(d) {
    const a = apptById(d.id); if (!canPatientCancel(a)) { toast('Within ' + DB.rules.patientCancelHours + ' h of your visit, please call the clinic.', 'err'); return; }
    const p = patientById(a.patientId); const W = blankWaiver(p);
    if (a.waiver) { W.conditions = (a.waiver.conditions || []).slice(); W.none = !!a.waiver.none; (a.waiver.consents || []).forEach((c) => { W.ack[c] = true; }); if (a.waiver.guardian) Object.assign(W.guardian, a.waiver.guardian); W.signName = a.waiver.signName || ''; }
    startBooking('patient', { rescheduleId: a.id, dentistId: a.dentistId, services: a.services.slice(), step: 3, month: a.date.slice(0, 7), waiver: W }); go('#/portal/book');
  },
  acctTab(d) { ui.acct.tab = d.v; render(); },
  receipt(d) { ui.modal = { m: 'receipt', id: d.id }; render(); },
  bkCat(d) { ui.booking.cat = d.v; render(); },
  bkSvc(d) {
    const b = ui.booking; const s = svcById(d.id); if (!s) return;
    if (b.services.includes(d.id)) b.services = b.services.filter((x) => x !== d.id);
    else { if (svcTotals(b.services.concat([d.id])).dur > 240) { toast('A single visit can hold up to 4 hours of chair time. Book the rest separately.', 'err'); return; } b.services = b.services.concat([d.id]); }
    delete b.errors.services; bkTouch(b); render();
  },
  bkDentist(d) { const b = ui.booking; if (b.dentistId !== d.id) { b.date = ''; b.time = ''; const nx = firstOpenDay(d.id, b.mode, svcTotals(b.services).dur); b.month = (nx || todayISO()).slice(0, 7); } b.dentistId = d.id; delete b.errors.dentistId; render(); },
  bkNext() {
    const b = ui.booking; let e = {};
    if (b.step === 1) { if (b.mode === 'staff' && !b.patientId) e.patientId = 'Select the patient for this appointment.'; if (!b.services.length) e.services = 'Select at least one service to continue.'; else if (svcList(b.services).some((s) => !s.active)) e.services = 'Remove services that are no longer offered.'; }
    if (b.step === 2) { if (!b.dentistId) e.dentistId = 'Choose a dentist to continue.'; else if (svcList(b.services).some((s) => !dentistById(b.dentistId).cats.includes(s.category))) e.dentistId = 'This dentist does not perform every selected service.'; }
    if (b.step === 3) {
      if (!b.date) e.date = 'Date is required. Pick an available day.';
      if (!b.time) e.time = 'Time is required. Pick an open start time.';
      if (b.date && b.time) { const v = validateBooking(b); ['date', 'time', 'form'].forEach((k) => { if (v[k]) e[k] = v[k]; }); }
    }
    if (b.step === 4) e = validateWaiver(b);
    b.errors = e; if (!Object.keys(e).length) b.step++;
    render(); window.scrollTo(0, 0);
  },
  bkBack() { const b = ui.booking; b.errors = {}; b.step = Math.max(1, b.step - 1); render(); },
  bkMonth(d) { const b = ui.booking; const p = b.month.split('-').map(Number); const dt = new Date(p[0], p[1] - 1 + (+d.n), 1); b.month = dt.getFullYear() + '-' + pad(dt.getMonth() + 1); render(); },
  bkDate(d) { const b = ui.booking; b.date = d.d; b.time = ''; delete b.errors.date; render(); },
  bkTime(d) { const b = ui.booking; b.time = d.t; delete b.errors.time; delete b.errors.form; render(); },
  bkSubmit() { submitBooking(); },
  wlJoinFrom(d) { ui.wlJoin = { dentistId: d.d, serviceId: ui.booking && ui.booking.services[0] || '', days: [], tod: 'Any', note: '', errors: {} }; go('#/portal/waitlist'); },
  wkSel(d) { ui.wk.sel = ui.wk.sel === d.k ? null : d.k; render(); },
  wkNav(d) { ui.wk.offset = clamp(ui.wk.offset + (+d.n), -6, 6); ui.wk.sel = null; render(); },
  apptFilterDay(d) { ui.appt.day = d.d; ui.appt.tab = 'All'; ui.appt.risk = 'All'; go('#/app/appointments'); },
  openAppt(d) { ui.modal = null; ui.drawer = { type: 'appt', id: d.id }; render(); },
  openPatient(d) { ui.drawer = { type: 'patient', id: d.id }; render(); },
  setStatus(d) { setStatus(d.id, d.s); },
  cancelAppt(d) { const a = apptById(d.id); const u = currentUser(); if (u.role === 'Patient' && !canPatientCancel(a)) { toast('Online cancellation closes ' + DB.rules.patientCancelHours + ' h before the visit. Please call the clinic.', 'err'); return; } ui.drawer = null; ui.modal = { m: 'cancel', id: d.id, reason: '', note: '' }; render(); },
  cancelReason(d) { ui.modal.reason = d.v; ui.modal.err = null; render(); },
  cancelConfirm() {
    const M = ui.modal; if (!M || M.m !== 'cancel') return;
    if (!M.reason) { M.err = 'Choose a reason.'; render(); return; }
    const a = apptById(M.id); const u = currentUser();
    if (!a) { ui.modal = null; toast('That appointment no longer exists.', 'err'); render(); return; }
    if (u.role === 'Patient' && !canPatientCancel(a)) { ui.modal = null; toast('Online cancellation closes ' + DB.rules.patientCancelHours + ' h before the visit. Please call the clinic.', 'err'); render(); return; }
    ui.modal = null; setStatus(M.id, 'Cancelled', M.reason + (M.note ? ' (' + M.note + ')' : ''));
  },
  apptSort(d) { if (ui.appt.sort === d.k) ui.appt.dir *= -1; else { ui.appt.sort = d.k; ui.appt.dir = d.k === 'risk' ? -1 : 1; } render(); },
  apptTab(d) { ui.appt.tab = d.v; ui.appt.page = 0; render(); },
  apptRange(d) { ui.appt.range = d.v; ui.appt.day = null; ui.appt.page = 0; if (d.v === 'Past') { ui.appt.dir = -1; ui.appt.sort = 'date'; } render(); },
  apptRisk(d) { ui.appt.risk = d.v; render(); },
  apptMore() { ui.appt.page++; render(); },
  revBulk(d) {
    const s = d.s; const ids = Object.keys(ui.review.sel).filter((k) => ui.review.sel[k]); const u = currentUser(); let n = 0;
    ids.forEach((id) => { const a = apptById(id); if (a && a.status === 'Pending' && canComplete(a)) { a.status = s; a.history.push({ at: nowStamp(), by: u.name, text: 'Pending → ' + s + ' (bulk review)' }); DB.model.outcomesSince++; n++; } });
    ui.review.sel = {}; audit('Bulk-marked ' + n + ' visits ' + s); saveDB(); toast(n + ' visits marked ' + s, s === 'No-show' ? 'err' : 'ok'); render();
  },
  revBulkConfirm() {
    const ids = Object.keys(ui.review.selUp).filter((k) => ui.review.selUp[k]); const u = currentUser(); let n = 0;
    ids.forEach((id) => { const a = apptById(id); if (a && a.status === 'Pending' && !canComplete(a)) { a.status = 'Confirmed'; a.history.push({ at: nowStamp(), by: u.name, text: 'Pending → Confirmed (bulk review)' }); if (a.reminder && a.reminder.state === 'pending') a.reminder = { state: 'sent', channel: a.reminder.channel, at: nowStamp(), log: 'Confirmed before reminder' }; n++; } });
    ui.review.selUp = {}; audit('Bulk-confirmed ' + n + ' visits'); saveDB(); toast(n + ' visits confirmed', 'ok'); render();
  },
  revShowAll() { ui.review.showAllUp = true; render(); },
  rqLane(d) { ui.rq.lane = d.v; ui.rq.idx = 0; render(); },
  rqGo(d) { rqMove(ui.rq.idx + (+d.n)); },
  rqJump(d) { rqMove(+d.i); },
  rqChannel(d) { ui.rq.drafts[d.id] = { channel: d.v, msg: null }; render(); },
  rqAct(d) { rqHandle(d.id, d.v); },
  rqSendHigh() {
    const list = reminderItems().filter((a) => riskOf(a).level === 'High'); const u = currentUser();
    list.forEach((a) => { const p = patientById(a.patientId); const ch = p.smsConsent ? 'SMS' : 'Email'; a.reminder = { state: 'sent', channel: ch, at: nowStamp(), log: ch + ' sent (bulk high-risk)', msg: rqDraft(a, ch) }; a.history.push({ at: nowStamp(), by: u.name, text: 'Reminder: ' + ch + ' sent (bulk)' }); ui.rq.handled[a.id] = ch + ' sent (bulk)'; });
    audit('Bulk-sent ' + list.length + ' high-risk reminders'); saveDB(); toast(list.length + ' high-risk reminders sent', 'ok'); render();
  },
  wlTab(d) { ui.wl.tab = d.v; render(); },
  wlOffer(d) { const w = DB.waitlist.find((x) => x.id === d.w); const s = apptById(d.s); if (!w || !s || !compat(w, s)) { toast('That slot can no longer be offered to this patient.', 'err'); render(); return; } makeOffer(w, s); },
  wlDispatch(d) { const w = DB.waitlist.find((x) => x.id === d.w); const best = w ? bestSlotFor(w) : null; if (!best) { toast('No compatible freed slot right now.', 'err'); return; } makeOffer(w, best.s); },
  wlAccept(d) { wlAccept(d.w, d.by === 'staff'); },
  wlDecline(d) { const w = DB.waitlist.find((x) => x.id === d.w); if (!w || !w.offer) return; w.log.push({ at: nowStamp(), text: (d.by === 'staff' ? 'Declined by phone' : 'You declined') + ' the ' + fmtDate(w.offer.date) + ' ' + fmtTime(w.offer.time) + ' slot; place in line kept' }); w.status = 'Waiting'; w.offer = null; saveDB(); toast('Offer declined. Place in line kept.'); render(); },
  wlRemove(d) { const w = DB.waitlist.find((x) => x.id === d.w); const u = currentUser(); w.status = 'Removed'; w.log.push({ at: nowStamp(), text: u.role === 'Patient' ? 'You left the waitlist' : 'Removed by ' + u.name }); saveDB(); toast('Removed from waitlist'); render(); },
  wjDentist(d) { const J = ui.wlJoin; J.dentistId = d.v; if (d.v !== 'any') { J.days = J.days.filter((w) => dentistById(d.v).days.includes(w)); if (J.serviceId && !dentistOffers(dentistById(d.v), J.serviceId)) J.serviceId = ''; } render(); },
  wjDay(d) { const J = ui.wlJoin; const w = +d.v; J.days = J.days.includes(w) ? J.days.filter((x) => x !== w) : J.days.concat([w]).sort(); delete J.errors.days; render(); },
  wjTod(d) { ui.wlJoin.tod = d.v; render(); },
  wjSubmit() {
    const J = ui.wlJoin; const u = currentUser(); const e = {};
    if (!J.serviceId || !svcById(J.serviceId)) e.serviceId = 'Select a service.';
    if (!J.days.length) e.days = 'Pick at least one preferred day.';
    if (!J.note || J.note.trim().length < 5) e.note = 'Tell us briefly why (at least 5 characters).';
    if (J.serviceId && DB.waitlist.some((w) => w.patientId === u.patientId && w.serviceId === J.serviceId && (w.status === 'Waiting' || w.status === 'Offered'))) e.form = 'You are already on the waitlist for ' + svcById(J.serviceId).name + '.';
    J.errors = e; if (Object.keys(e).length) { render(); return; }
    const p = patientById(u.patientId);
    DB.waitlist.push({ id: 'WL-' + (300 + DB.waitlist.length), patientId: p.id, serviceId: J.serviceId, dentistId: J.dentistId, days: J.days, tod: J.tod, addedAt: nowStamp(), status: 'Waiting', offer: null,
      origin: { channel: 'Patient portal', by: p.name, reason: J.note.trim() }, log: [{ at: nowStamp(), text: 'You joined the waitlist from the patient portal' }] });
    audit('Waitlist request by ' + p.name); saveDB(); ui.wlJoin = null; toast('You’re on the waitlist. We’ll notify you when a slot opens.', 'ok'); render();
  },
  fbFilter(d) { ui.fb.filter = d.v; render(); },
  fbRating(d) { ui.fb.rating = +d.v; render(); },
  fbReviewed(d) { const f = DB.feedback.find((x) => x.id === d.id); f.status = 'Reviewed'; audit('Feedback ' + f.id + ' reviewed'); saveDB(); render(); },
  fbReplyOpen(d) { ui.fb.replyFor = d.id || null; render(); if (d.id) { const t = document.getElementById('rp-' + d.id); if (t) t.focus(); } },
  fbStart(d) { ui.fb.draft.apptId = d.id; ui.acct.tab = 'feedback'; go('#/portal/account'); },
  fbStar(d) { ui.fb.draft.rating = +d.v; delete ui.fb.errors.rating; render(); },
  fbTag(d) { const L = ui.fb.draft.liked; ui.fb.draft.liked = L.includes(d.v) ? L.filter((x) => x !== d.v) : L.concat([d.v]); render(); },
  fbRec(d) { ui.fb.draft.recommend = d.v; delete ui.fb.errors.recommend; render(); },
  fbSubmit() {
    const D = ui.fb.draft; const u = currentUser(); const e = {};
    const a = apptById(D.apptId);
    if (!a) e.apptId = 'Select the visit you are rating.';
    else if (a.patientId !== u.patientId || a.status !== 'Completed') e.apptId = 'You can only rate your own completed visits.';
    else if (DB.feedback.some((f) => f.apptId === a.id)) e.apptId = 'You already rated this visit.';
    if (!D.rating) e.rating = 'Choose a star rating.';
    if (!D.recommend) e.recommend = 'Please answer this question.';
    if (D.rating && D.rating <= 2 && D.comment.trim().length < 10) e.comment = 'Please describe what went wrong (at least 10 characters).';
    if (D.comment.length > 500) e.comment = 'Keep comments under 500 characters.';
    ui.fb.errors = e; if (Object.keys(e).length) { render(); return; }
    DB.feedback.push({ id: 'FB-' + (500 + DB.feedback.length), patientId: u.patientId, apptId: a.id, dentistId: a.dentistId, rating: D.rating, liked: D.liked.slice(), recommend: D.recommend === 'yes', comment: D.comment.trim(), at: nowStamp(), status: 'New', reply: '', replyAt: '' });
    audit('Feedback submitted for ' + a.id); saveDB();
    ui.fb.draft = { apptId: '', rating: 0, liked: [], recommend: '', comment: '' };
    toast('Thank you! Your feedback was sent to the clinic.', 'ok'); render();
  },
  anDentist(d) { ui.an.dentist = d.v; render(); },
  anWeeks(d) { ui.an.weeks = +d.v; render(); },
  anSlide(d) { const n = +d.i; if (parseRoute().page !== 'analytics') { ui.an.slide = n; ui.an.animFrom = null; go('#/app/analytics'); return; } anMove(n); },
  anGo(d) { anMove(ui.an.slide + (+d.n)); },
  anFeat(d) { ui.an.feat = +d.i; render(); },
  retrain() {
    ui.model.training = true; ui.model.progress = 0; render();
    const iv = setInterval(() => {
      ui.model.progress += 8 + Math.random() * 10;
      if (ui.model.progress >= 100) {
        clearInterval(iv); ui.model.training = false; DB.model.trainedOn += DB.model.outcomesSince; DB.model.outcomesSince = 0; DB.model.lastTrained = nowStamp();
        audit('Model retrained'); saveDB(); toast('Model retrained (simulated). Metrics refreshed.', 'ok');
      }
      if (parseRoute().page === 'model') render();
    }, 160);
  },
  setDay(d) { const dn = dentistById(d.id); const w = +d.w; if (dn.days.includes(w)) { if (dn.days.length === 1) { toast('A dentist needs at least one clinic day.', 'err'); return; } dn.days = dn.days.filter((x) => x !== w); } else dn.days = dn.days.concat([w]).sort(); audit(dn.short + ' clinic days updated'); saveDB(); toast('Availability saved', 'ok'); render(); },
  setCat(d) {
    const dn = dentistById(d.id); const c = d.c;
    if (dn.cats.includes(c)) {
      if (dn.cats.length === 1) { toast('A dentist needs at least one service domain.', 'err'); return; }
      dn.cats = dn.cats.filter((x) => x !== c);
      const hit = DB.appts.filter((a) => a.dentistId === dn.id && a.date >= todayISO() && (a.status === 'Pending' || a.status === 'Confirmed') && svcList(a.services).some((s) => s.category === c)).length;
      if (hit) toast(hit + ' upcoming booking(s) with ' + dn.short + ' include ' + c + ' services. Review them in Appointments.', 'err');
    } else dn.cats = dn.cats.concat([c]);
    audit(dn.short + ' service domains: ' + dn.cats.join(', ')); saveDB(); render();
  },
  delLeave(d) { const dn = dentistById(d.id); dn.leave.splice(+d.i, 1); audit(dn.short + ' leave removed'); saveDB(); render(); },
  ptConfirm(d) { const a = apptById(d.id); const u = currentUser(); a.status = 'Confirmed'; a.history.push({ at: nowStamp(), by: u.name, text: 'Confirmed by patient via portal' }); if (a.reminder && a.reminder.state === 'pending') a.reminder.state = 'sent'; saveDB(); toast('Thanks! Your visit is confirmed.', 'ok'); render(); },
  ptDataRequest(d) {
    const u = currentUser(); const p = patientById(u.patientId); const minor = isMinor(p);
    audit('Data subject request (' + d.v + ') filed by ' + u.name + (minor ? ' · pending guardian verification' + (p.guardian ? ' (' + p.guardian.name + ')' : '') : ''));
    saveDB();
    toast(minor ? 'Request logged. We will confirm it with your parent or guardian first.' : d.v === 'access' ? 'Request logged. Our DPO will send your data within 15 working days.' : 'Deletion request logged. Our DPO will contact you to verify.', 'ok');
  },
  svcAdd() {
    const n = Math.max.apply(null, DB.services.map((s) => +s.id.split('-')[1] || 0).concat([0])) + 1;
    const s = { id: 'srv-' + n, name: svcUniqueName('New service'), category: SERVICE_CATS[0], fee: 1000, duration: 30, rw: 0.1, active: true, consent: '', description: '' };
    DB.services.push(s); audit('Service added: ' + s.id); saveDB(); ui.svc.focus = s.id; toast('Service added. Set its name and price.', 'ok'); render();
  },
  svcArchive(d) {
    const s = svcById(d.id); if (!s) return;
    s.active = d.force === 'archive' ? false : !s.active; ui.modal = null;
    audit('Service ' + (s.active ? 'restored' : 'archived') + ': ' + s.name); saveDB(); toast(s.name + (s.active ? ' restored to the catalogue' : ' archived; hidden from new bookings'), 'ok'); render();
  },
  svcDelete(d) { ui.modal = { m: 'svcDelete', id: d.id }; render(); },
  svcDeleteConfirm(d) { const s = svcById(d.id); if (!s) return; DB.services = DB.services.filter((x) => x.id !== d.id); ui.modal = null; audit('Service deleted: ' + s.name); saveDB(); toast(s.name + ' deleted', 'ok'); render(); }
};
