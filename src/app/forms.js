/**
 * Form submission handlers.
 */
import { render } from './render.js';
import { go, homeFor, parseRoute } from './router.js';
import { ui } from './state.js';
import { newPatientRecord } from './workflows.js';
import { EMAIL_RE, MOBILE_RE, ageFromDob, nowStamp, todayISO } from '../core/utils.js';
import { activeOn, dentistById, dentistOffers, dentistShort, patientName } from '../data/selectors.js';
import { DB, audit, saveDB } from '../data/store.js';
import { currentUser, registerPatient, signIn } from '../security/auth.js';
import { toast } from '../ui/toast.js';

const COMMON_PASSWORDS = ['password', 'password1', 'password123', '12345678', '123456789', 'qwerty123', 'iloveyou1', 'admin123', 'patient123', 'ngiti123'];
/** Registration password policy. Returns an error message, or '' when acceptable. */
export function passwordProblem(pw, email, name) {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 128) return 'Use at most 128 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Include both letters and numbers.';
  const low = pw.toLowerCase();
  if (COMMON_PASSWORDS.includes(low)) return 'That password is too common. Choose another.';
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return 'Don’t include your email name in the password.';
  const first = String(name || '').split(/\s+/)[0].toLowerCase();
  if (first.length >= 4 && low.includes(first)) return 'Don’t include your name in the password.';
  return '';
}

export const FORM = {
  /**
   * Role is determined by the account itself; there is no client-side role selector to trust.
   * The password is read from the form once and never stored in UI state or re-rendered.
   */
  async login(fd, form) {
    const L = ui.login; const email = String(fd.get('email') || '').trim().toLowerCase(); const pw = String(fd.get('pw') || '');
    L.email = email;
    if (L.busy) return;
    if (!email || !pw) { L.err = 'Enter your email and password.'; render(); return; }
    if (!EMAIL_RE.test(email)) { L.err = 'Enter a valid email address.'; render(); return; }
    L.busy = true; L.err = null; render();
    let res;
    try { res = await signIn(email, pw, { remember: !!fd.get('keep') }); } finally { L.busy = false; }
    if (!res.ok) {
      if (res.code === 'locked') {
        L.lockUntil = res.lockedUntil;
        L.err = 'Too many failed attempts. Sign-in is paused for ' + Math.ceil((res.lockedUntil - Date.now()) / 1000) + ' seconds.';
        setTimeout(() => { L.lockUntil = 0; L.err = null; if (parseRoute().page === 'login') render(); }, Math.max(0, res.lockedUntil - Date.now()));
      } else L.err = 'Incorrect email or password. ' + res.remaining + ' attempt' + (res.remaining === 1 ? '' : 's') + ' left before a temporary lock.';
      render();
      const pwEl = form && form.querySelector ? document.getElementById('li-pw') : null; if (pwEl) pwEl.focus();
      return;
    }
    L.err = null; L.lockUntil = 0;
    toast('Welcome, ' + res.user.name + '!', 'ok'); go(homeFor(res.user));
  },
  reset(fd) { const L = ui.login; const em = String(fd.get('email') || '').trim(); L.email = em; if (!EMAIL_RE.test(em)) { L.err = 'Enter the email address on your account.'; render(); return; } L.err = null; L.resetSent = true; L.resetEmail = em; render(); },
  async register(fd) {
    if (ui.reg.busy) return;
    const v = {}; ['name', 'dob', 'mobile', 'email', 'area'].forEach((k) => { v[k] = String(fd.get(k) || '').trim(); }); v.dpa = !!fd.get('dpa'); v.sms = !!fd.get('sms');
    v.pw = String(fd.get('pw') || ''); v.pw2 = String(fd.get('pw2') || ''); // passwords are not trimmed
    const e = {}; const mob = v.mobile.replace(/[\s-]/g, '');
    if (v.name.split(/\s+/).length < 2) e.name = 'Enter your first and last name.';
    const age = v.dob ? ageFromDob(v.dob) : NaN;
    if (!v.dob || isNaN(age)) e.dob = 'Date of birth is required.'; else if (age < 1 || age > 110) e.dob = 'Enter a valid date of birth.';
    if (!MOBILE_RE.test(mob)) e.mobile = 'Use a PH mobile number like 0917 123 4567.';
    if (!EMAIL_RE.test(v.email)) e.email = 'Enter a valid email address.'; else if (DB.users.some((u) => u.email.toLowerCase() === v.email.toLowerCase())) e.email = 'An account with this email already exists. Sign in instead.';
    if (v.area.length < 3) e.area = 'Enter your barangay or city.';
    const pwErr = passwordProblem(v.pw, v.email, v.name);
    if (pwErr) e.pw = pwErr;
    if (v.pw2 !== v.pw) e.pw2 = 'Passwords do not match.';
    if (!v.dpa) e.dpa = 'Consent is required to create a patient record.';
    const values = Object.assign({}, v); delete values.pw; delete values.pw2;
    ui.reg = { errors: e, values: values };
    if (Object.keys(e).length) { render(); return; }
    const p = newPatientRecord(v, age);
    ui.reg.busy = true; render();
    let res;
    try { res = await registerPatient(p, v.email, v.pw); } finally { ui.reg.busy = false; }
    if (!res.ok) { ui.reg.errors = { email: 'An account with this email already exists. Sign in instead.' }; render(); return; }
    ui.reg = { errors: {} };
    toast('Account created. Welcome, ' + p.first + '!', 'ok'); go('#/portal/home');
  },
  fbReply(fd, f) { const r = String(fd.get('reply') || '').trim(); if (r.length < 3) { toast('Write a short reply first.', 'err'); return; } const x = DB.feedback.find((y) => y.id === f.dataset.id); x.reply = r; x.replyAt = nowStamp(); x.status = 'Reviewed'; ui.fb.replyFor = null; audit('Replied to ' + x.id); saveDB(); toast('Reply sent. The patient will see it in their portal.', 'ok'); render(); },
  addLeave(fd, f) {
    const dn = dentistById(f.dataset.id); const date = String(fd.get('date') || ''); const reason = String(fd.get('reason') || '').trim() || 'Unavailable';
    if (!date) { toast('Pick a leave date.', 'err'); return; }
    if (date < todayISO()) { toast('Leave date cannot be in the past.', 'err'); return; }
    if (dn.leave.some((l) => l.date === date)) { toast('Leave already set for that date.', 'err'); return; }
    dn.leave.push({ date: date, reason: reason }); dn.leave.sort((a, b) => a.date.localeCompare(b.date));
    const affected = activeOn(dn.id, date).length; audit(dn.short + ' leave added ' + date); saveDB();
    toast(affected ? 'Leave saved. ' + affected + ' booked patient(s) on that day need rescheduling.' : 'Leave saved', affected ? 'err' : 'ok'); render();
  },
  addPatient(fd) {
    const v = {}; ['name', 'dob', 'mobile', 'email', 'area'].forEach((k) => { v[k] = String(fd.get(k) || '').trim(); }); v.dpa = !!fd.get('dpa'); v.sms = !!fd.get('sms');
    const e = {}; const mob = v.mobile.replace(/[\s-]/g, ''); const age = v.dob ? ageFromDob(v.dob) : NaN;
    if (v.name.split(/\s+/).length < 2) e.name = 'Enter first and last name.';
    if (!v.dob || isNaN(age) || age < 0 || age > 110) e.dob = 'Enter a valid date of birth.';
    if (!MOBILE_RE.test(mob)) e.mobile = 'PH mobile, e.g. 0917 123 4567.';
    if (!EMAIL_RE.test(v.email)) e.email = 'Enter a valid email.';
    if (v.area.length < 3) e.area = 'Required.';
    if (!v.dpa) e.dpa = 'A signed consent form is required.';
    if (Object.keys(e).length) { ui.modal = { m: 'addPatient', errors: e, values: v }; render(); return; }
    const p = newPatientRecord(v, age);
    DB.patients.push(p); audit('Patient added: ' + p.name); saveDB(); ui.modal = null; toast(p.name + ' added' + (age < 18 ? ' (minor: guardian required at booking)' : ''), 'ok'); ui.drawer = { type: 'patient', id: p.id }; render();
  },
  addWaitlist(fd) {
    const u = currentUser(); const pid = String(fd.get('patientId') || ''); const sid = String(fd.get('serviceId') || ''); const days = fd.getAll('days').map(Number); const reason = String(fd.get('reason') || '').trim();
    const e = {}; if (!pid) e.patientId = 'Select a patient.'; if (!sid) e.serviceId = 'Select a service.'; if (!days.length) e.days = 'Pick at least one day.'; if (reason.length < 5) e.reason = 'Add a short origin note.';
    if (pid && sid && DB.waitlist.some((w) => w.patientId === pid && w.serviceId === sid && (w.status === 'Waiting' || w.status === 'Offered'))) e.patientId = 'Already on the waitlist for this service.';
    const dId = String(fd.get('dentistId')); if (sid && dId !== 'any' && !dentistOffers(dentistById(dId), sid)) e.serviceId = dentistShort(dId) + ' does not perform this service.';
    if (Object.keys(e).length) { ui.modal = { m: 'addWaitlist', errors: e }; render(); return; }
    const ch = String(fd.get('origin') || 'Front desk');
    DB.waitlist.push({ id: 'WL-' + (300 + DB.waitlist.length), patientId: pid, serviceId: sid, dentistId: dId, days: days, tod: String(fd.get('tod')), addedAt: nowStamp(), status: 'Waiting', offer: null,
      origin: { channel: ch, by: ch === 'Front desk' ? u.name : 'DentAttain (logged by ' + u.name + ')', reason: reason }, log: [{ at: nowStamp(), text: (ch === 'Front desk' ? 'Added by front desk (' : 'Auto-recovery entry logged by (') + u.name + ')' }] });
    audit('Waitlist entry added for ' + patientName(pid)); saveDB(); ui.modal = null; toast('Added to waitlist', 'ok'); render();
  }
};
