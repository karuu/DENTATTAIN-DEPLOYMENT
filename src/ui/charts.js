/**
 * Dependency-free inline-SVG chart primitives (bar, line, donut, ring, sparkline).
 */
import { clamp, esc, sum } from '../core/utils.js';
import { logError } from '../core/logger.js';
import { CHART, cv, paint } from './palette.js';

/**
 * Wraps a chart renderer so a bad series or missing data yields a small inline notice
 * instead of breaking the surrounding view.
 */
export function chartSafe(name, fn) {
  return function () {
    try { return fn.apply(null, arguments); } catch (e) {
      logError('chart:' + name, e);
      return '<div class="chart-error" role="note">' + esc(name) + ' is unavailable right now.</div>';
    }
  };
}

export const tipAttr = (html) => ' data-tip="' + esc(html) + '" tabindex="0"';

export function niceMax(v) { if (v <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))); const n = v / e; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * e; }

export function topRounded(x, y, w, h, r) { r = Math.min(r, h, w / 2); if (h <= 0) return ''; return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z'; }

export let GRAD_SEQ = 0;

/** Vertical (optionally stacked) bar chart. o = {cats, series:[{name,color,values}], h, fmt, labels:[idx], note:{idx,text}, title} */
function barChartImpl(o) {
  const W = 560, H = o.h || 220, m = { l: 40, r: 8, t: 24, b: 30 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const totals = o.cats.map((_, i) => sum(o.series.map((s) => s.values[i] || 0)));
  const max = niceMax(Math.max.apply(null, totals.concat([o.minMax || 0])));
  const fmt = o.fmt || ((v) => String(Math.round(v)));
  const bw = Math.min(46, iw / o.cats.length * 0.56);
  const gid = 'bg' + (++GRAD_SEQ);
  let defs = '<defs>' + o.series.map((s, si) => '<linearGradient id="' + gid + si + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0"' + paint({ 'stop-color': s.color }) + ' stop-opacity="1"/><stop offset="1"' + paint({ 'stop-color': s.color }) + ' stop-opacity=".45"/></linearGradient>').join('') + '</defs>';
  let g = '';
  for (let k = 0; k <= 4; k++) { const y = m.t + ih - ih * k / 4; g += '<line class="grid-line" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (m.l - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + fmt(max * k / 4) + '</text>'; }
  o.cats.forEach((c, i) => {
    const cx = m.l + iw * (i + 0.5) / o.cats.length; const x = cx - bw / 2;
    let y0 = m.t + ih; let segs = '';
    const nonzero = o.series.map((s, si) => si).filter((si) => (o.series[si].values[i] || 0) > 0);
    o.series.forEach((s, si) => {
      const v = s.values[i] || 0; if (!v) return;
      const hh = ih * v / max; const isTop = si === nonzero[nonzero.length - 1];
      const gap = isTop ? 0 : 2; const y = y0 - hh;
      segs += isTop ? '<path class="bar" d="' + topRounded(x, y, bw, hh, 4) + '" fill="url(#' + gid + si + ')"/>' : '<rect class="bar" x="' + x + '" y="' + (y + gap) + '" width="' + bw + '" height="' + Math.max(0, hh - gap) + '" fill="url(#' + gid + si + ')"/>';
      y0 = y;
    });
    const tip = '<b>' + esc(o.tipCats ? o.tipCats[i] : c) + '</b><br>' + o.series.map((s) => (o.series.length > 1 ? esc(s.name) + ': ' : '') + fmt(s.values[i] || 0) + (o.unit ? ' ' + o.unit : '')).join('<br>') + (o.series.length > 1 ? '<br>Total: ' + fmt(totals[i]) : '') + (o.tipExtra ? '<br>' + o.tipExtra[i] : '');
    g += '<g class="mark"><rect class="hit" x="' + (cx - iw / o.cats.length / 2) + '" y="' + m.t + '" width="' + (iw / o.cats.length) + '" height="' + ih + '"' + tipAttr(tip) + ' aria-label="' + esc(c + ': ' + fmt(totals[i])) + '"/>' + segs + '</g>';
    if (o.labels && o.labels.indexOf(i) >= 0) g += '<text class="lbl-strong" x="' + cx + '" y="' + (y0 - 7) + '" text-anchor="middle">' + fmt(totals[i]) + (o.note && o.note.idx === i ? ' · ' + o.note.text : '') + '</text>';
    g += '<text x="' + cx + '" y="' + (H - 10) + '" text-anchor="middle"' + (o.boldCat === i ? ' style="font-weight:600;fill:var(--ink)"' : '') + '>' + esc(c) + '</text>';
  });
  g += '<line class="base" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (m.t + ih) + '" y2="' + (m.t + ih) + '"/>';
  return '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title || 'Bar chart') + '">' + defs + '<g class="axis">' + g + '</g></svg></div>';
}

/** Single-series line chart with glowing stroke and point hover targets. */
function lineChartImpl(o) {
  const W = 560, H = o.h || 200, m = { l: 40, r: 12, t: 18, b: 30 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b; const fmt = o.fmt || ((v) => String(v));
  const max = niceMax(Math.max.apply(null, o.values.concat([o.minMax || 0])));
  const xs = o.values.map((_, i) => m.l + (o.values.length === 1 ? iw / 2 : iw * i / (o.values.length - 1)));
  const ys = o.values.map((v) => m.t + ih - ih * v / max);
  const gid = 'lg' + (++GRAD_SEQ);
  let g = '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0"' + paint({ 'stop-color': o.color }) + ' stop-opacity=".35"/><stop offset="1"' + paint({ 'stop-color': o.color }) + ' stop-opacity="0"/></linearGradient></defs>';
  for (let k = 0; k <= 4; k++) { const y = m.t + ih - ih * k / 4; g += '<line class="grid-line" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (m.l - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + fmt(max * k / 4) + '</text>'; }
  if (o.target != null) { const ty = m.t + ih - ih * o.target / max; g += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + ty + '" y2="' + ty + '"' + paint({ stroke: CHART.green }) + ' stroke-dasharray="4 4" stroke-opacity=".6"/><text x="' + (W - m.r) + '" y="' + (ty - 5) + '" text-anchor="end"' + paint({ fill: CHART.green }) + '>target ' + fmt(o.target) + '</text>'; }
  const path = xs.map((x, i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + ys[i].toFixed(1)).join('');
  g += '<path d="' + path + 'L' + xs[xs.length - 1] + ',' + (m.t + ih) + 'L' + xs[0] + ',' + (m.t + ih) + 'Z" fill="url(#' + gid + ')"/>';
  g += '<path d="' + path + '" fill="none"' + paint({ stroke: o.color }) + ' stroke-width="2.2" stroke-linejoin="round"/>';
  const step = o.values.length > 1 ? iw / (o.values.length - 1) : iw;
  o.values.forEach((v, i) => {
    g += '<g class="mark"><rect class="hit" x="' + (xs[i] - step / 2) + '" y="' + m.t + '" width="' + step + '" height="' + ih + '"' + tipAttr('<b>' + esc(o.tipCats ? o.tipCats[i] : o.cats[i]) + '</b><br>' + fmt(v) + (o.tipExtra ? '<br>' + o.tipExtra[i] : '')) + '/>' +
      '<circle cx="' + xs[i] + '" cy="' + ys[i] + '" r="4"' + paint({ fill: CHART.point, stroke: o.color }) + ' stroke-width="2"/></g>';
    if (i === o.values.length - 1 || (o.labels && o.labels.indexOf(i) >= 0)) g += '<text class="lbl-strong" x="' + xs[i] + '" y="' + (ys[i] - 10) + '" text-anchor="middle">' + fmt(v) + '</text>';
    if (!o.every || i % o.every === 0 || i === o.values.length - 1) g += '<text x="' + xs[i] + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(o.cats[i]) + '</text>';
  });
  g += '<line class="base" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (m.t + ih) + '" y2="' + (m.t + ih) + '"/>';
  return '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title || 'Line chart') + '"><g class="axis">' + g + '</g></svg></div>';
}

/** Donut for part-to-whole (risk mix). segs = [{label,value,color}] */
function donutImpl(segs, center, sub) {
  const total = sum(segs.map((s) => s.value)) || 1; const R = 56, r = 42, C = 70; let a0 = -Math.PI / 2; let g = '<circle cx="70" cy="70" r="49" fill="none"' + paint({ stroke: CHART.track }) + ' stroke-width="14"/>';
  const nz = segs.filter((x) => x.value).length;
  segs.forEach((s) => {
    if (!s.value) return;
    const a1 = a0 + 2 * Math.PI * s.value / total - (nz > 1 ? 0.04 : 0);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (ang, rad) => (C + rad * Math.cos(ang)).toFixed(2) + ',' + (C + rad * Math.sin(ang)).toFixed(2);
    const d = s.value === total ? 'M' + C + ',' + (C - R) + 'A' + R + ',' + R + ' 0 1 1 ' + (C - 0.01) + ',' + (C - R) + 'L' + (C - 0.01) + ',' + (C - r) + 'A' + r + ',' + r + ' 0 1 0 ' + C + ',' + (C - r) + 'Z'
      : 'M' + p(a0, R) + 'A' + R + ',' + R + ' 0 ' + large + ' 1 ' + p(a1, R) + 'L' + p(a1, r) + 'A' + r + ',' + r + ' 0 ' + large + ' 0 ' + p(a0, r) + 'Z';
    g += '<path d="' + d + '"' + paint({ fill: s.color }) + tipAttr('<b>' + esc(s.label) + '</b><br>' + s.value + ' (' + Math.round(s.value / total * 100) + '%)') + '/>';
    a0 = a1 + (nz > 1 ? 0.04 : 0);
  });
  return '<svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label="' + esc(segs.map((s) => s.label + ' ' + s.value).join(', ')) + '">' + g +
    '<text x="70" y="72" text-anchor="middle" style="font-size:24px;font-weight:600;fill:var(--ink);font-family:var(--mono)">' + esc(center) + '</text><text x="70" y="89" text-anchor="middle" style="font-size:10px;fill:var(--muted);font-family:var(--mono);letter-spacing:.1em">' + esc(sub.toUpperCase()) + '</text></svg>';
}

/** Glowing progress ring. */
function ringImpl(pct, color, size, center, sub) {
  size = size || 76; const sw = size > 70 ? 7 : 5; const r = (size - sw) / 2 - 2; const c = 2 * Math.PI * r; const off = c * (1 - clamp(pct, 0, 100) / 100);
  return '<svg class="ring" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + Math.round(pct) + '%"><circle class="trk" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke-width="' + sw + '"/>' +
    '<circle class="arc" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none"' + paint({ stroke: color }) + ' stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/>' +
    '<text x="50%" y="' + (sub ? '47%' : '54%') + '" text-anchor="middle" dominant-baseline="middle" style="font-family:var(--mono);font-size:' + (size > 70 ? 15 : 12) + 'px;font-weight:600;fill:var(--ink)">' + esc(center != null ? center : Math.round(pct) + '%') + '</text>' +
    (sub ? '<text x="50%" y="66%" text-anchor="middle" style="font-family:var(--mono);font-size:8.5px;fill:var(--muted);letter-spacing:.08em">' + esc(sub) + '</text>' : '') + '</svg>';
}

/** Compact sparkline with gradient fill; tips = per-point tooltip html. */
function sparklineImpl(values, color, tips) {
  const W = 200, H = 42; const max = Math.max.apply(null, values.concat([1])); const min = Math.min.apply(null, values.concat([0]));
  const xs = values.map((_, i) => values.length === 1 ? W / 2 : W * i / (values.length - 1)); const ys = values.map((v) => H - 4 - (H - 10) * (v - min) / ((max - min) || 1));
  const gid = 'sp' + (++GRAD_SEQ); const path = xs.map((x, i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + ys[i].toFixed(1)).join('');
  return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Trend"><defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0"' + paint({ 'stop-color': color }) + ' stop-opacity=".35"/><stop offset="1"' + paint({ 'stop-color': color }) + ' stop-opacity="0"/></linearGradient></defs>' +
    '<path d="' + path + 'L' + W + ',' + H + 'L0,' + H + 'Z" fill="url(#' + gid + ')"/><path d="' + path + '" fill="none"' + paint({ stroke: color }) + ' stroke-width="1.8" vector-effect="non-scaling-stroke"/>' +
    values.map((v, i) => '<rect x="' + (xs[i] - W / values.length / 2) + '" y="0" width="' + (W / values.length) + '" height="' + H + '" fill="transparent"' + (tips ? tipAttr(tips[i]) : '') + '/>').join('') +
    '<circle cx="' + xs[xs.length - 1] + '" cy="' + ys[ys.length - 1] + '" r="2.8"' + paint({ fill: color }) + '/></svg>';
}

export const legend = (items) => '<div class="legend">' + items.map((s) => '<span><i style="background:' + cv(s.color) + '"></i>' + esc(s.name) + '</span>').join('') + '</div>';

export function tableView(head, rows) { return '<details class="table-view"><summary>View as table</summary><div class="table-wrap"><table class="tbl"><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></details>'; }

/** Shared 0..1 × 0..1 plot frame. */
export function unitFrame(W, H, m, xl, yl) {
  const iw = W - m.l - m.r, ih = H - m.t - m.b; let g = '';
  for (let k = 0; k <= 5; k++) {
    const v = k / 5; const x = m.l + iw * v; const y = m.t + ih - ih * v;
    g += '<line class="grid-line" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y + '" y2="' + y + '"/><line class="grid-line" x1="' + x + '" x2="' + x + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"/>';
    g += '<text class="ax" x="' + (m.l - 6) + '" y="' + (y + 3.5) + '" text-anchor="end">' + v.toFixed(1) + '</text><text class="ax" x="' + x + '" y="' + (m.t + ih + 14) + '" text-anchor="middle">' + v.toFixed(1) + '</text>';
  }
  g += '<text class="ax" x="' + (m.l + iw / 2) + '" y="' + (H - 2) + '" text-anchor="middle" style="fill:var(--ink-2)">' + xl + '</text>';
  g += '<text class="ax" transform="translate(11 ' + (m.t + ih / 2) + ') rotate(-90)" text-anchor="middle" style="fill:var(--ink-2)">' + yl + '</text>';
  return { g: g, X: (v) => m.l + iw * v, Y: (v) => m.t + ih - ih * v, iw: iw, ih: ih };
}

export const barChart = chartSafe('Bar chart', barChartImpl);
export const lineChart = chartSafe('Line chart', lineChartImpl);
export const donut = chartSafe('Donut chart', donutImpl);
export const ring = chartSafe('Progress ring', ringImpl);
export const sparkline = chartSafe('Sparkline', sparklineImpl);
