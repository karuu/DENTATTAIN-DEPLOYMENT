/**
 * Analytics engine: no-show risk scoring, demand aggregation, model-evaluation curves and the
 * analytics-deck aggregates.
 *
 * Pure functions over a plain-data snapshot of the store, with no DOM and no module state, so
 * the same code runs inside the analytics Web Worker and (as a fallback) in idle-time batches on the
 * main thread. Results are structured-clone friendly.
 *
 * Snapshot: { rev, today, now, appts, patients, services, rules, dentists, holidays }
 */
import { SERVICE_CATS } from '../config/constants.js';
import { DOW, DOW_LONG, MON, Phi, addDays, ageFromDob, clamp, daysBetween, dow, fmtTime, parseISO, phi, sum, toMin, weekStart } from '../core/utils.js';

export const EMPTY_STATS = Object.freeze({ visits: 0, attended: 0, noShows: 0, late: 0, dots: Object.freeze([]) });

export const levelFor = (pct, rules) => (pct >= rules.highT ? 'High' : pct >= rules.medT ? 'Medium' : 'Low');

export function buildIndex(snap) {
  return {
    patients: new Map(snap.patients.map((p) => [p.id, p])),
    services: new Map(snap.services.map((s) => [s.id, s])),
    rules: snap.rules
  };
}
const svcOf = (idx, a) => (a.services || []).map((id) => idx.services.get(id)).filter(Boolean);
export const feeOf = (idx, a) => sum(svcOf(idx, a).map((s) => +s.fee || 0));

/** Attendance history per patient (visits before today only). */
export function computeStats(snap) {
  const t = snap.today; const m = {};
  snap.patients.forEach((p) => { m[p.id] = { visits: 0, attended: 0, noShows: 0, late: 0, dots: [] }; });
  snap.appts.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).forEach((a) => {
    if (a.date >= t) return; const s = m[a.patientId]; if (!s) return;
    if (a.status === 'Completed') { s.visits++; s.attended++; s.dots.push('a'); }
    else if (a.status === 'No-show') { s.visits++; s.noShows++; s.dots.push('n'); }
    else if (a.status === 'Cancelled') { s.late++; s.dots.push('c'); }
  });
  return m;
}

/**
 * Simulated logistic score (ML.NET FastTree planned). Each factor carries a signed weight so the UI
 * can explain the prediction.
 */
export function scoreAppointment(a, idx, stats) {
  const p = idx.patients.get(a.patientId);
  if (!p) return { pct: 0, level: 'Low', factors: [] };
  const s = stats[a.patientId] || EMPTY_STATS;
  const f = [];
  const rate = (s.noShows + 0.3) / (s.visits + 1.5);
  f.push({ label: 'Previous no-shows', detail: s.noShows + ' of ' + s.visits + ' past visits', w: (rate - 0.16) * 4.2 });
  const lead = daysBetween(a.bookedOn, a.date);
  f.push({ label: 'Booking lead time', detail: lead + ' days ahead', w: lead >= 21 ? 0.55 : lead >= 10 ? 0.3 : lead <= 2 ? -0.35 : 0 });
  if (s.visits === 0) f.push({ label: 'First visit', detail: 'No visit history yet', w: 0.45 });
  f.push({ label: 'Distance from clinic', detail: p.dist + ' km · ' + p.area, w: p.dist > 12 ? 0.45 : p.dist > 6 ? 0.18 : -0.15 });
  const L = svcOf(idx, a);
  const rw = +sum(L.map((x) => +x.rw || 0)).toFixed(2);
  const short = L.length ? L[0].name + (L.length > 1 ? ' +' + (L.length - 1) : '') : '—';
  f.push({ label: 'Procedure risk', detail: short + ' · aggregate RW ' + (rw >= 0 ? '+' : '') + rw.toFixed(2), w: clamp(rw, -0.4, 0.8) });
  const age = p.dob ? ageFromDob(p.dob) : p.age;
  f.push({ label: 'Age', detail: age + ' years old', w: age < 25 ? 0.35 : age > 60 ? 0.15 : -0.05 });
  const m = toMin(a.time);
  f.push({ label: 'Time slot', detail: fmtTime(a.time), w: m >= 900 ? 0.3 : m < 600 ? -0.2 : 0.05 });
  const w = dow(a.date);
  f.push({ label: 'Day of week', detail: DOW_LONG[w], w: w === 1 ? 0.15 : w === 6 ? -0.1 : 0 });
  if (a.status === 'Confirmed') f.push({ label: 'Confirmed attendance', detail: 'Patient confirmed', w: -0.95 });
  if (!p.smsConsent) f.push({ label: 'No SMS consent', detail: 'Email reminders only', w: 0.2 });
  if (a.reminder && a.reminder.state === 'sent' && a.status !== 'Confirmed') f.push({ label: 'Reminder delivered', detail: 'Via ' + a.reminder.channel, w: -0.2 });
  if (a.reminder && a.reminder.state === 'called') f.push({ label: 'Front-desk call made', detail: 'Logged by staff', w: -0.45 });
  const z = -1.45 + sum(f.map((x) => x.w));
  const pct = clamp(Math.round(100 / (1 + Math.exp(-z))), 2, 97);
  return { pct: pct, level: levelFor(pct, idx.rules), factors: f.sort((x, y) => Math.abs(y.w) - Math.abs(x.w)) };
}

/** Scores every appointment in the snapshot. */
export function scoreAll(snap) {
  const idx = buildIndex(snap);
  const stats = computeStats(snap);
  const risks = {};
  for (const a of snap.appts) risks[a.id] = scoreAppointment(a, idx, stats);
  return { rev: snap.rev, stats: stats, risks: risks };
}

/* ---------- model-evaluation curves (validation set n = 962; binormal ROC, AUC ≈ 0.82, prevalence 21%) ---------- */
export function computeCurves() {
  const mu = 1.294, prev = 0.21; const pts = [{ t: 9, fpr: 0, tpr: 0, prec: 1, rec: 0, p: 1, f1: 0 }];
  for (let t = 3.5; t >= -3.5001; t -= 0.1) {
    const fpr = 1 - Phi(t), tpr = 1 - Phi(t - mu);
    const prec = tpr * prev / (tpr * prev + fpr * (1 - prev) || 1e-9);
    const p = prev * phi(t - mu) / (prev * phi(t - mu) + (1 - prev) * phi(t));
    pts.push({ t: t, fpr: fpr, tpr: tpr, prec: prec, rec: tpr, p: p, f1: prec + tpr ? 2 * prec * tpr / (prec + tpr) : 0 });
  }
  pts.push({ t: -9, fpr: 1, tpr: 1, prec: prev, rec: 1, p: 0, f1: 2 * prev / (1 + prev) });
  let auc = 0; for (let i = 1; i < pts.length; i++) auc += (pts[i].fpr - pts[i - 1].fpr) * (pts[i].tpr + pts[i - 1].tpr) / 2;
  const best = pts.reduce((a, b) => (b.f1 > a.f1 ? b : a));
  return { pts: pts, auc: auc, best: best, prev: prev };
}
/** Curve point whose decision threshold is closest to `prob` (0..1). */
export const operatingPoint = (M, prob) => M.pts.slice(1, -1).reduce((a, b) => (Math.abs(b.p - prob) < Math.abs(a.p - prob) ? b : a));

/* ---------- demand & attendance aggregates ---------- */
export function weekdayDemand(snap, weeks, dFilter) {
  const t = snap.today; const from = addDays(t, -7 * weeks);
  const days = [1, 2, 3, 4, 5, 6];
  const isHol = new Set(snap.holidays.map((h) => h.date));
  const pastAppts = snap.appts.filter((a) => a.date >= from && a.date < t && a.status !== 'Cancelled' && (dFilter === 'all' || a.dentistId === dFilter));
  const openDays = {};
  for (let k = 1; k <= weeks * 7; k++) { const d = addDays(t, -k); if (dow(d) !== 0 && !isHol.has(d)) openDays[dow(d)] = (openDays[dow(d)] || 0) + 1; }
  const per = (dId) => days.map((w) => { const n = pastAppts.filter((a) => dow(a.date) === w && a.dentistId === dId).length; return openDays[w] ? +(n / openDays[w]).toFixed(1) : 0; });
  const series = snap.dentists.filter((d) => dFilter === 'all' || d.id === dFilter).map((d) => ({ name: d.short, color: d.color, values: per(d.id) }));
  const noShow = days.map((w) => { const xs = pastAppts.filter((a) => dow(a.date) === w && (a.status === 'Completed' || a.status === 'No-show')); return xs.length ? Math.round(xs.filter((a) => a.status === 'No-show').length / xs.length * 100) : 0; });
  return { days: days, cats: days.map((w) => DOW[w]), series: series, noShow: noShow, total: pastAppts.length };
}

/** Reliability diagram bins: mean predicted risk vs observed no-show rate per decile. */
export function calibration(past, risks) {
  const B = Array.from({ length: 10 }, () => ({ n: 0, ns: 0, p: 0 }));
  let brier = 0;
  past.forEach((a) => {
    const r = risks[a.id] ? risks[a.id].pct : 0; const b = B[Math.min(9, Math.floor(r / 10))];
    b.n++; b.p += r / 100; if (a.status === 'No-show') b.ns++;
    brier += Math.pow(r / 100 - (a.status === 'No-show' ? 1 : 0), 2);
  });
  const n = sum(B.map((b) => b.n));
  return { points: B.map((b, i) => (b.n >= 3 ? { x: b.p / b.n, y: b.ns / b.n, n: b.n, i: i } : null)).filter(Boolean), brier: n ? brier / n : 0, n: n };
}

/** Histogram (10 bins) of predicted no-show probability. */
export function riskHistogram(list, risks) {
  const bins = new Array(10).fill(0);
  list.forEach((a) => { const r = risks[a.id]; if (r) bins[Math.min(9, Math.floor(r.pct / 10))]++; });
  return bins;
}

/** Everything the four analytics slides need, computed off the main thread. */
export function analyticsDeck(snap, risks, params) {
  const weeks = params.weeks === 4 ? 4 : 8;
  const dF = params.dentist || 'all';
  const t = snap.today;
  const idx = buildIndex(snap);
  const mine = (a) => dF === 'all' || a.dentistId === dF;
  const dm = weekdayDemand(snap, weeks, dF);
  const totals = dm.cats.map((_, i) => sum(dm.series.map((s) => s.values[i])));
  const peak = totals.indexOf(Math.max.apply(null, totals));
  const wk = []; for (let k = weeks; k >= 1; k--) wk.push(addDays(weekStart(t), -7 * k));
  const wkLbl = wk.map((s) => MON[parseISO(s).getMonth()] + ' ' + parseISO(s).getDate());
  const inWk = (s) => snap.appts.filter((a) => a.date >= s && a.date <= addDays(s, 6) && a.date < t && mine(a));
  const closed = (a) => a.status === 'Completed' || a.status === 'No-show';
  const vol = wk.map((s) => inWk(s).filter(closed).length);
  const nsr = wk.map((s) => { const xs = inWk(s).filter(closed); return xs.length ? Math.round(xs.filter((a) => a.status === 'No-show').length / xs.length * 100) : 0; });
  const past = snap.appts.filter((a) => a.date < t && a.date >= addDays(t, -7 * weeks) && closed(a) && mine(a));
  const bands = [['8–10 AM', 480, 600], ['10–12 NN', 600, 720], ['1–3 PM', 780, 900], ['3–5 PM', 900, 1020]];
  const byBand = bands.map((b) => { const xs = past.filter((a) => toMin(a.time) >= b[1] && toMin(a.time) < b[2]); return xs.length ? Math.round(xs.filter((a) => a.status === 'No-show').length / xs.length * 100) : 0; });
  const bySvc = snap.services.map((s) => { const xs = past.filter((a) => a.services.includes(s.id)); const ns = xs.filter((a) => a.status === 'No-show').length; return { name: s.name, n: xs.length, ns: ns, rate: xs.length ? Math.round(ns / xs.length * 100) : 0, lost: ns * s.fee }; })
    .filter((x) => x.n).sort((a, b) => b.rate - a.rate).slice(0, 10);
  const catMix = SERVICE_CATS.map((c) => past.filter((a) => svcOf(idx, a).some((s) => s.category === c)).length);
  const up = snap.appts.filter((a) => a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed') && mine(a));
  const fwk = wk.map((s) => { const xs = inWk(s); return { done: sum(xs.filter((a) => a.status === 'Completed').map((a) => feeOf(idx, a))), lost: sum(xs.filter((a) => a.status === 'No-show').map((a) => feeOf(idx, a))) }; });
  const catRev = SERVICE_CATS.map((c) => ({ c: c, v: sum(past.filter((a) => a.status === 'Completed').map((a) => sum(svcOf(idx, a).filter((s) => s.category === c).map((s) => s.fee)))) })).sort((a, b) => b.v - a.v);
  const pipe = up.filter((a) => a.date <= addDays(t, 14));
  return {
    weeks: weeks, dentist: dF, dm: dm, totals: totals, peak: peak, wk: wk, wkLbl: wkLbl, vol: vol, nsr: nsr,
    bands: bands.map((b) => b[0]), byBand: byBand, bySvc: bySvc, catMix: catMix,
    upCount: up.length, hist: riskHistogram(up, risks), calib: calibration(past, risks),
    fwk: fwk, realized: sum(fwk.map((x) => x.done)), lost: sum(fwk.map((x) => x.lost)), catRev: catRev,
    pipeN: pipe.length, pipeV: sum(pipe.map((a) => feeOf(idx, a))), pipeRisk: sum(pipe.map((a) => feeOf(idx, a) * (risks[a.id] ? risks[a.id].pct : 0) / 100))
  };
}
