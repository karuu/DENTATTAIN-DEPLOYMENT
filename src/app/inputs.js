/**
 * Input (keystroke) and change handlers. Authorized by app/policy.js before they run.
 */
import { render } from './render.js';
import { ui } from './state.js';
import { CONSENTS, SERVICE_CATS } from '../config/constants.js';
import { peso, toMin } from '../core/utils.js';
import { canComplete, dentistById, patientById, svcById, svcTotals } from '../data/selectors.js';
import { DB, audit, saveDB } from '../data/store.js';
import { dayAvailability } from '../domain/scheduling.js';
import { currentUser } from '../security/auth.js';
import { toast } from '../ui/toast.js';
import { blankWaiver } from '../views/booking.js';

export const IN = {
  loginEmail(v) { ui.login.email = v; },
  apptQ(v) { ui.appt.q = v; ui.appt.page = 0; render(); },
  patQ(v) { ui.pat.q = v; render(); },
  bkNotes(v) { ui.booking.notes = v; },
  wjNote(v) { ui.wlJoin.note = v; },
  cancelNote(v) { ui.modal.note = v; },
  wvG(v, el) { ui.booking.waiver.guardian[el.dataset.f] = v; },
  wvSignName(v) { ui.booking.waiver.signName = v; const s = document.getElementById('wv-sig-preview'); if (s) s.textContent = v || '—'; },
  fbComment(v) { ui.fb.draft.comment = v; const c = document.getElementById('fb-cnt'); if (c) c.textContent = v.length + '/500'; },
  rqMsg(v, el) {
    const id = el.dataset.id; const dr = ui.rq.drafts[id] || (ui.rq.drafts[id] = {}); dr.msg = v;
    const pv = document.getElementById('rq-prev-' + id); if (pv) pv.textContent = v;
    const c = document.getElementById('rq-cnt-' + id); if (c) { const sms = (dr.channel || 'SMS') === 'SMS'; c.textContent = v.length + ' chars' + (sms ? ' · ' + Math.ceil(Math.max(1, v.length) / 160) + ' SMS segment' + (v.length > 160 ? 's' : '') : ''); }
  },
  thHigh(v) { const l = document.getElementById('th-hi-v'); if (l) l.textContent = v + '%'; },
  thMed(v) { const l = document.getElementById('th-md-v'); if (l) l.textContent = v + '%'; }
};

export const CH = {
  bkPatient(v) { const b = ui.booking; b.patientId = v; b.waiver = blankWaiver(v ? patientById(v) : null); delete b.errors.patientId; render(); },
  bkDateInput(v) {
    const b = ui.booking; b.time = '';
    if (!v) { b.date = ''; b.errors.date = 'Date is required.'; render(); return; }
    const av = dayAvailability(b.dentistId, v, b.mode, b.rescheduleId, svcTotals(b.services).dur);
    b.date = v; b.month = v.slice(0, 7);
    if (av.code !== 'open') b.errors.date = av.label + '. Choose another date.'; else delete b.errors.date;
    render();
  },
  bkConfirmed(v) { ui.booking.confirmed = v; },
  wvCond(v, el) { const W = ui.booking.waiver; const k = el.dataset.k; W.conditions = v ? W.conditions.concat([k]) : W.conditions.filter((x) => x !== k); if (W.conditions.length) W.none = false; delete ui.booking.errors.conditions; render(); },
  wvNone(v) { ui.booking.waiver.none = v; delete ui.booking.errors.conditions; render(); },
  wvAck(v, el) { ui.booking.waiver.ack[el.dataset.k] = v; delete ui.booking.errors['ack_' + el.dataset.k]; render(); },
  wvGRel(v) { ui.booking.waiver.guardian.relation = v; delete ui.booking.errors.gRelation; render(); },
  wvGConsent(v) { ui.booking.waiver.guardian.consent = v; delete ui.booking.errors.gConsent; render(); },
  wvSign(v) { ui.booking.waiver.sign = v; delete ui.booking.errors.sign; render(); },
  revAll(v) { const t = DB.appts.filter((a) => a.status === 'Pending' && canComplete(a)); ui.review.sel = {}; if (v) t.forEach((a) => { ui.review.sel[a.id] = true; }); render(); },
  revSel(v, el) { ui.review.sel[el.dataset.id] = v; render(); },
  revAllUp(v) { const up = DB.appts.filter((a) => a.status === 'Pending' && !canComplete(a)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); const shown = ui.review.showAllUp ? up : up.slice(0, 24); ui.review.selUp = {}; if (v) shown.forEach((a) => { ui.review.selUp[a.id] = true; }); render(); },
  revSelUp(v, el) { ui.review.selUp[el.dataset.id] = v; render(); },
  thHigh(v) { const n = +v; DB.rules.highT = Math.max(n, DB.rules.medT + 5); audit('High-risk threshold set to ' + DB.rules.highT + '%'); saveDB(); render(); },
  thMed(v) { const n = +v; DB.rules.medT = Math.min(n, DB.rules.highT - 5); audit('Medium-risk threshold set to ' + DB.rules.medT + '%'); saveDB(); render(); },
  dentField(v, el) {
    const dn = dentistById(el.dataset.id); const f = el.dataset.f;
    if (f === 'cap') { const n = parseInt(v, 10); if (!(n >= 1 && n <= 20)) { toast('Daily limit must be between 1 and 20.', 'err'); render(); return; } dn.cap = n; }
    else {
      if (!/^\d{2}:\d{2}$/.test(v) || toMin(v) % 30) { toast('Use times on the hour or half hour.', 'err'); render(); return; }
      const nx = Object.assign({}, dn); nx[f] = v;
      if (toMin(nx.start) >= toMin(nx.end) || toMin(nx.start) >= toMin(nx.satEnd)) { toast('Start time must be before end time.', 'err'); render(); return; }
      dn[f] = v;
    }
    audit(dn.short + ' ' + f + ' set to ' + (f === 'cap' ? dn.cap : v)); saveDB(); toast('Availability saved', 'ok'); render();
  },
  ruleField(v, el) {
    const f = el.dataset.f; const n = parseInt(v, 10); const lim = { patientLeadHours: [0, 168], staffLeadHours: [0, 48], maxAdvanceDays: [7, 180], maxActivePerPatient: [1, 5], patientCancelHours: [0, 72] }[f];
    if (isNaN(n) || n < lim[0] || n > lim[1]) { toast('Enter a value between ' + lim[0] + ' and ' + lim[1] + '.', 'err'); render(); return; }
    DB.rules[f] = n; audit('Rule ' + f + ' = ' + n); saveDB(); toast('Booking rule saved', 'ok'); render();
  },
  svcField(v, el) {
    const s = svcById(el.dataset.id); const f = el.dataset.f; if (!s) return;
    const bad = (m) => { toast(m, 'err'); render(); };
    let val = v;
    if (f === 'name') { val = String(v).trim().replace(/\s+/g, ' '); if (val.length < 3) return bad('Service name needs at least 3 characters.'); if (DB.services.some((x) => x.id !== s.id && x.name.toLowerCase() === val.toLowerCase())) return bad('Another service already uses that name.'); }
    else if (f === 'category') { if (!SERVICE_CATS.includes(val)) return bad('Unknown category.'); }
    else if (f === 'fee') { val = Math.round(+v); if (!(val >= 0 && val <= 500000) || v === '') return bad('Price must be between ₱0 and ₱500,000.'); }
    else if (f === 'duration') { val = parseInt(v, 10); if (!(val >= 5 && val <= 240)) return bad('Duration must be 5–240 minutes.'); }
    else if (f === 'rw') { val = Math.round(parseFloat(v) * 100) / 100; if (isNaN(val) || val < -1 || val > 1) return bad('Risk weight must be between −1.00 and +1.00.'); }
    else if (f === 'consent') { if (val && !CONSENTS[val]) return bad('Unknown waiver type.'); }
    else if (f === 'description') { val = String(v).trim().slice(0, 90); }
    const prev = s[f]; if (String(prev) === String(val)) return;
    s[f] = val; audit('Service ' + s.id + ' ' + f + ': ' + prev + ' → ' + val); saveDB();
    toast(f === 'fee' ? s.name + ' now ' + peso(val) + ' for all new bookings' : 'Saved ' + f + ' for ' + s.name, 'ok'); render();
  },
  svcActive(v, el) { const s = svcById(el.dataset.id); if (!s) return; s.active = v; audit('Service ' + (v ? 'restored' : 'archived') + ': ' + s.name); saveDB(); toast(s.name + (v ? ' is active' : ' archived'), 'ok'); render(); },
  svcShowArchived(v) { ui.svc.showArchived = v; render(); },
  resetKeep(v) { ui.resetKeepServices = v; },
  wjSvc(v) { ui.wlJoin.serviceId = v; delete ui.wlJoin.errors.serviceId; },
  fbAppt(v) { ui.fb.draft.apptId = v; delete ui.fb.errors.apptId; },
  ptSms(v) { const p = patientById(currentUser().patientId); p.smsConsent = v; p.prefChannel = v ? 'SMS' : 'Email'; audit('SMS consent ' + (v ? 'given' : 'withdrawn') + ' by ' + p.name); saveDB(); toast(v ? 'SMS reminders turned on' : 'SMS reminders turned off. We’ll use email.', 'ok'); render(); }
};
