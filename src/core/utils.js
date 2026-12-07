/**
 * Pure utilities: escaping, date/time math, formatting and numeric helpers.
 * No DOM or state access, so this module is safe to import from the analytics worker.
 */
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pad = (n) => String(n).padStart(2, '0');

export const toISO = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

export const parseISO = (s) => { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };

export const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); };

export const todayISO = () => toISO(new Date());

export const dow = (iso) => parseISO(iso).getDay();

export const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const fmtDate = (iso) => { const d = parseISO(iso); return DOW[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate(); };

export const fmtDateY = (iso) => { const d = parseISO(iso); return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); };

export const fmtDateLong = (iso) => { const d = parseISO(iso); return DOW_LONG[d.getDay()] + ', ' + MON_LONG[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); };

export const toMin = (t) => { const p = t.split(':').map(Number); return p[0] * 60 + p[1]; };

export const fromMin = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);

export const fmtTime = (t) => { let h = Math.floor(toMin(t) / 60); const m = toMin(t) % 60; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad(m) + ' ' + ap; };

export const dateTime = (iso, t) => { const d = parseISO(iso); d.setHours(Math.floor(toMin(t) / 60), toMin(t) % 60, 0, 0); return d; };

export const weekStart = (iso) => addDays(iso, -((dow(iso) + 6) % 7)); // Monday

export const peso = (n) => '₱' + Math.round(n).toLocaleString('en-PH');

export const initials = (name) => name.replace(/^(Dr|Dra)\.\s*/, '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const nowStamp = () => { const d = new Date(); return toISO(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };

export const stampToMs = (s) => { const p = s.split(' '); return dateTime(p[0], p[1] || '00:00').getTime(); };

export const fmtStamp = (s) => { if (!s) return ''; const parts = s.split(' '); return fmtDateY(parts[0]) + (parts[1] ? ', ' + fmtTime(parts[1]) : ''); };

export const sum = (arr) => arr.reduce((a, b) => a + b, 0);

export const fmtMins = (m) => m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm';

export const fmtSpan = (ms) => { const h = Math.max(0, Math.floor(ms / 3600e3)); const d = Math.floor(h / 24); return d ? d + 'd ' + (h % 24) + 'h' : h + 'h ' + Math.max(0, Math.floor(ms / 60e3) % 60) + 'm'; };

export const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };

export const ageFromDob = (dob) => { if (!dob) return null; const b = parseISO(dob); const t = new Date(); let a = t.getFullYear() - b.getFullYear(); if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--; return a; };

export function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Standard normal CDF / PDF (Abramowitz–Stegun erf) for the synthetic model-evaluation curves
export function erf(x) { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return s * y; }

export const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));

export const phi = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const MOBILE_RE = /^(09|\+639)\d{9}$/;

export const fmtMobile = (mob) => mob.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3');
