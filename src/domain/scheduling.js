/**
 * Scheduling rules: clinic hours, chair availability, booking and waiver validation.
 */
import { CONSENTS } from '../config/constants.js';
import { DOW_LONG, MOBILE_RE, addDays, dateTime, daysBetween, dow, fmtDate, fromMin, parseISO, toMin, todayISO } from '../core/utils.js';
import { activeFutureFor, activeOn, chairMins, consentTypes, dentistById, holidayOn, isMinor, leaveOn, patientById, slotsNeeded, svcList, svcTotals } from '../data/selectors.js';
import { DB } from '../data/store.js';

export function slotTimesFor(d, iso) {
  const w = dow(iso);
  if (!d.days.includes(w)) return [];
  const end = w === 6 ? d.satEnd : d.end;
  const out = [];
  for (let m = toMin(d.start); m + 30 <= toMin(end); m += 30) { if (m >= 720 && m < 780) continue; out.push(fromMin(m)); }
  return out;
}

/** Consecutive 30-minute slots an appointment occupies (multi-procedure visits block several). */
export function coveredTimes(a) { const out = []; const n = slotsNeeded(a.dur); for (let i = 0; i < n; i++) out.push(fromMin(toMin(a.time) + i * 30)); return out; }

/**
 * Availability of one dentist on one date, applying every booking rule:
 * past dates, booking horizon, holidays, working days, leave, daily cap,
 * taken slots, the chair time the visit needs (dur) and the lead-time cut-off.
 */
export function dayAvailability(dId, iso, mode, ignoreId, dur) {
  const d = dentistById(dId); const today = todayISO(); const R = DB.rules;
  const res = { code: 'open', label: '', slots: [], free: [] };
  if (iso < today) return Object.assign(res, { code: 'past', label: 'Past date' });
  if (daysBetween(today, iso) > R.maxAdvanceDays) return Object.assign(res, { code: 'beyond', label: 'Beyond ' + R.maxAdvanceDays + '-day booking window' });
  const h = holidayOn(iso); if (h) return Object.assign(res, { code: 'holiday', label: 'Clinic closed · ' + h.name });
  if (dow(iso) === 0) return Object.assign(res, { code: 'closed', label: 'Clinic closed on Sundays' });
  if (!d.days.includes(dow(iso))) return Object.assign(res, { code: 'closed', label: d.short + ' is not in clinic on ' + DOW_LONG[dow(iso)] + 's' });
  const lv = leaveOn(d, iso); if (lv) return Object.assign(res, { code: 'leave', label: d.short + ' on leave · ' + lv.reason });
  const booked = activeOn(dId, iso, ignoreId);
  const taken = new Set(); booked.forEach((a) => coveredTimes(a).forEach((t) => taken.add(t)));
  const all = slotTimesFor(d, iso); const inDay = new Set(all);
  const need = slotsNeeded(dur);
  const lead = mode === 'patient' ? R.patientLeadHours : R.staffLeadHours;
  const minTs = Date.now() + lead * 3600e3;
  const capReached = booked.length >= d.cap;
  const fits = (t) => { for (let i = 0; i < need; i++) { const tt = fromMin(toMin(t) + i * 30); if (!inDay.has(tt)) return 'short'; if (taken.has(tt)) return 'overlap'; } return 'free'; };
  res.slots = all.map((t) => ({ time: t, state: taken.has(t) ? 'taken' : (dateTime(iso, t).getTime() < minTs ? 'cutoff' : (capReached ? 'cap' : fits(t))) }));
  res.free = res.slots.filter((s) => s.state === 'free').map((s) => s.time);
  res.booked = booked.length; res.need = need;
  if (capReached) return Object.assign(res, { code: 'full', label: 'Daily limit reached (' + d.cap + ' patients)' });
  if (!res.free.length) {
    if (res.slots.some((s) => s.state === 'cutoff') && !res.slots.some((s) => s.state === 'overlap' || s.state === 'short')) return Object.assign(res, { code: 'cutoff', label: 'Booking cut-off passed (' + lead + ' h notice required)' });
    return Object.assign(res, { code: 'full', label: need > 1 ? 'No ' + chairMins(dur) + '-minute block free' : 'Fully booked' });
  }
  res.label = res.free.length + ' open start time' + (res.free.length > 1 ? 's' : '');
  return res;
}

/** Full validation of a booking draft (schedule + services). Returns {} when valid, otherwise field → message. */
export function validateBooking(b) {
  const e = {};
  if (b.mode === 'staff' && !b.patientId) e.patientId = 'Select the patient for this appointment.';
  const L = svcList(b.services);
  if (!L.length) e.services = 'Select at least one service for this visit.';
  else if (L.some((s) => !s.active)) e.services = 'One of the selected services is no longer offered. Remove it to continue.';
  if (!b.dentistId) e.dentistId = 'Choose a dentist.';
  if (!b.date) e.date = 'Date is required. Pick an available day on the calendar.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date) || isNaN(parseISO(b.date))) e.date = 'Enter a valid date.';
  if (!b.time) e.time = 'Time is required. Pick one of the open start times.';
  if (e.dentistId || e.date) return e;
  const d = dentistById(b.dentistId);
  const notOffered = L.filter((s) => !d.cats.includes(s.category));
  if (notOffered.length) e.services = d.short + ' does not offer ' + notOffered.map((s) => s.name).join(', ') + '. Choose another dentist or remove the service.';
  const dur = svcTotals(b.services).dur;
  const av = dayAvailability(b.dentistId, b.date, b.mode, b.rescheduleId, dur);
  if (av.code !== 'open') e.date = av.label + '. Choose another date.';
  else if (b.time) {
    const s = av.slots.find((x) => x.time === b.time);
    if (!s) e.time = 'That time is outside ' + d.short + '\'s clinic hours.';
    else if (s.state === 'taken' || s.state === 'overlap') e.time = 'That time no longer has ' + chairMins(dur) + ' free minutes. Pick another start time.';
    else if (s.state === 'short') e.time = 'A ' + chairMins(dur) + '-minute visit starting then would run past lunch or closing.';
    else if (s.state === 'cutoff') e.time = 'Booking cut-off: appointments need at least ' + (b.mode === 'patient' ? DB.rules.patientLeadHours : DB.rules.staffLeadHours) + ' hours notice.';
  }
  const pid = b.patientId;
  if (pid) {
    const act = activeFutureFor(pid).filter((a) => a.id !== b.rescheduleId);
    if (act.length >= DB.rules.maxActivePerPatient) e.form = 'Limit reached: a patient can hold at most ' + DB.rules.maxActivePerPatient + ' upcoming appointments. ' + (b.mode === 'patient' ? 'Cancel one or call the clinic.' : 'Complete or cancel an existing booking first.');
    if (b.date && b.time && act.some((a) => a.date === b.date && a.time === b.time)) e.time = 'This patient already has an appointment at that time.';
    if (b.date && act.some((a) => a.date === b.date && a.dentistId === b.dentistId)) e.form = (e.form ? e.form + ' ' : '') + 'This patient is already booked with ' + d.short + ' on ' + fmtDate(b.date) + '.';
  }
  return e;
}

/** Waiver & disclosure step validation (medical declaration, procedure consents, guardian, signature). */
export function validateWaiver(b) {
  const e = {}; const W = b.waiver; const p = patientById(b.patientId);
  if (!W.conditions.length && !W.none) e.conditions = 'Declare any conditions below, or tick “None of these apply”.';
  consentTypes(b.services).forEach((c) => { if (!W.ack[c]) e['ack_' + c] = 'You must accept the ' + CONSENTS[c].title + ' to continue.'; });
  if (p && isMinor(p)) {
    const G = W.guardian;
    if (!G.name || G.name.trim().split(/\s+/).length < 2) e.gName = 'Enter the parent or legal guardian’s full name.';
    if (!MOBILE_RE.test(String(G.phone || '').replace(/[\s-]/g, ''))) e.gPhone = 'Enter a valid PH mobile number, e.g. 0917 123 4567.';
    if (!G.relation) e.gRelation = 'Select the relationship to the patient.';
    if (!G.consent) e.gConsent = 'Guardian consent acknowledgement is required for patients under 18.';
  }
  if (!W.signName || W.signName.trim().length < 3) e.signName = 'Type the full name of the person signing.';
  if (!W.sign) e.sign = 'Tick the digital signature acknowledgement to accept the booking.';
  return e;
}

export function firstOpenDay(dId, mode, dur) { for (let k = 0; k <= DB.rules.maxAdvanceDays; k++) { const d = addDays(todayISO(), k); if (dayAvailability(dId, d, mode, null, dur).code === 'open') return d; } return null; }
