/**
 * Waitlist matching: freed slots, compatibility scoring and queue position.
 */
import { addDays, clamp, dateTime, daysBetween, dow, toMin, todayISO } from '../core/utils.js';
import { activeFutureFor, dentistById, svcById } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { dayAvailability } from './scheduling.js';

export const wlSvcName = (w) => { const s = svcById(w.serviceId); return s ? s.name : 'Service removed'; };

export function wlPosition(e) {
  const q = DB.waitlist.filter((w) => (w.status === 'Waiting' || w.status === 'Offered') && (w.dentistId === e.dentistId || w.dentistId === 'any' || e.dentistId === 'any')).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  return { pos: q.findIndex((w) => w.id === e.id) + 1, of: q.length };
}

/** Open slots created by cancellations in the next 14 days that are still free and not on offer. */
export function freedSlots() {
  const t = todayISO(); const end = addDays(t, 14); const seen = {};
  return DB.appts.filter((a) => a.status === 'Cancelled' && a.date >= t && a.date <= end && dateTime(a.date, a.time).getTime() > Date.now() + 3 * 3600e3)
    .filter((a) => { const av = dayAvailability(a.dentistId, a.date, 'staff', null, 30); return av.code === 'open' && av.slots.some((s) => s.time === a.time && s.state === 'free'); })
    .filter((a) => !DB.waitlist.some((w) => w.status === 'Offered' && w.offer && w.offer.dentistId === a.dentistId && w.offer.date === a.date && w.offer.time === a.time))
    .filter((a) => { const k = a.dentistId + a.date + a.time; if (seen[k]) return false; seen[k] = 1; return true; })
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** Slot compatibility score 0–100 for a waitlist entry against a freed slot (null = cannot be offered). */
export function compat(w, slot) {
  const d = dentistById(slot.dentistId); const s = svcById(w.serviceId);
  if (!s || !s.active || !d.cats.includes(s.category)) return null;
  if (w.dentistId !== 'any' && w.dentistId !== slot.dentistId) return null;
  const av = dayAvailability(slot.dentistId, slot.date, 'staff', null, s.duration);
  if (!av.slots.some((x) => x.time === slot.time && x.state === 'free')) return null;
  if (activeFutureFor(w.patientId).some((a) => a.date === slot.date && a.time === slot.time)) return null;
  let score = 40; const why = ['Service fits ' + s.duration + 'm'];
  if (w.dentistId === slot.dentistId) { score += 15; why.push('Preferred dentist'); } else { score += 10; why.push('Any dentist'); }
  if (w.days.includes(dow(slot.date))) { score += 25; why.push('Preferred day'); }
  const am = toMin(slot.time) < 720; if (w.tod === 'Any' || (w.tod === 'AM') === am) { score += 15; why.push('Preferred time'); }
  const lead = daysBetween(todayISO(), slot.date); score += lead <= 3 ? 5 : lead <= 7 ? 3 : 1;
  return { score: clamp(score, 0, 100), why: why };
}

export function wlMatches(slot) { return DB.waitlist.filter((w) => w.status === 'Waiting').map((w) => { const c = compat(w, slot); return c ? { w: w, score: c.score, why: c.why } : null; }).filter(Boolean).sort((a, b) => b.score - a.score || a.w.addedAt.localeCompare(b.w.addedAt)); }

export function bestSlotFor(w, slots) { return (slots || freedSlots()).map((s) => ({ s: s, c: compat(w, s) })).filter((x) => x.c).sort((a, b) => b.c.score - a.c.score || (a.s.date + a.s.time).localeCompare(b.s.date + b.s.time))[0] || null; }
