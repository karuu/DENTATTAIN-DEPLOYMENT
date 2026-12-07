/**
 * The clinic database: loading, migration, validation, persistence and change notification.
 *
 * Load pipeline:  raw JSON → migrate (v3 → v4 → v5) → hash any legacy plaintext passwords
 *                 → schema repair (data/models.js) → referential clean-up → in-memory DB.
 * Anything unrecoverable falls back to a fresh seed instead of crashing the UI.
 *
 * `DB` is an ES-module live binding: importers always see the current database, but only this
 * module can replace it (initStore, resetDB, cross-tab sync).
 */
import { DENT_CATS, LEGACY_PROC, SEED_SERVICES, SERVICE_CATS } from '../config/constants.js';
import { formatIssue } from '../core/schema.js';
import { logError, logWarn } from '../core/logger.js';
import { addDays, daysBetween, nowStamp, todayISO } from '../core/utils.js';
import { hashPassword } from '../security/crypto.js';
import { Database, SCHEMA_VERSION, enforceReferences } from './models.js';
import { createStorage, parseJSON } from './persistence.js';
import { seed } from './seed.js';
import { SEED_ACCOUNTS, seedAccounts } from './seed-accounts.js';
import { isSupabaseConfigured, pullRemoteDB, pushRemoteDB } from './supabase.js';

export const STORE_KEY = 'dentattain.db.v' + SCHEMA_VERSION;
const LEGACY_KEYS = ['dentattain.db.v4', 'dentattain.db.v3'];
/** v4 kept a raw user id here as "remember me" (trivially forgeable). Removed on sight. */
const OBSOLETE_KEYS = ['dentattain.keep'];
const DEMO_MAX_AGE_DAYS = 6;
const NEON_TO_THEME = { '#5B8CFF': '#38BDF8', '#22D3EE': '#E9CF9B' };

export let DB = null;
let storage = null;
let report = { source: 'seed', repaired: 0, notes: [] };
let actorName = () => 'System';
const listeners = new Set();
const issueListeners = new Set();

/* ---------- events ---------- */
export function onStoreChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function onStoreIssue(fn) { issueListeners.add(fn); return () => issueListeners.delete(fn); }
function emit(reason, extra) { listeners.forEach((fn) => { try { fn(reason, extra); } catch (e) { logError('store.listener', e); } }); }
function issue(kind, detail) { issueListeners.forEach((fn) => { try { fn(kind, detail); } catch (e) { logError('store.issue', e); } }); }

export const loadReport = () => report;
export const storageKind = () => (storage ? storage.kind : 'memory');
/** Injected by the auth layer so audit entries carry the signed-in user's name. */
export function setAuditActor(fn) { actorName = fn; }

/* ---------- migrations ---------- */
/** v3 → v4: procedures become catalogue services, Dentist logins are removed, patients gain DOB and medical fields. */
export function migrateV3(d) {
  if (!d || d.version !== 3) return d;
  d.services = SEED_SERVICES.map((x) => Object.assign({}, x));
  const fee = (id) => (d.services.find((x) => x.id === id) || { fee: 0 }).fee;
  (d.dentists || []).forEach((dn) => { dn.cats = (DENT_CATS[dn.id] || SERVICE_CATS).slice(); delete dn.procs; });
  d.users = (d.users || []).filter((u) => u && (u.role === 'Admin' || u.role === 'Receptionist' || u.role === 'Patient'));
  (d.patients || []).forEach((p) => { if (!p.dob) p.dob = addDays(todayISO(), -Math.round((p.age || 30) * 365.25) - 60); p.medical = p.medical || { conditions: [], updated: '' }; if (p.guardian === undefined) p.guardian = null; });
  (d.appts || []).forEach((a) => { if (!a.services) { a.services = [LEGACY_PROC[a.procedure] || 'srv-1']; a.quote = fee(a.services[0]); a.dur = 30; delete a.procedure; } });
  (d.waitlist || []).forEach((w) => { if (!w.serviceId) { w.serviceId = LEGACY_PROC[w.procedure] || 'srv-1'; delete w.procedure; } });
  delete d.freedHint;
  d.version = 4;
  d.audit = [{ at: nowStamp(), by: 'System', text: 'Data migrated from schema v3 to v4' }].concat(d.audit || []);
  return d;
}
/** v4 → v5: plaintext passwords replaced by PBKDF2 records, account seal added, theme colours updated. */
export async function migrateV4(d) {
  if (!d || d.version !== 4) return d;
  const seeds = seedAccounts();
  d.users = await Promise.all((d.users || []).map(async (u) => {
    if (!u || typeof u !== 'object') return u;
    const known = seeds.find((a) => a.id === u.id && a.email === u.email);
    if (known) return known;
    const out = Object.assign({}, u);
    if (typeof out.pw === 'string' && out.pw) out.password = await hashPassword(out.pw);
    delete out.pw;
    return out;
  }));
  (d.dentists || []).forEach((dn) => { if (NEON_TO_THEME[dn.color]) dn.color = NEON_TO_THEME[dn.color]; });
  d.security = { accountsMac: '' };
  d.version = 5;
  d.audit = [{ at: nowStamp(), by: 'System', text: 'Migrated to schema v5: passwords hashed (PBKDF2-SHA256)' }].concat(d.audit || []);
  return d;
}

/* ---------- validation ---------- */
/**
 * Validates and repairs a candidate database. Never throws.
 * @returns {{ ok: true, db: object, repaired: number, notes: string[] } | { ok: false, notes: string[] }}
 */
export function validateDatabase(raw) {
  try {
    const r = Database.safeParse(raw);
    if (!r.success) return { ok: false, notes: r.issues.filter((i) => !i.repaired).slice(0, 5).map(formatIssue) };
    const db = r.data;
    const notes = enforceReferences(db);
    // Seeded accounts are the trust anchor for staff access; make sure they exist.
    SEED_ACCOUNTS.forEach((a) => {
      if (db.users.some((u) => u.id === a.id)) return;
      if (a.patientId && !db.patients.some((p) => p.id === a.patientId)) return;
      db.users.push(JSON.parse(JSON.stringify(a)));
      notes.push('Restored seeded account ' + a.email);
    });
    const repaired = r.issues.length;
    if (repaired) logWarn('store.validate', repaired + ' field(s) repaired', r.issues.slice(0, 20).map(formatIssue));
    return { ok: true, db: db, repaired: repaired, notes: notes };
  } catch (e) {
    logError('store.validate', e);
    return { ok: false, notes: ['Validator crashed: ' + e.message] };
  }
}

function freshSeed() {
  const v = validateDatabase(seed());
  if (!v.ok) throw new Error('Seed data failed validation: ' + v.notes.join('; '));
  return v.db;
}

/* ---------- supabase sync ---------- */
let syncWarned = false;

function syncToSupabase(db) {
  if (!isSupabaseConfigured || !db) return;
  pushRemoteDB(db).catch((e) => {
    logError('store.supabase', e);
    if (!syncWarned) {
      syncWarned = true;
      issue('storage', 'Cloud sync to Supabase failed. Recent changes remain saved locally.');
    }
  });
}

function hydrateFromSupabase() {
  if (!isSupabaseConfigured) return;
  pullRemoteDB()
    .then((remote) => {
      if (!remote || !DB) return;
      const v = validateDatabase(remote);
      if (!v.ok) {
        logWarn('store.supabase', 'Ignored invalid remote payload from Supabase', v.notes);
        return;
      }
      const remoteDb = v.db;
      if ((remoteDb.rev || 0) > (DB.rev || 0)) {
        const before = DB;
        DB = remoteDb;
        persist();
        emit('sync', { before: before });
      } else if ((DB.rev || 0) > (remoteDb.rev || 0)) {
        syncToSupabase(DB);
      }
    })
    .catch((e) => {
      logError('store.supabase', e);
    });
}

/* ---------- lifecycle ---------- */
export async function initStore() {
  storage = createStorage();
  OBSOLETE_KEYS.forEach((k) => storage.remove(k));
  if (storage.kind === 'memory') issue('storage', 'Browser storage is unavailable. Changes will last until this tab closes.');

  let source = STORE_KEY;
  let data = parseJSON(storage.get(STORE_KEY));
  if (!data) {
    for (const k of LEGACY_KEYS) { data = parseJSON(storage.get(k)); if (data) { source = k; break; } }
  }
  let result = null;
  if (data && typeof data === 'object') {
    try {
      data = migrateV3(data);
      data = await migrateV4(data);
      result = validateDatabase(data);
      if (!result.ok) logWarn('store.load', 'Stored data could not be repaired; starting from a fresh seed', result.notes);
    } catch (e) { logError('store.migrate', e); result = null; }
  }

  if (result && result.ok) {
    let db = result.db;
    const age = daysBetween(db.generatedFor, todayISO());
    if (!(age >= 0 && age <= DEMO_MAX_AGE_DAYS)) {
      // Demo dates are relative to today: regenerate, but keep the admin-curated catalogue and rules.
      const fresh = freshSeed();
      fresh.services = db.services.concat(fresh.services.filter((x) => !db.services.some((y) => y.id === x.id)).map((x) => Object.assign(x, { active: false })));
      fresh.rules = Object.assign(fresh.rules, db.rules);
      db = fresh;
      result.notes.push('Demo schedule regenerated for ' + todayISO());
    }
    DB = db;
    report = { source: source, repaired: result.repaired, notes: result.notes };
  } else {
    DB = freshSeed();
    report = { source: data ? 'seed (stored data unusable)' : 'seed', repaired: 0, notes: [] };
  }
  if (source !== STORE_KEY) LEGACY_KEYS.forEach((k) => storage.remove(k));
  persist();
  hydrateFromSupabase();
  return report;
}

let quotaWarned = false;
function persist() {
  const res = storage.set(STORE_KEY, JSON.stringify(DB));
  if (!res.ok && !quotaWarned) {
    quotaWarned = true;
    issue('storage', res.error === 'quota' ? 'Browser storage is full. Recent changes are kept in memory only.' : 'Browser storage is blocked. Recent changes are kept in memory only.');
  }
}

/** Commits the current in-memory changes: bumps the revision, persists and notifies subscribers. */
export function saveDB(reason) {
  if (!DB) return;
  DB.rev = (DB.rev || 0) + 1;
  persist();
  syncToSupabase(DB);
  emit(reason || 'update');
}

export function resetDB(opts = {}) {
  const keep = DB && DB.services;
  DB = freshSeed();
  if (opts.keepServices && keep) DB.services = keep;
  saveDB('reset');
}

export function audit(text) {
  if (!DB) return;
  let by = 'System';
  try { by = actorName() || 'System'; } catch (e) { by = 'System'; }
  DB.audit.unshift({ at: nowStamp(), by: by, text: String(text).slice(0, 400) });
  DB.audit = DB.audit.slice(0, 200);
}

/** Live sync between tabs: a booking or feedback submitted in one tab appears in the others. */
export function startCrossTabSync() {
  if (typeof window === 'undefined') return;
  window.addEventListener('storage', (e) => {
    if (e.key !== STORE_KEY || !e.newValue) return;
    const v = validateDatabase(parseJSON(e.newValue));
    if (!v.ok) { logWarn('store.sync', 'Ignored an invalid update from another tab', v.notes); return; }
    const before = DB;
    DB = v.db;
    emit('sync', { before: before });
  });
}

/**
 * Storage adapters. The store talks to this interface only, so the browser backend can later be
 * swapped for a server API without touching views.
 *
 *   get(key) -> string | null      set(key, value) -> { ok, error? }      remove(key)
 *
 * localStorage can be missing (privacy modes), throw on access (blocked site data) or run out of
 * quota. In each case we degrade to memory and report it instead of crashing.
 */
function memoryAdapter(kind) {
  const m = new Map();
  return {
    kind: kind || 'memory',
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => { m.set(k, String(v)); return { ok: true }; },
    remove: (k) => { m.delete(k); }
  };
}

function webAdapter(store, kind) {
  const shadow = memoryAdapter(); // keeps the latest value readable after a failed write
  return {
    kind: kind,
    get(k) {
      try { const v = store.getItem(k); return v != null ? v : shadow.get(k); } catch (e) { return shadow.get(k); }
    },
    set(k, v) {
      shadow.set(k, v);
      try { store.setItem(k, v); return { ok: true }; } catch (e) {
        const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
        return { ok: false, error: quota ? 'quota' : 'blocked' };
      }
    },
    remove(k) { shadow.remove(k); try { store.removeItem(k); } catch (e) { /* nothing to remove */ } }
  };
}

function probe(store) {
  try { const k = '__dentattain_probe__'; store.setItem(k, '1'); store.removeItem(k); return true; } catch (e) { return false; }
}

export function createStorage() {
  try { if (typeof localStorage !== 'undefined' && probe(localStorage)) return webAdapter(localStorage, 'local'); } catch (e) { /* fall through */ }
  return memoryAdapter('memory');
}
export function createSessionStorage() {
  try { if (typeof sessionStorage !== 'undefined' && probe(sessionStorage)) return webAdapter(sessionStorage, 'session'); } catch (e) { /* fall through */ }
  return memoryAdapter('memory');
}

export function parseJSON(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
