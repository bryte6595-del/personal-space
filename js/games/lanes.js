// Lane Dodger: switch between three lanes to avoid the blocks coming down. The score is the distance travelled.
import { fitCanvas, onKeys, onSwipe, roundRect, themeColors } from './kit.js';
import { playTone } from '../modules/sound.js';

export const LANES = 3;
export const VIEW_ROWS = 12;       // how many rows tall the road looks
export const PLAYER_Y = 10;        // where the player sits on the road
const GAP = 6;                     // rows between two groups of blocks

export const speedFor = distance => Math.min(11, 6 + distance / 150);

export function createLanes() {
  return { lane: 1, blocks: [], distance: 0, nextSpawn: 0, alive: true };
}
export function moveLane(game, dir) {
  if (!game.alive) return;
  if (dir === 'left') game.lane = Math.max(0, game.lane - 1);
  if (dir === 'right') game.lane = Math.min(LANES - 1, game.lane + 1);
}
// Advances the game by dt seconds. Each group of blocks leaves at least one lane free.
export function stepLanes(game, dt, rng = Math.random) {
  if (!game.alive) return;
  const move = speedFor(game.distance) * dt;
  game.distance += move;
  game.blocks.forEach(b => { b.y += move; });
  game.blocks = game.blocks.filter(b => b.y < VIEW_ROWS + 1);
  game.nextSpawn -= move;
  if (game.nextSpawn <= 0) {
    const free = Math.floor(rng() * LANES), twoBlocks = rng() < 0.6;
    const lanes = [0, 1, 2].filter(l => l !== free);
    (twoBlocks ? lanes : [lanes[Math.floor(rng() * 2)]]).forEach(lane => game.blocks.push({ lane, y: -1 }));
    game.nextSpawn = GAP;
  }
  if (game.blocks.some(b => b.lane === game.lane && Math.abs(b.y - PLAYER_Y) < 0.8)) game.alive = false;
}
export const lanesScore = game => Math.floor(game.distance);

export function mountLanes(board, api) {
  board.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="Lane Dodger road"></canvas>');
  const canvas = board.querySelector('canvas'), ctx = canvas.getContext('2d');
  let game = createLanes(), state = 'ready', raf = 0, last = 0, colors = {}, width = 0, height = 0, shownScore = 0;

  function resize() { ({ width, height } = fitCanvas(canvas, ctx, board, 1.4, 340)); draw(); }
  function draw() {
    if (!width) return;
    const laneW = width / LANES, row = height / VIEW_ROWS;
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = colors.line; ctx.lineWidth = 2; ctx.setLineDash([row * 0.6, row * 0.5]);
    const offset = (game.distance * row) % (row * 1.1);
    ctx.lineDashOffset = -offset;
    for (let i = 1; i < LANES; i++) { ctx.beginPath(); ctx.moveTo(i * laneW, 0); ctx.lineTo(i * laneW, height); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.fillStyle = colors.strong;
    game.blocks.forEach(b => { roundRect(ctx, b.lane * laneW + laneW * 0.14, b.y * row + row * 0.1, laneW * 0.72, row * 0.8, 8); ctx.fill(); });
    ctx.fillStyle = colors.accent;
    roundRect(ctx, game.lane * laneW + laneW * 0.22, PLAYER_Y * row - row * 0.45, laneW * 0.56, row * 0.9, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(game.lane * laneW + laneW * 0.32, PLAYER_Y * row - row * 0.3, laneW * 0.36, row * 0.18);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (state !== 'playing') { last = now; return; }
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    stepLanes(game, dt);
    const score = lanesScore(game);
    if (score !== shownScore) { shownScore = score; api.setScore(score); }
    draw();
    if (!game.alive) { state = 'over'; playTone(150, 0.35, 'sawtooth', 0.07); api.gameOver(score, false); }
  }
  function start() {
    colors = themeColors(); game = createLanes(); shownScore = 0; state = 'playing';
    api.setScore(0); api.hideOverlay(); last = performance.now(); draw();
  }
  function turn(dir) {
    if (state !== 'playing' || (dir !== 'left' && dir !== 'right')) return;
    const before = game.lane; moveLane(game, dir);
    if (game.lane !== before) playTone(440, 0.03, 'square', 0.03);
    draw();
  }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; last = performance.now(); }
  onSwipe(canvas, turn, 20);
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') return;
    const rect = canvas.getBoundingClientRect(); turn(e.clientX - rect.left < rect.width / 2 ? 'left' : 'right');
  });
  const stopKeys = onKeys(canvas, (dir, event) => { if (dir) turn(dir); else if (event.key === ' ' || event.key === 'p' || event.key === 'P') { event.preventDefault(); if (state === 'playing') pause(); else if (state === 'paused') resume(); } });
  const onHidden = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('resize', resize);
  colors = themeColors(); resize();
  raf = requestAnimationFrame(frame);
  api.showOverlay({ title: 'Lane Dodger', text: 'Swipe left or right, tap the buttons, or use the arrow keys to change lanes. Dodge the blocks and go as far as you can.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return {
    destroy() { cancelAnimationFrame(raf); stopKeys(); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn, pause, resume, get state() { return state; }
  };
}
