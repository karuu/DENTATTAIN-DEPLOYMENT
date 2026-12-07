/**
 * Staff patient-feedback inbox.
 */
import { ui } from '../app/state.js';
import { esc, fmtDate, fmtStamp, sum } from '../core/utils.js';
import { apptById, apptShort, dentistShort, patientById } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { ring } from '../ui/charts.js';
import { pageHead, starsRO } from '../ui/components.js';
import { icon } from '../ui/icons.js';

export function viewFeedbackAdmin() {
  const pool = DB.feedback; const F = ui.fb;
  const list = pool.filter((f) => (F.filter === 'All' || f.status === F.filter) && (!F.rating || f.rating === F.rating)).sort((a, b) => b.at.localeCompare(a.at));
  const avg = pool.length ? sum(pool.map((f) => f.rating)) / pool.length : 0;
  const rec = pool.length ? Math.round(pool.filter((f) => f.recommend).length / pool.length * 100) : 0;
  const tags = {}; pool.forEach((f) => (f.liked || []).forEach((t) => { tags[t] = (tags[t] || 0) + 1; }));
  const newN = pool.filter((f) => f.status === 'New').length;
  let html = pageHead('Patient feedback', '<span class="row gap-6"><span class="sys-ok"><i></i>LIVE</span>new portal submissions appear here automatically</span>', '', 'Voice of patient');
  html += '<div class="grid g-4"><div class="card hud"><span class="eyebrow">Average rating</span><div class="row"><span class="val">' + avg.toFixed(1) + '</span>' + starsRO(Math.round(avg)) + '</div></div>' +
    '<div class="card hud"><span class="eyebrow">Responses</span><span class="val">' + pool.length + '</span><span class="lbl">' + newN + ' new, not yet reviewed</span></div>' +
    '<div class="card hud"><div class="hud-top"><div class="col gap-6"><span class="eyebrow">Would recommend</span><span class="val">' + rec + '<small>%</small></span></div>' + ring(rec, 'var(--chart-green)', 64) + '</div></div>' +
    '<div class="card col gap-6"><span class="eyebrow">Distribution</span>' + [5, 4, 3, 2, 1].map((r) => { const n = pool.filter((f) => f.rating === r).length; return '<div class="dist-row"><span>' + r + '★</span><div class="bar-track"><div class="bar-fill" style="width:' + (pool.length ? n / pool.length * 100 : 0) + '%;background:' + (r >= 4 ? 'var(--lo)' : r === 3 ? 'var(--md)' : 'var(--hi)') + '"></div></div><span class="right">' + n + '</span></div>'; }).join('') + '</div></div>';
  html += '<section class="card flush"><div class="card-head"><div class="row wrap"><div class="seg" role="tablist">' + ['All', 'New', 'Reviewed'].map((s) => '<button role="tab" data-a="fbFilter" data-v="' + s + '" aria-selected="' + (F.filter === s) + '">' + s + (s === 'New' ? ' <span class="mono faint">' + newN + '</span>' : '') + '</button>').join('') + '</div>' +
    [0, 5, 4, 3, 2, 1].map((r) => '<button class="chip" data-a="fbRating" data-v="' + r + '" aria-pressed="' + (F.rating === r) + '">' + (r ? r + ' ★' : 'Any rating') + '</button>').join('') + '</div>' +
    '<div class="row wrap small">' + Object.keys(tags).sort((a, b) => tags[b] - tags[a]).slice(0, 4).map((t) => '<span class="tag">' + esc(t) + ' · ' + tags[t] + '</span>').join('') + '</div></div>' +
    (list.length ? list.map((f) => {
      const a = apptById(f.apptId); const p = patientById(f.patientId);
      return '<article class="fb-item' + (f.status === 'New' ? ' new' : '') + '"><div class="row wrap">' + starsRO(f.rating) + '<b>' + esc(p ? p.name : 'Patient') + '</b><span class="small muted">' + (a ? esc(apptShort(a)) + ' with ' + dentistShort(a.dentistId) + ' · ' + fmtDate(a.date) : '') + '</span><span class="spacer"></span>' + (f.status === 'New' ? '<span class="pill info">NEW</span>' : '<span class="pill gray">REVIEWED</span>') + '<span class="xs muted mono">' + fmtStamp(f.at) + '</span></div>' +
        (f.comment ? '<p>' + esc(f.comment) + '</p>' : '<p class="muted small">No comment.</p>') +
        '<div class="row wrap gap-6">' + (f.liked || []).map((t) => '<span class="tag">' + esc(t) + '</span>').join('') + (f.recommend ? '<span class="tag">👍 Would recommend</span>' : '<span class="tag">Would not recommend</span>') + '</div>' +
        (f.reply ? '<div class="reply"><b>Clinic reply</b> · <span class="xs muted">' + fmtStamp(f.replyAt) + '</span><br>' + esc(f.reply) + '</div>' : '') +
        (F.replyFor === f.id ? '<form data-form="fbReply" data-id="' + f.id + '" class="col gap-6"><label class="sr-only" for="rp-' + f.id + '">Reply</label><textarea id="rp-' + f.id + '" name="reply" class="textarea" maxlength="400" placeholder="Write a reply the patient will see in their portal" required>' + esc(f.reply || '') + '</textarea><div class="row"><button class="btn sm primary" type="submit">Send reply</button><button class="btn sm ghost" type="button" data-a="fbReplyOpen" data-id="">Cancel</button></div></form>' :
          '<div class="row">' + (f.status === 'New' ? '<button class="btn xs" data-a="fbReviewed" data-id="' + f.id + '">' + icon('check', 14) + 'Mark reviewed</button>' : '') + '<button class="btn xs ghost" data-a="fbReplyOpen" data-id="' + f.id + '">' + (f.reply ? 'Edit reply' : 'Reply') + '</button></div>') + '</article>';
    }).join('') : '<div class="empty">No feedback matches these filters.</div>') + '</section>';
  return html;
}
