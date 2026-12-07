/**
 * WebCrypto primitives: PBKDF2 password hashing, HMAC signing and a
 * non-extractable signing key persisted in IndexedDB.
 * Works in browsers (secure contexts, including localhost) and in Node 20+ for tests and tooling.
 */

import { hmacSha256, pbkdf2Sha256 } from './sha256.js';

export const PBKDF2_ALG = 'PBKDF2-SHA256';
export const PBKDF2_ITERATIONS = 600000; // OWASP 2023 guidance for PBKDF2-HMAC-SHA256
const SALT_BYTES = 16;
const HASH_BITS = 256;

/** WebCrypto when the page is a secure context; otherwise null and the pure-JS fallback is used. */
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
export const usingNativeCrypto = () => !!subtle();
const enc = new TextEncoder();

export function randomBytes(n) {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}
export function toB64(bytes) {
  let s = '';
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
export function fromB64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const randomToken = (bytes = 32) => toB64(randomBytes(bytes)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));

/** Length-independent constant-time comparison of two byte arrays. */
export function timingSafeEqual(a, b) {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

async function pbkdf2(password, salt, iterations) {
  if (!subtle()) return pbkdf2Sha256(enc.encode(String(password).normalize('NFKC')), salt, iterations);
  const base = await subtle().importKey('raw', enc.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iterations }, base, HASH_BITS));
}

/** Returns a storable password record. The plaintext is never kept. */
export async function hashPassword(password, opts = {}) {
  const salt = opts.salt ? fromB64(opts.salt) : randomBytes(SALT_BYTES);
  const iter = opts.iter || PBKDF2_ITERATIONS;
  const hash = await pbkdf2(password, salt, iter);
  return { alg: PBKDF2_ALG, iter: iter, salt: toB64(salt), hash: toB64(hash) };
}

export async function verifyPassword(password, record) {
  if (!record || record.alg !== PBKDF2_ALG || !record.salt || !record.hash) return false;
  const got = await pbkdf2(password, fromB64(record.salt), record.iter);
  return timingSafeEqual(got, fromB64(record.hash));
}

/** True when a stored record should be re-hashed with current parameters after a successful login. */
export const needsRehash = (record) => !record || record.iter < PBKDF2_ITERATIONS;

/* ---------- HMAC signing key ---------- */
const KEY_DB = 'dentattain-keys';
const KEY_STORE = 'keys';
const KEY_ID = 'hmac-v1';
let keyPromise = null;

function idb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(KEY_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(KEY_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}
function idbGet(db, k) {
  return new Promise((resolve, reject) => {
    const r = db.transaction(KEY_STORE, 'readonly').objectStore(KEY_STORE).get(k);
    r.onsuccess = () => resolve(r.result || null);
    r.onerror = () => reject(r.error);
  });
}
function idbPut(db, k, v) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readwrite');
    tx.objectStore(KEY_STORE).put(v, k);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
const newHmacKey = () => subtle().generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
/** Fallback key: random bytes held in memory only (sessions then end when the page reloads). */
const softKey = () => ({ raw: randomBytes(32) });

/**
 * Device signing key. Non-extractable: page scripts can use it but cannot read the key material,
 * so tokens and account seals cannot be forged by editing Web Storage alone.
 * Falls back to an in-memory key (sessions then end on reload) when IndexedDB is unavailable.
 */
export function getSigningKey() {
  if (!keyPromise) {
    keyPromise = (async () => {
      if (!subtle()) return { key: softKey(), persistent: false };
      try {
        const db = await idb();
        let key = await idbGet(db, KEY_ID);
        if (!key) { key = await newHmacKey(); await idbPut(db, KEY_ID, key); }
        return { key: key, persistent: true };
      } catch (e) {
        return { key: await newHmacKey(), persistent: false };
      }
    })();
  }
  return keyPromise;
}

export async function hmacSign(key, message) {
  if (key && key.raw) return toB64(hmacSha256(key.raw, enc.encode(message)));
  return toB64(await subtle().sign('HMAC', key, enc.encode(message)));
}
export async function hmacVerify(key, message, signature) {
  try {
    if (key && key.raw) return timingSafeEqual(hmacSha256(key.raw, enc.encode(message)), fromB64(signature));
    return await subtle().verify('HMAC', key, fromB64(signature), enc.encode(message));
  } catch (e) { return false; }
}
