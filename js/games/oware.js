// Oware: sow seeds around twelve pits and capture your opponent's seeds. Includes the rules, the computer player and the board screen.
import { playTone } from '../modules/sound.js';

// Pits 0-5 belong to player 1 (left to right), pits 6-11 to player 2. Seeds are sown in the order 0, 1, 2 ... 11, 0 ...
export const owner = pit => (pit < 6 ? 1 : 2);
export const newOware = () => ({ pits: Array(12).fill(4), store: [0, 0], turn: 1, moves: 0, over: false, winner: 0 });
const sideRange = player => (player === 1 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11]);
const seedsOn = (pits, player) => sideRange(player).reduce((sum, i) => sum + pits[i], 0);

// Sows the seeds of one pit (the starting pit is skipped on laps). Returns the new pits, the last pit and the pits that got a seed.
export function sow(pits, pit) {
  const next = pits.slice(), path = [];
  let seeds = next[pit], i = pit;
  next[pit] = 0;
  while (seeds > 0) { i = (i + 1) % 12; if (i === pit) continue; next[i] += 1; seeds -= 1; path.push(i); }
  return { pits: next, last: i, path };
}
// Pits captured by a move: the last pit and the unbroken run behind it on the opponent's side holding 2 or 3 seeds.
// If that would take every seed the opponent has, nothing is captured.
export function capturedPits(pits, last, player) {
  const taken = [];
  let i = last;
  while (owner(i) !== player && (pits[i] === 2 || pits[i] === 3)) { taken.push(i); i = (i + 11) % 12; }
  if (taken.length && taken.length && taken.reduce((s, p) => s + pits[p], 0) === seedsOn(pits, 3 - player)) return [];
  return taken;
}
// Pits the player to move may play. If the opponent has no seeds, only moves that give them seeds are allowed.
export function legalMoves(state) {
  const me = state.turn;
  const mine = sideRange(me).filter(i => state.pits[i] > 0);
  if (seedsOn(state.pits, 3 - me) > 0) return mine;
  return mine.filter(i => sow(state.pits, i).path.some(p => owner(p) !== me));
}
function finish(state) {
  const next = { ...state, pits: Array(12).fill(0), store: [state.store[0] + seedsOn(state.pits, 1), state.store[1] + seedsOn(state.pits, 2)], over: true };
  next.winner = next.store[0] > next.store[1] ? 1 : next.store[1] > next.store[0] ? 2 : 3;
  return next;
}
// Plays a pit. Returns { state, path, captured } where captured lists the emptied pits, or null if the move is not allowed.
export function applyMove(state, pit) {
  if (state.over || !legalMoves(state).includes(pit)) return null;
  const me = state.turn;
  const sown = sow(state.pits, pit);
  const captured = capturedPits(sown.pits, sown.last, me);
  const store = state.store.slice(), pits = sown.pits;
  captured.forEach(p => { store[me - 1] += pits[p]; pits[p] = 0; });
  let next = { pits, store, turn: 3 - me, moves: state.moves + 1, over: false, winner: 0 };
  if (store[me - 1] >= 25) next = { ...next, over: true, winner: me };
  else if (store[0] === 24 && store[1] === 24) next = { ...next, over: true, winner: 3 };
  else if (next.moves >= 200 || legalMoves(next).length === 0) next = finish(next);
  return { state: next, path: sown.path, captured };
}

// ---- computer player
const SCORE_WIN = 10000;
function evaluate(state, me) {
  if (state.over) return state.winner === me ? SCORE_WIN : state.winner === 3 ? 0 : -SCORE_WIN;
  const other = 3 - me;
  return (state.store[me - 1] - state.store[other - 1]) * 10 + (seedsOn(state.pits, me) - seedsOn(state.pits, other)) * 0.6 + (state.turn === me ? 1 : -1);
}
function search(state, depth, alpha, beta, me, budget) {
  budget.nodes += 1;
  if (depth === 0 || state.over || budget.nodes > budget.limit) return evaluate(state, me);
  const moves = legalMoves(state).map(pit => ({ pit, result: applyMove(state, pit) })).sort((a, b) => b.result.captured.length - a.result.captured.length);
  if (state.turn === me) {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, search(m.result.state, depth - 1, alpha, beta, me, budget)); alpha = Math.max(alpha, best); if (alpha >= beta) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, search(m.result.state, depth - 1, alpha, beta, me, budget)); beta = Math.min(beta, best); if (alpha >= beta) break; }
  return best;
}
export const LEVELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
// Picks a pit for the player to move. Easy plays loosely, Normal looks a few moves ahead, Hard looks much further.
export function chooseMove(state, level = 'normal', rng = Math.random) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0];
  if (level === 'easy') {
    if (rng() < 0.7) return moves[Math.floor(rng() * moves.length)];
    const greedy = moves.map(pit => ({ pit, got: applyMove(state, pit).captured.length })).sort((a, b) => b.got - a.got);
    return greedy[0].pit;
  }
  const depth = level === 'hard' ? 8 : 3, me = state.turn;
  let bestPit = moves[0], bestScore = -Infinity;
  moves.forEach(pit => {
    const score = search(applyMove(state, pit).state, depth - 1, -Infinity, Infinity, me, { nodes: 0, limit: level === 'hard' ? 90000 : 20000 }) + rng() * 0.01;
    if (score > bestScore) { bestScore = score; bestPit = pit; }
  });
  return bestPit;
}
// Finds which pit was played to get from one position to the next (used to replay an opponent's move).
export function findMove(from, to) {
  return legalMoves(from).find(pit => { const r = applyMove(from, pit); return r && JSON.stringify(r.state.pits) === JSON.stringify(to.pits) && r.state.store[0] === to.store[0] && r.state.store[1] === to.store[1]; }) ?? null;
}

// ---- board screen
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const seedDots = n => '<i></i>'.repeat(Math.min(n, 16));

// ctx: { seat, level, state, opponentName, online, onMove(state), onResign(), toast(text) }
export function mountOware(root, ctx) {
  const seat = ctx.seat || 1, opp = 3 - seat;
  let state = ctx.state || newOware(), view = { pits: state.pits.slice(), store: state.store.slice() };
  let busy = false, destroyed = false, pending = null, highlight = new Set(), message = '';
  const names = { me: 'You', opp: ctx.opponentName || 'Computer' };
  // Bottom row: my pits left to right. Top row: the opponent's pits, shown right to left.
  const mine = sideOf(seat), theirs = sideOf(opp).slice().reverse();
  function sideOf(p) { return p === 1 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11]; }

  root.innerHTML = `<div class="oware"><p class="oware-status" id="ow-status" aria-live="polite"></p>
    <div class="oware-board"><div class="oware-store" id="ow-store-opp"><b>0</b><small></small></div>
    <div class="oware-rows"><div class="oware-row">${theirs.map(i => `<button type="button" class="oware-pit" data-pit="${i}" disabled aria-label="Pit"><span class="oware-seeds"></span><b>0</b></button>`).join('')}</div>
    <div class="oware-row">${mine.map(i => `<button type="button" class="oware-pit" data-pit="${i}" aria-label="Pit"><span class="oware-seeds"></span><b>0</b></button>`).join('')}</div></div>
    <div class="oware-store" id="ow-store-me"><b>0</b><small></small></div></div>
    <div class="oware-actions" id="ow-actions"></div></div>`;
  const $ = sel => root.querySelector(sel);
  $('#ow-store-opp small').textContent = names.opp; $('#ow-store-me small').textContent = names.me;

  function draw() {
    root.querySelectorAll('.oware-pit').forEach(button => {
      const i = Number(button.dataset.pit), n = view.pits[i];
      button.querySelector('b').textContent = String(n);
      button.querySelector('.oware-seeds').innerHTML = seedDots(n);
      button.classList.toggle('lit', highlight.has(i));
      button.classList.toggle('playable', !busy && !state.over && state.turn === seat && owner(i) === seat && legalMoves(state).includes(i));
      button.setAttribute('aria-label', `Pit with ${n} seeds`);
    });
    $('#ow-store-me b').textContent = String(view.store[seat - 1]);
    $('#ow-store-opp b').textContent = String(view.store[opp - 1]);
    const status = $('#ow-status');
    if (state.over && !busy) status.textContent = state.winner === 3 ? 'It is a draw.' : state.winner === seat ? 'You won!' : `${names.opp} won.`;
    else if (message) status.textContent = message;
    else if (busy) status.textContent = '';
    else status.textContent = state.turn === seat ? 'Your move: pick one of your pits.' : (ctx.online ? `Waiting for ${names.opp}…` : 'Computer is thinking…');
    status.classList.toggle('good', state.over && state.winner === seat);
    renderActions();
  }
  function renderActions() {
    const box = $('#ow-actions');
    const wanted = ctx.online ? (state.over ? '' : '<button type="button" class="button subtle" data-ow="resign">Give up</button>') : '<button type="button" class="button subtle" data-ow="again">New game</button>';
    if (box.dataset.shown !== wanted) { box.dataset.shown = wanted; box.innerHTML = wanted; }
  }
  async function animate(pit, result) {
    busy = true; highlight = new Set(); message = ''; view.pits[pit] = 0; draw();
    for (const i of result.path) {
      if (destroyed) return;
      await wait(140); view.pits[i] += 1; highlight = new Set([i]); playTone(300 + i * 25, 0.04, 'triangle', 0.04); draw();
    }
    if (result.captured.length) {
      await wait(260); highlight = new Set(result.captured); draw(); playTone(180, 0.2, 'sawtooth', 0.05);
      await wait(380);
      const gained = result.captured.reduce((sum, i) => sum + view.pits[i], 0);
      result.captured.forEach(i => { view.pits[i] = 0; });
      view.store[state.turn - 1] += gained;
    }
    highlight = new Set(); busy = false;
  }
  async function play(pit) {
    const result = applyMove(state, pit);
    if (!result) return false;
    const mover = state.turn;
    await animate(pit, result);
    if (destroyed) return true;
    state = result.state; view = { pits: state.pits.slice(), store: state.store.slice() };
    draw();
    if (mover === seat && ctx.online && ctx.onMove) {
      const ok = await ctx.onMove(state);
      if (ok === false) message = 'Could not send your move. Reload to continue.';
      draw();
    }
    if (state.over) { playTone(state.winner === seat ? 760 : 200, 0.3, 'triangle', 0.06); return true; }
    if (pending) { const next = pending; pending = null; remote(next); }
    else if (!ctx.online && state.turn === opp) { await wait(450); if (!destroyed) await computerMove(); }
    return true;
  }
  async function computerMove() {
    if (destroyed || state.over || state.turn !== opp) return;
    const pit = chooseMove(state, ctx.level);
    if (pit !== null) await play(pit);
  }
  // A new position arrived from the other player: replay their move, or just show the position.
  function remote(next) {
    if (destroyed || !next || next.moves <= state.moves) return;
    if (busy) { pending = next; return; }
    const pit = next.moves === state.moves + 1 ? findMove(state, next) : null;
    if (pit !== null) play(pit);
    else { state = next; view = { pits: next.pits.slice(), store: next.store.slice() }; draw(); }
  }
  root.addEventListener('click', event => {
    const pitButton = event.target.closest('[data-pit]');
    if (pitButton) {
      if (busy || state.over || state.turn !== seat) return;
      const pit = Number(pitButton.dataset.pit);
      if (owner(pit) !== seat || view.pits[pit] === 0) return;
      if (!legalMoves(state).includes(pit)) { message = 'Your opponent has no seeds, so you must play a pit that gives them some.'; draw(); setTimeout(() => { message = ''; if (!destroyed) draw(); }, 2500); return; }
      message = ''; play(pit); return;
    }
    const action = event.target.closest('[data-ow]')?.dataset.ow;
    if (action === 'resign' && ctx.onResign) ctx.onResign();
    if (action === 'again') { state = newOware(); view = { pits: state.pits.slice(), store: state.store.slice() }; busy = false; pending = null; message = ''; box0(); draw(); }
  });
  function box0() { $('#ow-actions').dataset.shown = ''; }
  draw();
  if (!ctx.online && state.turn === opp && !state.over) computerMove();
  return {
    destroy() { destroyed = true; },
    remote,
    // The match was ended outside the board (for example, someone gave up).
    forceEnd(winner) { if (state.over) return; state = { ...state, over: true, winner }; draw(); },
    get state() { return state; }
  };
}
