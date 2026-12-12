// Memory Match: flip two cards at a time and find all the pairs in as few moves as possible.
import { playTone } from '../modules/sound.js';

export const SYMBOLS = ['\u{1F34E}', '\u{1F41F}', '\u{1F319}', '⭐', '\u{1F514}', '\u{1F334}', '\u{1F34B}', '\u{1F33B}'];

export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function createMemory(rng = Math.random) {
  return { cards: shuffle([...SYMBOLS, ...SYMBOLS], rng), open: [], matched: new Set(), moves: 0 };
}
// Turns a card over. Returns ignore, first, match, miss or done (the last pair was found).
export function flip(game, i) {
  if (game.open.length >= 2 || game.open.includes(i) || game.matched.has(i) || i < 0 || i >= game.cards.length) return 'ignore';
  game.open.push(i);
  if (game.open.length === 1) return 'first';
  game.moves += 1;
  const [a, b] = game.open;
  if (game.cards[a] === game.cards[b]) {
    game.matched.add(a); game.matched.add(b); game.open = [];
    return game.matched.size === game.cards.length ? 'done' : 'match';
  }
  return 'miss';
}
// After a miss: turns the two cards face down again.
export function closeOpen(game) { game.open = []; }

export function mountMemory(board, api) {
  board.insertAdjacentHTML('afterbegin', '<div class="memory-grid" id="memory-grid"></div>');
  const grid = board.querySelector('#memory-grid');
  let game = createMemory(), state = 'ready', timer = 0;

  function render() {
    grid.innerHTML = game.cards.map((symbol, i) => {
      const shown = game.open.includes(i) || game.matched.has(i);
      return `<button type="button" class="memory-card${shown ? ' shown' : ''}${game.matched.has(i) ? ' matched' : ''}" data-card="${i}" aria-label="${shown ? symbol : 'Hidden card'}">${shown ? symbol : ''}</button>`;
    }).join('');
  }
  function start() {
    clearTimeout(timer); game = createMemory(); state = 'playing';
    api.setScore(0); api.hideOverlay(); render();
  }
  function onClick(event) {
    const button = event.target.closest('[data-card]');
    if (!button || state !== 'playing') return;
    const result = flip(game, Number(button.dataset.card));
    if (result === 'ignore') return;
    playTone(result === 'match' || result === 'done' ? 700 : 420, 0.05, 'square', 0.04);
    api.setScore(game.moves); render();
    if (result === 'miss') timer = setTimeout(() => { closeOpen(game); render(); }, 750);
    if (result === 'done') { state = 'over'; setTimeout(() => api.gameOver(game.moves, true, 'All pairs found!'), 500); }
  }
  function pause() { if (state !== 'playing') return; state = 'paused'; api.showOverlay({ title: 'Paused', text: '', buttons: [{ label: 'Resume', action: resume, primary: true }] }); }
  function resume() { if (state !== 'paused') return; api.hideOverlay(); state = 'playing'; }
  grid.addEventListener('click', onClick);
  render();
  api.showOverlay({ title: 'Memory Match', text: 'Flip two cards at a time and find all 8 pairs. Fewer moves is a better score.', buttons: [{ label: 'Start', action: start, primary: true }] });
  return { destroy() { clearTimeout(timer); }, restart: start, turn() {}, pause, resume, get state() { return state; } };
}
