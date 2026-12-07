/*
 * Pre-paint theme resolver (classic script, loaded synchronously in <head>).
 * Sets <html data-theme> before the first frame so a saved Frost (light) preference never
 * flashes Graphite (dark). Kept tiny and dependency-free; src/ui/theme.js owns everything else.
 * The CSP forbids inline scripts, which is why this lives in its own file.
 */
(function () {
  var KEY = 'dentattain.theme';
  var theme = null;
  try { theme = localStorage.getItem(KEY); } catch (e) { /* storage blocked: fall through to OS */ }
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  document.documentElement.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#EDF0F5' : '#0A0B0E');
})();
