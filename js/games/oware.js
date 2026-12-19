// Oware: drop beads round the board, win extra turns by ending in your score pit, and capture the beads opposite an empty pit.
import { playTone } from '../modules/sound.js';

// Board positions: 0-5 player 1's pits (left to right), 6 player 1's score pit, 7-12 player 2's pits, 13 player 2's score pit.
export const STORE = { 1: 6, 2: 13 };
const PITS = { 1: [0, 1, 2, 3, 4, 5], 2: [7, 8, 9, 10, 11, 12] };
export const ownerOf = pos => (pos <= 5 ? 1 : pos >= 7 && pos <= 12 ? 2 : 0);
export const oppositeOf = pos => 12 - pos;
export const newOware = () => ({ board: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0], turn: 1, moves: 0, over: false, winner: 0 });
const beadsOnSide = (board, player) => PITS[player].reduce((sum, p) => sum + board[p], 0);

// Drops the beads of one pit. Your own score pit is skipped unless the bead is your very last; the other player's score pit is always skipped.
export function sow(board, pit, player) {
  const next = board.slice(), path = [];
  let beads = next[pit], pos = pit;
  next[pit] = 0;
  while (beads > 0) {
    pos = (pos + 1) % 14;
    if (pos === STORE[3 - player]) continue;
    if (pos === STORE[player] && beads > 1) continue;
    next[pos] += 1; beads -= 1; path.push(pos);
  }
  return { board: next, last: pos, path };
}
export const legalMoves = state => PITS[state.turn].filter(p => state.board[p] > 0);
// Plays a pit. Returns { state, path, captured, extra } or null if the move is not allowed. captured is { pit, from, count } when a capture happens.
export function applyMove(state, pit) {
  if (state.over || !legalMoves(state).includes(pit)) return null;
  const me = state.turn, sown = sow(state.board, pit, me), board = sown.board;
  let captured = null, extra = false;
  if (sown.last === STORE[me]) extra = true;
  else if (ownerOf(sown.last) === me && board[sown.last] === 1 && board[oppositeOf(sown.last)] > 0) {
    const from = oppositeOf(sown.last), count = board[from] + 1;
    captured = { pit: sown.last, from, count };
    board[STORE[me]] += count; board[from] = 0; board[sown.last] = 0;
  }
  let next = { board, turn: extra ? me : 3 - me, moves: state.moves + 1, over: false, winner: 0 };
  if (beadsOnSide(board, 1) === 0 || beadsOnSide(board, 2) === 0) {
    [1, 2].forEach(p => { board[STORE[p]] += beadsOnSide(board, p); PITS[p].forEach(i => { board[i] = 0; }); });
    next = { ...next, over: true, winner: board[6] > board[13] ? 1 : board[13] > board[6] ? 2 : 3 };
  }
  return { state: next, path: sown.path, captured, extra };
}

// ---- computer player
function evaluate(state, me) {
  const other = 3 - me;
  if (state.over) return state.winner === me ? 10000 : state.winner === 3 ? 0 : -10000;
  return (state.board[STORE[me]] - state.board[STORE[other]]) * 10 + (beadsOnSide(state.board, me) - beadsOnSide(state.board, other)) * 0.5;
}
function search(state, depth, alpha, beta, me, budget) {
  budget.nodes += 1;
  if (depth === 0 || state.over || budget.nodes > budget.limit) return evaluate(state, me);
  const moves = legalMoves(state).map(pit => ({ pit, result: applyMove(state, pit) })).sort((a, b) => (b.result.extra - a.result.extra) || ((b.result.captured?.count || 0) - (a.result.captured?.count || 0)));
  const maximising = state.turn === me;
  let best = maximising ? -Infinity : Infinity;
  for (const m of moves) {
    const score = search(m.result.state, depth - 1, alpha, beta, me, budget);
    if (maximising) { best = Math.max(best, score); alpha = Math.max(alpha, best); } else { best = Math.min(best, score); beta = Math.min(beta, best); }
    if (alpha >= beta) break;
  }
  return best;
}
export const LEVELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
// Easy plays loosely, Normal looks a few moves ahead, Hard looks much further.
export function chooseMove(state, level = 'normal', rng = Math.random) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0];
  if (level === 'easy') {
    if (rng() < 0.65) return moves[Math.floor(rng() * moves.length)];
    const gain = pit => { const r = applyMove(state, pit); return (r.extra ? 2 : 0) + (r.captured?.count || 0); };
    return moves.slice().sort((a, b) => gain(b) - gain(a))[0];
  }
  const depth = level === 'hard' ? 9 : 4, me = state.turn;
  let bestPit = moves[0], bestScore = -Infinity;
  moves.forEach(pit => {
    const score = search(applyMove(state, pit).state, depth - 1, -Infinity, Infinity, me, { nodes: 0, limit: level === 'hard' ? 120000 : 25000 }) + rng() * 0.01;
    if (score > bestScore) { bestScore = score; bestPit = pit; }
  });
  return bestPit;
}
// Finds which pit was played to get from one position to the next (used to replay a friend's move).
export function findMove(from, to) {
  return legalMoves(from).find(pit => { const r = applyMove(from, pit); return r && JSON.stringify(r.state.board) === JSON.stringify(to.board); }) ?? null;
}

// ---- board screen
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const BEAD_COLORS = ['#f2e2c0', '#e0654f', '#4fa3d9', '#d9b44a', '#7bb27a', '#b58ad6'];

// Lays out n beads inside a round pit (percent positions), as a sunflower pattern so every bead stays visible.
function layoutRound(n) {
  if (n === 1) return [{ x: 50, y: 50, size: 30 }];
  const c = 36 / Math.sqrt(n), size = Math.min(26, c * 1.55), golden = 2.39996;
  return Array.from({ length: n }, (_, k) => { const r = c * Math.sqrt(k + 0.5), a = k * golden; return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a), size }; });
}
// Shows count beads inside the container, reusing bead elements so they glide to their new places.
function showBeads(container, count, round) {
  while (container.children.length > count) container.lastChild.remove();
  while (container.children.length < count) { const bead = document.createElement('i'); bead.style.background = BEAD_COLORS[container.children.length % BEAD_COLORS.length]; container.appendChild(bead); }
  if (!round) return;
  layoutRound(count).forEach((spot, k) => { const style = container.children[k].style; style.left = spot.x + '%'; style.top = spot.y + '%'; style.width = style.height = spot.size + '%'; });
}

// ctx: { seat, level, state, opponentName, online, onMove(state), onResign() }
export function mountOware(root, ctx) {
  const seat = ctx.seat || 1, opp = 3 - seat;
  let state = ctx.state || newOware(), view = state.board.slice();
  let busy = false, destroyed = false, pending = null, highlight = new Set(), message = '';
  const names = { me: 'You', opp: ctx.opponentName || 'Computer' };
  // Bottom row: my pits left to right. Top row: the opponent's pits, shown right to left so each pit sits across from its partner.
  const mine = PITS[seat], theirs = PITS[opp].slice().reverse();
  const pitButton = (i, disabled) => `<button type="button" class="mc-pit" data-pit="${i}" ${disabled ? 'disabled' : ''} aria-label="Pit"><span class="mc-beads"></span></button>`;

  root.innerHTML = `<div class="oware"><p class="mc-status" id="mc-status" aria-live="polite"></p>
    <div class="mc-board"><div class="mc-store opp" id="mc-store-opp"><span class="mc-name"></span><b>0</b><span class="mc-beads store"></span></div>
    <div class="mc-rows"><div class="mc-row">${theirs.map(i => pitButton(i, true)).join('')}</div><div class="mc-row">${mine.map(i => pitButton(i, false)).join('')}</div></div>
    <div class="mc-store me" id="mc-store-me"><span class="mc-name"></span><b>0</b><span class="mc-beads store"></span></div></div>
    <div class="mc-actions" id="mc-actions"></div></div>`;
  const $ = sel => root.querySelector(sel);
  $('#mc-store-opp .mc-name').textContent = names.opp; $('#mc-store-me .mc-name').textContent = names.me;

  function draw() {
    root.querySelectorAll('.mc-pit').forEach(button => {
      const i = Number(button.dataset.pit);
      showBeads(button.querySelector('.mc-beads'), view[i], true);
      button.classList.toggle('lit', highlight.has(i));
      button.classList.toggle('playable', !busy && !state.over && state.turn === seat && ownerOf(i) === seat && view[i] > 0);
      button.setAttribute('aria-label', `Pit with ${view[i]} beads`);
    });
    [['#mc-store-me', seat], ['#mc-store-opp', opp]].forEach(([sel, p]) => { $(`${sel} b`).textContent = String(view[STORE[p]]); showBeads($(`${sel} .mc-beads`), view[STORE[p]], false); $(sel).classList.toggle('lit', highlight.has(STORE[p])); });
    const status = $('#mc-status');
    if (state.over && !busy) status.textContent = state.winner === 3 ? 'It is a draw.' : state.winner === seat ? 'You won!' : `${names.opp} won.`;
    else if (message) status.textContent = message;
    else if (busy) status.textContent = '';
    else status.textContent = state.turn === seat ? 'Your move: pick one of your pits.' : (ctx.online ? `Waiting for ${names.opp}…` : 'Computer is thinking…');
    status.classList.toggle('good', state.over && state.winner === seat);
    const wanted = ctx.online ? (state.over ? '' : '<button type="button" class="button subtle" data-mc="resign">Give up</button>') : '<button type="button" class="button subtle" data-mc="again">New game</button>';
    const box = $('#mc-actions');
    if (box.dataset.shown !== wanted) { box.dataset.shown = wanted; box.innerHTML = wanted; }
  }
  async function animate(pit, result) {
    busy = true; highlight = new Set(); message = ''; view[pit] = 0; draw();
    for (const i of result.path) {
      if (destroyed) return;
      await wait(150); view[i] += 1; highlight = new Set([i]); playTone(280 + (i % 7) * 40, 0.04, 'triangle', 0.04); draw();
    }
    if (result.captured) {
      const { pit: landed, from, count } = result.captured;
      await wait(250); highlight = new Set([landed, from]); draw(); playTone(180, 0.2, 'sawtooth', 0.05);
      await wait(420);
      view[landed] = 0; view[from] = 0; view[STORE[state.turn]] += count; highlight = new Set([STORE[state.turn]]); draw();
      await wait(250);
    }
    highlight = new Set(); busy = false;
  }
  async function play(pit) {
    const result = applyMove(state, pit);
    if (!result) return false;
    const mover = state.turn;
    await animate(pit, result);
    if (destroyed) return true;
    state = result.state; view = state.board.slice();
    if (!state.over) message = result.extra ? (mover === seat ? 'Your last bead landed in your score pit: go again!' : `${names.opp} gets another turn.`) : result.captured ? (mover === seat ? `You captured ${result.captured.count} beads!` : `${names.opp} captured ${result.captured.count} beads.`) : '';
    draw();
    if (mover === seat && ctx.online && ctx.onMove) {
      const ok = await ctx.onMove(state);
      if (ok === false) { message = 'Could not send your move. Reload to continue.'; draw(); }
    }
    if (state.over) { message = ''; draw(); playTone(state.winner === seat ? 760 : 200, 0.3, 'triangle', 0.06); return true; }
    if (pending) { const next = pending; pending = null; remote(next); }
    else if (!ctx.online && state.turn === opp) { await wait(600); if (!destroyed) await computerMove(); }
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
    else { state = next; view = next.board.slice(); message = ''; draw(); }
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-pit]');
    if (button) {
      if (busy || state.over || state.turn !== seat) return;
      const pit = Number(button.dataset.pit);
      if (ownerOf(pit) !== seat || view[pit] === 0) return;
      message = ''; play(pit); return;
    }
    const action = event.target.closest('[data-mc]')?.dataset.mc;
    if (action === 'resign' && ctx.onResign) ctx.onResign();
    if (action === 'again') { state = newOware(); view = state.board.slice(); busy = false; pending = null; message = ''; draw(); }
  });
  draw();
  return {
    destroy() { destroyed = true; },
    remote,
    // The match was ended outside the board (for example, someone gave up).
    forceEnd(winner) { if (state.over) return; state = { ...state, over: true, winner }; draw(); },
    get state() { return state; }
  };
}
