// Sets the theme before the first paint, so the wrong one never flashes. Loaded by index.html.
// src/utils/theme.ts takes over once the app runs; a test keeps the two in step.
(function () {
  var choice = null;
  try { choice = localStorage.getItem('trakoria_theme'); } catch { /* Storage denied: follow the device. */ }
  var light = choice === 'light'
    || (choice !== 'dark' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.content = light ? '#F1EEE6' : '#0B0D10';
})();
