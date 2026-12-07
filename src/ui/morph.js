/**
 * DOM morphing for the render loop.
 *
 * Views still return HTML strings. Instead of replacing #app wholesale (which recreates every node,
 * so CSS transitions can never run and open dialogs replay their entrance on every click), the new
 * markup is parsed once and patched into the live tree:
 *   · nodes that match (same tag and same key) are kept and only their attributes/text change,
 *     so selection thumbs, switches, chips, sidebars and carousels animate between states;
 *   · data-key (or id) identifies a node: a different key means a different thing, so it is replaced
 *     (the page wrapper is keyed by route, which is what replays the page entrance on navigation);
 *   · nodes marked data-persist (decorations owned by src/ui/liquid.js) are left alone;
 *   · removed overlays (.scrim, .modal, .drawer) stay on screen with .is-leaving until their exit
 *     animation ends, inert so they can never receive clicks or focus.
 *
 * Form controls mirror innerHTML semantics (the rendered value/checked/selected always wins) with one
 * exception: a focused text field whose rendered value did not change keeps what the user is typing.
 */

const LEAVE = '.scrim, .modal, .drawer';
const LEAVE_MS = 320;

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') || n.id || '' : '');
const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);
const skip = (n) => n.nodeType === 1 && (n.hasAttribute('data-persist') || n.classList.contains('is-leaving'));

function leave(el) {
  if (el.nodeType !== 1 || !el.matches(LEAVE) || typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.remove(); return; }
  el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true');
  el.removeAttribute('id'); el.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id')); // never shadow the next dialog's ids
  el.classList.add('is-leaving');
  let done = false;
  const finish = () => { if (!done) { done = true; el.remove(); } };
  el.addEventListener('animationend', finish, { once: true });
  setTimeout(finish, LEAVE_MS);
}

function remove(n) { if (n.nodeType === 1) leave(n); else n.remove(); }

function syncAttributes(from, to) {
  const fa = from.attributes; const ta = to.attributes;
  for (let i = fa.length - 1; i >= 0; i--) { const name = fa[i].name; if (!to.hasAttribute(name)) from.removeAttribute(name); }
  for (let i = 0; i < ta.length; i++) { const a = ta[i]; if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value); }
}

function syncControl(from, to, oldValueAttr) {
  const tag = from.nodeName;
  const focused = from === document.activeElement;
  if (tag === 'INPUT') {
    const type = (to.getAttribute('type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') { const c = to.hasAttribute('checked'); if (from.checked !== c) from.checked = c; return; }
    if (type === 'file') return;
    const v = to.getAttribute('value') || '';
    const typing = focused && type !== 'password' && v === (oldValueAttr || '');
    if (!typing && from.value !== v) from.value = v;
  } else if (tag === 'TEXTAREA') {
    const v = to.textContent;
    const typing = focused && v === oldValueAttr;
    if (!typing && from.value !== v) from.value = v;
  } else if (tag === 'SELECT') {
    const opts = from.options; let idx = -1;
    for (let i = 0; i < opts.length; i++) if (opts[i].hasAttribute('selected')) { idx = i; if (!from.multiple) break; }
    if (from.multiple) { for (let i = 0; i < opts.length; i++) opts[i].selected = opts[i].hasAttribute('selected'); }
    else { const want = idx < 0 ? (opts.length ? 0 : -1) : idx; if (from.selectedIndex !== want) from.selectedIndex = want; }
  }
}

function patch(from, to) {
  if (from.nodeType !== 1) { if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue; return; }
  const tag = from.nodeName;
  const oldValueAttr = tag === 'TEXTAREA' ? from.textContent : from.getAttribute('value');
  syncAttributes(from, to);
  if (tag === 'TEXTAREA') { if (from.textContent !== to.textContent) from.textContent = to.textContent; syncControl(from, to, oldValueAttr); return; }
  patchChildren(from, to);
  if (tag === 'INPUT' || tag === 'SELECT') syncControl(from, to, oldValueAttr);
}

function patchChildren(from, to) {
  const olds = Array.prototype.filter.call(from.childNodes, (n) => !skip(n));
  const news = Array.prototype.slice.call(to.childNodes);
  let o = 0;
  for (let i = 0; i < news.length; i++) {
    const t = news[i]; const f = olds[o];
    if (f && same(f, t)) { patch(f, t); o++; continue; }
    // One node removed here: the next old node is the match
    const f2 = olds[o + 1];
    if (f && f2 && same(f2, t) && !(news[i + 1] && same(f, news[i + 1]))) { remove(f); patch(f2, t); o += 2; continue; }
    // Otherwise an insertion (or replacement: the unmatched old node is removed at the end)
    if (f) from.insertBefore(t, f); else from.appendChild(t);
  }
  for (; o < olds.length; o++) remove(olds[o]);
}

/** Patch `target`'s children to match `html`. */
export function morph(target, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  patchChildren(target, tpl.content);
}
