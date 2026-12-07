/**
 * Prediction model operations (admin only). Curves come from the analytics worker.
 */
import { modelCurves, riskOf } from '../analytics/client.js';
import { operatingPoint } from '../analytics/engine.js';
import { ui } from '../app/state.js';
import { MODEL_N } from '../config/constants.js';
import { fmtStamp, todayISO } from '../core/utils.js';
import { DB } from '../data/store.js';
import { alertBox, pageHead } from '../ui/components.js';
import { icon } from '../ui/icons.js';

export function viewModel() {
  const M = DB.model; const R = DB.rules; const t = todayISO(); const C = modelCurves();
  let html = pageHead('Prediction model', 'ML.NET FastTree (binary classification) · last trained ' + fmtStamp(M.lastTrained),
    '<a class="btn" href="#/app/analytics" data-a="anSlide" data-i="2">' + icon('chart', 16) + 'ML suite charts</a><button class="btn primary" data-a="retrain"' + (ui.model.training ? ' disabled' : '') + '>' + icon('refresh', 16) + (ui.model.training ? 'Retraining…' : 'Retrain model') + '</button>', 'Model ops');
  if (!C) return html + '<section class="card col skeleton" aria-busy="true"><span class="sk-line w40"></span><span class="sk-line w70"></span><span class="sk-block"></span></section>';
  const op = operatingPoint(C, R.highT / 100);
  const up = DB.appts.filter((a) => a.date >= t && (a.status === 'Pending' || a.status === 'Confirmed'));
  const hi = up.filter((a) => riskOf(a).level === 'High').length; const md = up.filter((a) => riskOf(a).level === 'Medium').length;
  const pos = Math.round(MODEL_N * C.prev); const neg = MODEL_N - pos; const tp = Math.round(op.tpr * pos); const fp = Math.round(op.fpr * neg);
  if (ui.model.training) html += '<div class="card col"><span class="small b mono">Training on ' + (M.trainedOn + M.outcomesSince).toLocaleString() + ' appointments… ' + Math.min(100, Math.round(ui.model.progress)) + '%</span><div class="progress-run"><i style="width:' + ui.model.progress + '%"></i></div></div>';
  html += alertBox('info', '<b>Prototype note:</b> evaluation metrics are illustrative and show what the production screen will report. Live scores in this prototype come from a hand-weighted logistic formula over the same factors, computed in a background worker. Training data is anonymized before use.');
  html += '<div class="grid g-4">' + [['AUC', C.auc.toFixed(2), 'Ranking quality'], ['Precision', Math.round(op.prec * 100) + '%', 'At high threshold ' + R.highT + '%'], ['Recall', Math.round(op.rec * 100) + '%', 'No-shows caught'], ['F1 score', op.f1.toFixed(2), 'Balance of both']].map((m) => '<div class="card hud"><span class="eyebrow">' + m[0] + '</span><span class="val">' + m[1] + '</span><span class="lbl">' + m[2] + '</span></div>').join('') + '</div>';
  html += '<div class="grid g-2"><section class="card col"><h2>Why not accuracy?</h2><p class="small">Only about 21% of appointments are no-shows. A model that always predicts “attends” already scores 79% accuracy while catching zero no-shows. That is why we report AUC, precision, recall and F1.</p>' +
    '<h3 class="mt-8">Confusion matrix at ' + R.highT + '% (validation set, n = ' + MODEL_N + ')</h3><div class="cm"><span></span><b class="small center">Predicted attend</b><b class="small center">Predicted no-show</b>' +
    '<b class="small" style="align-self:center">Actual attend</b><div style="background:var(--lo-bg);color:var(--lo);border-color:var(--lo-bd)"><b>' + (neg - fp) + '</b><br><span class="xs">True negative</span></div><div style="background:var(--md-bg);color:var(--md);border-color:var(--md-bd)"><b>' + fp + '</b><br><span class="xs">False alarm</span></div>' +
    '<b class="small" style="align-self:center">Actual no-show</b><div style="background:var(--hi-bg);color:var(--hi);border-color:var(--hi-bd)"><b>' + (pos - tp) + '</b><br><span class="xs">Missed</span></div><div style="background:var(--lo-bg);color:var(--lo);border-color:var(--lo-bd)"><b>' + tp + '</b><br><span class="xs">Caught</span></div></div></section>' +
    '<section class="card col"><h2>Risk thresholds</h2><p class="small muted">Move the sliders to see how many upcoming bookings fall into each lane. Changes apply clinic-wide immediately and move the operating point on the ROC / PR curves.</p>' +
    '<div class="field"><label for="th-hi">High risk at or above <b id="th-hi-v" class="mono">' + R.highT + '%</b></label><input id="th-hi" type="range" class="slider" min="40" max="85" step="1" value="' + R.highT + '" data-in="thHigh" data-ch="thHigh"></div>' +
    '<div class="field"><label for="th-md">Medium risk at or above <b id="th-md-v" class="mono">' + R.medT + '%</b></label><input id="th-md" type="range" class="slider" min="10" max="50" step="1" value="' + R.medT + '" data-in="thMed" data-ch="thMed"></div>' +
    '<div class="row wrap"><span class="pill High">' + hi + ' HIGH</span><span class="pill Medium">' + md + ' MEDIUM</span><span class="pill Low">' + (up.length - hi - md) + ' LOW</span><span class="small muted">of ' + up.length + ' upcoming</span></div>' +
    '<div class="table-wrap mt-8"><table class="tbl"><thead><tr><th>Metric</th><th>FastTree <span class="pill info">SELECTED</span></th><th>Logistic Regression</th></tr></thead><tbody>' +
    [['AUC', C.auc.toFixed(2), '0.74'], ['Precision', Math.round(op.prec * 100) + '%', '58%'], ['Recall', Math.round(op.rec * 100) + '%', '62%'], ['Training time', '38 s', '6 s']].map((r) => '<tr><td>' + r[0] + '</td><td class="mono"><b>' + r[1] + '</b></td><td class="mono">' + r[2] + '</td></tr>').join('') + '</tbody></table></div>' +
    '<div class="well small col gap-4"><span>Trained on <b class="mono">' + M.trainedOn.toLocaleString() + '</b> appointments</span><span>New recorded outcomes since last training: <b class="mono">' + M.outcomesSince + '</b></span></div></section></div>';
  return html;
}
