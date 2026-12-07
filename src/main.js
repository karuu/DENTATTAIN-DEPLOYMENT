import './ui/theme-boot.js';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/layout.css';
import '../styles/components.css';
import '../styles/charts.css';
import '../styles/views.css';
import '../styles/states.css';
import '../styles/responsive.css';

/**
 * DentAttain v5 · Ngiti Dental Clinic, Molino, Cavite
 *
 * Boot sequence:
 *   global error handlers → validated store → auth (signing key, account seal, session restore)
 *   → analytics worker (first scoring pass) → event wiring → first render.
 *
 * Layers:  config/ core/ (pure) → data/ (store, schemas) → security/ (crypto, auth, rbac)
 *          → analytics/ (worker + client) → domain/ → ui/ + views/ → app/ (state, router, policy, actions, render)
 */
import { initAnalytics, whenReady } from './analytics/client.js';
import { initEvents } from './app/events.js';
import { render, requestRender } from './app/render.js';
import { initRouter } from './app/router.js';
import { logError, onError } from './core/logger.js';
import { fmtClock } from './core/utils.js';
import { DB, audit, initStore, loadReport, onStoreChange, onStoreIssue, saveDB, startCrossTabSync } from './data/store.js';
import { currentUser, initAuth, isStaff, onSessionExpired, verifyAccounts } from './security/auth.js';
import { toast } from './ui/toast.js';
import { initTooltips } from './ui/tooltip.js';
import { initLiquid } from './ui/liquid.js';
import { housekeeping } from './app/workflows.js';
import { ThemeManager } from './ui/theme.js';

let lastErrorToast = 0;
function installGlobalErrorHandlers() {
  window.addEventListener('error', (e) => { logError('window', e.error || e.message); });
  window.addEventListener('unhandledrejection', (e) => { logError('promise', e.reason); });
  onError((entry) => {
    if (entry.level !== 'error' || !document.getElementById('app')) return;
    const now = Date.now();
    if (now - lastErrorToast < 8000) return; // never flood the screen
    lastErrorToast = now;
    try { toast('Something went wrong in ' + entry.scope.split(':')[0] + '. It has been logged; you can keep working.', 'err'); } catch (x) { /* toast layer unavailable */ }
  });
}

function fatal(err) {
  logError('boot', err);
  const app = document.getElementById('app') || document.body;
  app.innerHTML = '<main class="boot-fail"><div class="card col gap-16"><h1>DentAttain could not start</h1>' +
    '<p class="muted">' + String((err && err.message) || err).replace(/[<>&]/g, '') + '</p>' +
    '<p class="small muted">Open DentAttain through <code>npm start</code> (http://localhost) rather than as a file, so the browser allows secure storage and background workers.</p>' +
    '<button class="btn primary" id="boot-reload">Reload</button></div></main>';
  const btn = document.getElementById('boot-reload');
  if (btn) btn.addEventListener('click', () => location.reload()); // no inline handlers: CSP forbids them
  document.documentElement.removeAttribute('data-booting');
}

async function boot() {
  console.log('BOOT 1: start');
  installGlobalErrorHandlers();
  ThemeManager.init(); // theme-boot.js already painted the right theme; this adds toggle, OS and cross-tab sync

  console.log('BOOT 2: before initStore');
  const report = await initStore();
  console.log('BOOT 3: after initStore', report);

  console.log('BOOT 4: before initAuth');
  const auth = await initAuth();
  console.log('BOOT 5: after initAuth', auth);

  if (report.repaired || report.notes.length) {
    audit('Storage check: ' + report.repaired + ' field(s) repaired' + (report.notes.length ? '; ' + report.notes.join('; ') : ''));
    saveDB('repair');
  }
  initAnalytics({ onUpdate: requestRender });
  await Promise.race([whenReady(), new Promise((r) => setTimeout(r, 4500))]);

  initRouter();
  initEvents();
  initTooltips();
  initLiquid();
  startCrossTabSync();

  onStoreIssue((kind, message) => toast(message, 'err'));
  onSessionExpired((message) => { toast(message); requestRender(); });
  onStoreChange((reason, extra) => {
    if (reason !== 'sync') return;
    verifyAccounts().catch((e) => logError('auth.sync', e));
    const u = currentUser();
    if (u && isStaff(u) && extra && extra.before && DB.feedback.length > extra.before.feedback.length) toast('New patient feedback received', 'ok');
    requestRender();
  });

  // Live waitlist-offer countdowns (24 h holds): update text in place; re-render when an offer lapses.
  setInterval(() => {
    try {
      let lapsed = false;
      document.querySelectorAll('[data-countdown]').forEach((el) => {
        const ms = +el.dataset.countdown - Date.now();
        el.textContent = fmtClock(ms); el.classList.toggle('low', ms < 6 * 3600e3); if (ms <= 0) lapsed = true;
      });
      if (lapsed && housekeeping()) render();
      currentUser(); // lets idle sessions expire even without interaction
    } catch (e) { logError('ticker', e); }
  }, 1000);

  render();
  document.documentElement.removeAttribute('data-booting');
  if (auth.integrity.repaired.length && !auth.integrity.verified) toast('Stored accounts failed an integrity check and were restored.', 'err');
  if (report.repaired) toast('Recovered ' + report.repaired + ' damaged field(s) from saved data.', 'ok');
}

boot().catch(fatal);
