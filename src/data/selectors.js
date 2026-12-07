/**
 * Read-only lookups and derived values over the store (patients, dentists, services, appointments).
 */
import { CONSENTS } from '../config/constants.js';
import { ageFromDob, dateTime, sum, todayISO } from '../core/utils.js';
import { DB } from './store.js';

export const patientById = (id) => DB.patients.find((p) => p.id === id);

export const dentistById = (id) => DB.dentists.find((d) => d.id === id);

export const apptById = (id) => DB.appts.find((a) => a.id === id);

export const patientAge = (p) => p.dob ? ageFromDob(p.dob) : p.age;

export const isMinor = (p) => !!p && patientAge(p) < 18;

/* Services catalogue helpers */
export const svcById = (id) => DB.services.find((s) => s.id === id);

export const svcList = (ids) => (ids || []).map(svcById).filter(Boolean);

export const svcNames = (ids) => svcList(ids).map((s) => s.name).join(' + ') || '—';

export const svcTotals = (ids) => { const L = svcList(ids); return { fee: sum(L.map((s) => +s.fee || 0)), dur: sum(L.map((s) => +s.duration || 0)), rw: +sum(L.map((s) => +s.rw || 0)).toFixed(2), n: L.length }; };

export const apptLabel = (a) => svcNames(a.services);

export const apptShort = (a) => { const L = svcList(a.services); if (!L.length) return '—'; return L[0].name + (L.length > 1 ? ' +' + (L.length - 1) : ''); };

export const apptFee = (a) => svcTotals(a.services).fee;

export const slotsNeeded = (dur) => Math.max(1, Math.ceil((dur || 30) / 30));

export const chairMins = (dur) => slotsNeeded(dur) * 30;

export const dentistOffers = (d, srvId) => { const s = svcById(srvId); return !!s && d.cats.includes(s.category); };

export const consentTypes = (ids) => Array.from(new Set(svcList(ids).map((s) => s.consent).filter((c) => c && CONSENTS[c])));

export const rwLevel = (rw) => rw >= 0.35 ? 'High' : rw >= 0.15 ? 'Medium' : 'Low';

export const holidayOn = (iso) => DB.holidays.find((h) => h.date === iso);

export const leaveOn = (d, iso) => d.leave.find((l) => l.date === iso);

export const activeOn = (dId, iso, ignoreId) => DB.appts.filter((a) => a.dentistId === dId && a.date === iso && a.status !== 'Cancelled' && a.id !== ignoreId);

export function activeFutureFor(pid) { const t = todayISO(); return DB.appts.filter((a) => a.patientId === pid && a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed')); }

export const canComplete = (a) => dateTime(a.date, a.time).getTime() <= Date.now();

export const patientName = (id) => { const p = patientById(id); return p ? p.name : 'Unknown'; };

export const dentistShort = (id) => { const d = dentistById(id); return d ? d.short : '—'; };
