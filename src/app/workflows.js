/**
 * State transitions that span several entities (booking, status changes, waitlist offers, reminders).
 */
import { render } from './render.js';
import { go, parseRoute } from './router.js';
import { ui } from './state.js';
import { clamp, daysBetween, fmtDate, fmtMobile, fmtTime, nowStamp, peso, todayISO } from '../core/utils.js';
import { apptById, canComplete, consentTypes, dentistById, dentistShort, isMinor, patientById, patientName, svcById, svcList, svcTotals } from '../data/selectors.js';
import { DB, audit, saveDB } from '../data/store.js';
import { dayAvailability, validateBooking, validateWaiver } from '../domain/scheduling.js';
import { currentUser } from '../security/auth.js';
import { toast } from '../ui/toast.js';
import { DECK } from '../views/analytics.js';
import { rqDraft, rqList } from '../views/reminders.js';

export function nextApptId() { return 'APT-' + (Math.max.apply(null, DB.appts.map((a) => +a.id.split('-')[1] || 0)) + 1); }

export function setStatus(id, s, extra) {
  const a = apptById(id); const u = currentUser(); if (!a) return;
  if ((s === 'Completed' || s === 'No-show') && !canComplete(a)) { toast('A visit can only be marked ' + s + ' after its scheduled time.', 'err'); return; }
  const prev = a.status; a.status = s;
  a.history.push({ at: nowStamp(), by: u.name, text: prev + ' → ' + s + (extra ? ' · ' + extra : '') });
  if ((s === 'Completed' || s === 'No-show') && prev !== s) DB.model.outcomesSince++;
  if (s === 'Confirmed' && a.reminder && a.reminder.state === 'pending') a.reminder = { state: 'sent', channel: a.reminder.channel, at: nowStamp(), log: 'Confirmed before reminder' };
  audit(a.id + ' ' + prev + ' → ' + s);
  delete ui.review.sel[id]; delete ui.review.selUp[id];
  saveDB(); toast(patientName(a.patientId) + ': ' + s, s === 'No-show' || s === 'Cancelled' ? 'err' : 'ok'); render();
}

export function createAppt(o) {
  const p = patientById(o.patientId); const days = daysBetween(todayISO(), o.date); const T = svcTotals(o.services);
  const a = { id: nextApptId(), patientId: o.patientId, dentistId: o.dentistId, date: o.date, time: o.time, dur: o.dur || T.dur || 30, services: o.services.slice(), quote: T.fee, bookedOn: todayISO(), source: o.source, status: o.status || 'Pending', notes: o.notes || '',
    reminder: { state: (o.status === 'Confirmed' ? 'scheduled' : (days <= 7 ? 'pending' : 'scheduled')), channel: p.smsConsent ? 'SMS' : 'Email', at: null }, history: [{ at: nowStamp(), by: currentUser().name, text: 'Booked via ' + o.source + (o.status === 'Confirmed' ? ' (confirmed by phone)' : '') }] };
  if (o.waiver) a.waiver = o.waiver;
  DB.appts.push(a); audit('Booked ' + a.id + ' for ' + p.name + ' (' + a.date + ' ' + a.time + ', ' + a.services.length + ' service' + (a.services.length > 1 ? 's' : '') + ')'); return a;
}

export function bookingStepFor(e) {
  if (e.patientId || e.services) return 1;
  if (e.dentistId) return 2;
  if (e.date || e.time) return 3;
  if (Object.keys(e).some((k) => /^(conditions|ack_|g[A-Z]|sign)/.test(k))) return 4;
  return 5;
}

export function submitBooking() {
  const b = ui.booking; const u = currentUser();
  const e = Object.assign(validateBooking(b), validateWaiver(b)); b.errors = e;
  if (Object.keys(e).length) { b.step = bookingStepFor(e); render(); window.scrollTo(0, 0); return; }
  const T = svcTotals(b.services); const W = b.waiver; const p = patientById(b.patientId); const minor = isMinor(p);
  const waiver = { conditions: W.conditions.slice(), none: W.none, consents: consentTypes(b.services), guardian: minor ? { name: W.guardian.name.trim(), phone: W.guardian.phone.trim(), relation: W.guardian.relation } : null, signName: W.signName.trim(), signedAt: nowStamp(), via: b.mode === 'patient' ? 'Patient portal' : 'Front desk (' + u.name + ')' };
  p.medical = { conditions: W.conditions.slice(), updated: nowStamp() };
  if (minor) p.guardian = Object.assign({}, waiver.guardian);
  if (b.rescheduleId) {
    const a = apptById(b.rescheduleId);
    a.history.push({ at: nowStamp(), by: u.name, text: 'Rescheduled from ' + fmtDate(a.date) + ' ' + fmtTime(a.time) + ' to ' + fmtDate(b.date) + ' ' + fmtTime(b.time) });
    Object.assign(a, { date: b.date, time: b.time, dentistId: b.dentistId, services: b.services.slice(), dur: T.dur, quote: T.fee, status: 'Pending', bookedOn: todayISO(), waiver: waiver });
    a.reminder = { state: daysBetween(todayISO(), b.date) <= 7 ? 'pending' : 'scheduled', channel: a.reminder ? a.reminder.channel : 'SMS', at: null };
    audit('Rescheduled ' + a.id); saveDB(); ui.booking = null; toast('Rescheduled to ' + fmtDate(a.date) + ' at ' + fmtTime(a.time), 'ok');
    go(b.mode === 'patient' ? '#/portal/home' : '#/app/appointments'); return;
  }
  const a = createAppt({ patientId: b.patientId, dentistId: b.dentistId, date: b.date, time: b.time, services: b.services, dur: T.dur, notes: b.notes, waiver: waiver, source: b.mode === 'patient' ? 'Patient portal' : 'Front desk', status: b.mode === 'staff' && b.confirmed ? 'Confirmed' : 'Pending' });
  saveDB(); ui.booking = null;
  toast((b.mode === 'patient' ? 'Request sent! ' : 'Booked ') + fmtDate(a.date) + ' at ' + fmtTime(a.time) + ' · ' + peso(a.quote) + ' · ' + a.status, 'ok');
  if (b.mode === 'patient') go('#/portal/home'); else { ui.appt.day = a.date; ui.appt.tab = 'All'; ui.openAfterNav = { type: 'appt', id: a.id }; go('#/app/appointments'); }
}

export function makeOffer(w, slot) {
  w.status = 'Offered'; w.offer = { date: slot.date, time: slot.time, dentistId: slot.dentistId, fromApptId: slot.id, expires: Date.now() + 24 * 3600e3 };
  w.log.push({ at: nowStamp(), text: 'Instant offer: ' + fmtDate(slot.date) + ' ' + fmtTime(slot.time) + ' with ' + dentistShort(slot.dentistId) + ' (slot freed by a cancellation, held 24 h)' });
  audit('Offered slot from ' + slot.id + ' to ' + w.id); saveDB(); toast('Offer dispatched to ' + patientName(w.patientId) + ' by SMS · 24 h hold', 'ok'); render();
}

export function wlAccept(wid, byStaff) {
  const w = DB.waitlist.find((x) => x.id === wid); if (!w || w.status !== 'Offered') return;
  const o = w.offer; const s = svcById(w.serviceId);
  const av = dayAvailability(o.dentistId, o.date, 'staff', null, s ? s.duration : 30);
  if (!s || !(av.code === 'open' && av.slots.some((x) => x.time === o.time && x.state === 'free'))) {
    w.status = 'Waiting'; w.offer = null; w.log.push({ at: nowStamp(), text: 'Offered slot is no longer available; kept your place in line' });
    saveDB(); toast('Sorry, that slot is no longer available. Your waitlist place is kept.', 'err'); render(); return;
  }
  const a = createAppt({ patientId: w.patientId, dentistId: o.dentistId, date: o.date, time: o.time, services: [w.serviceId], dur: s.duration, notes: 'From waitlist ' + w.id + ' (freed by ' + o.fromApptId + '). Waiver to be signed at front desk.', source: 'Waitlist', status: 'Pending' });
  w.status = 'Booked'; w.offer = null; w.bookedAppt = a.id;
  w.log.push({ at: nowStamp(), text: (byStaff ? 'Accepted by phone (logged by ' + currentUser().name + ')' : 'You accepted the offer') + ' · booked ' + a.id + ' on ' + fmtDate(a.date) + ' ' + fmtTime(a.time) });
  saveDB(); toast('Booked ' + fmtDate(a.date) + ' at ' + fmtTime(a.time) + ' from the waitlist', 'ok'); render();
}

export function housekeeping() {
  let changed = false;
  DB.waitlist.forEach((w) => { if (w.status === 'Offered' && w.offer && w.offer.expires < Date.now()) { w.status = 'Waiting'; w.log.push({ at: nowStamp(), text: 'Offer for ' + fmtDate(w.offer.date) + ' ' + fmtTime(w.offer.time) + ' expired after 24 hours' }); w.offer = null; changed = true; } });
  if (changed) saveDB();
  return changed;
}

export function rqHandle(id, v) {
  const a = apptById(id); const p = patientById(a.patientId); const R = ui.rq; const dr = R.drafts[id] || {};
  const ch = v === 'called' ? 'Call' : (dr.channel || (p.smsConsent ? 'SMS' : 'Email'));
  if (ch === 'SMS' && !p.smsConsent) { toast('No SMS consent on file. Use email.', 'err'); return; }
  const label = { sent: ch + ' sent', called: 'Call logged', confirmed: 'Patient confirmed', skipped: 'Skipped' }[v];
  if (v === 'confirmed') a.status = 'Confirmed';
  a.reminder = { state: v === 'called' ? 'called' : v === 'skipped' ? 'skipped' : 'sent', channel: ch, at: nowStamp(), log: label + (v === 'sent' ? ' to ' + (ch === 'Email' ? p.email : p.phone) : ''), msg: dr.msg != null ? dr.msg : rqDraft(a, ch) };
  a.history.push({ at: nowStamp(), by: currentUser().name, text: 'Reminder: ' + label });
  R.handled[id] = label; audit('Reminder ' + label + ' · ' + a.id);
  saveDB(); toast(p.name + ': ' + label, v === 'skipped' ? '' : 'ok'); render();
  setTimeout(() => { if (parseRoute().page === 'reminders') rqMove(R.idx + 1); }, 650);
}

export function rqMove(i) {
  const list = rqList(); const n = clamp(i, 0, list.length);
  if (n === ui.rq.idx) return; ui.rq.animFrom = ui.rq.idx; ui.rq.idx = n; render();
}

export function anMove(i) {
  const n = clamp(i, 0, DECK.length - 1);
  if (n === ui.an.slide) return; ui.an.animFrom = ui.an.slide; ui.an.slide = n; render();
}

export function bkTouch(b) { // keep the draft consistent after the service mix changes
  const dur = svcTotals(b.services).dur;
  if (b.dentistId && svcList(b.services).some((s) => !dentistById(b.dentistId).cats.includes(s.category))) { b.dentistId = ''; b.date = ''; b.time = ''; }
  if (b.time && b.dentistId && b.date) { const av = dayAvailability(b.dentistId, b.date, b.mode, b.rescheduleId, dur); const s = av.slots.find((x) => x.time === b.time); if (!s || s.state !== 'free') b.time = ''; }
  if (!b.services.length) b.step = 1; else if (b.step >= 3 && !b.dentistId) b.step = 2;
}

export function svcUniqueName(base, skipId) { let n = base; let i = 2; while (DB.services.some((s) => s.id !== skipId && s.name.toLowerCase() === n.toLowerCase())) n = base + ' ' + (i++); return n; }

export function newPatientRecord(v, age) {
  const n = DB.patients.length + 1;
  return { id: 'p' + Date.now().toString(36), code: 'PT-' + String(100 + n * 11).padStart(5, '0'), name: v.name, first: v.name.split(' ')[0], age: age, dob: v.dob, sex: 'F', phone: fmtMobile(v.mobile.replace(/[\s-]/g, '')), email: v.email.toLowerCase(), area: v.area, dist: 5,
    smsConsent: v.sms, dpaConsent: true, dpaDate: todayISO(), prefChannel: v.sms ? 'SMS' : 'Email', since: todayISO(), prop: 0.15, medical: { conditions: [], updated: '' }, guardian: null };
}
