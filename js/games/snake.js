// Snake: swipe, arrow keys / WASD, or the on-screen buttons.
import { createGame, step, tickMs, turn } from './snake-core.js';
import { playTone } from '../modules/sound.js';

export const SNAKE = { cols: 20, rows: 20, controls: 'dpad' };

export function mountSnake(board, api) {
  board.insertAdjacentHTML('afterbegin', '<canvas id="snake-canvas" class="game-canvas" aria-label="Snake game board"></canvas>');
  const canvas = board.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let game = null, state = 'ready', raf = 0, last = 0, acc = 0, colors = {}, size = 0, cell = 0;

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    colors = { bg: pick('--soft', '#eee3d0'), line: pick('--line', '#d9c9ae'), snake: pick('--accent', '#b4552d'), head: pick('--accent-strong', '#8a3d1c'), food: '#5f7f5a' };
  }
  function resize() {
    const width = Math.floor(Math.min(board.clientWidth || 360, 420));
    const dpr = window.devicePixelRatio || 1;
    cell = Math.floor(width / SNAKE.cols);
    size = cell * SNAKE.cols;
    canvas.style.width = canvas.style.height = size + 'px';
    canvas.width = canvas.height = Math.floor(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw() {
    if (!size) return;
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = colors.line;
    for (let x = 0; x < SNAKE.cols; x++) for (let y = 0; y < SNAKE.rows; y++) if ((x + y) % 2 === 0) { ctx.globalAlpha = 0.25; ctx.fillRect(x * cell, y * cell, cell, cell); ctx.globalAlpha = 1; }
    const g = game || createGame(SNAKE.cols, SNAKE.rows);
    if (g.food) { ctx.fillStyle = colors.food; ctx.beginPath(); ctx.arc(g.food.x * cell + cell / 2, g.food.y * cell + cell / 2, cell * 0.36, 0, Math.PI * 2); ctx.fill(); }
    g.snake.forEach((s, i) => {
      ctx.fillStyle = i === 0 ? colors.head : colors.snake;
      roundRect(s.x * cell + 1, s.y * cell + 1, cell - 2, cell - 2, cell * 0.3); ctx.fill();
    });
    const h = g.snake[0];
    const eyeDx = g.dir === 'left' ? -1 : g.dir === 'right' ? 1 : 0, eyeDy = g.dir === 'up' ? -1 : g.dir === 'down' ? 1 : 0;
    const px = h.x * cell + cell / 2, py = h.y * cell + cell / 2, off = cell * 0.18;
    ctx.fillStyle = '#fff';
    [[-1, -1], [1, 1]].forEach(([a, b]) => { const ex = px + (eyeDx ? eyeDx * off : a * off), ey = py + (eyeDy ? eyeDy * off : b * off); ctx.beginPath(); ctx.arc(ex, ey, cell * 0.09, 0, Math.PI * 2); ctx.fill(); });
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (state !== 'playing') { last = now; return; }
    acc += Math.min(now - last, 250); last = now;
    let drew = false;
    while (acc >= tickMs(game.score) && state === 'playing') {
      acc -= tickMs(game.score);
      const result = step(game);
      drew = true;
      canvas.dataset.dir = game.dir; canvas.dataset.score = String(game.score);
      if (result.type === 'eat') { api.setScore(game.score); playTone(660, 0.07, 'square', 0.05); }
      if (!game.alive) { state = 'over'; playTone(150, 0.35, 'sawtooth', 0.07); draw(); api.gameOver(game.score, game.won); return; }
    }
    if (drew) draw();
  }
  function start() {
    readColors();
    game = createGame(SNAKE.cols, SNAKE.rows);
    api.setScore(0); api.hideOverlay();
    state = 'playing'; acc = 0; last = performance.now();
    draw();
  }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; last = performance.now(); }
  function dirTurn(dir) {
    if (state === 'ready' || state === 'over') return;
    if (state === 'paused') return;
    if (game) turn(game, dir);
  }
  const keyMap = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
  function onKey(event) {
    if (!document.body.contains(canvas)) { cleanup(); return; }
    if (event.target.closest && event.target.closest('input, textarea')) return;
    if (keyMap[event.key]) { event.preventDefault(); dirTurn(keyMap[event.key]); }
    else if (event.key === ' ' || event.key === 'p' || event.key === 'P') { event.preventDefault(); if (state === 'playing') pause(); else if (state === 'paused') resume(); }
  }
  let touchX = 0, touchY = 0;
  const onTouchStart = e => { const t = e.touches[0]; touchX = t.clientX; touchY = t.clientY; };
  const onTouchMove = e => {
    e.preventDefault();
    const t = e.touches[0]; const dx = t.clientX - touchX, dy = t.clientY - touchY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    dirTurn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    touchX = t.clientX; touchY = t.clientY;
  };
  const onHidden = () => { if (document.hidden) pause(); };
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('resize', resize);
  function cleanup() {
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('resize', resize);
  }
  readColors(); resize();
  raf = requestAnimationFrame(frame);
  api.showOverlay({ title: 'Snake', text: 'Swipe on the board, use the arrow keys, or tap the buttons. Eat the green dots. Do not hit the walls or yourself.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return { destroy: cleanup, restart: start, turn: dirTurn, pause, resume, get state() { return state; } };
}
