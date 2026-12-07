/**
 * Staff dashboard: KPIs, chair utilization, triage queue and risk heatmap.
 */
import { riskOf } from '../analytics/client.js';
import { ui } from '../app/state.js';
import { DOW, MON, addDays, dateTime, dow, esc, fmtDate, fmtDateLong, fmtMins, fmtTime, fromMin, parseISO, peso, sum, toMin, todayISO, weekStart } from '../core/utils.js';
import { apptFee, apptLabel, apptShort, dentistShort, holidayOn, leaveOn, patientById, patientName } from '../data/selectors.js';
import { DB } from '../data/store.js';
import { coveredTimes, slotTimesFor } from '../domain/scheduling.js';
import { currentUser } from '../security/auth.js';
import { donut, ring, sparkline, tipAttr } from '../ui/charts.js';
import { dAvatar, levelColor, pageHead, riskPill, statusTag } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { countPendingReview } from '../ui/shell.js';

export function weekOverview() {
  const base = dow(todayISO()) === 0 ? addDays(todayISO(), 1) : todayISO();
  const ws = addDays(weekStart(base), ui.wk.offset * 7); const days = [0, 1, 2, 3, 4, 5].map((k) => addDays(ws, k));
  let g = '<div class="wk" style="grid-template-columns:86px repeat(6,minmax(0,1fr))"><span></span>' + days.map((d) => '<span class="hd' + (d === todayISO() ? ' today' : '') + '">' + DOW[dow(d)].toUpperCase() + '<small>' + MON[parseISO(d).getMonth()] + ' ' + parseISO(d).getDate() + '</small></span>').join('');
  let sel = null;
  DB.dentists.forEach((dn) => {
    g += '<span class="rl">' + esc(dn.short) + '</span>';
    days.forEach((d) => {
      const key = dn.id + '|' + d; const hol = holidayOn(d); const lv = leaveOn(dn, d);
      if (hol || lv || !dn.days.includes(dow(d))) { g += '<span class="cell off" title="' + esc(hol ? hol.name : lv ? 'On leave' : 'Not in clinic') + '">' + (hol ? 'Holiday' : lv ? 'Leave' : 'Off') + '</span>'; return; }
      const list = DB.appts.filter((a) => a.dentistId === dn.id && a.date === d && a.status !== 'Cancelled');
      const hi = list.filter((a) => riskOf(a).level === 'High' && (a.status === 'Pending' || a.status === 'Confirmed')).length;
      const on = ui.wk.sel === key; if (on) sel = { dn: dn, d: d, list: list, hi: hi };
      g += '<button class="cell' + (hi ? ' h' + Math.min(hi, 3) : '') + '" data-a="wkSel" data-k="' + key + '" aria-pressed="' + on + '" aria-label="' + esc(dn.short + ', ' + fmtDate(d) + ': ' + list.length + ' booked, ' + hi + ' high risk') + '"' + tipAttr('<b>' + esc(dn.short) + ' · ' + fmtDate(d) + '</b><br>' + list.length + ' of ' + dn.cap + ' booked<br>' + hi + ' high-risk') + '>' + list.length + '<small>' + (hi ? hi + ' high' : 'booked') + '</small></button>';
    });
  });
  g += '</div>';
  const detail = sel ? '<div class="well small row"><span class="grow"><b>' + esc(sel.dn.short) + ' · ' + fmtDate(sel.d) + '</b> · ' + sel.list.length + ' booked, ' + sel.hi + ' high-risk</span><button class="link-btn" data-a="apptFilterDay" data-d="' + sel.d + '">View</button></div>' : '<div class="xs muted">Cell colour intensity = number of high-risk visits. Select a cell to drill in.</div>';
  return '<section class="card col" aria-labelledby="wk-h"><div class="card-head"><div><span class="eyebrow">Risk heatmap</span><h2 id="wk-h" class="mt-4">Week overview</h2></div><div class="row gap-4"><button class="icon-btn" data-a="wkNav" data-n="-1" aria-label="Previous week" style="width:32px;height:32px">' + icon('chevL', 16) + '</button><span class="small b nowrap mono">' + fmtDate(days[0]).slice(5) + ' – ' + fmtDate(days[5]).slice(5) + '</span><button class="icon-btn" data-a="wkNav" data-n="1" aria-label="Next week" style="width:32px;height:32px">' + icon('chevR', 16) + '</button></div></div>' + g + detail + '</section>';
}

/** Chair utilization for one dentist on one day: booked chair minutes vs open chair minutes. */
export function chairDay(dn, iso) {
  const slots = slotTimesFor(dn, iso); const closed = !slots.length || holidayOn(iso) || leaveOn(dn, iso);
  const list = DB.appts.filter((a) => a.dentistId === dn.id && a.date === iso && a.status !== 'Cancelled').sort((a, b) => a.time.localeCompare(b.time));
  const cov = {}; list.forEach((a) => coveredTimes(a).forEach((t) => { cov[t] = (cov[t] === 'hr' || (riskOf(a).level === 'High' && a.status !== 'Completed' && a.status !== 'No-show')) ? 'hr' : 'on'; }));
  const used = slots.filter((t) => cov[t]).length;
  return { closed: closed, slots: slots, list: list, cov: cov, pct: slots.length ? used / slots.length * 100 : 0, mins: used * 30, avail: slots.length * 30, hi: list.filter((a) => riskOf(a).level === 'High' && (a.status === 'Pending' || a.status === 'Confirmed')).length };
}

export function chairHud() {
  const t = todayISO(); const now = Date.now();
  return '<section class="card col" aria-labelledby="ch-h"><div class="card-head"><div><span class="eyebrow">Chair utilization · today</span><h2 id="ch-h" class="mt-4">Live chair capacity</h2></div><span class="pill cyan">' + icon('activity', 12) + ' ' + fmtTime(fromMin(new Date().getHours() * 60 + Math.floor(new Date().getMinutes() / 30) * 30)) + '</span></div>' +
    DB.dentists.map((dn) => {
      const c = chairDay(dn, t);
      if (c.closed) { let nx = addDays(t, 1); for (let k = 0; k < 14 && (!slotTimesFor(dn, nx).length || holidayOn(nx) || leaveOn(dn, nx)); k++) nx = addDays(nx, 1); return '<div class="chair">' + ring(0, dn.color, 74, 'OFF') + '<div class="col gap-4"><div class="row">' + dAvatar(dn) + '<div><b>' + esc(dn.name) + '</b><div class="xs muted">' + esc(leaveOn(dn, t) ? 'On leave today' : holidayOn(t) ? 'Clinic holiday' : 'Not in clinic today') + ' · next in ' + fmtDate(nx) + '</div></div></div></div></div>'; }
      const next = c.list.find((a) => dateTime(a.date, a.time).getTime() > now && a.status !== 'Cancelled');
      return '<div class="chair">' + ring(c.pct, dn.color, 74) + '<div class="col gap-6" style="min-width:0"><div class="row">' + dAvatar(dn) + '<div class="grow" style="min-width:0"><b>' + esc(dn.name) + '</b><div class="xs muted ellipsis">' + (next ? 'Next: ' + fmtTime(next.time) + ' · ' + esc(patientName(next.patientId)) + ' · ' + esc(apptShort(next)) : 'No more patients today') + '</div></div>' + (c.hi ? '<span class="pill High pulse">' + c.hi + ' HIGH</span>' : '') + '</div>' +
        '<div class="stats"><div><b>' + c.list.length + '<span class="faint" style="font-size:12px">/' + dn.cap + '</span></b><span>Patients</span></div><div><b>' + fmtMins(c.mins) + '</b><span>Booked chair</span></div><div><b>' + fmtMins(Math.max(0, c.avail - c.mins)) + '</b><span>Open chair</span></div></div>' +
        '<div class="chair-track" aria-hidden="true">' + c.slots.map((s, i) => (i && toMin(s) - toMin(c.slots[i - 1]) > 30 ? '<i class="lunch"></i>' : '') + '<i class="' + (c.cov[s] || '') + '"' + tipAttr(fmtTime(s) + (c.cov[s] ? (c.cov[s] === 'hr' ? ' · high-risk visit' : ' · booked') : ' · open')) + '></i>').join('') + '</div></div></div>';
    }).join('') + '<div class="legend xs"><span><i style="background:var(--primary-2)"></i>Booked</span><span><i style="background:var(--hi)"></i>High-risk</span><span><i style="background:var(--fill-2)"></i>Open</span></div></section>';
}

export function viewDashboard() {
  const u = currentUser(); const t = todayISO();
  const all = DB.appts;
  const today = all.filter((a) => a.date === t && a.status !== 'Cancelled').sort((a, b) => a.time.localeCompare(b.time));
  const conf = today.filter((a) => a.status === 'Confirmed' || a.status === 'Completed').length;
  const ws = weekStart(dow(t) === 0 ? addDays(t, 1) : t);
  const week = all.filter((a) => a.date >= t && a.date <= addDays(ws, 5) && (a.status === 'Pending' || a.status === 'Confirmed'));
  const weekHi = week.filter((a) => riskOf(a).level === 'High');
  const pendRev = countPendingReview();
  const last30 = all.filter((a) => a.date < t && a.date >= addDays(t, -30) && (a.status === 'Completed' || a.status === 'No-show'));
  const nsr = last30.length ? last30.filter((a) => a.status === 'No-show').length / last30.length * 100 : 0;
  const wks = []; for (let k = 7; k >= 0; k--) wks.push(addDays(weekStart(t), -7 * k));
  const wkN = wks.map((s) => { const xs = all.filter((a) => a.date >= s && a.date <= addDays(s, 6) && a.date < t && (a.status === 'Completed' || a.status === 'No-show')); return xs.length ? Math.round(xs.filter((a) => a.status === 'No-show').length / xs.length * 100) : 0; });
  const dayVol = []; for (let k = 13; k >= 0; k--) { const d = addDays(t, -k); dayVol.push({ d: d, n: all.filter((a) => a.date === d && a.status !== 'Cancelled').length }); }
  const revToday = sum(today.map(apptFee));
  const hour = new Date().getHours();
  let html = pageHead((hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') + ', ' + esc(u.name.split(' ')[0]), fmtDateLong(t) + ' · clinic-wide operations',
    '<a class="btn" href="#/app/reminders">' + icon('msg', 16) + 'Reminder queue</a><a class="btn primary" href="#/app/book" data-a="newBooking">' + icon('plus', 16) + 'New appointment</a>', 'Mission control');
  const hud = (href, label, val, sub, viz) => '<section class="card hud"><a class="cover" href="' + href + '" aria-label="' + esc(label) + '"></a><div class="hud-top"><div class="col gap-6"><span class="eyebrow">' + label + '</span><span class="val">' + val + '</span><span class="lbl">' + sub + '</span></div>' + (viz.ring || '') + '</div>' + (viz.spark || '') + '</section>';
  html += '<div class="grid g-4">' +
    hud('#/app/appointments', 'Today’s visits', today.length + '<small>' + peso(revToday) + '</small>', conf + ' of ' + today.length + ' confirmed', { ring: ring(today.length ? conf / today.length * 100 : 0, 'var(--chart-blue)', 70) , spark: sparkline(dayVol.map((x) => x.n), 'var(--chart-blue)', dayVol.map((x) => '<b>' + fmtDate(x.d) + '</b><br>' + x.n + ' visits')) }) +
    hud('#/app/appointments', 'High-risk · this week', '<span style="color:var(--hi)">' + weekHi.length + '</span><small>of ' + week.length + '</small>', 'Needs SMS + phone call', { ring: ring(week.length ? weekHi.length / week.length * 100 : 0, 'var(--chart-red)', 70) }) +
    hud('#/app/review', 'Pending close-out', '<span style="color:' + (pendRev ? 'var(--md)' : 'var(--lo)') + '">' + pendRev + '</span>', pendRev ? 'Past visits still Pending' : 'All visits closed out', { ring: ring(pendRev ? 100 : 0, pendRev ? 'var(--chart-amber)' : 'var(--chart-green)', 70, pendRev ? '!' : '✓') }) +
    hud('#/app/analytics', 'No-show rate · 30d', nsr.toFixed(1) + '<small>%</small>', 'Attendance ' + (100 - nsr).toFixed(1) + '% · target <12%', { spark: sparkline(wkN, nsr > 12 ? 'var(--chart-amber)' : 'var(--chart-green)', wks.map((s, i) => '<b>Week of ' + fmtDate(s) + '</b><br>No-show ' + wkN[i] + '%')) }) + '</div>';

  // Quick triage queue: unconfirmed high/medium risk visits in the next 3 days
  const triage = all.filter((a) => a.date >= t && a.date <= addDays(t, 3) && a.status === 'Pending' && dateTime(a.date, a.time).getTime() > Date.now()).sort((a, b) => riskOf(b).pct - riskOf(a).pct).slice(0, 7);
  html += '<div class="grid dash-row">' + chairHud() +
    '<section class="card flush"><div class="card-head"><div><span class="eyebrow">Quick triage queue</span><h2 class="mt-4">Unconfirmed · next 72 h</h2></div><a class="btn sm" href="#/app/reminders">' + icon('send', 14) + 'Open queue</a></div>' +
    (triage.length ? triage.map((a) => { const r = riskOf(a); const p = patientById(a.patientId); return '<div class="tri ' + r.level + '"><span class="when">' + fmtDate(a.date).slice(0, 3).toUpperCase() + ' ' + fmtDate(a.date).slice(5) + '<br>' + fmtTime(a.time) + '</span><button class="link-btn" style="text-decoration:none;text-align:left;color:var(--ink)" data-a="openAppt" data-id="' + a.id + '"><b>' + esc(p.name) + '</b><div class="xs muted ellipsis">' + esc(apptShort(a)) + ' · ' + dentistShort(a.dentistId) + ' · <span class="mono">' + esc(p.phone) + '</span></div></button><div class="row gap-6">' + riskPill(a, true) + '<button class="btn xs" data-a="setStatus" data-id="' + a.id + '" data-s="Confirmed" title="Mark confirmed">' + icon('check', 13) + '</button></div></div>'; }).join('') : '<div class="empty">' + icon('checkCircle', 22) + '<br>No unconfirmed visits in the next 3 days.</div>') + '</section></div>';

  const mix = ['High', 'Medium', 'Low'].map((l) => ({ label: l, value: week.filter((a) => riskOf(a).level === l).length, color: levelColor(l) }));
  const exp = week.reduce((s, a) => s + riskOf(a).pct / 100, 0);
  const atRisk = week.reduce((s, a) => s + riskOf(a).pct / 100 * apptFee(a), 0);
  html += '<div class="grid dash-row">' + weekOverview() +
    '<section class="card col" aria-labelledby="rm-h"><span class="eyebrow">Forecast</span><h2 id="rm-h">Rest of this week</h2><div class="row wrap" style="justify-content:center;gap:24px">' + donut(mix, String(week.length), 'bookings') +
    '<div class="col gap-6" style="min-width:160px">' + mix.map((m) => '<div class="row small"><i style="width:9px;height:9px;border-radius:50%;background:' + m.color + '"></i><span class="grow">' + m.label + ' risk</span><b class="mono">' + m.value + '</b></div>').join('') + '</div></div>' +
    '<div class="readout"><div><span>Exp. no-shows</span><b>' + exp.toFixed(1) + '</b></div><div><span>Revenue at risk</span><b style="color:var(--md)">' + peso(atRisk) + '</b></div><div><span>Booked value</span><b style="color:var(--cyan)">' + peso(sum(week.map(apptFee))) + '</b></div></div></section></div>';

  // Today's schedule as per-chair timelines
  html += '<section class="card flush"><div class="card-head"><div><span class="eyebrow">Today’s schedule</span><h2 class="mt-4">' + today.length + ' visits across ' + DB.dentists.length + ' chairs</h2></div><a class="btn sm" href="#/app/appointments" data-a="apptFilterDay" data-d="' + t + '">All appointments</a></div><div class="grid g-2" style="gap:0">' +
    DB.dentists.map((dn, i) => { const L = today.filter((a) => a.dentistId === dn.id); return '<div style="' + (i ? 'border-left:1px solid var(--line)' : '') + '"><div class="row" style="padding:12px 20px;border-bottom:1px solid var(--line)">' + dAvatar(dn) + '<b class="grow">' + esc(dn.short) + '</b><span class="pill gray">' + L.length + '</span></div>' +
      (L.length ? L.map((a) => '<button class="list-row" data-a="openAppt" data-id="' + a.id + '"><span class="mono small" style="width:72px;color:var(--info-fg)">' + fmtTime(a.time) + '</span><span class="grow" style="min-width:0"><b>' + esc(patientName(a.patientId)) + '</b><div class="xs muted ellipsis">' + esc(apptLabel(a)) + '</div></span>' + statusTag(a.status) + (a.status === 'Pending' || a.status === 'Confirmed' ? riskPill(a) : '') + '</button>').join('') : '<div class="empty">No visits today.</div>') + '</div>'; }).join('') + '</div></section>';
  return html;
}
