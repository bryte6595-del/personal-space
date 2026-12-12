// Small helpers shared by the games: theme colours, canvas sizing, swipe and keyboard input.
export function themeColors() {
  const css = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return { bg: pick('--soft', '#eee3d0'), line: pick('--line', '#d9c9ae'), paper: pick('--paper', '#fbf6ec'), accent: pick('--accent', '#b4552d'), strong: pick('--accent-strong', '#8a3d1c'), muted: pick('--muted', '#7a6a55'), green: '#5f7f5a' };
}

// Sizes a canvas to fit the board and returns the pixel size it ended up with.
export function fitCanvas(canvas, ctx, board, ratio, maxWidth = 420) {
  const width = Math.floor(Math.min(board.clientWidth || 360, maxWidth));
  const height = Math.floor(width * ratio);
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
  canvas.width = Math.floor(width * dpr); canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width, height };
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// Calls onDir('up' | 'down' | 'left' | 'right') once per swipe: after it fires, the finger has to lift before the next swipe counts.
export function onSwipe(el, onDir, min = 24) {
  let x0 = 0, y0 = 0, fired = false;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; fired = false; }, { passive: true });
  el.addEventListener('touchmove', e => {
    e.preventDefault();
    if (fired) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return;
    fired = true;
    onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }, { passive: false });
}

// Listens to arrow keys / WASD while the element is on the page. Returns a function that stops listening.
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
export function onKeys(el, handler) {
  const listener = event => {
    if (!document.body.contains(el)) { document.removeEventListener('keydown', listener); return; }
    if (event.target.closest && event.target.closest('input, textarea')) return;
    const dir = KEYS[event.key];
    if (dir) { event.preventDefault(); handler(dir, event); } else handler(null, event);
  };
  document.addEventListener('keydown', listener);
  return () => document.removeEventListener('keydown', listener);
}

// Easing helpers for the animations.
export const easeOut = t => 1 - (1 - t) * (1 - t);
export const lerp = (a, b, t) => a + (b - a) * t;
