/**
 * Risk-ordered reminder queue (carousel).
 */
import { levelOf, riskOf } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { CLINIC, RISK_PLAN } from '../config/constants.js';
import { clamp, daysBetween, esc, fmtDate, fmtStamp, fmtTime, pad, todayISO } from '../core/utils.js';
import { apptById, apptLabel, apptShort, dentistById, patientById, patientName } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { currentUser } from '../security/auth.js';
import { ring, tipAttr } from '../ui/charts.js';
import { alertBox, levelColor, pageHead } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { reminderItems } from '../ui/shell.js';

export function rqList() {
  const R = ui.rq;
  const items = reminderItems().map((a) => a.id);
  Object.keys(R.handled).forEach((id) => { if (items.indexOf(id) < 0 && apptById(id)) items.push(id); });
  items.forEach((id) => { if (R.rank[id] == null) R.rank[id] = riskOf(apptById(id)).pct; });
  const lvl = (id) => levelOf(R.rank[id]);
  return items.map(apptById).filter(Boolean).filter((a) => R.lane === 'All' || lvl(a.id) === R.lane)
    .sort((a, b) => (R.rank[b.id] - R.rank[a.id]) || a.id.localeCompare(b.id)).map((a) => ({ a: a, level: lvl(a.id), pct: R.rank[a.id], done: R.handled[a.id] || null }));
}

export function rqDraft(a, ch) {
  const p = patientById(a.patientId); const d = dentistById(a.dentistId);
  const when = fmtDate(a.date) + ' at ' + fmtTime(a.time); const what = apptShort(a).toLowerCase();
  if (ch === 'Email') return 'Subject: Reminder: your dental appointment on ' + fmtDate(a.date) + '\n\nHi ' + p.first + ',\n\nThis is a friendly reminder of your visit (' + apptLabel(a) + ') with ' + d.name + ' on ' + when + ' at ' + CLINIC.name + ', Molino Blvd., Bacoor.\n\nPlease reply to confirm, or call ' + CLINIC.landline + ' to reschedule.\n\nSee you soon!\n' + CLINIC.name;
  if (ch === 'Call') return 'Call script: Hi ' + p.first + ', this is ' + (currentUser() ? currentUser().name.split(' ')[0] : 'the front desk') + ' from ' + CLINIC.name + '. Calling to confirm your ' + what + ' with ' + d.short + ' on ' + when + '. Will you be able to make it?';
  return 'Ngiti Dental: Hi ' + p.first + '! Reminder of your ' + what + ' with ' + d.short + ' on ' + when + '. Reply 1 to confirm, 2 to reschedule. Info: ' + CLINIC.mobile;
}

export function viewReminders() {
  const R = ui.rq; const list = rqList();
  const all = reminderItems(); const lanes = ['High', 'Medium', 'Low'].map((l) => [l, all.filter((a) => riskOf(a).level === l).length]);
  R.idx = clamp(R.idx, 0, list.length);
  const doneN = list.filter((x) => x.done).length;
  const hiPending = all.filter((a) => riskOf(a).level === 'High');
  let html = pageHead('Reminder queue', 'One patient at a time, highest risk first. Use ← → keys or the Next button.',
    '<button class="btn primary" data-a="rqSendHigh"' + (hiPending.length ? '' : ' disabled') + '>' + icon('send', 16) + 'Send all high-risk (' + hiPending.length + ')</button>', 'Outreach');
  html += '<section class="card rq-box" aria-roledescription="carousel" aria-label="Reminder queue">' +
    '<div class="row wrap" style="justify-content:space-between"><div class="lane-tabs" role="group" aria-label="Risk lane">' +
    '<button class="lane" data-a="rqLane" data-v="All" aria-pressed="' + (R.lane === 'All') + '">All lanes · ' + all.length + '</button>' +
    lanes.map((l) => '<button class="lane" data-a="rqLane" data-v="' + l[0] + '" aria-pressed="' + (R.lane === l[0]) + '"><span class="sw" style="background:' + levelColor(l[0]) + '"></span>' + l[0] + ' · ' + l[1] + '</button>').join('') + '</div>' +
    '<div class="rq-nav"><button class="btn sm" data-a="rqGo" data-n="-1"' + (R.idx <= 0 ? ' disabled' : '') + ' aria-label="Previous patient">' + icon('chevL', 16) + 'Prev</button><span class="pos" aria-live="polite">' + (R.idx < list.length ? pad(R.idx + 1) + ' / ' + pad(list.length) : 'DONE') + '</span><button class="btn sm primary" data-a="rqGo" data-n="1"' + (R.idx >= list.length ? ' disabled' : '') + ' aria-label="Next patient">Next' + icon('chevR', 16) + '</button></div></div>' +
    '<div class="rq-progress"><div class="rq-steps" role="tablist" aria-label="Queue progress">' + list.map((x, i) => '<button role="tab" class="' + x.level + (x.done ? ' done' : '') + (i === R.idx ? ' cur' : '') + '" data-a="rqJump" data-i="' + i + '" aria-selected="' + (i === R.idx) + '"' + tipAttr('<b>' + (i + 1) + '. ' + esc(patientName(x.a.patientId)) + '</b><br>' + x.level + ' ' + x.pct + '%' + (x.done ? '<br>' + esc(x.done) : '')) + ' aria-label="Step ' + (i + 1) + ': ' + esc(patientName(x.a.patientId)) + ', ' + x.level + ' risk' + (x.done ? ', ' + esc(x.done) : '') + '"></button>').join('') + '</div>' +
    '<div class="row small muted"><span class="mono">' + doneN + ' / ' + list.length + ' handled this session</span><span class="spacer"></span><span class="legend xs"><span><i style="background:var(--hi)"></i>High</span><span><i style="background:var(--md)"></i>Medium</span><span><i style="background:var(--lo)"></i>Low</span></span></div></div>';
  const slides = list.map((x, i) => {
    const a = x.a; const p = patientById(a.patientId); const d = dentistById(a.dentistId);
    const dr = R.drafts[a.id] || {}; const ch = dr.channel || (p.smsConsent ? 'SMS' : 'Email');
    const msg = dr.msg != null ? dr.msg : rqDraft(a, ch);
    const days = daysBetween(todayISO(), a.date);
    const hidden = i !== R.idx ? ' aria-hidden="true" inert' : '';
    return '<div class="rq-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' of ' + list.length + '"' + hidden + '><div class="rq-card ' + x.level + '">' +
      '<div class="col gap-16"><div class="row top"><div class="grow col gap-4"><span class="eyebrow">' + x.level + ' risk lane · ' + pad(i + 1) + '/' + pad(list.length) + '</span><h2 style="font-size:21px">' + esc(p.name) + '</h2>' +
      '<span class="muted small">' + esc(apptLabel(a)) + ' · ' + fmtDate(a.date) + ' · ' + fmtTime(a.time) + ' · ' + esc(d.short) + '</span><span class="small mono faint">' + esc(p.phone) + ' · ' + esc(p.email) + '</span></div>' +
      '<div class="col" style="align-items:flex-end">' + ring(x.pct, levelColor(x.level), 72, x.pct + '%') + '<span class="xs muted">' + (days === 0 ? 'Visit today' : days === 1 ? 'Visit tomorrow' : 'In ' + days + ' days') + '</span></div></div>' +
      (x.done ? alertBox('ok', '<b>' + esc(x.done) + '</b>. Use Next to continue.') : '') +
      '<div class="well col gap-6"><span class="eyebrow">Plan for ' + x.level.toLowerCase() + ' risk</span>' + RISK_PLAN[x.level].map((s) => '<span class="small row gap-6">' + icon('check', 14) + esc(s) + '</span>').join('') + '</div>' +
      '<div class="field"><span class="label" id="ch-' + a.id + '">Channel</span><div class="seg" role="radiogroup" aria-labelledby="ch-' + a.id + '">' +
      ['SMS', 'Email', 'Call'].map((c) => '<button type="button" role="radio" data-a="rqChannel" data-id="' + a.id + '" data-v="' + c + '" aria-checked="' + (ch === c) + '" aria-pressed="' + (ch === c) + '"' + (c === 'SMS' && !p.smsConsent ? ' disabled title="No SMS consent on file"' : '') + '>' + c + '</button>').join('') + '</div>' +
      (!p.smsConsent ? '<span class="hint">' + icon('lock', 13) + ' No SMS consent on file, so this patient is routed to email only (RA 10173).</span>' : '') + '</div>' +
      '<div class="field"><label for="rq-msg-' + a.id + '">' + (ch === 'Call' ? 'Call script' : 'Message') + '</label><textarea id="rq-msg-' + a.id + '" class="textarea" rows="5" data-in="rqMsg" data-id="' + a.id + '"' + (x.done ? ' disabled' : '') + '>' + esc(msg) + '</textarea><span class="hint mono" id="rq-cnt-' + a.id + '">' + msg.length + ' chars' + (ch === 'SMS' ? ' · ' + Math.ceil(msg.length / 160) + ' SMS segment' + (msg.length > 160 ? 's' : '') : '') + '</span></div>' +
      '<div class="row wrap">' + (ch === 'Call' ? '<button class="btn primary" data-a="rqAct" data-id="' + a.id + '" data-v="called"' + (x.done ? ' disabled' : '') + '>' + icon('phone', 16) + 'Log call made</button>' : '<button class="btn primary" data-a="rqAct" data-id="' + a.id + '" data-v="sent"' + (x.done ? ' disabled' : '') + '>' + icon('send', 16) + 'Send ' + ch + '</button>') +
      '<button class="btn success" data-a="rqAct" data-id="' + a.id + '" data-v="confirmed"' + (x.done ? ' disabled' : '') + '>' + icon('check', 16) + 'Patient confirmed</button><button class="btn ghost" data-a="rqAct" data-id="' + a.id + '" data-v="skipped"' + (x.done ? ' disabled' : '') + '>Skip</button><span class="spacer"></span><button class="link-btn small" data-a="openAppt" data-id="' + a.id + '">Why ' + x.pct + '%?</button></div></div>' +
      '<div class="col" style="align-items:center;justify-content:center"><div class="phone" aria-label="Message preview"><div class="scr"><span class="from">' + (ch === 'Email' ? 'EMAIL → ' + esc(p.email) : ch === 'Call' ? 'CALL → ' + esc(p.phone) : 'SMS → ' + esc(p.phone)) + '</span><div class="bubble' + (ch === 'Email' ? ' email' : '') + '" id="rq-prev-' + a.id + '">' + esc(msg) + '</div>' + (x.done ? '<span class="from" style="color:var(--lo)">✓ ' + esc(x.done) + '</span>' : '') + '</div></div><span class="xs muted mt-8 mono">GATEWAY · SEMAPHORE SMS (SIMULATED)</span></div>' +
      '</div></div>';
  });
  const okN = list.filter((x) => x.done && !/Skipped/.test(x.done)).length;
  slides.push('<div class="rq-slide" role="group" aria-label="Queue complete"' + (R.idx !== list.length ? ' aria-hidden="true" inert' : '') + '><div class="rq-card" style="grid-template-columns:1fr;text-align:center;justify-items:center;padding:40px">' + ring(list.length ? doneN / list.length * 100 : 100, 'var(--chart-green)', 96) + '<h2 style="font-size:21px">' + (list.length ? 'End of the queue' : 'Queue is empty') + '</h2>' +
    '<p class="muted">' + (list.length ? okN + ' reminders sent or calls logged, ' + (doneN - okN) + ' skipped, ' + (list.length - doneN) + ' still waiting.' : 'No reminders are due in the next 7 days. Nice work!') + '</p><div class="row">' + (list.length ? '<button class="btn" data-a="rqJump" data-i="0">' + icon('chevL', 16) + 'Back to first</button>' : '') + '<a class="btn primary" href="#/app/dashboard">Go to dashboard</a></div></div></div>');
  html += '<div class="rq-viewport"><div class="rq-track" id="rq-track" style="transform:translateX(-' + (R.idx * 100) + '%)">' + slides.join('') + '</div></div></section>';
  const log = DB.appts.filter((a) => a.reminder && a.reminder.log).sort((a, b) => b.reminder.at.localeCompare(a.reminder.at)).slice(0, 8);
  if (log.length) html += '<section class="card flush"><div class="card-head"><h2>Recently handled</h2></div>' + log.map((a) => '<div class="list-row"><span class="grow"><b>' + esc(patientName(a.patientId)) + '</b> · <span class="small muted">' + esc(a.reminder.log) + '</span></span><span class="small muted mono">' + fmtStamp(a.reminder.at) + '</span></div>').join('') + '</section>';
  return html;
}
