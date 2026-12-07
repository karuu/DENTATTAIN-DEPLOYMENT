/**
 * Role-based access control.
 *
 * Roles map to explicit permissions; views, routes and every action handler ask `can()` rather
 * than comparing role strings, so a boundary is defined once here. Patient permissions are
 * ownership-scoped: a patient may only touch records whose patientId matches their own.
 *
 * NOTE: this runs in the browser, so it protects against UI mistakes, tampered storage and
 * crafted DOM events, not against a user rewriting the JavaScript itself. A production deployment
 * must enforce the same matrix on the server (see README → Security model).
 */
import { ageFromDob } from '../core/utils.js';

export const ROLES = Object.freeze({ ADMIN: 'Admin', RECEPTIONIST: 'Receptionist', PATIENT: 'Patient' });

export const P = Object.freeze({
  OPS_VIEW: 'ops:view',
  APPT_MANAGE: 'appointments:manage',
  PATIENTS_MANAGE: 'patients:manage',
  REMINDERS_SEND: 'reminders:send',
  WAITLIST_MANAGE: 'waitlist:manage',
  FEEDBACK_MANAGE: 'feedback:manage',
  ANALYTICS_VIEW: 'analytics:view',
  MODEL_MANAGE: 'model:manage',
  SETTINGS_MANAGE: 'settings:manage',
  DATA_RESET: 'data:reset',
  PORTAL: 'portal:use',
  OWN_APPOINTMENTS: 'own:appointments',
  OWN_WAITLIST: 'own:waitlist',
  OWN_FEEDBACK: 'own:feedback',
  OWN_PROFILE: 'own:profile',
  /** Changing consent/contact preferences. Withheld from minors: a guardian must do it at the clinic. */
  OWN_PROFILE_EDIT: 'own:profile:edit'
});

const STAFF_BASE = [P.OPS_VIEW, P.APPT_MANAGE, P.PATIENTS_MANAGE, P.REMINDERS_SEND, P.WAITLIST_MANAGE, P.FEEDBACK_MANAGE, P.ANALYTICS_VIEW];
const PATIENT_BASE = [P.PORTAL, P.OWN_APPOINTMENTS, P.OWN_WAITLIST, P.OWN_FEEDBACK, P.OWN_PROFILE, P.OWN_PROFILE_EDIT];

const GRANTS = Object.freeze({
  [ROLES.ADMIN]: new Set(STAFF_BASE.concat([P.MODEL_MANAGE, P.SETTINGS_MANAGE, P.DATA_RESET])),
  [ROLES.RECEPTIONIST]: new Set(STAFF_BASE),
  [ROLES.PATIENT]: new Set(PATIENT_BASE)
});
/** Permissions removed for patients under 18 (guardian-managed accounts such as Trisha Javier). */
const MINOR_DENY = new Set([P.OWN_PROFILE_EDIT]);

export class AuthorizationError extends Error {
  constructor(message) { super(message || 'You do not have permission to do that.'); this.name = 'AuthorizationError'; }
}

export const isStaffRole = (role) => role === ROLES.ADMIN || role === ROLES.RECEPTIONIST;

/**
 * @param user   the signed-in account (or null)
 * @param ctx    optional { patient } so minor restrictions can be evaluated
 */
export function can(user, perm, ctx) {
  if (!user || !GRANTS[user.role]) return false;
  if (!GRANTS[user.role].has(perm)) return false;
  if (user.role === ROLES.PATIENT && MINOR_DENY.has(perm) && ctx && ctx.patient && isMinorPatient(ctx.patient)) return false;
  return true;
}

export function isMinorPatient(p) {
  if (!p) return false;
  const age = p.dob ? ageFromDob(p.dob) : p.age;
  return age != null && age < 18;
}

/** True when `user` is the patient who owns `record` (anything with a patientId). */
export const owns = (user, record) => !!user && !!record && user.role === ROLES.PATIENT && !!user.patientId && record.patientId === user.patientId;

/** Staff with the given permission, or the owning patient with the matching own-scope permission. */
export function canActOn(user, record, staffPerm, ownPerm) {
  if (!record) return false;
  if (can(user, staffPerm)) return true;
  return !!ownPerm && can(user, ownPerm) && owns(user, record);
}

export function assertCan(ok, message) { if (!ok) throw new AuthorizationError(message); }

export const permissionsOf = (role) => Array.from(GRANTS[role] || []);
