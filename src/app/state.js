/**
 * Transient UI state (never persisted).
 */
export const ui = {
  login: { err: null, email: '', reset: false, busy: false, lockUntil: 0 },
  reg: { errors: {} },
  appt: { tab: 'All', q: '', risk: 'All', range: 'Upcoming', sort: 'date', dir: 1, page: 0 },
  pat: { q: '', sort: 'name' },
  rq: { lane: 'All', idx: 0, drafts: {}, handled: {}, rank: {} },
  wk: { offset: 0, sel: null },
  an: { slide: 0, animFrom: null, dentist: 'all', weeks: 8, feat: 0 },
  fb: { filter: 'All', rating: 0, draft: { apptId: '', rating: 0, liked: [], recommend: '', comment: '' }, errors: {}, replyFor: null },
  wl: { tab: 'Waiting' },
  review: { sel: {}, selUp: {}, showAllUp: false },
  svc: { showArchived: true, focus: null },
  acct: { tab: 'feedback' },
  booking: null,
  drawer: null, modal: null, navOpen: false,
  model: { training: false, progress: 0 }
};
