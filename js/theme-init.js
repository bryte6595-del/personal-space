// Runs before the page paints so the chosen theme never flashes. Keep in sync with modules/theme.js.
(function () {
  try {
    var root = document.documentElement;
    var mode = localStorage.getItem('ps-mode');
    var accent = localStorage.getItem('ps-accent');
    if (!mode) mode = localStorage.getItem('ps-theme') === 'dark' ? 'dark' : 'light';
    if (['light', 'dark', 'auto'].indexOf(mode) < 0) mode = 'light';
    var old = { teal: 'sage', green: 'sage', blue: 'cobalt', purple: 'plum', warm: 'rust', rose: 'plum' };
    if (old[accent]) accent = old[accent];
    if (['rust', 'sage', 'cobalt', 'plum', 'mustard'].indexOf(accent) < 0) accent = 'rust';
    var dark = mode === 'dark' || (mode === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.mode = dark ? 'dark' : 'light';
    root.dataset.pref = mode;
    root.dataset.accent = accent;
  } catch (e) { /* storage blocked: defaults apply */ }
})();
