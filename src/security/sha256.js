/**
 * Pure-JavaScript SHA-256, HMAC-SHA256 and PBKDF2-HMAC-SHA256.
 *
 * Fallback for contexts where WebCrypto's `crypto.subtle` is unavailable (pages opened as data:
 * URLs, some in-app file viewers, plain-http hosts). Output is byte-identical to WebCrypto, so
 * password hashes and seals are interchangeable between the two paths (see tests/security.test.js).
 */
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Uint32Array(64);

/** Compresses one 16-word block into state H (in place). */
function compress(H, M) {
  for (let i = 0; i < 16; i++) W[i] = M[i];
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15], b = W[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
  H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
}

/** SHA-256 continuing from `state` after `prefixLen` already-hashed bytes. */
function digestFrom(state, prefixLen, bytes) {
  const H = Int32Array.from(state);
  const total = prefixLen + bytes.length;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes); padded[bytes.length] = 0x80;
  const bits = total * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000)); dv.setUint32(padded.length - 4, bits >>> 0);
  const M = new Int32Array(16);
  for (let off = 0; off < padded.length; off += 64) { for (let i = 0; i < 16; i++) M[i] = dv.getInt32(off + i * 4); compress(H, M); }
  const out = new Uint8Array(32); const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setInt32(i * 4, H[i]);
  return out;
}
export const sha256 = (bytes) => digestFrom(IV, 0, bytes);

/** Inner/outer states after absorbing the HMAC key pads (one block each), reused for every message. */
function hmacStates(key) {
  let k = key.length > 64 ? sha256(key) : key;
  const pad = (x) => { const b = new Uint8Array(64); for (let i = 0; i < 64; i++) b[i] = (k[i] || 0) ^ x; return b; };
  const absorb = (block) => { const H = Int32Array.from(IV); const dv = new DataView(block.buffer); const M = new Int32Array(16); for (let i = 0; i < 16; i++) M[i] = dv.getInt32(i * 4); compress(H, M); return H; };
  return { inner: absorb(pad(0x36)), outer: absorb(pad(0x5c)) };
}
const hmacWith = (st, msg) => digestFrom(st.outer, 64, digestFrom(st.inner, 64, msg));
export const hmacSha256 = (key, msg) => hmacWith(hmacStates(key), msg);

/**
 * PBKDF2-HMAC-SHA256 with one 32-byte output block. Yields to the event loop every `chunk`
 * iterations so the page stays responsive while 600k iterations run.
 */
export async function pbkdf2Sha256(password, salt, iterations, chunk = 20000) {
  const st = hmacStates(password);
  const first = new Uint8Array(salt.length + 4); first.set(salt); first[salt.length + 3] = 1;
  let u = hmacWith(st, first);
  const t = u.slice();
  for (let i = 1; i < iterations; i++) {
    u = hmacWith(st, u);
    for (let j = 0; j < 32; j++) t[j] ^= u[j];
    if (i % chunk === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return t;
}
