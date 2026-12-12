// 2048: slide the tiles, merge equal numbers, keep going.
import { easeOut, fitCanvas, lerp, onKeys, onSwipe, roundRect, themeColors } from './kit.js';
import { playTone } from '../modules/sound.js';

export const SIZE = 4;

// Slides one row to the left, merging equal neighbours once. Returns the new row, the points gained,
// and where each tile went (from/to are positions in the row; merge marks a tile that joined another).
export function slideRow(row) {
  const out = [], moves = [];
  let gained = 0, lastMerged = false;
  row.forEach((value, from) => {
    if (!value) return;
    const last = out.length - 1;
    if (last >= 0 && out[last] === value && !lastMerged) {
      out[last] = value * 2; gained += value * 2; lastMerged = true;
      moves.push({ from, to: last, value, merge: true });
    } else {
      out.push(value); lastMerged = false;
      moves.push({ from, to: out.length - 1, value, merge: false });
    }
  });
  while (out.length < SIZE) out.push(0);
  return { row: out, gained, moves };
}
// Moves the whole board. Returns { board, gained, moved, moves } where moves lists every tile's start and end square.
export function slide(board, dir) {
  const pos = (line, i) => (dir === 'left' ? { x: i, y: line } : dir === 'right' ? { x: SIZE - 1 - i, y: line } : dir === 'up' ? { x: line, y: i } : { x: line, y: SIZE - 1 - i });
  const next = board.map(r => r.slice());
  const moves = [];
  let gained = 0, moved = false;
  for (let line = 0; line < SIZE; line++) {
    const result = slideRow(Array.from({ length: SIZE }, (_, i) => { const p = pos(line, i); return board[p.y][p.x]; }));
    gained += result.gained;
    result.moves.forEach(m => moves.push({ from: pos(line, m.from), to: pos(line, m.to), value: m.value, merge: m.merge }));
    result.row.forEach((value, i) => { const p = pos(line, i); if (next[p.y][p.x] !== value) moved = true; next[p.y][p.x] = value; });
  }
  return { board: next, gained, moved, moves };
}
export function addTile(board, rng = Math.random) {
  const empty = [];
  board.forEach((row, y) => row.forEach((v, x) => { if (!v) empty.push([x, y]); }));
  if (!empty.length) return null;
  const [x, y] = empty[Math.floor(rng() * empty.length)];
  board[y][x] = rng() < 0.9 ? 2 : 4;
  return { x, y };
}
export function newBoard(rng = Math.random) {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  addTile(board, rng); addTile(board, rng);
  return board;
}
export function hasMoves(board) {
  return ['left', 'right', 'up', 'down'].some(dir => slide(board, dir).moved);
}

const SLIDE_MS = 110, POP_MS = 150;

export function mount2048(boardEl, api) {
  boardEl.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="2048 board"></canvas>');
  const canvas = boardEl.querySelector('canvas'), ctx = canvas.getContext('2d');
  let board = newBoard(), score = 0, state = 'ready', colors = {}, px = 0, anim = null, raf = 0, overTimer = 0;
  const TILE = { 2: ['#efe4cf', '#6b5a43'], 4: ['#ecd9b4', '#6b5a43'], 8: ['#e9b27a', '#fff'], 16: ['#e5935c', '#fff'], 32: ['#e07a4f', '#fff'], 64: ['#d65f3a', '#fff'], 128: ['#d9b44a', '#fff'], 256: ['#d1a73a', '#fff'], 512: ['#c89a2b', '#fff'], 1024: ['#6f9a68', '#fff'], 2048: ['#4f7f58', '#fff'] };

  const metrics = () => { const gap = Math.round(px * 0.025); return { gap, cell: (px - gap * (SIZE + 1)) / SIZE }; };
  function drawTile(value, x, y, scale = 1) {
    const { gap, cell } = metrics();
    const [fill, ink] = TILE[value] || ['#3f6f4a', '#fff'];
    const size = cell * scale, cx = gap + x * (cell + gap) + (cell - size) / 2, cy = gap + y * (cell + gap) + (cell - size) / 2;
    ctx.fillStyle = 'rgba(0,0,0,.14)'; roundRect(ctx, cx, cy + size * 0.04, size, size, size * 0.12); ctx.fill();
    ctx.fillStyle = fill; roundRect(ctx, cx, cy, size, size, size * 0.12); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; roundRect(ctx, cx + size * 0.05, cy + size * 0.04, size * 0.9, size * 0.32, size * 0.1); ctx.fill();
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const digits = String(value).length;
    ctx.font = `700 ${Math.floor(size * (digits > 3 ? 0.32 : digits > 2 ? 0.4 : 0.5))}px Georgia, serif`;
    ctx.fillText(String(value), cx + size / 2, cy + size / 2 + 1);
  }
  function draw(now = performance.now()) {
    if (!px) return;
    const { gap, cell } = metrics();
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, px, px);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { ctx.globalAlpha = 0.45; ctx.fillStyle = colors.line; roundRect(ctx, gap + x * (cell + gap), gap + y * (cell + gap), cell, cell, cell * 0.12); ctx.fill(); ctx.globalAlpha = 1; }
    const t = anim ? now - anim.start : Infinity;
    if (anim && t < SLIDE_MS) {
      const k = easeOut(t / SLIDE_MS);
      anim.moves.forEach(m => drawTile(m.value, lerp(m.from.x, m.to.x, k), lerp(m.from.y, m.to.y, k)));
      return;
    }
    const p = anim ? Math.min(1, (t - SLIDE_MS) / POP_MS) : 1;
    board.forEach((row, y) => row.forEach((value, x) => {
      if (!value) return;
      let scale = 1;
      if (anim && anim.merged.has(x + ',' + y)) scale = 1 + 0.18 * Math.sin(Math.PI * p);
      if (anim && anim.spawn && anim.spawn.x === x && anim.spawn.y === y) scale = easeOut(p);
      drawTile(value, x, y, scale);
    }));
    if (anim && p >= 1) anim = null;
  }
  function loop(now) { draw(now); raf = anim ? requestAnimationFrame(loop) : 0; }
  const animate = () => { if (!raf) raf = requestAnimationFrame(loop); };
  function resize() { px = fitCanvas(canvas, ctx, boardEl, 1, 400).width; draw(); }
  function start() {
    clearTimeout(overTimer);
    colors = themeColors(); board = newBoard(); score = 0; state = 'playing'; anim = null;
    api.setScore(0); api.hideOverlay(); draw();
  }
  function move(dir) {
    if (state !== 'playing') return;
    const result = slide(board, dir);
    if (!result.moved) return;
    board = result.board; score += result.gained;
    const spawn = addTile(board);
    anim = { start: performance.now(), moves: result.moves, merged: new Set(result.moves.filter(m => m.merge).map(m => m.to.x + ',' + m.to.y)), spawn };
    api.setScore(score);
    playTone(result.gained ? 520 : 320, 0.05, 'square', 0.04);
    animate();
    if (!hasMoves(board)) { state = 'over'; playTone(150, 0.35, 'sawtooth', 0.07); overTimer = setTimeout(() => api.gameOver(score, false), 450); }
  }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; }
  onSwipe(canvas, move);
  const stopKeys = onKeys(canvas, (dir, event) => { if (dir) move(dir); else if (event.key === ' ' || event.key === 'p' || event.key === 'P') { event.preventDefault(); if (state === 'playing') pause(); else if (state === 'paused') resume(); } });
  const onHidden = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('resize', resize);
  colors = themeColors(); resize();
  api.showOverlay({ title: '2048', text: 'Swipe, or use the arrow keys or buttons, to slide the tiles. Equal numbers merge. Reach 2048 and keep going for a higher score.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return {
    destroy() { cancelAnimationFrame(raf); clearTimeout(overTimer); stopKeys(); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn: move, pause, resume, get state() { return state; }
  };
}
