/**
 * Chart tooltips. Any element with a data-tip attribute (trusted HTML built by chart helpers,
 * with all user content escaped) shows a floating tip on hover or keyboard focus.
 */
let tipEl = null;

function ensureTip() {
  if (tipEl && tipEl.isConnected) return tipEl;
  tipEl = document.getElementById('tip');
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.id = 'tip'; tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

export function showTip(el, x, y) {
  const tip = ensureTip();
  tip.innerHTML = el.getAttribute('data-tip') || '';
  tip.classList.add('show');
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14)) + 'px';
  tip.style.top = Math.max(8, y - r.height - 12) + 'px';
}
export function hideTip() { if (tipEl) tipEl.classList.remove('show'); }

export function initTooltips() {
  ensureTip();
  document.addEventListener('mousemove', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el) showTip(el, e.clientX, e.clientY); else hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top); }
  });
  document.addEventListener('focusout', hideTip);
}
