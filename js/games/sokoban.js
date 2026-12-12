// Sokoban: push every box onto a marked spot. Boxes can only be pushed, never pulled.
import { fitCanvas, onKeys, onSwipe, roundRect, themeColors } from './kit.js';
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

export function mountSokoban(board, api) {
  board.insertAdjacentHTML('afterbegin', '<canvas class="game-canvas" aria-label="Sokoban board"></canvas>');
  const canvas = board.querySelector('canvas'), ctx = canvas.getContext('2d');
  board.insertAdjacentHTML('afterend', '<div class="game-extra"><span id="sokoban-level"></span><button type="button" class="button subtle" data-extra="undo">Undo</button><button type="button" class="button subtle" data-extra="reset">Restart level</button><button type="button" class="button subtle" data-extra="end">End run</button></div>');
  const extra = board.nextElementSibling;
  let index = 0, level = loadLevel(0), cleared = 0, state = 'ready', colors = {}, width = 0, height = 0;

  function label() { extra.querySelector('#sokoban-level').textContent = `Level ${index + 1} of ${LEVELS.length}`; }
  function resize() { ({ width, height } = fitCanvas(canvas, ctx, board, 0.85, 420)); draw(); }
  function draw() {
    if (!width) return;
    const cell = Math.floor(Math.min(width / level.w, height / level.h));
    const ox = Math.floor((width - cell * level.w) / 2), oy = Math.floor((height - cell * level.h) / 2);
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) {
      const key = x + ',' + y, px = ox + x * cell, py = oy + y * cell;
      if (level.walls.has(key)) { ctx.fillStyle = colors.muted; roundRect(ctx, px + 1, py + 1, cell - 2, cell - 2, cell * 0.15); ctx.fill(); continue; }
      ctx.fillStyle = colors.paper; ctx.fillRect(px, py, cell, cell);
      if (level.goals.has(key)) { ctx.fillStyle = colors.green; ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 0.14, 0, Math.PI * 2); ctx.fill(); }
      if (level.boxes.has(key)) {
        ctx.fillStyle = level.goals.has(key) ? colors.green : colors.accent;
        roundRect(ctx, px + cell * 0.1, py + cell * 0.1, cell * 0.8, cell * 0.8, cell * 0.15); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.strokeRect(px + cell * 0.28, py + cell * 0.28, cell * 0.44, cell * 0.44);
      }
    }
    const { x, y } = level.player;
    ctx.fillStyle = colors.strong; ctx.beginPath(); ctx.arc(ox + x * cell + cell / 2, oy + y * cell + cell / 2, cell * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; [-1, 1].forEach(s => { ctx.beginPath(); ctx.arc(ox + x * cell + cell / 2 + s * cell * 0.12, oy + y * cell + cell / 2 - cell * 0.06, cell * 0.06, 0, Math.PI * 2); ctx.fill(); });
  }
  function load(i) { index = i; level = loadLevel(i); label(); draw(); }
  function start() { colors = themeColors(); cleared = 0; state = 'playing'; api.setScore(0); api.hideOverlay(); load(0); }
  function finish(won) { state = 'over'; api.gameOver(cleared, won, won ? 'All levels cleared!' : 'Run ended'); }
  function move(dir) {
    if (state !== 'playing') return;
    const result = movePlayer(level, dir);
    if (!result.moved) return;
    playTone(result.pushed ? 300 : 380, 0.03, 'square', 0.03);
    draw();
    if (!isSolved(level)) return;
    cleared += 1; api.setScore(cleared); playTone(780, 0.15, 'triangle', 0.06);
    if (index + 1 >= LEVELS.length) { finish(true); return; }
    state = 'between';
    api.showOverlay({ title: `Level ${index + 1} cleared`, text: `${level.moves} moves`, buttons: [{ label: 'Next level', action: () => { state = 'playing'; api.hideOverlay(); load(index + 1); }, primary: true }, { label: 'End run', action: () => finish(false) }] });
  }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; }
  extra.addEventListener('click', event => {
    const action = event.target.closest('[data-extra]')?.dataset.extra;
    if (state !== 'playing' || !action) return;
    if (action === 'undo') { undoMove(level); draw(); } else if (action === 'reset') load(index); else finish(false);
  });
  onSwipe(canvas, move, 20);
  const stopKeys = onKeys(canvas, (dir, event) => {
    if (dir) move(dir);
    else if (event.key === 'z' || event.key === 'u') { if (state === 'playing') { undoMove(level); draw(); } }
    else if (event.key === 'r') { if (state === 'playing') load(index); }
  });
  const onHidden = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('resize', resize);
  colors = themeColors(); label(); resize();
  api.showOverlay({ title: 'Sokoban', text: 'Push every box onto a green spot. You can only push, not pull, so think before you move. Your score is the number of levels you clear in one run.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return {
    destroy() { stopKeys(); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); },
    restart: start, turn: move, pause, resume, get state() { return state; }
  };
}
