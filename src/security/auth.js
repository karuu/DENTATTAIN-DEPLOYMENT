/**
 * Authentication and session management.
 *
 *  - Passwords: PBKDF2-SHA256 (600k iterations, per-user salt); plaintext is never stored.
 *  - Sessions: random session id in an HMAC-signed token (non-extractable device key), with an
 *    absolute lifetime and an idle timeout. The role is NOT carried in the token: it is re-read
 *    from the account record on every check, so there is no client-side privilege flag to flip.
 *  - Account table seal: the user list is HMAC-sealed. If it fails verification (edited storage),
 *    staff roles and seeded credentials are restored from data/seed-accounts.js.
 *  - Brute force: per-email lockout with exponential back-off.
 */
import { logWarn } from '../core/logger.js';
import { createSessionStorage, createStorage, parseJSON } from '../data/persistence.js';
import { SEED_ACCOUNTS, SEED_STAFF_IDS } from '../data/seed-accounts.js';
import { DB, audit, saveDB, setAuditActor } from '../data/store.js';
import { getSigningKey, hashPassword, hmacSign, hmacVerify, needsRehash, randomToken, verifyPassword } from './crypto.js';
import { ROLES, isStaffRole } from './rbac.js';

const SESSION_KEY = 'dentattain.session.v5';
const REMEMBER_KEY = 'dentattain.remember.v5';
const SEEN_KEY = 'dentattain.seen.v5';
const THROTTLE_KEY = 'dentattain.throttle.v5';
const LEGACY_SESSION_KEY = 'dentattain.session'; // v4: raw user id, trivially forgeable

export const STAFF_IDLE_MS = 30 * 60e3;
export const PATIENT_IDLE_MS = 60 * 60e3;
export const SESSION_MAX_MS = 12 * 3600e3;
export const REMEMBER_MAX_MS = 7 * 24 * 3600e3;
const MAX_ATTEMPTS = 5;
const BASE_LOCK_MS = 30e3;
const MAX_LOCK_MS = 15 * 60e3;

let key = null;
let keyPersistent = false;
let session = null; // { sid, uid, iat, exp, rem, seen }
let sess = null;
let local = null;
const expiryListeners = new Set();

const b64url = (str) => btoa(unescape(encodeURIComponent(str))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
const unb64url = (str) => decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/'))));

export const isStaff = (u) => !!u && isStaffRole(u.role);
export const onSessionExpired = (fn) => { expiryListeners.add(fn); return () => expiryListeners.delete(fn); };

/* ---------- boot ---------- */
export async function initAuth() {
  sess = createSessionStorage();
  local = createStorage();
  sess.remove(LEGACY_SESSION_KEY);
  const k = await getSigningKey();
  key = k.key;
  keyPersistent = k.persistent;
  setAuditActor(() => { const u = peekUser(); return u ? u.name : 'System'; });
  const integrity = await verifyAccounts();
  const token = sess.get(SESSION_KEY) || local.get(REMEMBER_KEY);
  if (token) {
    const s = await readToken(token);
    if (s) {
      const seen = +sess.get(SEEN_KEY) || Date.now();
      session = Object.assign(s, { seen: seen });
      sess.set(SESSION_KEY, token);
    } else clearTokens();
  }
  return { integrity: integrity, persistentKey: keyPersistent };
}

/* ---------- tokens ---------- */
async function issueToken(payload) {
  const body = b64url(JSON.stringify(payload));
  return body + '.' + (await hmacSign(key, body));
}
async function readToken(token) {
  if (typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.');
  if (!(await hmacVerify(key, body, sig))) { logWarn('auth.token', 'Rejected a session token with an invalid signature'); return null; }
  let p = null;
  try { p = JSON.parse(unb64url(body)); } catch (e) { return null; }
  if (!p || typeof p.uid !== 'string' || typeof p.exp !== 'number' || p.exp < Date.now()) return null;
  if (!DB.users.some((u) => u.id === p.uid)) return null;
  return p;
}
function clearTokens() { sess.remove(SESSION_KEY); sess.remove(SEEN_KEY); local.remove(REMEMBER_KEY); }

async function startSession(user, remember) {
  const now = Date.now();
  const payload = { v: 1, sid: randomToken(16), uid: user.id, iat: now, exp: now + (remember ? REMEMBER_MAX_MS : SESSION_MAX_MS), rem: !!remember };
  const token = await issueToken(payload);
  session = Object.assign(payload, { seen: now });
  sess.set(SESSION_KEY, token);
  sess.set(SEEN_KEY, String(now));
  if (remember) local.set(REMEMBER_KEY, token); else local.remove(REMEMBER_KEY);
}

function expire(message) {
  session = null;
  clearTokens();
  expiryListeners.forEach((fn) => { try { fn(message); } catch (e) { /* listener errors are not fatal */ } });
}

/** Resolves the account without applying expiry side effects (used for audit attribution). */
function peekUser() { return session && DB ? DB.users.find((u) => u.id === session.uid) || null : null; }

/**
 * The signed-in account, or null. Role and permissions always come from the live account record.
 * Ends the session (and notifies listeners) when it has expired or gone idle.
 */
export function currentUser() {
  if (!session || !DB) return null;
  const now = Date.now();
  if (now > session.exp) { expire('Your session has ended. Please sign in again.'); return null; }
  const u = peekUser();
  if (!u) { expire('Your account is no longer available.'); return null; }
  const idle = isStaffRole(u.role) ? STAFF_IDLE_MS : (session.rem ? Infinity : PATIENT_IDLE_MS);
  if (now - session.seen > idle) { expire('Signed out after ' + Math.round(idle / 60e3) + ' minutes of inactivity.'); return null; }
  return u;
}

let lastPersist = 0;
/** Records user activity for the idle timer. Called by the event layer. */
export function touch() {
  if (!session) return;
  const now = Date.now();
  if (now - session.seen > (isStaff(peekUser()) ? STAFF_IDLE_MS : PATIENT_IDLE_MS)) return; // let currentUser() expire it
  session.seen = now;
  if (now - lastPersist > 15e3) { lastPersist = now; sess.set(SEEN_KEY, String(now)); }
}

/* ---------- brute-force throttle ---------- */
function throttleTable() { return parseJSON(sess.get(THROTTLE_KEY)) || {}; }
function saveThrottle(t) { sess.set(THROTTLE_KEY, JSON.stringify(t)); }
export function lockState(email) {
  const t = throttleTable()[String(email || '').toLowerCase()];
  return t && t.until > Date.now() ? t.until : 0;
}
function recordFailure(email) {
  const t = throttleTable(); const k = email.toLowerCase();
  const e = t[k] || { fails: 0, level: 0, until: 0 };
  e.fails++;
  if (e.fails >= MAX_ATTEMPTS) { e.until = Date.now() + Math.min(MAX_LOCK_MS, BASE_LOCK_MS * Math.pow(2, e.level)); e.level++; e.fails = 0; }
  t[k] = e; saveThrottle(t);
  return { remaining: e.until > Date.now() ? 0 : MAX_ATTEMPTS - e.fails, lockedUntil: e.until > Date.now() ? e.until : 0 };
}
function clearFailures(email) { const t = throttleTable(); delete t[email.toLowerCase()]; saveThrottle(t); }

/* ---------- public API ---------- */
/**
 * @returns {Promise<{ok:true,user:object}|{ok:false,code:'invalid'|'locked',remaining?:number,lockedUntil?:number}>}
 */
export async function signIn(email, password, opts = {}) {
  const em = String(email || '').trim().toLowerCase();
  const locked = lockState(em);
  if (locked) return { ok: false, code: 'locked', lockedUntil: locked };
  const user = DB.users.find((u) => u.email.toLowerCase() === em) || null;
  // Always run the KDF so response time does not reveal whether the email exists.
  const match = await verifyPassword(String(password || ''), user ? user.password : SEED_ACCOUNTS[0].password);
  if (!user || !match) {
    const f = recordFailure(em);
    return f.lockedUntil ? { ok: false, code: 'locked', lockedUntil: f.lockedUntil } : { ok: false, code: 'invalid', remaining: f.remaining };
  }
  clearFailures(em);
  if (needsRehash(user.password)) { user.password = await hashPassword(password); await sealAccounts(); }
  await startSession(user, !!opts.remember);
  audit('Signed in');
  saveDB('auth');
  return { ok: true, user: user };
}

export function signOut() {
  if (session) { audit('Signed out'); saveDB('auth'); }
  session = null;
  clearTokens();
}

/** Self-registration always creates a Patient account; there is no client-supplied role. */
export async function registerPatient(patient, email, password) {
  const em = String(email).trim().toLowerCase();
  if (DB.users.some((u) => u.email.toLowerCase() === em)) return { ok: false, code: 'exists' };
  const user = { id: 'u' + randomToken(9), email: em, role: ROLES.PATIENT, name: patient.name, title: 'Patient', patientId: patient.id, password: await hashPassword(password) };
  DB.patients.push(patient);
  DB.users.push(user);
  await sealAccounts();
  await startSession(user, false);
  audit('Patient account created: ' + patient.name);
  saveDB('auth');
  return { ok: true, user: user };
}

/* ---------- account-table integrity ---------- */
const canonicalAccounts = (users) => JSON.stringify(users
  .map((u) => [u.id, String(u.email).toLowerCase(), u.role, u.patientId || '', u.password ? u.password.hash : ''])
  .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));

export async function sealAccounts() {
  DB.security = DB.security || {};
  DB.security.accountsMac = await hmacSign(key, canonicalAccounts(DB.users));
  saveDB('seal');
}

/** Staff roles exist only on seeded staff accounts, and seeded credentials must match the seed. */
function enforceAnchors(users) {
  const notes = [];
  SEED_ACCOUNTS.forEach((a) => {
    const i = users.findIndex((u) => u.id === a.id);
    if (i < 0) return;
    const u = users[i];
    const same = u.email === a.email && u.role === a.role && (u.patientId || '') === (a.patientId || '') &&
      u.password && u.password.hash === a.password.hash && u.password.salt === a.password.salt;
    if (!same) { users[i] = JSON.parse(JSON.stringify(a)); notes.push('restored ' + a.email); }
  });
  const seedEmails = new Set(SEED_ACCOUNTS.map((a) => a.email));
  for (let i = users.length - 1; i >= 0; i--) {
    const u = users[i];
    const seeded = SEED_ACCOUNTS.some((a) => a.id === u.id);
    if (!seeded && seedEmails.has(String(u.email).toLowerCase())) { users.splice(i, 1); notes.push('removed impostor of ' + u.email); continue; }
    if (isStaffRole(u.role) && !SEED_STAFF_IDS.includes(u.id)) {
      if (u.patientId) { u.role = ROLES.PATIENT; notes.push('demoted ' + u.email + ' to Patient'); } else { users.splice(i, 1); notes.push('removed unverified staff account ' + u.email); }
    }
  }
  return notes;
}

/** @returns {Promise<{ verified: boolean, repaired: string[] }>} */
export async function verifyAccounts() {
  const mac = DB.security && DB.security.accountsMac;
  if (mac && await hmacVerify(key, canonicalAccounts(DB.users), mac)) return { verified: true, repaired: [] };
  const repaired = enforceAnchors(DB.users);
  if (mac && repaired.length) {
    logWarn('auth.integrity', 'Account table failed its integrity check', repaired);
    audit('Security: account table failed integrity check; ' + repaired.join('; '));
  }
  if (session && !DB.users.some((u) => u.id === session.uid)) expire('Your account could not be verified. Please sign in again.');
  await sealAccounts();
  return { verified: !mac, repaired: repaired };
}
