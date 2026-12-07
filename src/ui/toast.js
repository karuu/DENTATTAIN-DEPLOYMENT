/**
 * Toast notifications. Messages are always escaped; the container is recreated if missing.
 */
import { esc } from '../core/utils.js';
import { icon } from './icons.js';

const MAX_VISIBLE = 4;

function container() {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts'; box.className = 'toasts';
    box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  return box;
}

export function toast(msg, kind) {
  if (typeof document === 'undefined') return;
  const box = container();
  while (box.children.length >= MAX_VISIBLE) box.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  if (kind === 'err') el.setAttribute('role', 'alert');
  el.innerHTML = icon(kind === 'err' ? 'warn' : 'checkCircle', 18) + '<span>' + esc(msg) + '</span>';
  box.appendChild(el);
  // Leaves with a slide-and-fade (styles/components.css); clicking dismisses early.
  let gone = false;
  const dismiss = () => {
    if (gone) return; gone = true;
    el.classList.add('is-leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 320);
  };
  el.addEventListener('click', dismiss);
  setTimeout(dismiss, kind === 'err' ? 5200 : 3600);
}
