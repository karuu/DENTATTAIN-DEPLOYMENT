/**
 * ThemeManager: Graphite (dark) ↔ Frost (light), the two Liquid Glass appearances.
 *
 *  · Preference is 'light', 'dark' or 'system'. Only an explicit choice is stored in
 *    localStorage; with no stored choice the app follows prefers-color-scheme live.
 *  · The resolved theme is written to <html data-theme>, which swaps every token in
 *    styles/tokens.css. Charts read those tokens, so nothing re-renders on a switch.
 *  · theme-boot.js applies the same logic before first paint; init() takes over from there.
 *  · Changes sync across open tabs through the storage event.
 */
const STORAGE_KEY = 'dentattain.theme';
const META_COLOR = { dark: '#0A0B0E', light: '#EDF0F5' };
const NAMES = { dark: 'Graphite (dark)', light: 'Frost (light)' };
const SWITCH_MS = 420;

const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
const reduceMotion = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const subscribers = new Set();
let switchTimer = 0;
let started = false;

function readStored() {
  try { const v = localStorage.getItem(STORAGE_KEY); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; }
}

function writeStored(v) {
  try { if (v) localStorage.setItem(STORAGE_KEY, v); else localStorage.removeItem(STORAGE_KEY); } catch (e) { /* private mode: preference lasts this page only */ }
}

const systemTheme = () => (media && media.matches ? 'light' : 'dark');

function syncToggles(theme) {
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = 'Switch to ' + NAMES[next] + ' appearance';
  document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
    b.setAttribute('aria-label', label);
    b.setAttribute('title', label);
    b.setAttribute('aria-pressed', String(theme === 'light'));
  });
}

function apply(theme, animate) {
  const root = document.documentElement;
  if (animate && !(reduceMotion && reduceMotion.matches)) {
    root.classList.add('theme-switching');
    clearTimeout(switchTimer);
    switchTimer = setTimeout(() => root.classList.remove('theme-switching'), SWITCH_MS);
  }
  root.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', META_COLOR[theme]);
  syncToggles(theme);
  subscribers.forEach((fn) => { try { fn(theme); } catch (e) { /* a bad subscriber never blocks theming */ } });
}

export const ThemeManager = {
  /** Resolved theme currently on screen: 'light' | 'dark'. */
  get() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; },

  /** Stored preference: 'light' | 'dark' | 'system'. */
  preference() { return readStored() || 'system'; },

  /** Set 'light', 'dark' or 'system' (clears the stored choice and follows the OS). */
  set(pref) {
    if (pref !== 'light' && pref !== 'dark') pref = 'system';
    writeStored(pref === 'system' ? null : pref);
    apply(pref === 'system' ? systemTheme() : pref, true);
  },

  /** Flip between the two themes and remember the choice. */
  toggle() { this.set(this.get() === 'dark' ? 'light' : 'dark'); },

  /** Subscribe to theme changes; returns an unsubscribe function. */
  onChange(fn) { subscribers.add(fn); return () => subscribers.delete(fn); },

  /** Call once at boot. Safe to call again (no duplicate listeners). */
  init() {
    if (started) { syncToggles(this.get()); return; }
    started = true;
    apply(readStored() || systemTheme(), false);

    // Follow OS changes only while the user has not picked a theme explicitly.
    if (media) {
      const onOs = () => { if (!readStored()) apply(systemTheme(), true); };
      if (media.addEventListener) media.addEventListener('change', onOs); else if (media.addListener) media.addListener(onOs);
    }

    // Another tab changed the preference.
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY) apply(readStored() || systemTheme(), true);
    });

    // Delegated, so the toggle keeps working after the header re-renders.
    document.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('[data-theme-toggle]') : null;
      if (!btn) return;
      e.preventDefault();
      ThemeManager.toggle();
    });
  }
};

const SUN = '<svg class="ic-sun" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';
const MOON = '<svg class="ic-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.4 14.6A8.5 8.5 0 0 1 9.4 3.6a8.5 8.5 0 1 0 11 11z"/></svg>';

/** Header toggle markup. Both icons are present; CSS cross-fades them per data-theme. */
export function themeToggleButton() {
  const theme = ThemeManager.get();
  const label = 'Switch to ' + NAMES[theme === 'dark' ? 'light' : 'dark'] + ' appearance';
  return '<button type="button" class="theme-toggle" data-theme-toggle aria-pressed="' + (theme === 'light') + '" aria-label="' + label + '" title="' + label + '">' + SUN + MOON + '</button>';
}
