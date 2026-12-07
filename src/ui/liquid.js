/**
 * Liquid Glass interaction layer (presentation only: no state, no data).
 *
 *  · Lenses: every selection group (sidebar, segmented controls, analytics tabs, reminder lanes) gets
 *    one glass capsule that glides to the selected item on a spring. The lens is marked data-persist,
 *    so the DOM morph (src/ui/morph.js) leaves it in place between renders and it can animate.
 *  · Pointer light: glass panes carry a soft highlight that follows the cursor (CSS reads --mx/--my).
 *    Pointer devices only; one rAF-throttled listener for the whole document.
 */
const GROUPS = [
  ['.sidebar', '.nav-item.active'],
  ['.seg', ':scope > button[aria-pressed="true"], :scope > button[aria-selected="true"]'],
  ['.deck-tabs', ':scope > .deck-tab[aria-selected="true"]'],
  ['.lane-tabs', ':scope > .lane[aria-pressed="true"]']
];
const LIT = '.card, .ios-glass-card, .qa a';

function lensOf(group) {
  for (let i = 0; i < group.children.length; i++) if (group.children[i].classList.contains('lens')) return group.children[i];
  return null;
}

function place(group, activeSel) {
  if (group.closest('.is-leaving')) return;
  let lens = lensOf(group);
  const act = group.querySelector(activeSel);
  if (!act || !act.offsetWidth) { if (lens) lens.classList.add('is-hidden'); return; }
  if (!lens) {
    lens = document.createElement('span');
    lens.className = 'lens is-placing';
    lens.setAttribute('data-persist', '');
    lens.setAttribute('aria-hidden', 'true');
    group.insertBefore(lens, group.firstChild);
  } else if (lens.classList.contains('is-hidden')) {
    lens.classList.add('is-placing'); // reappear where the selection is, rather than sliding from a stale spot
  }
  lens.style.transform = 'translate(' + act.offsetLeft + 'px,' + act.offsetTop + 'px)';
  lens.style.width = act.offsetWidth + 'px';
  lens.style.height = act.offsetHeight + 'px';
  lens.classList.remove('is-hidden');
  if (lens.classList.contains('is-placing')) { void lens.offsetWidth; lens.classList.remove('is-placing'); }
}

/** Move every lens to its group's current selection. Called after each render. */
export function updateLenses() {
  for (let i = 0; i < GROUPS.length; i++) {
    const sel = GROUPS[i][1];
    document.querySelectorAll(GROUPS[i][0]).forEach((g) => place(g, sel));
  }
}

let started = false;
export function initLiquid() {
  if (started) return;
  started = true;

  let frame = 0;
  const relayout = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; updateLenses(); }); };
  window.addEventListener('resize', relayout, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout).catch(() => { /* fonts unavailable: system font metrics already used */ });

  if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let last = null; let pf = 0;
  document.addEventListener('pointermove', (e) => {
    last = e;
    if (pf) return;
    pf = requestAnimationFrame(() => {
      pf = 0;
      const t = last && last.target instanceof Element ? last.target.closest(LIT) : null;
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty('--mx', Math.round(last.clientX - r.left) + 'px');
      t.style.setProperty('--my', Math.round(last.clientY - r.top) + 'px');
    });
  }, { passive: true });
}
