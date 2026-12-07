/**
 * Shared multi-service booking wizard (patient portal and front desk).
 */
import { riskOf } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { CONDITIONS, CONSENTS, RISK_PLAN, SERVICE_CATS, condLabel } from '../config/constants.js';
import { DOW, MON_LONG, addDays, clamp, esc, fmtDate, fmtDateLong, fmtDateY, fmtMins, fmtTime, fromMin, pad, peso, toMin, todayISO } from '../core/utils.js';
import { activeFutureFor, apptById, apptLabel, chairMins, consentTypes, dentistById, isMinor, patientAge, patientById, rwLevel, slotsNeeded, svcList, svcTotals } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { coveredTimes, dayAvailability, firstOpenDay } from '../domain/scheduling.js';
import { currentUser } from '../security/auth.js';
import { ring } from '../ui/charts.js';
import { alertBox, dAvatar, errMsg, levelColor, statusTag } from '../ui/components.js';
import { icon } from '../ui/icons.js';

export const BK_STEPS = ['Services', 'Dentist', 'Date & time', 'Waivers', 'Review'];

export function blankWaiver(p) { return { conditions: p && p.medical ? p.medical.conditions.slice() : [], none: false, ack: {}, guardian: Object.assign({ name: '', phone: '', relation: '', consent: false }, p && p.guardian ? p.guardian : {}, { consent: false }), signName: '', sign: false }; }

export function startBooking(mode, opts) {
  const u = currentUser();
  const pid = mode === 'patient' ? u.patientId : '';
  ui.booking = Object.assign({ mode: mode, step: 1, patientId: pid, services: [], cat: 'All', dentistId: '', date: '', time: '', notes: '', confirmed: false, errors: {}, month: todayISO().slice(0, 7), rescheduleId: null, waiver: blankWaiver(pid ? patientById(pid) : null) }, opts || {});
}

export function bookingHud(b) {
  const T = svcTotals(b.services); const L = svcList(b.services); const d = b.dentistId ? dentistById(b.dentistId) : null;
  const lv = rwLevel(T.rw);
  return '<aside class="bk-hud" aria-label="Booking summary"><section class="card col gap-16"><div class="row"><span class="eyebrow grow">Visit telemetry</span><span class="pill ' + (L.length ? 'cyan' : 'gray') + '">' + L.length + ' selected</span></div>' +
    (L.length ? '<div class="ntags">' + L.map((s) => '<span class="ntag" title="' + esc(s.name) + '"><span>' + esc(s.name) + '</span><button type="button" data-a="bkSvc" data-id="' + s.id + '" aria-label="Remove ' + esc(s.name) + '">' + icon('x', 12) + '</button></span>').join('') + '</div>' : '<p class="small muted">No services yet. Select one or more on the left.</p>') +
    '<div class="readout"><div><span>Est. fee</span><b style="color:var(--cyan)">' + peso(T.fee) + '</b></div><div><span>Chair time</span><b>' + fmtMins(T.dur) + '</b></div><div><span>Agg. RW</span><b style="color:' + levelColor(lv) + '">' + (T.rw >= 0 ? '+' : '') + T.rw.toFixed(2) + '</b></div></div>' +
    '<div class="col gap-4"><div class="row xs muted"><span class="grow">Chair blocks reserved</span><span class="mono">' + (L.length ? slotsNeeded(T.dur) + ' × 30 min' : '—') + '</span></div><div class="meter"><i style="width:' + clamp(T.dur / 180 * 100, 0, 100) + '%;background:linear-gradient(90deg,var(--primary-dk),var(--accent-primary))"></i></div>' +
    '<div class="row xs muted mt-4"><span class="grow">Procedure risk weight</span><span class="pill ' + lv + '">' + lv.toUpperCase() + '</span></div><div class="meter"><i style="width:' + clamp((T.rw + 0.4) / 1.4 * 100, 0, 100) + '%;background:' + levelColor(lv) + '"></i></div></div>' +
    (d || b.date ? '<dl class="sum-list" style="font-size:12.5px">' + (d ? '<dt>Dentist</dt><dd>' + esc(d.short) + '</dd>' : '') + (b.date ? '<dt>Date</dt><dd>' + fmtDate(b.date) + '</dd>' : '') + (b.time ? '<dt>Time</dt><dd class="mono">' + fmtTime(b.time) + ' – ' + fmtTime(fromMin(toMin(b.time) + chairMins(T.dur))) + '</dd>' : '') + '</dl>' : '') +
    (consentTypes(b.services).length ? '<div class="xs muted row gap-6">' + icon('pen', 13) + 'Requires: ' + consentTypes(b.services).map((c) => CONSENTS[c].title).join(', ') + '</div>' : '') +
    '<p class="xs faint">Fees are estimates; the final amount is confirmed after examination.</p></section></aside>';
}

export function viewBooking() {
  const b = ui.booking; const e = b.errors || {};
  if (b.step >= 2 && !b.services.length) b.step = 1; else if (b.step >= 3 && !b.dentistId) b.step = 2;
  let html = '<ol class="steps" aria-label="Booking progress">' + BK_STEPS.map((s, i) => '<li class="' + (b.step === i + 1 ? 'on' : (b.step > i + 1 ? 'done' : '')) + '"' + (b.step === i + 1 ? ' aria-current="step"' : '') + '><span class="n">' + (b.step > i + 1 ? '✓' : pad(i + 1)) + '</span>' + s + '</li>').join('') + '</ol>';
  if (b.rescheduleId) { const o = apptById(b.rescheduleId); if (o) html += alertBox('info', 'Rescheduling <b>' + esc(apptLabel(o)) + '</b> currently on ' + fmtDate(o.date) + ' at ' + fmtTime(o.time) + '. Your current slot is kept until you confirm the new one.'); }
  if (e.form) html += alertBox('error', esc(e.form));
  else if (b.patientId && !b.rescheduleId && activeFutureFor(b.patientId).length >= DB.rules.maxActivePerPatient) html += alertBox('warn', (b.mode === 'patient' ? 'You already have' : 'This patient already has') + ' ' + DB.rules.maxActivePerPatient + ' upcoming appointments, the maximum allowed. ' + (b.mode === 'patient' ? 'Reschedule or cancel one first, or join the waitlist.' : 'Complete or cancel one first.'));
  const d = b.dentistId ? dentistById(b.dentistId) : null; const T = svcTotals(b.services);
  const nav = (back, next, nextLabel) => '<div class="row">' + (back ? '<button class="btn" data-a="bkBack">' + icon('chevL', 16) + ' Back</button>' : '') + '<span class="spacer"></span>' + (next ? '<button class="btn primary" data-a="' + next + '">' + nextLabel + '</button>' : '') + '</div>';

  if (b.step === 1) {
    if (b.mode === 'staff') {
      html += '<div class="field" style="max-width:460px"><label for="bk-pat">Patient <span class="req">*</span></label><select id="bk-pat" class="select' + (e.patientId ? ' invalid' : '') + '" data-ch="bkPatient"><option value="">Select a patient…</option>' +
        DB.patients.slice().sort((x, y) => x.name.localeCompare(y.name)).map((p) => '<option value="' + p.id + '"' + (p.id === b.patientId ? ' selected' : '') + '>' + esc(p.name) + ' · ' + p.code + (isMinor(p) ? ' · minor' : '') + '</option>').join('') + '</select>' + errMsg(e.patientId) + '</div>';
    }
    const cats = ['All'].concat(SERVICE_CATS);
    const active = DB.services.filter((s) => s.active && (b.cat === 'All' || s.category === b.cat));
    html += '<div class="col"><div class="row wrap"><div class="grow"><h2>Select services for this visit</h2><p class="muted small">Combine as many as you need, e.g. consultation + cleaning + filling. Totals update live.</p></div></div>' +
      '<div class="row wrap" role="group" aria-label="Category filter">' + cats.map((c) => '<button type="button" class="chip" data-a="bkCat" data-v="' + esc(c) + '" aria-pressed="' + (b.cat === c) + '">' + (c === 'All' ? 'All services' : esc(c)) + '</button>').join('') + '</div>' + errMsg(e.services) +
      SERVICE_CATS.filter((c) => b.cat === 'All' || c === b.cat).map((c) => { const list = active.filter((s) => s.category === c); if (!list.length) return ''; return '<div class="cat-h">' + esc(c) + '</div><div class="svc-cards">' + list.map((s) => '<button type="button" class="svc-card" data-a="bkSvc" data-id="' + s.id + '" aria-pressed="' + b.services.includes(s.id) + '"><b>' + esc(s.name) + '</b><span class="xs muted">' + esc(s.description) + '</span><span class="meta"><span class="fee">' + peso(s.fee) + '</span><span>' + s.duration + ' min</span>' + (s.consent ? '<span style="color:' + (s.consent === 'surgical' ? 'var(--hi)' : 'var(--md)') + '">' + icon('pen', 11) + ' consent</span>' : '') + '</span></button>').join('') + '</div>'; }).join('') + '</div>';
    html += nav(false, 'bkNext', 'Choose dentist ' + icon('chevR', 16));
  }

  if (b.step === 2) {
    html += '<div class="col"><h2>Choose your dentist</h2><p class="muted small">Only dentists who perform every selected service can be booked. Each has their own clinic days.</p>' + errMsg(e.dentistId) + '<div class="doc-cards">' +
      DB.dentists.map((x) => {
        const missing = svcList(b.services).filter((s) => !x.cats.includes(s.category));
        const nx = missing.length ? null : firstOpenDay(x.id, b.mode, T.dur);
        return '<button type="button" class="doc-card" data-a="bkDentist" data-id="' + x.id + '" aria-pressed="' + (b.dentistId === x.id) + '"' + (missing.length ? ' disabled' : '') + '><div class="row">' + dAvatar(x, 'lg') + '<div><b>' + esc(x.name) + '</b><div class="small muted">' + esc(x.title) + '</div></div></div>' +
          '<div class="days">' + [1, 2, 3, 4, 5, 6].map((w) => '<span class="' + (x.days.includes(w) ? 'on' : '') + '">' + DOW[w] + '</span>').join('') + '</div>' +
          '<div class="small muted mono">' + fmtTime(x.start) + ' – ' + fmtTime(x.end) + (x.days.includes(6) ? ' · Sat → ' + fmtTime(x.satEnd) : '') + '</div>' +
          (missing.length ? '<div class="small" style="color:var(--hi)">Does not offer: ' + esc(missing.map((s) => s.name).join(', ')) + '</div>' :
            '<div class="small">' + (nx ? 'Next ' + fmtMins(chairMins(T.dur)) + ' opening: <b>' + fmtDate(nx) + '</b>' : '<b style="color:var(--hi)">No openings in the booking window</b>') + '</div>') +
          (x.leave.length ? '<div class="xs muted">On leave: ' + x.leave.map((l) => fmtDate(l.date)).join(', ') + '</div>' : '') + '</button>';
      }).join('') + '</div></div>';
    html += nav(true, 'bkNext', 'Continue to date &amp; time ' + icon('chevR', 16));
  }

  if (b.step === 3 && d) {
    const today = todayISO(); const maxD = addDays(today, DB.rules.maxAdvanceDays);
    const [yy, mm] = b.month.split('-').map(Number); const first = new Date(yy, mm - 1, 1); const daysIn = new Date(yy, mm, 0).getDate();
    let cal = DOW.map((x) => '<span class="dh">' + x.toUpperCase() + '</span>').join('');
    for (let i = 0; i < first.getDay(); i++) cal += '<span class="blank"></span>';
    for (let day = 1; day <= daysIn; day++) {
      const iso = yy + '-' + pad(mm) + '-' + pad(day); const av = dayAvailability(d.id, iso, b.mode, b.rescheduleId, T.dur);
      const tag = { open: av.free.length <= 3 ? av.free.length + ' left' : av.free.length + ' open', full: 'Full', leave: 'Leave', holiday: 'Holiday', closed: '', past: '', beyond: '', cutoff: 'Cut-off' }[av.code];
      cal += '<button type="button" data-a="bkDate" data-d="' + iso + '" class="' + (av.code === 'open' ? 'open' + (av.free.length <= 3 ? ' few' : '') : av.code) + (iso === today ? ' today' : '') + '" aria-pressed="' + (b.date === iso) + '"' + (av.code !== 'open' ? ' disabled' : '') + ' title="' + esc(fmtDate(iso) + ': ' + (av.label || 'Not available')) + '" aria-label="' + esc(fmtDateLong(iso) + ', ' + (av.label || 'not available')) + '">' + day + '<small>' + tag + '</small></button>';
    }
    const prevOk = b.month > today.slice(0, 7); const nextOk = b.month < maxD.slice(0, 7);
    let slotsHtml = '<div class="empty">' + icon('cal', 22) + '<br>Pick an available date to see ' + esc(d.short) + '’s open start times.</div>';
    if (b.date) {
      const av = dayAvailability(d.id, b.date, b.mode, b.rescheduleId, T.dur);
      if (av.code !== 'open') slotsHtml = alertBox('warn', esc(av.label));
      else {
        const cover = b.time ? new Set(coveredTimes({ time: b.time, dur: T.dur })) : new Set();
        const why = { taken: 'Already booked', cutoff: 'Past the booking cut-off', cap: 'Daily limit reached', overlap: 'Not enough free chair time after this start', short: 'Would run past lunch or closing' };
        const grp = (name, f) => { const s = av.slots.filter(f); return s.length ? '<div class="slot-group">' + name + '</div><div class="slots" role="radiogroup" aria-label="' + name + ' times">' + s.map((x) => '<button type="button" role="radio" data-a="bkTime" data-t="' + x.time + '" aria-checked="' + (b.time === x.time) + '" aria-pressed="' + (b.time === x.time) + '"' + (cover.has(x.time) && b.time !== x.time ? ' class="cover"' : '') + (x.state !== 'free' ? ' disabled title="' + why[x.state] + '"' : '') + '>' + fmtTime(x.time) + '</button>').join('') + '</div>' : ''; };
        slotsHtml = '<div class="small muted">' + fmtDateLong(b.date) + ' · ' + av.free.length + ' start times fit a ' + fmtMins(chairMins(T.dur)) + ' visit · lunch 12:00–1:00 PM</div>' + grp('Morning', (x) => toMin(x.time) < 720) + grp('Afternoon', (x) => toMin(x.time) >= 720);
      }
    }
    html += '<div class="grid g-2"><div class="col"><div class="row"><h2 class="grow">' + MON_LONG[mm - 1] + ' ' + yy + '</h2><button class="icon-btn" data-a="bkMonth" data-n="-1" aria-label="Previous month"' + (prevOk ? '' : ' disabled') + '>' + icon('chevL') + '</button><button class="icon-btn" data-a="bkMonth" data-n="1" aria-label="Next month"' + (nextOk ? '' : ' disabled') + '>' + icon('chevR') + '</button></div>' +
      '<div class="cal' + (e.date ? ' invalid-box' : '') + '" style="border:1px solid transparent;border-radius:12px;padding:4px">' + cal + '</div>' +
      '<div class="field" style="max-width:260px"><label for="bk-date">Appointment date <span class="req">*</span></label><input id="bk-date" type="date" class="input' + (e.date ? ' invalid' : '') + '" min="' + today + '" max="' + maxD + '" value="' + b.date + '" data-ch="bkDateInput" required>' + errMsg(e.date) + '</div></div>' +
      '<div class="col"><h2>Start times · ' + esc(d.short) + '</h2>' + slotsHtml + errMsg(e.time) +
      '<div class="well small col gap-4"><span class="eyebrow">Booking rules</span><span>• This visit needs <b>' + slotsNeeded(T.dur) + '</b> consecutive 30-min block' + (slotsNeeded(T.dur) > 1 ? 's' : '') + ' (' + T.dur + ' min of services)</span><span>• At least <b>' + (b.mode === 'patient' ? DB.rules.patientLeadHours : DB.rules.staffLeadHours) + ' hours</b> notice · up to <b>' + DB.rules.maxAdvanceDays + ' days</b> ahead</span><span>• Max <b>' + DB.rules.maxActivePerPatient + '</b> upcoming appointments per patient · ' + esc(d.short) + ' sees up to <b>' + d.cap + '</b> patients a day</span></div>' +
      (b.mode === 'patient' ? '<p class="small muted">Can’t find a time that works? <a href="#/portal/waitlist" data-a="wlJoinFrom" data-d="' + d.id + '">Join the waitlist</a> and we’ll offer you the next freed slot.</p>' : '') + '</div></div>';
    html += nav(true, 'bkNext', 'Continue to waivers ' + icon('chevR', 16));
  }

  if (b.step === 4) html += waiverStep(b) + nav(true, 'bkNext', 'Review booking ' + icon('chevR', 16));

  if (b.step === 5 && d) {
    const p = patientById(b.patientId); const W = b.waiver; const L = svcList(b.services);
    const est = (b.mode === 'staff' && p && b.date && b.time) ? riskOf({ id: '__est' + Date.now(), patientId: p.id, dentistId: d.id, date: b.date, time: b.time, dur: T.dur, services: b.services, bookedOn: todayISO(), status: b.confirmed ? 'Confirmed' : 'Pending', reminder: { state: 'pending' } }) : null;
    html += '<div class="grid g-2"><div class="col gap-16"><h2>Review &amp; confirm</h2><dl class="sum-list">' +
      (b.mode === 'staff' ? '<dt>Patient</dt><dd>' + esc(p ? p.name + ' · ' + p.code : '—') + '</dd>' : '') +
      '<dt>Dentist</dt><dd>' + esc(d.name) + '</dd><dt>Date</dt><dd>' + (b.date ? fmtDateLong(b.date) : '<span style="color:var(--hi)">Missing</span>') + '</dd><dt>Time</dt><dd class="mono">' + (b.time ? fmtTime(b.time) + ' – ' + fmtTime(fromMin(toMin(b.time) + chairMins(T.dur))) : '<span style="color:var(--hi)">Missing</span>') + '</dd>' +
      '<dt>Status</dt><dd>' + statusTag(b.mode === 'staff' && b.confirmed ? 'Confirmed' : 'Pending') + '</dd></dl>' +
      '<div class="well receipt">' + L.map((s) => '<div class="ln"><span>' + esc(s.name) + ' <span class="faint">· ' + s.duration + 'm</span></span><span>' + peso(s.fee) + '</span></div>').join('') + '<div class="ln tot"><span>Estimated total · ' + fmtMins(T.dur) + '</span><span style="color:var(--cyan)">' + peso(T.fee) + '</span></div></div>' +
      '<div class="col gap-4 small"><span class="eyebrow">Declarations on file</span><span>' + (W.conditions.length ? icon('warn', 13) + ' ' + esc(W.conditions.map(condLabel).join(', ')) : 'No systemic conditions declared') + '</span>' + consentTypes(b.services).map((c) => '<span>' + icon('check', 13) + ' ' + esc(CONSENTS[c].title) + ' accepted</span>').join('') + (p && isMinor(p) ? '<span>' + icon('baby', 13) + ' Guardian: ' + esc(W.guardian.name) + ' (' + esc(W.guardian.relation) + ')</span>' : '') + '<span>' + icon('pen', 13) + ' Signed by <span class="sig" style="font-size:17px">' + esc(W.signName) + '</span></span></div>' +
      '<div class="field"><label for="bk-notes">Notes for the clinic</label><textarea id="bk-notes" class="textarea" maxlength="300" placeholder="Optional: symptoms, concerns, HMO details" data-in="bkNotes">' + esc(b.notes) + '</textarea><span class="hint">' + (b.notes || '').length + '/300</span></div>' +
      (b.mode === 'staff' ? '<label class="check"><input type="checkbox" id="bk-conf" data-ch="bkConfirmed"' + (b.confirmed ? ' checked' : '') + '> Patient confirmed attendance on the phone (books as Confirmed; otherwise Pending)</label>' : '') +
      (b.mode === 'patient' ? alertBox('info', 'Your request is saved as <b>Pending</b> until the front desk confirms it (usually within 1 business day). Free cancellation up to ' + DB.rules.patientCancelHours + ' hours before your visit.') : '') + '</div>' +
      (est ? '<div class="card col"><span class="eyebrow">Predicted attendance</span><h2>Estimated no-show risk</h2><div class="row">' + ring(est.pct, levelColor(est.level), 92, est.pct + '%', 'RISK') + '<div class="col gap-6"><span class="pill ' + est.level + '">' + est.level.toUpperCase() + '</span><span class="small muted">Reminder plan: ' + RISK_PLAN[est.level].join(' · ') + '</span></div></div>' +
        est.factors.slice(0, 4).map((f) => '<div class="row small"><span class="grow">' + esc(f.label) + '</span><span class="mono" style="color:' + (f.w >= 0 ? 'var(--hi)' : 'var(--lo)') + '">' + (f.w >= 0 ? '+' : '−') + Math.abs(f.w).toFixed(2) + '</span></div>').join('') +
        (est.level === 'High' ? alertBox('warn', 'High risk. Consider a morning slot, a shorter lead time, or asking the patient to confirm now.') : '') + '</div>' :
        '<div class="card col"><span class="eyebrow">What happens next</span><ul class="timeline mt-8"><li>Front desk reviews your request</li><li>You get a confirmation by ' + (p && p.smsConsent ? 'SMS' : 'email') + '</li><li>Reminder before your visit</li><li class="muted">After your visit, tell us how we did</li></ul></div>') + '</div>';
    html += '<div class="row"><button class="btn" data-a="bkBack">' + icon('chevL', 16) + ' Back</button><span class="spacer"></span><button class="btn primary" data-a="bkSubmit">' + icon('check', 16) + (b.rescheduleId ? 'Confirm new schedule' : 'Confirm booking') + '</button></div>';
  }
  return '<div class="bk-layout"><section class="card col gap-20">' + html + '</section>' + bookingHud(b) + '</div>';
}

/** Step 4: dynamic medical declaration, procedure consents, guardian verification and digital signature. */
export function waiverStep(b) {
  const W = b.waiver; const e = b.errors || {}; const p = patientById(b.patientId); const minor = isMinor(p); const staff = b.mode === 'staff';
  const cts = consentTypes(b.services);
  let h = '<div class="col gap-16"><div><span class="eyebrow">Smart waiver &amp; disclosure</span><h2 class="mt-4">Medical declarations &amp; informed consent</h2><p class="small muted">' + (staff ? 'Read these to the patient and record their answers.' : 'Required before we can accept your booking. Answers are kept in your confidential dental record.') + '</p></div>';
  h += '<section class="waiver ' + (W.conditions.length ? 'md' : '') + '"><div class="row"><b class="grow">1 · Medical declaration</b>' + (W.conditions.length ? '<span class="pill Medium">' + W.conditions.length + ' declared</span>' : '') + '</div><span class="small muted">' + (staff ? 'Does the patient have' : 'Do you have') + ' any of these conditions?</span>' +
    '<div class="cond-grid">' + CONDITIONS.map((c) => '<label class="cond' + (W.conditions.includes(c.k) ? ' on' : '') + '"><input type="checkbox" id="wv-' + c.k + '" data-ch="wvCond" data-k="' + c.k + '"' + (W.conditions.includes(c.k) ? ' checked' : '') + '>' + esc(c.label) + '</label>').join('') + '</div>' +
    '<label class="check"><input type="checkbox" id="wv-none" data-ch="wvNone"' + (W.none ? ' checked' : '') + (W.conditions.length ? ' disabled' : '') + '><span>None of these apply ' + (staff ? 'to the patient' : 'to me') + '</span></label>' + errMsg(e.conditions) +
    (W.conditions.length ? alertBox('warn', '<b>Special clinical precautions and possible physician clearance will be required.</b> Declared: ' + esc(W.conditions.map(condLabel).join(', ')) + '. ' + (W.conditions.includes('bleed') ? 'Bring your latest INR / medication list. ' : '') + (W.conditions.includes('preg') ? 'Elective X-rays and some anesthetics will be deferred or modified. ' : '') + (W.conditions.some((k) => /^al/.test(k)) ? 'Allergy will be flagged on your chart; alternative materials will be prepared. ' : '')) : '') + '</section>';
  h += '<section class="col gap-10"><b>2 · Procedure-specific informed consent</b>' + (cts.length ? cts.map((c) => { const C = CONSENTS[c]; const trig = svcList(b.services).filter((s) => s.consent === c).map((s) => s.name); return '<div class="waiver ' + C.tone + '"><div class="row"><b class="grow">' + esc(C.title) + '</b><span class="pill ' + (C.tone === 'hi' ? 'High' : 'Medium') + '">REQUIRED</span></div><span class="xs muted">Triggered by: ' + esc(trig.join(', ')) + '</span><div class="legal" tabindex="0">' + esc(C.body) + '</div><label class="check"><input type="checkbox" id="wv-ack-' + c + '" data-ch="wvAck" data-k="' + c + '"' + (W.ack[c] ? ' checked' : '') + '><span>' + (staff ? 'Patient has read and accepts' : 'I have read, understood and accept') + ' this disclosure.</span></label>' + errMsg(e['ack_' + c]) + '</div>'; }).join('') : '<p class="small muted">No additional procedure waivers are required for the selected services.</p>') + '</section>';
  if (minor) {
    const G = W.guardian;
    h += '<section class="waiver hi"><div class="row"><b class="grow">3 · Parent / legal guardian verification</b><span class="pill High">' + icon('baby', 12) + ' AGE ' + patientAge(p) + '</span></div><span class="small muted">' + esc(p.name) + ' is under 18 (born ' + fmtDateY(p.dob) + '). A parent or legal guardian must consent to treatment.</span>' +
      '<div class="grid g-3" style="gap:12px"><div class="field"><label for="wg-name">Guardian full name <span class="req">*</span></label><input id="wg-name" class="input' + (e.gName ? ' invalid' : '') + '" value="' + esc(G.name) + '" data-in="wvG" data-f="name" autocomplete="off">' + errMsg(e.gName) + '</div>' +
      '<div class="field"><label for="wg-phone">Contact number <span class="req">*</span></label><input id="wg-phone" class="input' + (e.gPhone ? ' invalid' : '') + '" type="tel" placeholder="0917 123 4567" value="' + esc(G.phone) + '" data-in="wvG" data-f="phone">' + errMsg(e.gPhone) + '</div>' +
      '<div class="field"><label for="wg-rel">Relationship <span class="req">*</span></label><select id="wg-rel" class="select' + (e.gRelation ? ' invalid' : '') + '" data-ch="wvGRel"><option value="">Select…</option>' + ['Mother', 'Father', 'Legal guardian', 'Grandparent', 'Other relative'].map((r) => '<option' + (G.relation === r ? ' selected' : '') + '>' + r + '</option>').join('') + '</select>' + errMsg(e.gRelation) + '</div></div>' +
      '<label class="check"><input type="checkbox" id="wg-consent" data-ch="wvGConsent"' + (G.consent ? ' checked' : '') + '><span>As parent / legal guardian, I consent to the examination and treatment described above and accept financial responsibility.</span></label>' + errMsg(e.gConsent) + '</section>';
  }
  h += '<section class="waiver lo"><b>' + (minor ? '4' : '3') + ' · Digital signature</b><div class="grid g-2" style="gap:12px;align-items:end"><div class="field"><label for="wv-sign-name">Full name of signatory <span class="req">*</span></label><input id="wv-sign-name" class="input' + (e.signName ? ' invalid' : '') + '" placeholder="' + esc(minor ? 'Guardian’s full name' : (p ? p.name : 'Full name')) + '" value="' + esc(W.signName) + '" data-in="wvSignName" autocomplete="off">' + errMsg(e.signName) + '</div>' +
    '<div class="well" style="min-height:58px;display:flex;align-items:center"><span class="sig" id="wv-sig-preview">' + esc(W.signName || '—') + '</span><span class="spacer"></span><span class="xs muted mono">' + fmtDate(todayISO()) + '</span></div></div>' +
    '<label class="check"><input type="checkbox" id="wv-sign" data-ch="wvSign"' + (W.sign ? ' checked' : '') + '><span><b>I certify that the information above is true</b> and that typing my name and ticking this box constitutes my electronic signature under the E-Commerce Act (RA 8792). <span class="req">*</span></span></label>' + errMsg(e.sign) + '</section></div>';
  return h;
}
