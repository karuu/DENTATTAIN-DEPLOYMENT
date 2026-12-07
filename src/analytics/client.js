/**
 * Main-thread analytics client.
 *
 * Owns the analytics Web Worker and exposes synchronous, render-friendly accessors:
 *   riskOf(appt), stats(), modelCurves(), deckData(params)
 * They read cached results (stale-while-revalidate). Each store change sends one snapshot to the
 * worker; when fresh results arrive the UI is re-rendered. Work stays on the main thread only
 * for single new records (a just-created booking, a booking-wizard estimate), which is O(1).
 *
 * If module workers are unavailable, or the worker fails, the same engine runs on the main thread in
 * small batches that yield between chunks, so the UI stays responsive.
 */
import { logError, logWarn } from '../core/logger.js';
import { todayISO } from '../core/utils.js';
import { DB, onStoreChange } from '../data/store.js';
import { EMPTY_STATS, analyticsDeck, buildIndex, computeStats, levelFor, computeCurves, scoreAppointment } from './engine.js';

const BATCH = 200;
const READY_TIMEOUT_MS = 4000;

let worker = null;
let mode = 'idle'; // 'worker' | 'batched'
let seq = 0;
const pending = new Map();
let notify = () => {};

let scores = null; // { rev, stats, risks }
let curves = null;
const decks = new Map(); // key → { rev, data }
const inflight = new Set();
let postedRev = -1;
let localSnap = null; // fallback mode only
let readyResolve;
const readyPromise = new Promise((r) => { readyResolve = r; });

const yieldToMain = () => new Promise((r) => setTimeout(r, 0));

function snapshot() {
  return { rev: DB.rev, today: todayISO(), now: Date.now(), appts: DB.appts, patients: DB.patients, services: DB.services, rules: DB.rules, dentists: DB.dentists, holidays: DB.holidays };
}

/* ---------- transport ---------- */
function request(type, payload) {
  if (mode === 'worker' && worker) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve: resolve, reject: reject, type: type });
      try { worker.postMessage({ id: id, type: type, payload: payload }); } catch (e) { pending.delete(id); reject(e); }
    });
  }
  return runLocal(type, payload);
}

async function runLocal(type, payload) {
  await yieldToMain();
  if (type === 'curves') return computeCurves();
  if (type === 'score') {
    localSnap = payload;
    const idx = buildIndex(payload);
    const stats = computeStats(payload);
    const risks = {};
    for (let i = 0; i < payload.appts.length; i++) {
      const a = payload.appts[i];
      risks[a.id] = scoreAppointment(a, idx, stats);
      if (i % BATCH === BATCH - 1) await yieldToMain();
    }
    return { rev: payload.rev, stats: stats, risks: risks };
  }
  if (type === 'deck') {
    if (!localSnap || !scores) throw new Error('No data snapshot yet');
    return { rev: localSnap.rev, data: analyticsDeck(localSnap, scores.risks, payload) };
  }
  throw new Error('Unknown analytics request: ' + type);
}

function onMessage(e) {
  const m = e.data || {};
  const p = pending.get(m.id);
  if (!p) return;
  pending.delete(m.id);
  if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error));
}

function fallback(reason) {
  if (mode === 'batched') return;
  logWarn('analytics', 'Worker unavailable, using main-thread batches', reason);
  mode = 'batched';
  try { if (worker) worker.terminate(); } catch (e) { /* already gone */ }
  worker = null;
  pending.forEach((p) => p.reject(new Error('Analytics worker stopped')));
  pending.clear();
  postedRev = -1;
  inflight.clear();
  flushSnapshot();
  request('curves').then((c) => { curves = c; notify(); }).catch((err) => logError('analytics.curves', err));
}

/* ---------- snapshot pipeline ---------- */
function flushSnapshot() {
  if (!DB || postedRev === DB.rev) return;
  postedRev = DB.rev;
  request('score', snapshot()).then((res) => {
    if (!scores || res.rev >= scores.rev) scores = res;
    readyResolve();
    notify();
  }).catch((err) => { logError('analytics.score', err); if (mode === 'worker') fallback(err.message); });
}
let queued = false;
function scheduleSnapshot() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; flushSnapshot(); });
}

export function initAnalytics(opts = {}) {
  notify = opts.onUpdate || notify;
  try {
    if (typeof Worker === 'undefined') throw new Error('Web Workers not supported');
    // The single-file build (scripts/build-single.mjs) inlines the worker as a blob: URL.
    const inlined = globalThis.DENTATTAIN_WORKER_URL;
    worker = inlined ? new Worker(inlined) : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = onMessage;
    worker.onerror = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); fallback((ev && ev.message) || 'worker error'); };
    worker.onmessageerror = () => fallback('message could not be deserialized');
    mode = 'worker';
  } catch (e) { mode = 'worker'; fallback(e.message); }
  onStoreChange(scheduleSnapshot);
  flushSnapshot();
  if (mode === 'worker') request('curves').then((c) => { curves = c; notify(); }).catch((err) => logError('analytics.curves', err));
  // A worker that never answers (blocked script, CSP) must not leave the app waiting forever.
  setTimeout(() => { if (!scores) fallback('timed out waiting for first result'); }, READY_TIMEOUT_MS);
  return readyPromise;
}

export const analyticsMode = () => mode;
export const whenReady = () => readyPromise;

/* ---------- synchronous accessors used by views ---------- */
let syncCache = { rev: -1, idx: null, stats: null };
function syncContext() {
  if (syncCache.rev !== DB.rev) {
    const snap = snapshot();
    syncCache = { rev: DB.rev, idx: buildIndex(snap), stats: (scores && scores.stats) || computeStats(snap) };
  }
  return syncCache;
}

export const levelOf = (pct) => levelFor(pct, DB.rules);

/**
 * Risk for an appointment. Cached worker result when available; otherwise scored on the spot
 * (new or hypothetical bookings). The level always reflects the current thresholds.
 */
export function riskOf(a) {
  if (!a) return { pct: 0, level: 'Low', factors: [] };
  let r = scores && scores.risks[a.id];
  if (!r) {
    try { const c = syncContext(); r = scoreAppointment(a, c.idx, c.stats); } catch (e) { logError('analytics.riskOf', e, a.id); r = { pct: 0, level: 'Low', factors: [] }; }
  }
  const lv = levelOf(r.pct);
  return lv === r.level ? r : { pct: r.pct, level: lv, factors: r.factors };
}

const statsProxy = (src) => new Proxy(src, { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : EMPTY_STATS) });
let statsView = { src: null, proxy: null };
/** Per-patient attendance history. Unknown patients read as an empty history, never undefined. */
export function stats() {
  const src = (scores && scores.stats) || syncContext().stats;
  if (statsView.src !== src) statsView = { src: src, proxy: statsProxy(src) };
  return statsView.proxy;
}

/** Model-evaluation curves, or null until the worker has produced them. */
export const modelCurves = () => curves;

/** Analytics-deck aggregates for the given filters, or null while the first result is computed. */
export function deckData(params) {
  const k = params.weeks + '|' + params.dentist;
  const hit = decks.get(k);
  const flight = k + '@' + DB.rev;
  if ((!hit || hit.rev !== DB.rev) && !inflight.has(flight) && scores) {
    flushSnapshot(); // the worker must see the current data before the deck request
    inflight.add(flight);
    request('deck', params).then((res) => {
      decks.set(k, res);
      notify();
    }).catch((err) => logError('analytics.deck', err)).finally(() => inflight.delete(flight));
  }
  return hit ? hit.data : null;
}
