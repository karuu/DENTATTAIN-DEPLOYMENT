/**
 * Persisted data model, expressed as runtime schemas.
 * Every record read from storage passes through these before the UI touches it, so partial or
 * outdated state (for example a half-written save from an older build) is repaired instead of
 * throwing TypeErrors deep inside a view.
 */
import { s } from '../core/schema.js';
import { CONSENTS, SERVICE_CATS, STATUSES, VERSION } from '../config/constants.js';
import { PBKDF2_ALG } from '../security/crypto.js';

export const SCHEMA_VERSION = VERSION;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const STAMP = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;
const HEX = /^#[0-9A-Fa-f]{6}$/;

const id = () => s.string({ min: 1, max: 64 });
const isoDate = () => s.string({ pattern: ISO });
const time = () => s.string({ pattern: HHMM });
const stamp = () => s.string({ pattern: STAMP });
const text = (max = 500) => s.string({ max: max });

export const Leave = s.object({ date: isoDate(), reason: text(120).default('Unavailable') });

export const Dentist = s.object({
  id: id(), name: text(80), short: text(40), title: text(80).default(''),
  days: s.array(s.number({ int: true, min: 0, max: 6 })).default([]),
  start: time().default('08:00'), end: time().default('17:00'), satEnd: time().default('12:00'),
  cap: s.number({ int: true, min: 1, max: 20 }).default(10),
  cats: s.array(s.enum(SERVICE_CATS)).default(() => SERVICE_CATS.slice()),
  leave: s.array(Leave).default([]),
  color: s.string({ pattern: HEX }).default('#38BDF8')
});

export const Service = s.object({
  id: s.string({ pattern: /^srv-\d+$/ }), name: s.string({ min: 1, max: 120 }), category: s.enum(SERVICE_CATS),
  fee: s.number({ min: 0, max: 500000 }).default(0), duration: s.number({ int: true, min: 5, max: 240 }).default(30),
  rw: s.number({ min: -1, max: 1 }).default(0), active: s.boolean().default(true),
  consent: s.enum([''].concat(Object.keys(CONSENTS))).default(''), description: text(200).default('')
});

export const Rules = s.object({
  patientLeadHours: s.number({ int: true, min: 0, max: 168 }).default(24),
  staffLeadHours: s.number({ int: true, min: 0, max: 48 }).default(1),
  maxAdvanceDays: s.number({ int: true, min: 7, max: 180 }).default(60),
  maxActivePerPatient: s.number({ int: true, min: 1, max: 5 }).default(2),
  patientCancelHours: s.number({ int: true, min: 0, max: 72 }).default(24),
  highT: s.number({ int: true, min: 40, max: 85 }).default(60),
  medT: s.number({ int: true, min: 10, max: 50 }).default(30)
}).refine((r) => r.medT < r.highT, 'medium threshold must be below high threshold');

export const Holiday = s.object({ date: isoDate(), name: text(80) });

const Guardian = s.object({ name: text(80).default(''), phone: text(30).default(''), relation: text(40).default('') });

export const Patient = s.object({
  id: id(), code: text(20).default('PT-00000'), name: s.string({ min: 1, max: 80 }),
  first: text(40).default(''), age: s.number({ min: 0, max: 130 }).nullable().default(null), dob: isoDate().nullable().default(null),
  sex: s.enum(['F', 'M']).default('F'), phone: text(30).default(''), email: text(120).default(''),
  area: text(80).default(''), dist: s.number({ min: 0, max: 500 }).default(5),
  smsConsent: s.boolean().default(false), dpaConsent: s.boolean().default(false), dpaDate: text(10).default(''),
  prefChannel: s.enum(['SMS', 'Email']).default('Email'), since: text(10).default(''),
  prop: s.number({ min: 0, max: 1 }).default(0.15),
  medical: s.object({ conditions: s.array(s.string()).default([]), updated: text(20).default('') }).default({ conditions: [], updated: '' }),
  guardian: Guardian.nullable().default(null)
}).refine((p) => p.dob != null || p.age != null, 'needs a date of birth or an age');

const Reminder = s.object({
  state: s.enum(['pending', 'sent', 'called', 'skipped', 'scheduled', 'failed']).default('scheduled'),
  channel: s.enum(['SMS', 'Email', 'Call']).default('SMS'),
  at: s.string().nullable().default(null),
  log: text(300).optional(), msg: text(2000).optional()
});
const Waiver = s.object({
  conditions: s.array(s.string()).default([]), none: s.boolean().default(false),
  consents: s.array(s.string()).default([]), guardian: Guardian.nullable().default(null),
  signName: text(120).default(''), signedAt: text(20).default(''), via: text(120).optional()
});
const HistoryEntry = s.object({ at: text(20), text: text(300), by: text(80).optional() });

export const Appointment = s.object({
  id: s.string({ pattern: /^APT-\d+$/ }), patientId: id(), dentistId: id(), date: isoDate(), time: time(),
  dur: s.number({ int: true, min: 5, max: 480 }).default(30),
  services: s.array(s.string({ pattern: /^srv-\d+$/ }), { min: 1 }).default(['srv-1']),
  quote: s.number({ min: 0 }).optional(), bookedOn: isoDate().default(() => new Date().toISOString().slice(0, 10)),
  source: text(60).default('Front desk'), status: s.enum(STATUSES).default('Pending'), notes: text(300).default(''),
  reminder: Reminder.nullable().default(null), history: s.array(HistoryEntry).default([]),
  waiver: Waiver.optional()
});

const Offer = s.object({ date: isoDate(), time: time(), dentistId: id(), fromApptId: text(20).default(''), expires: s.number() });
export const WaitlistEntry = s.object({
  id: id(), patientId: id(), serviceId: s.string({ pattern: /^srv-\d+$/ }), dentistId: id().default('any'),
  days: s.array(s.number({ int: true, min: 0, max: 6 })).default([]), tod: s.enum(['AM', 'PM', 'Any']).default('Any'),
  addedAt: stamp(), status: s.enum(['Waiting', 'Offered', 'Booked', 'Removed']).default('Waiting'),
  offer: Offer.nullable().default(null),
  origin: s.object({ channel: text(60), by: text(120).default(''), reason: text(300).default('') }).default({ channel: 'Front desk', by: '', reason: '' }),
  log: s.array(s.object({ at: text(20), text: text(300) })).default([]),
  bookedAppt: text(20).optional()
});

export const Feedback = s.object({
  id: id(), patientId: id(), apptId: id(), dentistId: id(), rating: s.number({ int: true, min: 1, max: 5 }),
  liked: s.array(s.string()).default([]), recommend: s.boolean().default(false), comment: text(500).default(''),
  at: text(20), status: s.enum(['New', 'Reviewed']).default('New'), reply: text(1000).default(''), replyAt: text(20).default('')
});

export const PasswordRecord = s.object({
  alg: s.literal(PBKDF2_ALG), iter: s.number({ int: true, min: 100000 }),
  salt: s.string({ min: 16, max: 64 }), hash: s.string({ min: 40, max: 128 })
});

/** Unknown keys (notably any legacy plaintext `pw`) are stripped. */
export const User = s.object({
  id: id(), email: s.string({ pattern: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/ }), role: s.enum(['Admin', 'Receptionist', 'Patient']),
  name: s.string({ min: 1, max: 80 }), title: text(60).default(''), patientId: id().optional(), password: PasswordRecord
}).refine((u) => u.role !== 'Patient' || !!u.patientId, 'patient accounts must link a patient record');

export const ModelMeta = s.object({
  lastTrained: text(20).default(''), trainedOn: s.number({ int: true, min: 0 }).default(0),
  outcomesSince: s.number({ int: true, min: 0 }).default(0), algo: text(40).default('FastTree')
});

export const AuditEntry = s.object({ at: text(20), by: text(80).default('System'), text: text(400) });

export const Database = s.object({
  version: s.literal(SCHEMA_VERSION), generatedFor: isoDate(), rev: s.number({ int: true, min: 0 }).default(1),
  dentists: s.array(Dentist, { min: 1 }), services: s.array(Service, { min: 1 }), rules: Rules.default(() => Rules.parse({})),
  holidays: s.array(Holiday).default([]), users: s.array(User).default([]), patients: s.array(Patient).default([]),
  appts: s.array(Appointment).default([]), waitlist: s.array(WaitlistEntry).default([]), feedback: s.array(Feedback).default([]),
  model: ModelMeta.default(() => ModelMeta.parse({})), audit: s.array(AuditEntry, { max: 200 }).default([]),
  security: s.object({ accountsMac: s.string().default('') }).default({ accountsMac: '' })
});

/**
 * Cross-record integrity: removes records that point at entities that no longer exist,
 * which would otherwise surface as "cannot read properties of undefined" inside views.
 * Returns human-readable notes for everything it removed.
 */
export function enforceReferences(db) {
  const notes = [];
  const pids = new Set(db.patients.map((p) => p.id));
  const dids = new Set(db.dentists.map((d) => d.id));
  const keep = (list, ok, what) => {
    const out = list.filter(ok);
    if (out.length !== list.length) notes.push((list.length - out.length) + ' ' + what + ' removed (dangling reference)');
    return out;
  };
  const dedupe = (list, what) => {
    const seen = new Set();
    const out = list.filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
    if (out.length !== list.length) notes.push((list.length - out.length) + ' duplicate ' + what + ' removed');
    return out;
  };
  db.patients = dedupe(db.patients, 'patients');
  db.appts = dedupe(keep(db.appts, (a) => pids.has(a.patientId) && dids.has(a.dentistId), 'appointments'), 'appointments');
  const aids = new Set(db.appts.map((a) => a.id));
  db.waitlist = keep(db.waitlist, (w) => pids.has(w.patientId) && (w.dentistId === 'any' || dids.has(w.dentistId)), 'waitlist entries');
  db.feedback = keep(db.feedback, (f) => pids.has(f.patientId) && aids.has(f.apptId), 'feedback items');
  db.users = dedupe(keep(db.users, (u) => u.role !== 'Patient' || pids.has(u.patientId), 'patient logins'), 'accounts');
  const emails = new Set();
  db.users = db.users.filter((u) => { const e = u.email.toLowerCase(); if (emails.has(e)) { notes.push('Duplicate login ' + e + ' removed'); return false; } emails.add(e); return true; });
  return notes;
}
