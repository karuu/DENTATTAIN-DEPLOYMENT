/**
 * Model-evaluation charts. They render precomputed data from the analytics worker
 * (analytics/engine.js) and never compute curves or bins themselves.
 * All ink comes from theme tokens via palette.js, so both themes stay legible.
 */
import { levelFor, operatingPoint } from '../analytics/engine.js';
import { chartSafe, legend, niceMax, tipAttr, topRounded, unitFrame } from './charts.js';
import { CHART, levelToken, paint } from './palette.js';

/** @param M model curves  @param rules clinic rules (for the high-risk operating point) */
export const rocChart = chartSafe('ROC curve', (M, rules) => {
  const W = 420, H = 320, m = { l: 44, r: 14, t: 14, b: 36 }; const F = unitFrame(W, H, m, 'False positive rate', 'True positive rate');
  const op = operatingPoint(M, rules.highT / 100);
  const path = M.pts.map((p, i) => (i ? 'L' : 'M') + F.X(p.fpr).toFixed(1) + ',' + F.Y(p.tpr).toFixed(1)).join('');
  let g = F.g + '<defs><linearGradient id="rocA" x1="0" y1="0" x2="0" y2="1"><stop offset="0"' + paint({ 'stop-color': CHART.blue }) + ' stop-opacity=".28"/><stop offset="1"' + paint({ 'stop-color': CHART.blue }) + ' stop-opacity=".02"/></linearGradient></defs>';
  g += '<path d="' + path + 'L' + F.X(1) + ',' + F.Y(0) + 'Z" fill="url(#rocA)"/>';
  g += '<line x1="' + F.X(0) + '" y1="' + F.Y(0) + '" x2="' + F.X(1) + '" y2="' + F.Y(1) + '"' + paint({ stroke: CHART.diag }) + ' stroke-dasharray="5 5"/>';
  g += '<path d="' + path + '" fill="none"' + paint({ stroke: CHART.blue }) + ' stroke-width="2.2"/>';
  M.pts.forEach((p, i) => { if (i % 3 || !i || i === M.pts.length - 1) return; g += '<g class="pg"><circle cx="' + F.X(p.fpr) + '" cy="' + F.Y(p.tpr) + '" r="9" fill="transparent"' + tipAttr('<b>Threshold p ≥ ' + Math.round(p.p * 100) + '%</b><br>TPR ' + p.tpr.toFixed(2) + ' · FPR ' + p.fpr.toFixed(2)) + '/><circle class="pt" cx="' + F.X(p.fpr) + '" cy="' + F.Y(p.tpr) + '" r="3.5"' + paint({ fill: CHART.ink }) + '/></g>'; });
  g += '<circle cx="' + F.X(op.fpr) + '" cy="' + F.Y(op.tpr) + '" r="6"' + paint({ fill: CHART.red, stroke: CHART.point }) + ' stroke-width="2"' + tipAttr('<b>High-risk threshold ' + rules.highT + '%</b><br>TPR ' + op.tpr.toFixed(2) + ' · FPR ' + op.fpr.toFixed(2)) + '/>';
  g += '<text x="' + F.X(0.56) + '" y="' + F.Y(0.3) + '" style="font-family:var(--mono);font-size:20px;font-weight:600;fill:var(--text-main)">AUC = ' + M.auc.toFixed(2) + '</text><text x="' + F.X(0.56) + '" y="' + (F.Y(0.3) + 16) + '" class="ax">vs 0.50 random</text>';
  return '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ROC curve, AUC ' + M.auc.toFixed(2) + '">' + g + '</svg></div>';
});

export const prChart = chartSafe('Precision–recall curve', (M, rules) => {
  const W = 420, H = 320, m = { l: 44, r: 14, t: 14, b: 36 }; const F = unitFrame(W, H, m, 'Recall', 'Precision');
  const pts = M.pts.slice(1); const path = pts.map((p, i) => (i ? 'L' : 'M') + F.X(p.rec).toFixed(1) + ',' + F.Y(p.prec).toFixed(1)).join('');
  const op = operatingPoint(M, rules.highT / 100); const b = M.best;
  let g = F.g + '<line x1="' + F.X(0) + '" x2="' + F.X(1) + '" y1="' + F.Y(M.prev) + '" y2="' + F.Y(M.prev) + '"' + paint({ stroke: CHART.diag }) + ' stroke-dasharray="5 5"/><text class="ax" x="' + F.X(0.98) + '" y="' + (F.Y(M.prev) - 5) + '" text-anchor="end">baseline ' + Math.round(M.prev * 100) + '%</text>';
  g += '<path d="' + path + '" fill="none"' + paint({ stroke: CHART.indigo }) + ' stroke-width="2.2"/>';
  pts.forEach((p, i) => { if (i % 3) return; g += '<g class="pg"><circle cx="' + F.X(p.rec) + '" cy="' + F.Y(p.prec) + '" r="9" fill="transparent"' + tipAttr('<b>Threshold p ≥ ' + Math.round(p.p * 100) + '%</b><br>Precision ' + Math.round(p.prec * 100) + '% · Recall ' + Math.round(p.rec * 100) + '%<br>F1 ' + p.f1.toFixed(2)) + '/><circle class="pt" cx="' + F.X(p.rec) + '" cy="' + F.Y(p.prec) + '" r="3.5"' + paint({ fill: CHART.ink }) + '/></g>'; });
  g += '<circle cx="' + F.X(b.rec) + '" cy="' + F.Y(b.prec) + '" r="7" fill="none"' + paint({ stroke: CHART.green }) + ' stroke-width="2"' + tipAttr('<b>Optimal F1 = ' + b.f1.toFixed(2) + '</b><br>Threshold p ≥ ' + Math.round(b.p * 100) + '%<br>Precision ' + Math.round(b.prec * 100) + '% · Recall ' + Math.round(b.rec * 100) + '%') + '/>';
  g += '<circle cx="' + F.X(op.rec) + '" cy="' + F.Y(op.prec) + '" r="5.5"' + paint({ fill: CHART.red, stroke: CHART.point }) + ' stroke-width="2"' + tipAttr('<b>Current high-risk threshold ' + rules.highT + '%</b><br>Precision ' + Math.round(op.prec * 100) + '% · Recall ' + Math.round(op.rec * 100) + '%') + '/>';
  return '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Precision-recall curve">' + g + '</svg></div>' +
    legend([{ name: 'PR curve', color: CHART.indigo }, { name: 'Optimal F1 ≈ p ' + Math.round(b.p * 100) + '%', color: CHART.green }, { name: 'Current high threshold', color: CHART.red }]);
});

/** Histogram of predicted no-show probability. @param bins 10 counts (0–10%, …, 90–100%) */
export const histChart = chartSafe('Risk distribution', (bins, rules) => {
  const W = 560, H = 230, m = { l: 36, r: 8, t: 20, b: 34 }; const iw = W - m.l - m.r, ih = H - m.t - m.b; const max = niceMax(Math.max.apply(null, bins.concat([4])));
  let g = '';
  for (let k = 0; k <= 4; k++) { const y = m.t + ih - ih * k / 4; g += '<line class="grid-line" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (m.l - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(max * k / 4) + '</text>'; }
  const bw = iw / 10;
  bins.forEach((n, i) => {
    const lv = levelFor(i * 10 + 5, rules); const col = levelToken(lv);
    const hh = ih * n / max; const x = m.l + bw * i + 2;
    g += '<g class="mark"><rect class="hit" x="' + (m.l + bw * i) + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '"' + tipAttr('<b>' + i * 10 + '–' + (i * 10 + 10) + '% risk</b><br>' + n + ' booking' + (n === 1 ? '' : 's') + '<br>' + lv + ' lane') + '/>' +
      (n ? '<path class="bar" d="' + topRounded(x, m.t + ih - hh, bw - 4, hh, 3) + '"' + paint({ fill: col }) + ' fill-opacity=".75"/>' : '') + '</g>';
    if (n) g += '<text class="lbl-strong" x="' + (x + (bw - 4) / 2) + '" y="' + (m.t + ih - hh - 5) + '" text-anchor="middle">' + n + '</text>';
    g += '<text x="' + (m.l + bw * i) + '" y="' + (H - 18) + '" text-anchor="middle">' + i * 10 + '%</text>';
  });
  g += '<text x="' + (W - m.r) + '" y="' + (H - 18) + '" text-anchor="end">100%</text><text x="' + (m.l + iw / 2) + '" y="' + (H - 2) + '" text-anchor="middle" style="fill:var(--ink-2)">Predicted no-show probability</text>';
  ['medT', 'highT'].forEach((k) => { const x = m.l + iw * rules[k] / 100; const c = k === 'highT' ? CHART.red : CHART.amber; g += '<line x1="' + x + '" x2="' + x + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"' + paint({ stroke: c }) + ' stroke-dasharray="3 4"/><text x="' + (x + 4) + '" y="' + (m.t + 8) + '"' + paint({ fill: c }) + '>' + rules[k] + '%</text>'; });
  g += '<line class="base" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (m.t + ih) + '" y2="' + (m.t + ih) + '"/>';
  return '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Distribution of predicted no-show probability"><g class="axis">' + g + '</g></svg></div>';
});

/** Reliability diagram. @param cal { points: [{x, y, n, i}], brier, n } from the engine */
export const calibChart = chartSafe('Calibration plot', (cal) => {
  const W = 420, H = 320, m = { l: 44, r: 14, t: 14, b: 36 }; const F = unitFrame(W, H, m, 'Mean predicted risk', 'Observed no-show rate');
  let g = F.g + '<line x1="' + F.X(0) + '" y1="' + F.Y(0) + '" x2="' + F.X(1) + '" y2="' + F.Y(1) + '"' + paint({ stroke: CHART.diag }) + ' stroke-dasharray="5 5"/><text class="ax" x="' + F.X(0.62) + '" y="' + F.Y(0.7) + '" transform="rotate(-37 ' + F.X(0.62) + ' ' + F.Y(0.7) + ')">perfect calibration</text>';
  const pts = cal.points;
  if (pts.length > 1) g += '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + F.X(p.x).toFixed(1) + ',' + F.Y(p.y).toFixed(1)).join('') + '" fill="none"' + paint({ stroke: CHART.amber }) + ' stroke-width="2"/>';
  const maxN = Math.max.apply(null, pts.map((p) => p.n).concat([1]));
  pts.forEach((p) => { g += '<circle cx="' + F.X(p.x) + '" cy="' + F.Y(p.y) + '" r="' + (4 + 6 * Math.sqrt(p.n / maxN)).toFixed(1) + '"' + paint({ fill: CHART.amber, stroke: CHART.amber }) + ' fill-opacity=".22" stroke-width="1.5"' + tipAttr('<b>Bin ' + p.i * 10 + '–' + (p.i * 10 + 10) + '%</b><br>Predicted ' + Math.round(p.x * 100) + '% · Observed ' + Math.round(p.y * 100) + '%<br>n = ' + p.n + ' visits') + '/>'; });
  return '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Calibration plot">' + g + '</svg></div>';
});
