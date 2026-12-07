/**
 * Public views: sign-in and patient self-registration.
 *
 * Security notes: there is no role selector (the account decides the role), the password field is
 * never pre-filled or echoed back into the DOM, and demo cards fill the email only.
 */
import { modelCurves, riskOf } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { CLINIC } from '../config/constants.js';
import { esc, todayISO } from '../core/utils.js';
import { DB } from '../data/store.js';
import { alertBox, errMsg } from '../ui/components.js';
import { icon } from '../ui/icons.js';

/** Demo identities for evaluators. Passwords live in README.md only. */
export const DEMO = [
  { email: 'admin@ngiti.ph', name: 'Carmela Reyes', label: 'Admin' },
  { email: 'frontdesk@ngiti.ph', name: 'Ana Cruz', label: 'Receptionist' },
  { email: 'jose.ramirez@email.com', name: 'Jose Ramirez', label: 'Patient · adult' },
  { email: 'trisha.javier@email.com', name: 'Trisha Javier', label: 'Patient · minor (15)' }
];

export function viewLogin() {
  const L = ui.login;
  const locked = L.lockUntil && Date.now() < L.lockUntil;
  let form;
  if (L.reset) {
    form = '<div class="col gap-16"><div><span class="eyebrow">Account recovery</span><h1 class="mt-4">Reset password</h1><p class="muted mt-4">We will email a secure link to set a new password.</p></div>' +
      (L.resetSent ? alertBox('ok', 'If an account exists for <b>' + esc(L.resetEmail) + '</b>, a reset link has been sent. It expires in 30 minutes.') :
        '<form data-form="reset" class="col gap-16" novalidate><div class="field"><label for="rs-email">Email <span class="req">*</span></label><input class="input' + (L.err ? ' invalid' : '') + '" id="rs-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" value="' + esc(L.email) + '">' + errMsg(L.err) + '</div><button class="btn primary block" type="submit">Send reset link</button></form>') +
      '<button class="link-btn" data-a="loginView" data-v="signin">Back to sign in</button></div>';
  } else {
    form = '<form data-form="login" class="col gap-16" novalidate>' +
      '<div><span class="eyebrow">Secure access</span><h1 class="mt-4">Sign in to DentAttain</h1><p class="muted mt-4">One login for clinic staff and patients. Your access is set by your account.</p></div>' +
      (L.err ? alertBox('error', esc(L.err)) : '') +
      '<div class="field"><label for="li-email">Email <span class="req">*</span></label><input class="input" id="li-email" name="email" type="email" autocomplete="username" placeholder="name@example.com" value="' + esc(L.email) + '" data-in="loginEmail" required></div>' +
      '<div class="field"><label for="li-pw">Password <span class="req">*</span></label><input class="input" id="li-pw" name="pw" type="password" autocomplete="current-password" placeholder="Password" required></div>' +
      '<div class="row wrap" style="justify-content:space-between"><label class="check"><input type="checkbox" name="keep"> Keep me signed in on this device (7 days)</label><button type="button" class="link-btn small" data-a="loginView" data-v="reset">Forgot password?</button></div>' +
      '<button class="btn primary block" type="submit"' + (locked || L.busy ? ' disabled' : '') + (L.busy ? ' aria-busy="true"' : '') + '>' + (locked ? 'Sign-in paused, try again shortly' : L.busy ? 'Verifying…' : 'Sign in') + '</button>' +
      '<p class="small muted">New patient? <a href="#/register">Create a patient account</a> to book online, join the waitlist and send feedback. Staff accounts are issued by the clinic administrator.</p>' +
      '</form>' +
      '<div class="well col gap-6 mt-8"><span class="eyebrow">Demo accounts · click to fill email</span><div class="demo-accts">' +
      DEMO.map((d, i) => '<button type="button" data-a="demoFill" data-i="' + i + '"><b>' + esc(d.label) + '</b>' + esc(d.name) + '</button>').join('') + '</div>' +
      '<span class="xs muted">Demo passwords are listed in the project README.</span></div>';
  }
  const up = DB.appts.filter((a) => a.date >= todayISO() && (a.status === 'Pending' || a.status === 'Confirmed'));
  const curves = modelCurves();
  return '<main class="auth" id="main" data-key="login"><section class="card auth-card" aria-label="Sign in">' + form + '</section>' +
    '<section class="auth-hero"><span class="pill champagne" style="align-self:flex-start">' + icon('activity', 13) + ' ' + esc(CLINIC.name) + ' · Molino, Cavite</span>' +
    '<h2>Fewer empty chairs.<br><em>More smiles seen on time.</em></h2><p class="muted">DentAttain scores every booking for no-show risk, explains why, and turns it into the right reminder, call or waitlist offer.</p>' +
    '<div class="tele-strip"><div><b>' + up.length + '</b><span>Upcoming bookings</span></div><div><b style="color:var(--hi)">' + up.filter((a) => riskOf(a).level === 'High').length + '</b><span>High-risk flagged</span></div><div><b style="color:var(--accent-primary)">' + (curves ? curves.auc.toFixed(2) : '—') + '</b><span>Model AUC</span></div></div>' +
    [['cal', 'Multi-service booking', 'Pick a consultation, cleaning and filling in one visit with live fee and chair-time totals.', 'var(--chart-blue)'],
     ['msg', 'Risk-based reminders', 'High-risk visits get extra SMS and a call; low-risk get a friendly email.', 'var(--chart-amber)'],
     ['queue', 'Instant waitlist offers', 'Freed chairs are matched to waiting patients and offered with a 24-hour hold.', 'var(--chart-green)'],
     ['shield', 'Smart waivers & privacy', 'Medical declarations, procedure consents, guardian verification and RA 10173 safeguards.', 'var(--chart-champagne)']]
      .map((f) => '<div class="feat"><span class="ic" style="color:' + f[3] + ';border-color:color-mix(in srgb,' + f[3] + ' 25%,transparent);background:color-mix(in srgb,' + f[3] + ' 7%,transparent)">' + icon(f[0], 19) + '</span><div><b>' + f[1] + '</b><p class="small muted">' + f[2] + '</p></div></div>').join('') +
    '</section></main>';
}

export function viewRegister() {
  const e = ui.reg.errors; const v = ui.reg.values || {};
  const f = (name, label, type, ph, extra, keepValue) => '<div class="field"><label for="rg-' + name + '">' + label + ' <span class="req">*</span></label><input class="input' + (e[name] ? ' invalid' : '') + '" id="rg-' + name + '" name="' + name + '" type="' + type + '" placeholder="' + ph + '"' + (keepValue === false ? '' : ' value="' + esc(v[name] || '') + '"') + (extra || '') + '>' + errMsg(e[name]) + '</div>';
  return '<main class="auth" id="main" data-key="register"><section class="card auth-card" style="max-width:560px"><form data-form="register" class="col gap-16" novalidate>' +
    '<div><span class="eyebrow">New patient</span><h1 class="mt-4">Create your patient account</h1><p class="muted mt-4">Book appointments, manage your waitlist requests and tell us how we did.</p></div>' +
    (e.form ? alertBox('error', esc(e.form)) : '') +
    '<div class="grid g-2" style="gap:14px">' + f('name', 'Full name', 'text', 'Juan Dela Cruz', ' autocomplete="name"') + f('dob', 'Date of birth', 'date', '', ' max="' + todayISO() + '"') + '</div>' +
    '<div class="grid g-2" style="gap:14px">' + f('mobile', 'Mobile number', 'tel', '0917 123 4567', ' autocomplete="tel"') + f('email', 'Email', 'email', 'you@email.com', ' autocomplete="email"') + '</div>' +
    f('area', 'Barangay / City', 'text', 'Molino III, Bacoor') +
    '<div class="grid g-2" style="gap:14px">' + f('pw', 'Password', 'password', 'At least 10 characters', ' autocomplete="new-password"', false) + f('pw2', 'Confirm password', 'password', 'Repeat password', ' autocomplete="new-password"', false) + '</div>' +
    '<p class="xs muted">Use 10+ characters with letters and numbers. Patients under 18 can register; a parent or legal guardian must co-sign every booking and manage reminder settings.</p>' +
    '<div class="well col gap-6"><label class="check"><input type="checkbox" name="dpa"' + (v.dpa ? ' checked' : '') + '><span><b>I consent</b> to Ngiti Dental Clinic collecting and processing my personal and health information for scheduling, treatment, reminders and attendance analytics, as described in the <button type="button" class="link-btn" data-a="modal" data-m="privacy">Privacy notice</button> (RA 10173). <span class="req">*</span></span></label>' + errMsg(e.dpa) +
    '<label class="check"><input type="checkbox" name="sms"' + (v.sms !== false ? ' checked' : '') + '><span>Send me appointment reminders by SMS (optional; otherwise by email).</span></label></div>' +
    '<button class="btn primary block" type="submit"' + (ui.reg.busy ? ' disabled aria-busy="true"' : '') + '>' + (ui.reg.busy ? 'Securing your account…' : 'Create account') + '</button><p class="small muted">Already registered? <a href="#/login">Sign in</a></p></form></section>' +
    '<section class="auth-hero"><h2>Your data,<br><em>handled with care.</em></h2><p class="muted">We only ask for what we need to schedule and remind you. You can view, correct or request deletion of your data at any time from <b>Feedback &amp; Profile</b>.</p>' +
    '<div class="card col gap-6"><span class="eyebrow">Clinic hours</span>' + CLINIC.hours.map((h) => '<div class="row small"><span class="grow muted">' + h[0] + '</span><b class="mono">' + h[1] + '</b></div>').join('') + '</div></section></main>';
}
