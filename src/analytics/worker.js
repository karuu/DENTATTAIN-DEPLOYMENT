/**
 * Analytics Web Worker (module worker). Keeps risk scoring, curve generation and deck aggregation
 * off the UI thread. Protocol: { id, type, payload } → { id, ok, result | error }.
 *   score  (payload: snapshot) → { rev, stats, risks }     curves → model curves     deck (payload: { weeks, dentist }) → { rev, data }
 * Requests are processed in order, so a deck request always sees the latest snapshot sent before it.
 */
import { analyticsDeck, computeCurves, scoreAll } from './engine.js';

let snap = null;
let scored = null;
let curves = null;

self.onmessage = (e) => {
  const msg = e.data || {};
  try {
    let result;
    if (msg.type === 'score') { snap = msg.payload; scored = scoreAll(snap); result = scored; }
    else if (msg.type === 'curves') { curves = curves || computeCurves(); result = curves; }
    else if (msg.type === 'deck') {
      if (!snap || !scored) throw new Error('No data snapshot received yet');
      result = { rev: snap.rev, data: analyticsDeck(snap, scored.risks, msg.payload || {}) };
    } else throw new Error('Unknown analytics request: ' + msg.type);
    self.postMessage({ id: msg.id, ok: true, result: result });
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) });
  }
};
