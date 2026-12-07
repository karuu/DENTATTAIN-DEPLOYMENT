/**
 * Authorization policy for every UI-triggered handler (click actions, inputs, changes, forms).
 *
 * The event layer looks up the handler's rule here *before* running it. Unknown handlers are
 * denied (fail-closed), so adding a handler without a rule cannot silently open a hole.
 * Rules receive (user, dataset/element) and return true to allow.
 */
import { apptById, patientById } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { P, can, canActOn, owns } from '../security/rbac.js';
import { ui } from './state.js';

const PUBLIC = () => true;
const SIGNED_IN = (u) => !!u;
const SIGNED_OUT = (u) => !u;
const perm = (p) => (u) => can(u, p);
const apptAccess = (id) => (u) => canActOn(u, apptById(id), P.APPT_MANAGE, P.OWN_APPOINTMENTS);
const ownWaitlist = (id, staffPerm) => (u) => canActOn(u, DB.waitlist.find((w) => w.id === id), staffPerm, P.OWN_WAITLIST);
/** Booking wizard: staff drafts need appointment rights; patient drafts must be for the patient themself. */
const booking = (u) => {
  const b = ui.booking;
  if (!b) return false;
  return b.mode === 'staff' ? can(u, P.APPT_MANAGE) : (can(u, P.OWN_APPOINTMENTS) && !!u && b.patientId === u.patientId);
};
const MODALS = {
  privacy: PUBLIC, rights: PUBLIC,
  addPatient: perm(P.PATIENTS_MANAGE), addWaitlist: perm(P.WAITLIST_MANAGE), reset: perm(P.DATA_RESET)
};
const openModal = (u) => !ui.modal || !ui.modal.id || apptAccess(ui.modal.id)(u);

export const ACTION_RULES = {
  // shell & public
  logout: SIGNED_IN, toggleNav: SIGNED_IN, closeOverlay: PUBLIC, printPage: PUBLIC, retryRender: PUBLIC,
  modal: (u, d) => !!MODALS[d.m] && MODALS[d.m](u),
  loginView: SIGNED_OUT, demoFill: SIGNED_OUT,
  resetData: perm(P.DATA_RESET), resetConfirm: perm(P.DATA_RESET),
  // booking
  newBooking: perm(P.APPT_MANAGE), ptBook: perm(P.OWN_APPOINTMENTS),
  ptReschedule: (u, d) => can(u, P.OWN_APPOINTMENTS) && owns(u, apptById(d.id)),
  bkCat: booking, bkSvc: booking, bkDentist: booking, bkNext: booking, bkBack: booking, bkMonth: booking, bkDate: booking, bkTime: booking, bkSubmit: booking,
  // appointments
  openAppt: (u, d) => apptAccess(d.id)(u), openPatient: perm(P.PATIENTS_MANAGE),
  receipt: (u, d) => apptAccess(d.id)(u),
  setStatus: perm(P.APPT_MANAGE),
  cancelAppt: (u, d) => apptAccess(d.id)(u), cancelReason: openModal, cancelConfirm: openModal,
  ptConfirm: (u, d) => can(u, P.OWN_APPOINTMENTS) && owns(u, apptById(d.id)),
  wkSel: perm(P.OPS_VIEW), wkNav: perm(P.OPS_VIEW), apptFilterDay: perm(P.OPS_VIEW),
  apptSort: perm(P.OPS_VIEW), apptTab: perm(P.OPS_VIEW), apptRange: perm(P.OPS_VIEW), apptRisk: perm(P.OPS_VIEW), apptMore: perm(P.OPS_VIEW),
  revBulk: perm(P.APPT_MANAGE), revBulkConfirm: perm(P.APPT_MANAGE), revShowAll: perm(P.APPT_MANAGE),
  // reminders
  rqLane: perm(P.REMINDERS_SEND), rqGo: perm(P.REMINDERS_SEND), rqJump: perm(P.REMINDERS_SEND), rqChannel: perm(P.REMINDERS_SEND), rqAct: perm(P.REMINDERS_SEND), rqSendHigh: perm(P.REMINDERS_SEND),
  // waitlist
  wlTab: perm(P.WAITLIST_MANAGE), wlOffer: perm(P.WAITLIST_MANAGE), wlDispatch: perm(P.WAITLIST_MANAGE),
  wlAccept: (u, d) => (d.by === 'staff' ? can(u, P.WAITLIST_MANAGE) : ownWaitlist(d.w, null)(u)),
  wlDecline: (u, d) => (d.by === 'staff' ? can(u, P.WAITLIST_MANAGE) : ownWaitlist(d.w, null)(u)),
  wlRemove: (u, d) => ownWaitlist(d.w, P.WAITLIST_MANAGE)(u),
  wlJoinFrom: perm(P.OWN_WAITLIST), wjDentist: perm(P.OWN_WAITLIST), wjDay: perm(P.OWN_WAITLIST), wjTod: perm(P.OWN_WAITLIST), wjSubmit: perm(P.OWN_WAITLIST),
  // feedback
  fbFilter: perm(P.FEEDBACK_MANAGE), fbRating: perm(P.FEEDBACK_MANAGE), fbReviewed: perm(P.FEEDBACK_MANAGE), fbReplyOpen: perm(P.FEEDBACK_MANAGE),
  fbStart: perm(P.OWN_FEEDBACK), fbStar: perm(P.OWN_FEEDBACK), fbTag: perm(P.OWN_FEEDBACK), fbRec: perm(P.OWN_FEEDBACK), fbSubmit: perm(P.OWN_FEEDBACK),
  // portal account
  acctTab: perm(P.PORTAL), ptDataRequest: perm(P.OWN_PROFILE),
  // analytics & model
  anDentist: perm(P.ANALYTICS_VIEW), anWeeks: perm(P.ANALYTICS_VIEW), anSlide: perm(P.ANALYTICS_VIEW), anGo: perm(P.ANALYTICS_VIEW), anFeat: perm(P.ANALYTICS_VIEW),
  retrain: perm(P.MODEL_MANAGE),
  // settings
  setDay: perm(P.SETTINGS_MANAGE), setCat: perm(P.SETTINGS_MANAGE), delLeave: perm(P.SETTINGS_MANAGE),
  svcAdd: perm(P.SETTINGS_MANAGE), svcArchive: perm(P.SETTINGS_MANAGE), svcDelete: perm(P.SETTINGS_MANAGE), svcDeleteConfirm: perm(P.SETTINGS_MANAGE)
};

export const INPUT_RULES = {
  loginEmail: SIGNED_OUT,
  apptQ: perm(P.OPS_VIEW), patQ: perm(P.OPS_VIEW),
  bkNotes: booking, wvG: booking, wvSignName: booking,
  wjNote: perm(P.OWN_WAITLIST), cancelNote: openModal, fbComment: perm(P.OWN_FEEDBACK),
  rqMsg: perm(P.REMINDERS_SEND), thHigh: perm(P.MODEL_MANAGE), thMed: perm(P.MODEL_MANAGE)
};

export const CHANGE_RULES = {
  bkPatient: (u) => booking(u) && can(u, P.APPT_MANAGE), bkConfirmed: (u) => booking(u) && can(u, P.APPT_MANAGE),
  bkDateInput: booking, wvCond: booking, wvNone: booking, wvAck: booking, wvGRel: booking, wvGConsent: booking, wvSign: booking,
  revAll: perm(P.APPT_MANAGE), revSel: perm(P.APPT_MANAGE), revAllUp: perm(P.APPT_MANAGE), revSelUp: perm(P.APPT_MANAGE),
  thHigh: perm(P.MODEL_MANAGE), thMed: perm(P.MODEL_MANAGE),
  dentField: perm(P.SETTINGS_MANAGE), ruleField: perm(P.SETTINGS_MANAGE), svcField: perm(P.SETTINGS_MANAGE), svcActive: perm(P.SETTINGS_MANAGE), svcShowArchived: perm(P.SETTINGS_MANAGE),
  resetKeep: perm(P.DATA_RESET),
  wjSvc: perm(P.OWN_WAITLIST), fbAppt: perm(P.OWN_FEEDBACK),
  ptSms: (u) => can(u, P.OWN_PROFILE_EDIT, { patient: u && patientById(u.patientId) })
};

export const FORM_RULES = {
  login: SIGNED_OUT, reset: SIGNED_OUT, register: SIGNED_OUT,
  fbReply: perm(P.FEEDBACK_MANAGE), addLeave: perm(P.SETTINGS_MANAGE),
  addPatient: perm(P.PATIENTS_MANAGE), addWaitlist: perm(P.WAITLIST_MANAGE)
};

/** @returns {boolean} whether `user` may run handler `name` of the given kind. Fail-closed. */
export function authorize(kind, name, user, data) {
  const table = kind === 'action' ? ACTION_RULES : kind === 'input' ? INPUT_RULES : kind === 'change' ? CHANGE_RULES : FORM_RULES;
  const rule = Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null;
  if (!rule) return false;
  try { return !!rule(user, data || {}); } catch (e) { return false; }
}
