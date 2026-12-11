// The Games page: game list, leaderboards, the play screen and friend challenges.
import { mountSnake } from '../games/snake.js';
import { icon } from './icons.js';
import { dom, ps } from './state.js';
import { $, avatarMarkup, esc, pageHead, toast } from './utils.js';

const SNAKE_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="var(--accent)"><rect x="20" y="50" width="10" height="10" rx="3"/><rect x="30" y="50" width="10" height="10" rx="3"/><rect x="40" y="50" width="10" height="10" rx="3"/><rect x="50" y="50" width="10" height="10" rx="3"/><rect x="50" y="40" width="10" height="10" rx="3"/><rect x="50" y="30" width="10" height="10" rx="3"/><rect x="60" y="30" width="10" height="10" rx="3" fill="var(--accent-strong)"/></g><circle cx="92" cy="30" r="5" fill="#5f7f5a"/></svg>';
// Games list: id (matches the database), title, blurb, thumbnail and the function that starts it.
export const GAMES = [
  { id: 'snake', title: 'Snake', blurb: 'Eat, grow, and do not crash.', thumb: SNAKE_THUMB, higher: true, mount: mountSnake, controls: 'dpad' }
];
const gameById = id => GAMES.find(g => g.id === id);
const gameByTitle = title => GAMES.find(g => g.title === title);
let current = null;
export function stopGame() { if (current) { try { current.destroy(); } catch { /* ignore */ } current = null; } }
const scoreText = value => (value === null || value === undefined ? '–' : String(value));

// Challenge and result messages are normal chat text that the chat shows as cards.
const CHALLENGE_RE = /^\u{1F3AE} (.+?) challenge: I scored (\d+)\. Can you beat it\?$/u;
const RESULT_RE = /^\u{1F3AE} (.+?) result: (.+)$/u;
export function challengeCardMarkup(body, mine, senderId) {
  const challenge = CHALLENGE_RE.exec(body || '');
  const game = challenge && gameByTitle(challenge[1]);
  if (game) {
    const score = Number(challenge[2]);
    return `<div class="challenge-card"><strong>\u{1F3AE} ${esc(game.title)} challenge</strong><span class="challenge-score">${score}</span><small>to beat</small>${mine ? '' : `<button type="button" class="button primary" data-play-challenge="${game.id}" data-beat="${score}" data-from="${esc(senderId)}">Play and beat ${score}</button>`}</div>`;
  }
  const result = RESULT_RE.exec(body || '');
  if (result && gameByTitle(result[1])) return `<div class="challenge-card result"><strong>\u{1F3AE} ${esc(result[1])} result</strong><span>${esc(result[2])}</span></div>`;
  return null;
}

async function loadBests() {
  const { data, error } = await ps.supabase.rpc('my_game_scores');
  if (error) return { error, bests: {} };
  return { bests: Object.fromEntries((data || []).map(r => [r.game, r.score])) };
}

export async function renderGames() {
  stopGame();
  const params = new URLSearchParams(location.search);
  const game = gameById(params.get('game'));
  if (game && params.get('board')) return renderBoard(game);
  if (game) return renderPlay(game, Number(params.get('beat')) || 0, params.get('from') || '');
  const { bests, error } = await loadBests();
  dom.viewContainer.innerHTML = pageHead('Games', 'Beat your best score and your friends’ scores.') +
    (error ? '<p class="muted">Scores are unavailable right now. You can still play.</p>' : '') +
    `<div class="games-grid">${GAMES.map(g => `<div class="game-card"><div class="game-card-art">${g.thumb}</div><b>${esc(g.title)}</b><small>${esc(g.blurb)}</small><small class="game-best">Best: ${esc(scoreText(bests[g.id]))}</small><div class="game-card-actions"><button type="button" class="button primary" data-open-game="${g.id}">Play</button><button type="button" class="button" data-open-board="${g.id}">Leaderboard</button></div></div>`).join('')}</div>
    <p class="muted games-more">More games are on the way.</p>`;
}

async function renderBoard(game) {
  dom.viewContainer.innerHTML = `<div class="game-screen"><div class="game-bar"><button type="button" class="button subtle" data-games-back>‹ Games</button><h2 class="board-title">${esc(game.title)} leaderboard</h2></div><div class="card" id="board-body"><p class="muted">Loading…</p></div><div class="board-actions"><button type="button" class="button primary" data-open-game="${game.id}">Play ${esc(game.title)}</button></div></div>`;
  const { data, error } = await ps.supabase.rpc('game_leaderboard', { p_game: game.id });
  const box = $('#board-body');
  if (!box) return;
  if (error) { box.innerHTML = '<p class="muted">Could not load the leaderboard. Please try again later.</p>'; return; }
  const medals = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
  box.innerHTML = (data || []).length
    ? `<ol class="rank-list">${data.map((r, i) => `<li${r.is_me ? ' class="me"' : ''}><span class="rank">${medals[i] || i + 1}</span>${avatarMarkup(r, 'sm')}<span class="rank-name">${esc(r.is_me ? 'You' : (r.display_name || r.username))}</span><b>${esc(String(r.score))}</b></li>`).join('')}</ol>`
    : '<p class="muted">No scores yet. Play to be the first.</p>';
}

async function friendList() {
  const me = ps.currentUser.id;
  const { data: rows, error } = await ps.supabase.from('friendships').select('requester_id,addressee_id').eq('status', 'accepted').or(`requester_id.eq.${me},addressee_id.eq.${me}`);
  if (error) return null;
  const ids = [...new Set((rows || []).map(f => (f.requester_id === me ? f.addressee_id : f.requester_id)))];
  if (!ids.length) return [];
  const { data: people } = await ps.supabase.from('profiles').select('id,username,display_name').in('id', ids);
  return people || [];
}
async function challenge(game, score) {
  const box = $('#challenge-box');
  if (!box) return;
  const people = await friendList();
  if (people === null) { toast('Could not load your friends.'); return; }
  if (!people.length) { box.innerHTML = '<p class="muted">Add a friend first, then you can challenge them.</p>'; return; }
  box.innerHTML = `<h3>Challenge who?</h3><div class="challenge-list">${people.map(p => `<button type="button" class="button subtle" data-challenge-user="${p.id}" data-challenge-name="${esc(p.display_name || p.username)}">${esc(p.display_name || p.username)}</button>`).join('')}</div>`;
  box.dataset.score = String(score); box.dataset.game = game.id;
}
async function sendMessage(recipientId, body) {
  const { error } = await ps.supabase.from('messages').insert({ sender_id: ps.currentUser.id, recipient_id: recipientId, body });
  return !error;
}
export async function sendChallenge(button) {
  const box = $('#challenge-box'); const game = gameById(box?.dataset.game);
  if (!box || !game) return;
  button.disabled = true;
  if (!await sendMessage(button.dataset.challengeUser, `\u{1F3AE} ${game.title} challenge: I scored ${box.dataset.score}. Can you beat it?`)) { button.disabled = false; toast('Could not send the challenge.'); return; }
  toast(`Challenge sent to ${button.dataset.challengeName}.`);
  box.innerHTML = '';
}

async function renderPlay(game, beat, fromId) {
  const { bests } = await loadBests();
  let best = bests[game.id] ?? null;
  let rival = '';
  if (beat && fromId) {
    const { data } = await ps.supabase.from('profiles').select('display_name,username').eq('id', fromId).maybeSingle();
    rival = data?.display_name || data?.username || 'Your friend';
  }
  dom.viewContainer.innerHTML = `<div class="game-screen">
    <div class="game-bar"><button type="button" class="button subtle" data-games-back>‹ Games</button><div class="game-stats"><span>Score <b id="game-score">0</b></span><span>Best <b id="game-best">${esc(scoreText(best))}</b></span></div><button type="button" class="icon-button" id="game-pause" aria-label="Pause">${icon('pause')}</button></div>
    ${rival ? `<div class="challenge-banner">\u{1F3AE} Beat ${esc(rival)}’s ${beat}</div>` : ''}
    <div class="game-board" id="game-board"><div class="game-overlay" id="game-overlay" hidden></div></div>
    ${game.controls === 'dpad' ? `<div class="dpad" aria-label="Direction buttons"><button type="button" data-dpad="up" aria-label="Up">▲</button><button type="button" data-dpad="left" aria-label="Left">◀</button><button type="button" data-dpad="down" aria-label="Down">▼</button><button type="button" data-dpad="right" aria-label="Right">▶</button></div>` : ''}
    <div id="challenge-box"></div></div>`;
  const overlay = $('#game-overlay');
  let resultSent = false;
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
      let saveFailed = false;
      if (score > 0) {
        const { data, error } = await ps.supabase.rpc('submit_game_score', { p_game: game.id, p_score: score });
        if (error) saveFailed = true; else if (data !== null && data !== undefined) best = data;
      }
      const bestEl = $('#game-best'); if (bestEl) bestEl.textContent = scoreText(best);
      const beaten = beat > 0 && score > beat;
      const lines = [`Score ${score}${improved && score > 0 && !saveFailed ? ' — new best!' : ''}`];
      if (beat > 0) lines.push(beaten ? `You beat ${rival}’s ${beat}!` : `${rival}’s ${beat} still stands.`);
      if (saveFailed) lines.push('Your score could not be saved.');
      const buttons = [{ label: 'Play again', action: () => { $('#challenge-box').innerHTML = ''; handle.restart(); }, primary: true }];
      if (beat > 0 && fromId && !resultSent) buttons.push({ label: `Send result to ${rival}`, action: async () => {
        const text = `\u{1F3AE} ${game.title} result: ` + (beaten ? `I scored ${score} and beat your ${beat}!` : `I scored ${score}. Your ${beat} still stands.`);
        if (await sendMessage(fromId, text)) { resultSent = true; toast(`Result sent to ${rival}.`); api.gameOver(score, won); } else toast('Could not send the result.');
      } });
      if (score > 0 && beat === 0) buttons.push({ label: 'Challenge a friend', action: () => challenge(game, score) });
      api.showOverlay({ title: won ? 'You filled the board!' : (beaten ? 'You win!' : 'Game over'), text: lines.join(' · '), buttons });
    }
  };
  const handle = game.mount($('#game-board'), api);
  current = handle;
  $('#game-pause').addEventListener('click', () => { if (handle.state === 'playing') handle.pause(); else if (handle.state === 'paused') handle.resume(); });
  dom.viewContainer.querySelectorAll('[data-dpad]').forEach(btn => btn.addEventListener('pointerdown', e => { e.preventDefault(); handle.turn(btn.dataset.dpad); }));
}
