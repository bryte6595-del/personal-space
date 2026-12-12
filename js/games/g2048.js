// 2048: slide the tiles, merge equal numbers, keep going.
import { fitCanvas, onKeys, onSwipe, roundRect, themeColors } from './kit.js';
import { playTone } from '../modules/sound.js';

export const SIZE = 4;

// Slides one row to the left, merging equal neighbours once. Returns the new row and the points gained.
export function slideRow(row) {
  const tiles = row.filter(Boolean), out = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === tiles[i + 1]) { out.push(tiles[i] * 2); gained += tiles[i] * 2; i++; } else out.push(tiles[i]);
  }
  while (out.length < SIZE) out.push(0);
  return { row: out, gained };
}
// Moves the whole board. Returns { board, gained, moved }.
export function slide(board, dir) {
  const get = (line, i) => (dir === 'left' ? board[line][i] : dir === 'right' ? board[line][SIZE - 1 - i] : dir === 'up' ? board[i][line] : board[SIZE - 1 - i][line]);
  const next = board.map(r => r.slice());
  let gained = 0, moved = false;
  for (let line = 0; line < SIZE; line++) {
    const result = slideRow(Array.from({ length: SIZE }, (_, i) => get(line, i)));
    gained += result.gained;
    result.row.forEach((value, i) => {
      const x = dir === 'left' ? i : dir === 'right' ? SIZE - 1 - i : line, y = dir === 'up' ? i : dir === 'down' ? SIZE - 1 - i : line;
      if (next[y][x] !== value) moved = true;
      next[y][x] = value;
    });
  }
  return { board: next, gained, moved };
}
export function addTile(board, rng = Math.random) {
  const empty = [];
  board.forEach((row, y) => row.forEach((v, x) => { if (!v) empty.push([x, y]); }));
  if (!empty.length) return false;
  const [x, y] = empty[Math.floor(rng() * empty.length)];
  board[y][x] = rng() < 0.9 ? 2 : 4;
  return true;
}
export function newBoard(rng = Math.random) {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  addTile(board, rng); addTile(board, rng);
  return board;
}
export function hasMoves(board) {
  return ['left', 'right', 'up', 'down'].some(dir => slide(board, dir).moved);
}

export function mount2048(boardEl, api) {
  boardEl.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="2048 board"></canvas>');
  const canvas = boardEl.querySelector('canvas'), ctx = canvas.getContext('2d');
  let board = newBoard(), score = 0, state = 'ready', colors = {}, px = 0;
  const TILE = { 2: ['#efe4cf', '#6b5a43'], 4: ['#ecd9b4', '#6b5a43'], 8: ['#e9b27a', '#fff'], 16: ['#e5935c', '#fff'], 32: ['#e07a4f', '#fff'], 64: ['#d65f3a', '#fff'], 128: ['#d9b44a', '#fff'], 256: ['#d1a73a', '#fff'], 512: ['#c89a2b', '#fff'], 1024: ['#6f9a68', '#fff'], 2048: ['#4f7f58', '#fff'] };

  function resize() { px = fitCanvas(canvas, ctx, boardEl, 1, 400).width; draw(); }
  function draw() {
    if (!px) return;
    const gap = Math.round(px * 0.025), cell = (px - gap * (SIZE + 1)) / SIZE;
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, px, px);
    board.forEach((row, y) => row.forEach((value, x) => {
      const cx = gap + x * (cell + gap), cy = gap + y * (cell + gap);
      const [fill, ink] = value ? (TILE[value] || ['#3f6f4a', '#fff']) : [colors.line, '#000'];
      ctx.globalAlpha = value ? 1 : 0.45; ctx.fillStyle = fill; roundRect(ctx, cx, cy, cell, cell, cell * 0.12); ctx.fill(); ctx.globalAlpha = 1;
      if (value) {
        ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const digits = String(value).length;
        ctx.font = `700 ${Math.floor(cell * (digits > 3 ? 0.32 : digits > 2 ? 0.4 : 0.5))}px Georgia, serif`;
        ctx.fillText(String(value), cx + cell / 2, cy + cell / 2 + 1);
      }
    }));
  }
  function start() {
    colors = themeColors(); board = newBoard(); score = 0; state = 'playing';
    api.setScore(0); api.hideOverlay(); draw();
  }
  function move(dir) {
    if (state !== 'playing') return;
    const result = slide(board, dir);
    if (!result.moved) return;
    board = result.board; score += result.gained; addTile(board);
    api.setScore(score);
    playTone(result.gained ? 520 : 320, 0.05, 'square', 0.04);
    draw();
    if (!hasMoves(board)) { state = 'over'; playTone(150, 0.35, 'sawtooth', 0.07); api.gameOver(score, false); }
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
    destroy() { stopKeys(); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn: move, pause, resume, get state() { return state; }
  };
}
