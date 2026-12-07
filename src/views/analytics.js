/**
 * Analytics deck. All aggregation (demand, attendance, calibration, revenue) runs in the
 * analytics worker; this view only renders the results and shows skeletons until they arrive.
 */
import { deckData, modelCurves } from '../analytics/client.js';
import { operatingPoint } from '../analytics/engine.js';
import { ui } from '../app/state.js';
import { CAT_COLORS, CAT_SHORT, FEATURES, MODEL_N, SERVICE_CATS } from '../config/constants.js';
import { DOW_LONG, addDays, esc, fmtDate, fmtMins, pad, peso, sum, todayISO } from '../core/utils.js';
import { DB } from '../data/store.js';
import { barChart, legend, lineChart, ring, tableView, tipAttr } from '../ui/charts.js';
import { pageHead } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { calibChart, histChart, prChart, rocChart } from '../ui/model-charts.js';
import { cv } from '../ui/palette.js';
import { chairDay } from './dashboard.js';

export const DECK = ['Operational Demand', 'No-Show Breakdown', 'Predictive ML Suite', 'Financial Telemetry'];

const skeleton = (n) => '<div class="grid g-2">' + Array.from({ length: n }, () => '<section class="card col skeleton" aria-busy="true"><span class="sk-line w40"></span><span class="sk-line w70"></span><span class="sk-block"></span></section>').join('') + '</div>';
const metric = (label, value, sub, color, size) => '<div class="card hud"><span class="eyebrow">' + label + '</span><span class="val" style="' + (size ? 'font-size:' + size + 'px;' : '') + 'color:' + color + '">' + value + '</span><span class="lbl">' + sub + '</span></div>';

function slideDemand(D, dF) {
  const t = todayISO(); const dm = D.dm;
  return '<div class="grid g-2"><section class="card col"><span class="eyebrow">Demand curve</span><h2>Patient volume by day of week</h2><span class="small muted">Average patients per clinic day</span>' + (dm.series.length > 1 ? legend(dm.series) : '') +
    barChart({ cats: dm.cats, series: dm.series, h: 230, fmt: (v) => (Math.round(v * 10) / 10).toString(), labels: [D.peak], note: { idx: D.peak, text: 'Peak' }, boldCat: D.peak, unit: 'patients/day', title: 'Patient volume by weekday', tipCats: dm.days.map((w) => DOW_LONG[w]) }) +
    '<p class="small">Demand peaks on <b>' + DOW_LONG[dm.days[D.peak]] + '</b>. Plan extra chair time and front-desk cover on peak days.</p>' + tableView(['Day', 'Avg patients/day'], dm.cats.map((c, i) => [DOW_LONG[dm.days[i]], D.totals[i].toFixed(1)])) + '</section>' +
    '<section class="card col"><span class="eyebrow">Throughput</span><h2>Weekly attended + missed visits</h2>' + barChart({ cats: D.wkLbl, series: [{ name: 'Visits', color: 'var(--chart-blue)', values: D.vol }], h: 230, labels: [D.vol.length - 1], title: 'Visits per week', tipCats: D.wk.map((s) => 'Week of ' + fmtDate(s)) }) + '</section></div>' +
    '<div class="grid g-2"><section class="card col"><span class="eyebrow">Case mix</span><h2>Visits by service domain</h2>' + barChart({ cats: SERVICE_CATS.map((c) => CAT_SHORT[c]), series: [{ name: 'Visits', color: 'var(--chart-indigo)', values: D.catMix }], h: 220, title: 'Visits by category', tipCats: SERVICE_CATS }) + '</section>' +
    // Forward chair load stays on the main thread: 14 days × chairs, reusing the live schedule rules.
    '<section class="card col"><span class="eyebrow">Capacity · next 14 days</span><h2>Forward chair load</h2>' + DB.dentists.filter((d) => dF === 'all' || d.id === dF).map((dn) => { let mins = 0, avail = 0; for (let k = 0; k < 14; k++) { const c = chairDay(dn, addDays(t, k)); if (!c.closed) { mins += c.mins; avail += c.avail; } } const pct = avail ? mins / avail * 100 : 0; return '<div class="chair">' + ring(pct, dn.color, 70) + '<div class="col gap-4"><b>' + esc(dn.name) + '</b><span class="small muted">' + fmtMins(mins) + ' booked of ' + fmtMins(avail) + ' open chair time</span><div class="meter"><i style="width:' + pct + '%;background:' + cv(dn.color) + '"></i></div></div></div>'; }).join('') + '</section></div>';
}

function slideNoShows(D, weeks) {
  const maxIdx = (arr) => arr.indexOf(Math.max.apply(null, arr));
  return '<div class="grid g-2"><section class="card col"><span class="eyebrow">Attendance by weekday</span><h2>No-show rate by day of week</h2>' +
    barChart({ cats: D.dm.cats, series: [{ name: 'No-show rate', color: 'var(--chart-red)', values: D.dm.noShow }], h: 230, fmt: (v) => Math.round(v) + '%', labels: [maxIdx(D.dm.noShow)], minMax: 30, title: 'No-show rate by weekday', tipCats: D.dm.days.map((w) => DOW_LONG[w]) }) + '</section>' +
    '<section class="card col"><span class="eyebrow">Trend</span><h2>Weekly no-show rate</h2>' + lineChart({ cats: D.wkLbl, values: D.nsr, color: 'var(--chart-amber)', h: 230, fmt: (v) => Math.round(v) + '%', minMax: 30, target: 12, title: 'Weekly no-show rate', tipCats: D.wk.map((s) => 'Week of ' + fmtDate(s)), every: weeks > 6 ? 2 : 1 }) + '</section></div>' +
    '<div class="grid g-2"><section class="card col"><span class="eyebrow">Time-of-day</span><h2>No-show rate by time band</h2>' + barChart({ cats: D.bands, series: [{ name: 'No-show rate', color: 'var(--chart-indigo)', values: D.byBand }], h: 210, fmt: (v) => Math.round(v) + '%', labels: [maxIdx(D.byBand)], minMax: 30, title: 'No-show rate by time band' }) +
    '<p class="small muted">Late-afternoon slots are missed most often. The model adds risk to slots after 3 PM.</p></section>' +
    '<section class="card flush"><div class="card-head"><div><span class="eyebrow">Service ledger</span><h2 class="mt-4">No-shows by service</h2></div></div><div class="table-wrap"><table class="tbl"><thead><tr><th>Service</th><th>Visits</th><th>Missed</th><th>Rate</th><th class="right">Lost</th></tr></thead><tbody>' +
    D.bySvc.map((x) => '<tr><td class="small">' + esc(x.name) + '</td><td class="mono">' + x.n + '</td><td class="mono">' + x.ns + '</td><td><div class="row gap-6"><div class="bar-track" style="width:60px"><div class="bar-fill" style="width:' + Math.min(100, x.rate * 2) + '%;background:' + (x.rate >= 25 ? 'var(--hi)' : x.rate >= 15 ? 'var(--md)' : 'var(--lo)') + '"></div></div><span class="mono small">' + x.rate + '%</span></div></td><td class="right mono small">' + peso(x.lost) + '</td></tr>').join('') + '</tbody></table></div></section></div>';
}

function slideModel(D, A) {
  const M = modelCurves();
  if (!M) return skeleton(2);
  const op = operatingPoint(M, DB.rules.highT / 100); const F = FEATURES[A.feat] || FEATURES[0];
  return '<div class="grid g-4">' + metric('AUC', M.auc.toFixed(2), 'Ranking quality', 'var(--accent-primary)') + metric('Precision @' + DB.rules.highT + '%', Math.round(op.prec * 100) + '%', 'Flagged high-risk who no-showed', 'var(--chart-indigo)') +
    metric('Recall @' + DB.rules.highT + '%', Math.round(op.rec * 100) + '%', 'No-shows caught', 'var(--hi)') + metric('Brier score', D.calib.brier.toFixed(3), 'Calibration error · n=' + D.calib.n, 'var(--md)') + '</div>' +
    '<div class="grid g-2"><section class="card col"><span class="eyebrow">Discrimination · validation n=' + MODEL_N + '</span><h2>ROC curve</h2><p class="small muted">True vs false positive rate across every threshold. Shaded area = AUC. Red dot = current high-risk threshold.</p>' + rocChart(M, DB.rules) + '</section>' +
    '<section class="card col"><span class="eyebrow">Operating point</span><h2>Precision–recall curve</h2><p class="small muted">Green ring marks the threshold with the best precision/recall balance (max F1).</p>' + prChart(M, DB.rules) + '</section></div>' +
    '<div class="grid g-2"><section class="card col"><span class="eyebrow">Live scoring · ' + D.upCount + ' upcoming bookings</span><h2>No-show probability distribution</h2>' + histChart(D.hist, DB.rules) + legend([{ name: 'Low lane', color: 'var(--chart-green)' }, { name: 'Medium lane', color: 'var(--chart-amber)' }, { name: 'High lane', color: 'var(--chart-red)' }]) + '</section>' +
    '<section class="card col"><span class="eyebrow">Reliability · recorded outcomes</span><h2>Calibration plot</h2><p class="small muted">Predicted risk vs actual observed no-show rate per decile. Bubble size = visits in bin.</p>' + calibChart(D.calib) + '</section></div>' +
    '<section class="card col"><div class="card-head"><div><span class="eyebrow">Explainability</span><h2 class="mt-4">Feature importance</h2></div><span class="small muted">Select a factor to inspect it</span></div><div class="grid split-c" style="align-items:start"><div class="col gap-4">' +
    FEATURES.map((f, i) => '<button type="button" class="feat-row" data-a="anFeat" data-i="' + i + '" aria-pressed="' + (A.feat === i) + '"' + tipAttr('<b>' + esc(f[0]) + '</b><br>Gain share ' + Math.round(f[1] * 100) + '%') + '><span>' + esc(f[0]) + '</span><span class="fbar"><i style="width:' + (f[1] / FEATURES[0][1] * 100) + '%"></i></span><span class="mono right">' + f[1].toFixed(2) + '</span></button>').join('') +
    '</div><div class="well col gap-10"><span class="eyebrow">Factor ' + pad(A.feat + 1) + '</span><h3 style="font-size:18px">' + esc(F[0]) + '</h3>' + ring(F[1] / sum(FEATURES.map((x) => x[1])) * 100, 'var(--chart-blue)', 84, Math.round(F[1] * 100) + '%', 'GAIN') + '<p class="small">' + esc(F[2]) + '</p></div></div></section>';
}

function slideFinance(D, weeks) {
  const maxCat = Math.max.apply(null, D.catRev.map((x) => x.v).concat([1]));
  return '<div class="grid g-4">' + metric('Realized revenue', peso(D.realized), weeks + ' weeks · completed visits', 'var(--lo)', 24) + metric('Lost to no-shows', peso(D.lost), Math.round(D.lost / ((D.realized + D.lost) || 1) * 100) + '% of scheduled value', 'var(--hi)', 24) +
    metric('Pipeline · 14 days', peso(D.pipeV), D.pipeN + ' booked visits', 'var(--accent-primary)', 24) + metric('Expected leakage', peso(D.pipeRisk), 'Risk-weighted pipeline loss', 'var(--md)', 24) + '</div>' +
    '<div class="grid g-2"><section class="card col"><span class="eyebrow">Weekly ledger</span><h2>Realized vs lost revenue</h2>' + legend([{ name: 'Completed', color: 'var(--chart-green)' }, { name: 'Lost to no-shows', color: 'var(--chart-red)' }]) +
    barChart({ cats: D.wkLbl, series: [{ name: 'Completed', color: 'var(--chart-green)', values: D.fwk.map((x) => x.done) }, { name: 'Lost', color: 'var(--chart-red)', values: D.fwk.map((x) => x.lost) }], h: 240, fmt: (v) => (v >= 1000 ? '₱' + Math.round(v / 1000) + 'k' : '₱' + Math.round(v)), title: 'Weekly revenue', tipCats: D.wk.map((s) => 'Week of ' + fmtDate(s)) }) + '</section>' +
    '<section class="card col"><span class="eyebrow">Mix</span><h2>Revenue by service domain</h2><div class="col gap-10 mt-8">' + D.catRev.map((x) => '<div class="col gap-4"' + tipAttr('<b>' + esc(x.c) + '</b><br>' + peso(x.v)) + '><div class="row small"><span class="grow">' + esc(x.c) + '</span><b class="mono">' + peso(x.v) + '</b></div><div class="meter" style="height:8px"><i style="width:' + x.v / maxCat * 100 + '%;background:' + CAT_COLORS[x.c] + '"></i></div></div>').join('') + '</div>' +
    '<p class="xs muted">Revenue uses current catalogue prices from Settings → Services &amp; Fee Management.</p></section></div>';
}

export function viewAnalytics() {
  const A = ui.an; const dF = A.dentist;
  const D = deckData({ weeks: A.weeks, dentist: dF });
  const seg = (act, cur, opts) => '<div class="seg" role="group">' + opts.map((o) => '<button data-a="' + act + '" data-v="' + o[0] + '" aria-pressed="' + (String(cur) === String(o[0])) + '">' + esc(o[1]) + '</button>').join('') + '</div>';
  let html = pageHead('Analytics', 'Operational demand, attendance and model telemetry' + (D ? '' : ' · <span class="pulse">computing…</span>'), seg('anDentist', A.dentist, [['all', 'All chairs']].concat(DB.dentists.map((d) => [d.id, d.short]))) + seg('anWeeks', A.weeks, [[4, '4 wks'], [8, '8 wks']]), 'Intelligence deck');
  html += '<div class="col gap-6"><div class="deck-tabs" role="tablist" aria-label="Analytics sections">' + DECK.map((n, i) => '<button class="deck-tab" role="tab" data-a="anSlide" data-i="' + i + '" aria-selected="' + (A.slide === i) + '" aria-controls="deck-' + i + '"><span class="n">' + pad(i + 1) + '.</span>' + n + '</button>').join('') +
    '<span class="spacer"></span><div class="row gap-4"><button class="icon-btn" data-a="anGo" data-n="-1" aria-label="Previous section"' + (A.slide ? '' : ' disabled') + '>' + icon('chevL') + '</button><button class="icon-btn" data-a="anGo" data-n="1" aria-label="Next section"' + (A.slide < DECK.length - 1 ? '' : ' disabled') + '>' + icon('chevR') + '</button></div></div>' +
    '<div class="deck-progress"><i style="width:' + 100 / DECK.length + '%;margin-left:' + A.slide * 100 / DECK.length + '%"></i></div></div>';
  const slides = D ? [slideDemand(D, dF), slideNoShows(D, A.weeks), slideModel(D, A), slideFinance(D, A.weeks)] : [skeleton(4), skeleton(4), skeleton(4), skeleton(4)];
  html += '<div class="deck-viewport" id="deck-vp"><div class="deck-track" id="deck-track" style="transform:translateX(-' + A.slide * 100 + '%)">' + slides.map((s, i) => '<div class="deck-slide col gap-20" id="deck-' + i + '" role="tabpanel"' + (i !== A.slide ? ' aria-hidden="true" inert' : '') + '>' + s + '</div>').join('') + '</div></div>';
  return html;
}
