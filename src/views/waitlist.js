/**
 * Staff waitlist management.
 */
import { ui } from '../app/state.js';
import { TOD } from '../config/constants.js';
import { DOW, esc, fmtDate, fmtSpan, fmtTime, initials, pad, peso, stampToMs } from '../core/utils.js';
import { dentistShort, isMinor, patientById, patientName, svcById } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { bestSlotFor, freedSlots, wlMatches, wlPosition, wlSvcName } from '../domain/waitlist.js';
import { countdownEl, originBadge, pageHead } from '../ui/components.js';
import { icon } from '../ui/icons.js';

export function viewWaitlistAdmin() {
  const tab = ui.wl.tab; const slots = freedSlots();
  const counts = {}; ['Waiting', 'Offered', 'Booked', 'Removed'].forEach((s) => { counts[s] = DB.waitlist.filter((w) => w.status === s).length; });
  let html = pageHead('Waitlist', 'Predicting a no-show doesn’t fill the chair. Dispatch freed slots to the best-matched patients.', '<button class="btn primary" data-a="modal" data-m="addWaitlist">' + icon('plus', 16) + 'Add to waitlist</button>', 'Recovery engine');
  html += '<div class="well small row wrap"><span class="eyebrow">Three-step rule</span><span>1. Reminder sent</span><span class="faint">→</span><span>2. 24 h without reply</span><span class="faint">→</span><span>3. Front-desk call</span><span class="faint">→</span><span>Slot dispatched to the top match · offer held <b class="mono">24:00:00</b></span></div>';
  html += '<section class="card flush"><div class="card-head"><div><span class="eyebrow">Freed capacity</span><h2 class="mt-4">Open slots to fill <span class="mono faint">(' + slots.length + ')</span></h2></div><span class="small muted">Cancellations in the next 14 days</span></div>' +
    (slots.length ? '<div class="acards">' + slots.map((s) => {
      const m = wlMatches(s).slice(0, 3);
      return '<article class="acard"><div class="row"><span class="when grow"><b style="color:var(--ink)">' + fmtDate(s.date) + '</b> · ' + fmtTime(s.time) + '</span><span class="pill gray">' + dentistShort(s.dentistId) + '</span></div><span class="xs faint mono">Freed by ' + s.id + '</span>' +
        (m.length ? m.map((x, i) => '<div class="row small" style="padding-top:8px;border-top:1px solid var(--line)"><span class="grow" style="min-width:0"><b>' + (i + 1) + '. ' + esc(patientName(x.w.patientId)) + '</b><div class="xs muted ellipsis">' + esc(wlSvcName(x.w)) + ' · ' + x.why.slice(1).join(' · ') + '</div></span><span class="pill ' + (x.score >= 85 ? 'Low' : x.score >= 65 ? 'Medium' : 'gray') + '">' + x.score + '%</span><button class="btn xs primary" data-a="wlOffer" data-w="' + x.w.id + '" data-s="' + s.id + '">' + icon('zap', 12) + 'Dispatch</button></div>').join('') : '<span class="small muted">No compatible waitlist patients for this chair and service mix.</span>') + '</article>';
    }).join('') + '</div>' : '<div class="empty">No freed slots right now. Cancelled appointments appear here automatically.</div>') + '</section>';
  const list = DB.waitlist.filter((w) => w.status === tab).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  html += '<section class="card flush"><div class="card-head"><div class="seg" role="tablist">' + ['Waiting', 'Offered', 'Booked', 'Removed'].map((s) => '<button role="tab" data-a="wlTab" data-v="' + s + '" aria-selected="' + (tab === s) + '">' + s + ' <span class="mono faint">' + counts[s] + '</span></button>').join('') + '</div><span class="small muted">Ordered by time on list</span></div>' +
    (list.length ? '<div class="acards" style="grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr))">' + list.map((w) => {
      const p = patientById(w.patientId); const pos = wlPosition(w); const s = svcById(w.serviceId);
      const waited = Date.now() - stampToMs(w.addedAt); const best = w.status === 'Waiting' ? bestSlotFor(w, slots) : null;
      let foot = '';
      if (w.status === 'Waiting') foot = '<div class="compat"><div class="row xs"><span class="grow muted">' + (best ? 'Best freed slot · ' + fmtDate(best.s.date) + ' ' + fmtTime(best.s.time) + ' · ' + dentistShort(best.s.dentistId) : 'No compatible freed slot yet') + '</span><b style="color:' + (best ? (best.c.score >= 85 ? 'var(--lo)' : 'var(--md)') : 'var(--faint)') + '">' + (best ? best.c.score + '% Slot Compatibility' : '—') + '</b></div><div class="meter"><i style="width:' + (best ? best.c.score : 0) + '%;background:' + (best && best.c.score >= 85 ? 'var(--lo)' : 'var(--md)') + '"></i></div></div>' +
        '<div class="row wrap gap-6"><button class="btn sm primary" data-a="wlDispatch" data-w="' + w.id + '"' + (best ? '' : ' disabled') + '>' + icon('zap', 14) + 'Dispatch Instant Offer</button><span class="spacer"></span><button class="btn xs danger" data-a="wlRemove" data-w="' + w.id + '">Remove</button></div>';
      else if (w.status === 'Offered') foot = '<div class="well row"><div class="grow"><span class="xs muted">Offered · ' + fmtDate(w.offer.date) + ' ' + fmtTime(w.offer.time) + ' · ' + dentistShort(w.offer.dentistId) + '</span><div class="xs faint">Expires in</div></div>' + countdownEl(w.offer.expires) + '</div><div class="row wrap gap-6"><button class="btn xs success" data-a="wlAccept" data-w="' + w.id + '" data-by="staff">' + icon('check', 12) + 'Accepted by phone</button><button class="btn xs" data-a="wlDecline" data-w="' + w.id + '" data-by="staff">Declined</button></div>';
      else foot = '<span class="small muted">' + esc((w.log[w.log.length - 1] || {}).text || '') + '</span>';
      return '<article class="wl-card' + (w.status === 'Offered' ? ' offered' : '') + '"><div class="wl-id"><span class="avatar lg">' + initials(p.name) + '</span><div class="grow" style="min-width:0"><b>' + esc(p.name) + '</b><div class="xs mono faint">' + p.code + ' · ' + w.id + '</div></div>' + (w.status === 'Waiting' || w.status === 'Offered' ? '<span class="wl-rank">#' + pad(pos.pos) + '/' + pad(pos.of) + '</span>' : '') + '</div>' +
        '<div class="row wrap gap-6">' + originBadge(w.origin) + '<span class="pill cyan">' + icon('clock', 11) + ' WAITING ' + fmtSpan(waited).toUpperCase() + '</span>' + (isMinor(p) ? '<span class="pill violet">MINOR</span>' : '') + '</div>' +
        '<div class="small"><b>' + esc(wlSvcName(w)) + '</b> <span class="mono" style="color:var(--cyan)">' + (s ? peso(s.fee) : '') + '</span><div class="xs muted">' + (w.dentistId === 'any' ? 'Any dentist' : dentistShort(w.dentistId)) + ' · ' + w.days.map((d) => DOW[d]).join(', ') + ' · ' + TOD[w.tod] + '</div><div class="xs faint mt-4">“' + esc(w.origin.reason) + '”</div></div>' + foot + '</article>';
    }).join('') + '</div>' : '<div class="empty">No ' + tab.toLowerCase() + ' entries.</div>') + '</section>';
  return html;
}
