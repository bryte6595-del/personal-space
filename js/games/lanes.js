// Lane Dodger: switch between three lanes to avoid the cars coming down. The score is the distance travelled.
import { fitCanvas, lerp, onKeys, onSwipe, roundRect, themeColors } from './kit.js';
import { playTone } from '../modules/sound.js';

export const LANES = 3;
export const VIEW_ROWS = 12;       // how many rows tall the road looks
export const PLAYER_Y = 10;        // where the player sits on the road
export const CAR_COLORS = ['#3b6ea5', '#5f7f5a', '#d9a441', '#7a5a8c', '#c0504d'];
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
    (twoBlocks ? lanes : [lanes[Math.floor(rng() * 2)]]).forEach(lane => game.blocks.push({ lane, y: -1, color: Math.floor(rng() * CAR_COLORS.length) }));
    game.nextSpawn = GAP;
  }
  if (game.blocks.some(b => b.lane === game.lane && Math.abs(b.y - PLAYER_Y) < 0.8)) game.alive = false;
}
export const lanesScore = game => Math.floor(game.distance);

// Draws a small car with its front pointing up (or down). x, y is the centre.
function drawCar(ctx, x, y, w, h, color, down = false) {
  ctx.save(); ctx.translate(x, y); if (down) ctx.rotate(Math.PI);
  ctx.fillStyle = 'rgba(0,0,0,.2)'; roundRect(ctx, -w / 2 + 3, -h / 2 + 5, w, h, w * 0.22); ctx.fill();
  ctx.fillStyle = '#1d1a17';
  [[-1, -0.28], [1, -0.28], [-1, 0.26], [1, 0.26]].forEach(([sx, sy]) => { roundRect(ctx, sx * w * 0.5 - w * 0.09, sy * h - h * 0.1, w * 0.18, h * 0.2, 3); ctx.fill(); });
  ctx.fillStyle = color; roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.24); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.22)'; roundRect(ctx, -w * 0.46, -h * 0.48, w * 0.92, h * 0.16, w * 0.1); ctx.fill();
  ctx.fillStyle = '#26323d'; roundRect(ctx, -w * 0.36, -h * 0.28, w * 0.72, h * 0.2, w * 0.1); ctx.fill();
  roundRect(ctx, -w * 0.34, h * 0.14, w * 0.68, h * 0.14, w * 0.08); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.18)'; roundRect(ctx, -w * 0.3, -h * 0.06, w * 0.6, h * 0.2, w * 0.08); ctx.fill();
  ctx.fillStyle = '#fff3b0'; ctx.fillRect(-w * 0.4, -h / 2 + 1, w * 0.2, h * 0.05); ctx.fillRect(w * 0.2, -h / 2 + 1, w * 0.2, h * 0.05);
  ctx.fillStyle = '#e04a3f'; ctx.fillRect(-w * 0.4, h / 2 - h * 0.05 - 1, w * 0.2, h * 0.05); ctx.fillRect(w * 0.2, h / 2 - h * 0.05 - 1, w * 0.2, h * 0.05);
  ctx.restore();
}

export function mountLanes(board, api) {
  board.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="Lane Dodger road"></canvas>');
  const canvas = board.querySelector('canvas'), ctx = canvas.getContext('2d');
  let game = createLanes(), state = 'ready', raf = 0, last = 0, colors = {}, width = 0, height = 0, shownScore = 0, shownLane = 1, tilt = 0, shakeUntil = 0, overTimer = 0;

  function resize() { ({ width, height } = fitCanvas(canvas, ctx, board, 1.4, 340)); draw(); }
  function draw(now = performance.now()) {
    if (!width) return;
    const laneW = width / LANES, row = height / VIEW_ROWS;
    ctx.save();
    if (now < shakeUntil) ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    ctx.fillStyle = '#4a443d'; ctx.fillRect(-10, -10, width + 20, height + 20);
    ctx.fillStyle = '#f2e8d5'; ctx.fillRect(0, 0, 5, height); ctx.fillRect(width - 5, 0, 5, height);
    ctx.strokeStyle = 'rgba(242,232,213,.7)'; ctx.lineWidth = 3; ctx.setLineDash([row * 0.6, row * 0.5]);
    ctx.lineDashOffset = -((game.distance * row) % (row * 1.1));
    for (let i = 1; i < LANES; i++) { ctx.beginPath(); ctx.moveTo(i * laneW, 0); ctx.lineTo(i * laneW, height); ctx.stroke(); }
    ctx.setLineDash([]);
    game.blocks.forEach(b => drawCar(ctx, b.lane * laneW + laneW / 2, b.y * row, laneW * 0.58, row * 1.7, CAR_COLORS[b.color % CAR_COLORS.length], true));
    ctx.save(); ctx.translate(shownLane * laneW + laneW / 2, PLAYER_Y * row); ctx.rotate(tilt);
    drawCar(ctx, 0, 0, laneW * 0.58, row * 1.7, colors.accent);
    ctx.restore(); ctx.restore();
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (state === 'playing') {
      stepLanes(game, dt);
      const score = lanesScore(game);
      if (score !== shownScore) { shownScore = score; api.setScore(score); }
    }
    if (state === 'playing' || now < shakeUntil) {
      const before = shownLane;
      shownLane = lerp(shownLane, game.lane, Math.min(1, dt * 14));
      tilt = Math.max(-0.35, Math.min(0.35, (shownLane - before) * 9));
      draw(now);
    }
    if (state === 'playing' && !game.alive) {
      state = 'over'; shakeUntil = now + 350; playTone(150, 0.35, 'sawtooth', 0.07);
      overTimer = setTimeout(() => api.gameOver(lanesScore(game), false), 450);
    }
  }
  function start() {
    clearTimeout(overTimer); colors = themeColors(); game = createLanes(); shownScore = 0; shownLane = 1; tilt = 0; state = 'playing';
    api.setScore(0); api.hideOverlay(); last = performance.now(); draw();
  }
  function turn(dir) {
    if (state !== 'playing' || (dir !== 'left' && dir !== 'right')) return;
    const before = game.lane; moveLane(game, dir);
    if (game.lane !== before) playTone(440, 0.03, 'square', 0.03);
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
  api.showOverlay({ title: 'Lane Dodger', text: 'Swipe left or right, tap the buttons, or use the arrow keys to change lanes. Dodge the cars and go as far as you can.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return {
    destroy() { cancelAnimationFrame(raf); clearTimeout(overTimer); stopKeys(); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn, pause, resume, get state() { return state; }
  };
}
