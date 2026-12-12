// Sokoban: push every box onto a marked spot. Boxes can only be pushed, never pulled.
import { easeOut, fitCanvas, lerp, onKeys, onSwipe, roundRect, themeColors } from './kit.js';
import { playTone } from '../modules/sound.js';

// # wall, space floor, . spot, $ box, * box on a spot, @ player, + player on a spot
export const LEVELS = [["######", "#   .#", "#@$  #", "#    #", "######"],
  ["#######", "#.   ##", "#   $@#", "#     #", "#######"],
  ["#######", "# @   #", "##$.  #", "#     #", "#.$   #", "#######"],
  ["#######", "# @## #", "# $$  #", "#    .#", "#  .  #", "#######"],
  ["########", "#      #", "#  @$  #", "##$#  .#", "#    . #", "########"],
  ["########", "#   .. #", "##$ .  #", "#@$ $ ##", "#      #", "########"],
  ["########", "# #    #", "# $  $ #", "#   #  #", "#   .$##", "#  ..@ #", "########"],
  ["########", "#    # #", "# $    #", "# $# . #", "#@$ .. #", "#     ##", "########"],
  ["########", "#    # #", "#. # $ #", "#$.@$  #", "#    $ #", "#..  # #", "########"],
  ["#########", "#  @  #.#", "#$$$#   #", "# .  #  #", "#.  $   #", "#. #    #", "#########"]];

export function loadLevel(index) {
  const rows = LEVELS[index];
  const level = { w: Math.max(...rows.map(r => r.length)), h: rows.length, walls: new Set(), goals: new Set(), boxes: new Set(), player: null, moves: 0, history: [] };
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const key = x + ',' + y;
    if (ch === '#') level.walls.add(key);
    if (ch === '.' || ch === '*' || ch === '+') level.goals.add(key);
    if (ch === '$' || ch === '*') level.boxes.add(key);
    if (ch === '@' || ch === '+') level.player = { x, y };
  }));
  return level;
}
const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const isSolved = level => [...level.goals].every(g => level.boxes.has(g));
// Tries to move the player. Returns { moved, pushed }.
export function movePlayer(level, dir) {
  const [dx, dy] = STEP[dir] || [0, 0];
  const nx = level.player.x + dx, ny = level.player.y + dy, key = nx + ',' + ny;
  if (level.walls.has(key)) return { moved: false, pushed: false };
  let pushed = false;
  if (level.boxes.has(key)) {
    const beyond = (nx + dx) + ',' + (ny + dy);
    if (level.walls.has(beyond) || level.boxes.has(beyond)) return { moved: false, pushed: false };
    level.history.push({ player: { ...level.player }, boxes: new Set(level.boxes) });
    level.boxes.delete(key); level.boxes.add(beyond); pushed = true;
  } else level.history.push({ player: { ...level.player }, boxes: new Set(level.boxes) });
  level.player = { x: nx, y: ny }; level.moves += 1;
  return { moved: true, pushed };
}
export function undoMove(level) {
  const last = level.history.pop();
  if (!last) return false;
  level.player = last.player; level.boxes = last.boxes; level.moves = Math.max(0, level.moves - 1);
  return true;
}

const MOVE_MS = 90, FLASH_MS = 380;

function drawWall(ctx, px, py, cell) {
  ctx.fillStyle = '#7a4e3a'; ctx.fillRect(px, py, cell, cell);
  ctx.strokeStyle = '#4f3226'; ctx.lineWidth = 1.5;
  const bh = cell / 3;
  for (let r = 0; r < 3; r++) {
    const y = py + r * bh, shift = r % 2 ? cell / 4 : 0;
    ctx.strokeRect(px + 0.5, y + 0.5, cell - 1, bh);
    ctx.beginPath(); ctx.moveTo(px + cell / 2 - shift, y); ctx.lineTo(px + cell / 2 - shift, y + bh); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(px + 1, py + 1, cell - 2, 3);
}
function drawCrate(ctx, x, y, cell, onGoal) {
  const m = cell * 0.07, s = cell - m * 2;
  ctx.fillStyle = 'rgba(0,0,0,.18)'; roundRect(ctx, x + m + 2, y + m + 3, s, s, cell * 0.1); ctx.fill();
  ctx.fillStyle = onGoal ? '#8fb27f' : '#c78f4c'; roundRect(ctx, x + m, y + m, s, s, cell * 0.1); ctx.fill();
  ctx.strokeStyle = onGoal ? '#4f7a48' : '#8a5a28'; ctx.lineWidth = Math.max(2, cell * 0.06);
  roundRect(ctx, x + m, y + m, s, s, cell * 0.1); ctx.stroke();
  ctx.lineWidth = Math.max(1.5, cell * 0.04);
  for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + m, y + m + s * i / 3); ctx.lineTo(x + m + s, y + m + s * i / 3); ctx.stroke(); }
  ctx.lineWidth = Math.max(2, cell * 0.06);
  ctx.beginPath(); ctx.moveTo(x + m + s * 0.12, y + m + s * 0.12); ctx.lineTo(x + m + s * 0.88, y + m + s * 0.88); ctx.moveTo(x + m + s * 0.88, y + m + s * 0.12); ctx.lineTo(x + m + s * 0.12, y + m + s * 0.88); ctx.stroke();
}
function drawHero(ctx, x, y, cell, dir, color) {
  const cx = x + cell / 2, cy = y + cell / 2, r = cell * 0.34;
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.95, r * 0.9, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.3, 0, Math.PI * 2); ctx.fill();
  const [dx, dy] = STEP[dir] || [0, 1], ex = dx * r * 0.22, ey = dy * r * 0.18;
  ctx.fillStyle = '#fff';
  [-1, 1].forEach(side => { ctx.beginPath(); ctx.arc(cx + side * r * 0.36 + ex, cy - r * 0.1 + ey, r * 0.2, 0, Math.PI * 2); ctx.fill(); });
  ctx.fillStyle = '#1d1a17';
  [-1, 1].forEach(side => { ctx.beginPath(); ctx.arc(cx + side * r * 0.36 + ex * 1.8, cy - r * 0.1 + ey * 1.8, r * 0.09, 0, Math.PI * 2); ctx.fill(); });
  ctx.strokeStyle = '#1d1a17'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx + ex * 0.6, cy + r * 0.3 + ey * 0.6, r * 0.25, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
}

export function mountSokoban(board, api) {
  board.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="Sokoban board"></canvas>');
  const canvas = board.querySelector('canvas'), ctx = canvas.getContext('2d');
  board.insertAdjacentHTML('afterend', '<div class="game-extra"><span id="sokoban-level"></span><button type="button" class="button subtle" data-extra="undo">Undo</button><button type="button" class="button subtle" data-extra="reset">Restart level</button><button type="button" class="button subtle" data-extra="end">End run</button></div>');
  const extra = board.nextElementSibling;
  let index = 0, level = loadLevel(0), cleared = 0, state = 'ready', colors = {}, width = 0, height = 0, facing = 'down', anim = null, flash = null, raf = 0, timer = 0;

  function label() { extra.querySelector('#sokoban-level').textContent = `Level ${index + 1} of ${LEVELS.length}`; }
  function resize() { ({ width, height } = fitCanvas(canvas, ctx, board, 0.85, 420)); draw(); }
  function draw(now = performance.now()) {
    if (!width) return;
    const cell = Math.floor(Math.min(width / level.w, height / level.h));
    const ox = Math.floor((width - cell * level.w) / 2), oy = Math.floor((height - cell * level.h) / 2);
    const k = anim ? easeOut(Math.min(1, (now - anim.start) / MOVE_MS)) : 1;
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) {
      const key = x + ',' + y, px = ox + x * cell, py = oy + y * cell;
      if (level.walls.has(key)) { drawWall(ctx, px, py, cell); continue; }
      ctx.fillStyle = (x + y) % 2 ? '#ece0c8' : '#f4ead6'; ctx.fillRect(px, py, cell, cell);
      if (level.goals.has(key)) {
        ctx.strokeStyle = colors.green; ctx.lineWidth = Math.max(2, cell * 0.07);
        ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 0.24, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = colors.green; ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 0.08, 0, Math.PI * 2); ctx.fill();
      }
    }
    level.boxes.forEach(key => {
      let [bx, by] = key.split(',').map(Number);
      if (anim && anim.box && anim.box.to === key) { const [fx, fy] = anim.box.from.split(',').map(Number); bx = lerp(fx, bx, k); by = lerp(fy, by, k); }
      drawCrate(ctx, ox + bx * cell, oy + by * cell, cell, level.goals.has(key) && !(anim && anim.box && anim.box.to === key && k < 1));
    });
    if (flash && now - flash.start < FLASH_MS) {
      const [fx, fy] = flash.key.split(',').map(Number), p = (now - flash.start) / FLASH_MS;
      ctx.strokeStyle = colors.green; ctx.globalAlpha = 1 - p; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(ox + fx * cell + cell / 2, oy + fy * cell + cell / 2, cell * (0.35 + 0.45 * p), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    const pxp = anim ? lerp(anim.from.x, level.player.x, k) : level.player.x, pyp = anim ? lerp(anim.from.y, level.player.y, k) : level.player.y;
    drawHero(ctx, ox + pxp * cell, oy + pyp * cell, cell, facing, colors.strong);
    if (anim && k >= 1) anim = null;
    if (flash && now - flash.start >= FLASH_MS) flash = null;
  }
  function loop(now) { draw(now); raf = anim || flash ? requestAnimationFrame(loop) : 0; }
  const animate = () => { if (!raf) raf = requestAnimationFrame(loop); };
  function load(i) { index = i; level = loadLevel(i); anim = null; flash = null; facing = 'down'; label(); draw(); }
  function start() { clearTimeout(timer); colors = themeColors(); cleared = 0; state = 'playing'; api.setScore(0); api.hideOverlay(); load(0); }
  function finish(won) { state = 'over'; api.gameOver(cleared, won, won ? 'All levels cleared!' : 'Run ended'); }
  function move(dir) {
    if (state !== 'playing') return;
    const from = { ...level.player }, [dx, dy] = STEP[dir];
    const boxFrom = (from.x + dx) + ',' + (from.y + dy);
    const result = movePlayer(level, dir);
    facing = dir;
    if (!result.moved) return;
    const boxTo = (from.x + 2 * dx) + ',' + (from.y + 2 * dy);
    anim = { start: performance.now(), from, box: result.pushed ? { from: boxFrom, to: boxTo } : null };
    if (result.pushed && level.goals.has(boxTo)) flash = { key: boxTo, start: performance.now() + MOVE_MS };
    playTone(result.pushed ? 300 : 380, 0.03, 'square', 0.03);
    animate();
    if (!isSolved(level)) return;
    cleared += 1; api.setScore(cleared); playTone(780, 0.15, 'triangle', 0.06);
    if (index + 1 >= LEVELS.length) { state = 'between'; timer = setTimeout(() => finish(true), 350); return; }
    state = 'between';
    timer = setTimeout(() => {
      if (state !== 'between') return;
      api.showOverlay({ title: `Level ${index + 1} cleared`, text: `${level.moves} moves`, buttons: [{ label: 'Next level', action: () => { state = 'playing'; api.hideOverlay(); load(index + 1); }, primary: true }, { label: 'End run', action: () => finish(false) }] });
    }, 350);
  }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; }
  extra.addEventListener('click', event => {
    const action = event.target.closest('[data-extra]')?.dataset.extra;
    if (state !== 'playing' || !action) return;
    if (action === 'undo') { undoMove(level); anim = null; draw(); } else if (action === 'reset') load(index); else finish(false);
  });
  onSwipe(canvas, move, 20);
  const stopKeys = onKeys(canvas, (dir, event) => {
    if (dir) move(dir);
    else if (event.key === 'z' || event.key === 'u') { if (state === 'playing') { undoMove(level); anim = null; draw(); } }
    else if (event.key === 'r') { if (state === 'playing') load(index); }
  });
  const onHidden = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('resize', resize);
  colors = themeColors(); label(); resize();
  api.showOverlay({ title: 'Sokoban', text: 'Push every crate onto a green circle. You can only push, not pull, so think before you move. Your score is the number of levels you clear in one run.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return {
    destroy() { cancelAnimationFrame(raf); clearTimeout(timer); stopKeys(); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn: move, pause, resume, get state() { return state; }
  };
}
