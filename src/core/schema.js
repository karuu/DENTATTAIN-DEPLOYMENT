/**
 * Minimal runtime schema validation (Zod-style API, zero dependencies).
 *
 * Designed for *repairing* untrusted persisted state rather than rejecting it wholesale:
 *  - a missing or invalid value falls back to the schema's .default() and is reported as an issue;
 *  - invalid array items are dropped (and reported) instead of failing the whole array;
 *  - object schemas strip unknown keys unless built with { unknown: 'keep' }.
 * Every repair is reported with a path so the store can log what it fixed.
 *
 *   const User = s.object({ id: s.string(), age: s.number({ min: 0 }).default(0) });
 *   const { success, data, issues } = User.safeParse(raw);
 */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const fmtPath = (p) => (p.length ? p.join('.') : '(root)');

export class SchemaError extends Error {
  constructor(issues) {
    super('Schema validation failed: ' + issues.slice(0, 3).map((i) => fmtPath(i.path) + ' ' + i.message).join('; '));
    this.name = 'SchemaError';
    this.issues = issues;
  }
}

class Schema {
  constructor(check, meta) {
    this._check = check; // (value, path, issues) => { ok, value } | { ok: false, message }
    this._meta = Object.assign({ hasDefault: false, def: undefined, optional: false, nullable: false, refinements: [] }, meta || {});
  }
  _with(patch) { return new Schema(this._check, Object.assign({}, this._meta, patch, { refinements: this._meta.refinements.slice() })); }
  /** Value used when the input is missing or invalid. Functions are called to produce fresh values. */
  default(v) { return this._with({ hasDefault: true, def: v }); }
  optional() { return this._with({ optional: true }); }
  nullable() { return this._with({ nullable: true }); }
  refine(fn, message) { const s = this._with({}); s._meta.refinements.push({ fn: fn, message: message || 'is invalid' }); return s; }

  _fallback(path, issues, message, value) {
    const m = this._meta;
    if (m.hasDefault) {
      issues.push({ path: path, message: message + ' (repaired with default)', received: summarize(value), repaired: true });
      return { ok: true, value: typeof m.def === 'function' ? m.def() : clone(m.def) };
    }
    issues.push({ path: path, message: message, received: summarize(value), repaired: false });
    return { ok: false };
  }
  run(value, path, issues) {
    const m = this._meta;
    if (value === undefined) {
      if (m.optional) return { ok: true, value: undefined };
      if (m.hasDefault) return { ok: true, value: typeof m.def === 'function' ? m.def() : clone(m.def) };
      return this._fallback(path, issues, 'is required', value);
    }
    if (value === null) {
      if (m.nullable) return { ok: true, value: null };
      return this._fallback(path, issues, 'must not be null', value);
    }
    const r = this._check(value, path, issues);
    if (!r.ok) return this._fallback(path, issues, r.message || 'is invalid', value);
    for (const rf of m.refinements) {
      let good = false;
      try { good = !!rf.fn(r.value); } catch (e) { good = false; }
      if (!good) return this._fallback(path, issues, rf.message, value);
    }
    return r;
  }
  safeParse(value) {
    const issues = [];
    const r = this.run(value, [], issues);
    return { success: r.ok, data: r.ok ? r.value : undefined, issues: issues };
  }
  parse(value) {
    const r = this.safeParse(value);
    if (!r.success) throw new SchemaError(r.issues);
    return r.data;
  }
}

function summarize(v) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array(' + v.length + ')';
  if (typeof v === 'object') return 'object';
  const s = String(v);
  return typeof v + ':' + (s.length > 40 ? s.slice(0, 40) + '…' : s);
}

export const s = {
  any: () => new Schema((v) => ({ ok: true, value: v })),
  string: (o = {}) => new Schema((v) => {
    if (typeof v !== 'string') return { ok: false, message: 'must be a string' };
    const val = o.trim ? v.trim() : v;
    if (o.min != null && val.length < o.min) return { ok: false, message: 'must be at least ' + o.min + ' characters' };
    if (o.max != null && val.length > o.max) return { ok: false, message: 'must be at most ' + o.max + ' characters' };
    if (o.pattern && !o.pattern.test(val)) return { ok: false, message: 'has an invalid format' };
    return { ok: true, value: val };
  }),
  number: (o = {}) => new Schema((v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, message: 'must be a finite number' };
    if (o.int && !Number.isInteger(v)) return { ok: false, message: 'must be an integer' };
    if (o.min != null && v < o.min) return { ok: false, message: 'must be ≥ ' + o.min };
    if (o.max != null && v > o.max) return { ok: false, message: 'must be ≤ ' + o.max };
    return { ok: true, value: v };
  }),
  boolean: () => new Schema((v) => (typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, message: 'must be a boolean' })),
  literal: (lit) => new Schema((v) => (v === lit ? { ok: true, value: v } : { ok: false, message: 'must be ' + JSON.stringify(lit) })),
  enum: (values) => new Schema((v) => (values.includes(v) ? { ok: true, value: v } : { ok: false, message: 'must be one of ' + values.join(', ') })),
  array: (item, o = {}) => new Schema((v, path, issues) => {
    if (!Array.isArray(v)) return { ok: false, message: 'must be an array' };
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const r = item.run(v[i], path.concat([i]), issues);
      if (r.ok) out.push(r.value);
      else if (o.strict) return { ok: false, message: 'contains an invalid item at index ' + i };
      else issues.push({ path: path.concat([i]), message: 'invalid item dropped', repaired: true });
    }
    if (o.min != null && out.length < o.min) return { ok: false, message: 'must contain at least ' + o.min + ' item(s)' };
    if (o.max != null && out.length > o.max) return { ok: true, value: out.slice(0, o.max) };
    return { ok: true, value: out };
  }),
  object: (shape, o = {}) => new Schema((v, path, issues) => {
    if (!isObj(v)) return { ok: false, message: 'must be an object' };
    const out = o.unknown === 'keep' ? Object.assign({}, v) : {};
    for (const k of Object.keys(shape)) {
      const r = shape[k].run(v[k], path.concat([k]), issues);
      if (!r.ok) return { ok: false, message: 'field "' + k + '" is invalid' };
      if (r.value !== undefined) out[k] = r.value; else delete out[k];
    }
    return { ok: true, value: out };
  }),
  record: (valueSchema) => new Schema((v, path, issues) => {
    if (!isObj(v)) return { ok: false, message: 'must be an object' };
    const out = {};
    for (const k of Object.keys(v)) { const r = valueSchema.run(v[k], path.concat([k]), issues); if (r.ok) out[k] = r.value; }
    return { ok: true, value: out };
  }),
  union: (options) => new Schema((v, path) => {
    for (const opt of options) { const tmp = []; const r = opt.run(v, path, tmp); if (r.ok && !tmp.some((i) => !i.repaired)) return r; }
    return { ok: false, message: 'does not match any allowed shape' };
  })
};

export const formatIssue = (i) => fmtPath(i.path) + ': ' + i.message;
