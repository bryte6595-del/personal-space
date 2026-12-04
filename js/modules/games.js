// The Games page: a list of games, and the play screen (score bar, board, leaderboard, "challenge a friend").
import { mountSnake } from '../games/snake.js';
import { icon } from './icons.js';
import { dom, ps } from './state.js';
import { $, esc, pageHead, toast } from './utils.js';

const SNAKE_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="var(--accent)"><rect x="20" y="50" width="10" height="10" rx="3"/><rect x="30" y="50" width="10" height="10" rx="3"/><rect x="40" y="50" width="10" height="10" rx="3"/><rect x="50" y="50" width="10" height="10" rx="3"/><rect x="50" y="40" width="10" height="10" rx="3"/><rect x="50" y="30" width="10" height="10" rx="3"/><rect x="60" y="30" width="10" height="10" rx="3" fill="var(--accent-strong)"/></g><circle cx="92" cy="30" r="5" fill="#5f7f5a"/></svg>';
// Add new games here: id (matches the database), title, a one-line blurb, a thumbnail, and how to start it.
export const GAMES = [
  { id: 'snake', title: 'Snake', blurb: 'Eat, grow, and do not crash.', thumb: SNAKE_THUMB, higher: true, unit: 'points', mount: mountSnake, controls: 'dpad' }
];
const gameById = id => GAMES.find(g => g.id === id);
let current = null;
export function stopGame() { if (current) { try { current.destroy(); } catch { /* ignore */ } current = null; } }
const scoreText = (game, value) => (value === null || value === undefined ? '–' : String(value));

async function loadBests() {
  const { data, error } = await ps.supabase.rpc('my_game_scores');
  if (error) return { error, bests: {} };
  return { bests: Object.fromEntries((data || []).map(r => [r.game, r.score])) };
}
export async function renderGames() {
  stopGame();
  const id = new URLSearchParams(location.search).get('game');
  const game = id ? gameById(id) : null;
  if (game) return renderPlay(game);
  const { bests, error } = await loadBests();
  dom.viewContainer.innerHTML = pageHead('Games', 'Beat your best score and your friends’ scores.') +
    (error ? '<p class="muted">Scores are not set up yet. Run SQL script 11 in Supabase to turn them on. You can still play.</p>' : '') +
    `<div class="games-grid">${GAMES.map(g => `<button type="button" class="game-card" data-open-game="${g.id}">${g.thumb}<b>${esc(g.title)}</b><small>${esc(g.blurb)}</small><small class="game-best">Best: ${esc(scoreText(g, bests[g.id]))}</small></button>`).join('')}</div>
    <p class="muted games-more">More games are on the way.</p>`;
}

async function loadBoard(game) {
  const box = $('#game-leaderboard');
  if (!box) return;
  const { data, error } = await ps.supabase.rpc('game_leaderboard', { p_game: game.id });
  if (error) { box.innerHTML = ''; return; }
  const rows = (data || []).slice(0, 8);
  box.innerHTML = rows.length ? `<h3>Friends · ${esc(game.title)}</h3><ol class="board-list">${rows.map((r, i) => `<li${r.is_me ? ' class="me"' : ''}><span>${i + 1}. ${esc(r.is_me ? 'You' : (r.display_name || r.username))}</span><b>${esc(String(r.score))}</b></li>`).join('')}</ol>` : '<p class="muted">No scores yet. Be the first.</p>';
}

async function challenge(game, score) {
  const box = $('#challenge-box');
  if (!box) return;
  const { data: rows, error } = await ps.supabase.from('friendships').select('requester_id,addressee_id').eq('status', 'accepted').or(`requester_id.eq.${ps.currentUser.id},addressee_id.eq.${ps.currentUser.id}`);
  if (error) { toast('Could not load your friends.'); return; }
  const ids = [...new Set((rows || []).map(f => (f.requester_id === ps.currentUser.id ? f.addressee_id : f.requester_id)))];
  if (!ids.length) { box.innerHTML = '<p class="muted">Add a friend first, then you can challenge them.</p>'; return; }
  const { data: people } = await ps.supabase.from('profiles').select('id,username,display_name').in('id', ids);
  box.innerHTML = `<h3>Challenge who?</h3><div class="challenge-list">${(people || []).map(p => `<button type="button" class="button subtle" data-challenge-user="${p.id}" data-challenge-name="${esc(p.display_name || p.username)}">${esc(p.display_name || p.username)}</button>`).join('')}</div>`;
  box.dataset.score = String(score); box.dataset.game = game.id;
}
export async function sendChallenge(button) {
  const box = $('#challenge-box'); const game = gameById(box?.dataset.game);
  if (!box || !game) return;
  button.disabled = true;
  const body = `🎮 I scored ${box.dataset.score} in ${game.title}. Can you beat me?`;
  const { error } = await ps.supabase.from('messages').insert({ sender_id: ps.currentUser.id, recipient_id: button.dataset.challengeUser, body });
  if (error) { button.disabled = false; toast('Could not send the challenge.'); return; }
  toast(`Challenge sent to ${button.dataset.challengeName}.`);
  box.innerHTML = '';
}

async function renderPlay(game) {
  const { bests } = await loadBests();
  let best = bests[game.id] ?? null;
  dom.viewContainer.innerHTML = `<div class="game-screen">
    <div class="game-bar"><button type="button" class="button subtle" data-games-back>‹ Games</button><div class="game-stats"><span>Score <b id="game-score">0</b></span><span>Best <b id="game-best">${esc(scoreText(game, best))}</b></span></div><button type="button" class="icon-button" id="game-pause" aria-label="Pause">${icon('pause')}</button></div>
    <div class="game-board" id="game-board"><div class="game-overlay" id="game-overlay" hidden></div></div>
    ${game.controls === 'dpad' ? `<div class="dpad" aria-label="Direction buttons"><button type="button" data-dpad="up" aria-label="Up">▲</button><button type="button" data-dpad="left" aria-label="Left">◀</button><button type="button" data-dpad="down" aria-label="Down">▼</button><button type="button" data-dpad="right" aria-label="Right">▶</button></div>` : ''}
    <div id="challenge-box"></div><div id="game-leaderboard" class="card"></div></div>`;
  const overlay = $('#game-overlay');
  const boardEl = $('#game-board');
  const api = {
    setScore: n => { const el = $('#game-score'); if (el) el.textContent = String(n); },
    hideOverlay: () => { overlay.hidden = true; overlay.innerHTML = ''; },
    showOverlay: ({ title, text, buttons = [] }) => {
      overlay.hidden = false;
      overlay.innerHTML = `<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}<div class="overlay-buttons">${buttons.map((b, i) => `<button type="button" class="button${b.primary ? ' primary' : ''}" data-overlay-action="${i}">${esc(b.label)}</button>`).join('')}</div>`;
      overlay.querySelectorAll('[data-overlay-action]').forEach(el => el.addEventListener('click', () => buttons[Number(el.dataset.overlayAction)].action()));
    },
    async gameOver(score, won) {
      const improved = best === null || (game.higher ? score > best : score < best);
      if (score > 0) {
        const { data, error } = await ps.supabase.rpc('submit_game_score', { p_game: game.id, p_score: score });
        if (!error && data !== null && data !== undefined) best = data;
      }
      const bestEl = $('#game-best'); if (bestEl) bestEl.textContent = scoreText(game, best);
      api.showOverlay({
        title: won ? 'You filled the board!' : 'Game over',
        text: `Score ${score}${improved && score > 0 ? ' — new best!' : ''}`,
        buttons: [{ label: 'Play again', action: () => { $('#challenge-box').innerHTML = ''; handle.restart(); }, primary: true }, ...(score > 0 ? [{ label: 'Challenge a friend', action: () => challenge(game, score) }] : [])]
      });
      loadBoard(game);
    }
  };
  const handle = game.mount(boardEl, api);
  current = handle;
  $('#game-pause').addEventListener('click', () => { if (handle.state === 'playing') handle.pause(); else if (handle.state === 'paused') handle.resume(); });
  dom.viewContainer.querySelectorAll('[data-dpad]').forEach(btn => btn.addEventListener('pointerdown', e => { e.preventDefault(); handle.turn(btn.dataset.dpad); }));
  loadBoard(game);
}
