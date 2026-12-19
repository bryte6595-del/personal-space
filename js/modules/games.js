// The Games page: game list, leaderboards, the play screen and friend challenges.
import { mount2048 } from '../games/g2048.js';
import { mountLanes } from '../games/lanes.js';
import { mountMemory } from '../games/memory.js';
import { LEVELS, mountOware, newOware } from '../games/oware.js';
import { mountShooter } from '../games/shooter.js';
import { mountSnake } from '../games/snake.js';
import { mountSokoban } from '../games/sokoban.js';
import { icon } from './icons.js';
import { activeMatches, createMatch, loadMatch, opponentOf, resignMatch, seatOf, submitMove, watchMatch } from './matches.js';
import { dom, ps } from './state.js';
import { $, avatarMarkup, esc, pageHead, toast } from './utils.js';

const SNAKE_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="var(--accent)"><rect x="20" y="50" width="10" height="10" rx="3"/><rect x="30" y="50" width="10" height="10" rx="3"/><rect x="40" y="50" width="10" height="10" rx="3"/><rect x="50" y="50" width="10" height="10" rx="3"/><rect x="50" y="40" width="10" height="10" rx="3"/><rect x="50" y="30" width="10" height="10" rx="3"/><rect x="60" y="30" width="10" height="10" rx="3" fill="var(--accent-strong)"/></g><circle cx="92" cy="30" r="5" fill="#5f7f5a"/></svg>';
const MEMORY_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g stroke="var(--accent-strong)" stroke-width="2"><rect x="22" y="14" width="34" height="30" rx="6" fill="var(--accent)"/><rect x="64" y="14" width="34" height="30" rx="6" fill="var(--paper)"/><rect x="22" y="50" width="34" height="30" rx="6" fill="var(--paper)"/><rect x="64" y="50" width="34" height="30" rx="6" fill="var(--accent)"/></g><text x="81" y="36" font-size="18" text-anchor="middle">\u2B50</text><text x="39" y="72" font-size="18" text-anchor="middle">\u2B50</text></svg>';
const G2048_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g font-family="Georgia,serif" font-weight="700" font-size="16" text-anchor="middle"><rect x="24" y="12" width="34" height="32" rx="6" fill="#ecd9b4"/><text x="41" y="34" fill="#6b5a43">4</text><rect x="62" y="12" width="34" height="32" rx="6" fill="#e5935c"/><text x="79" y="34" fill="#fff">16</text><rect x="24" y="48" width="34" height="32" rx="6" fill="#efe4cf"/><text x="41" y="70" fill="#6b5a43">2</text><rect x="62" y="48" width="34" height="32" rx="6" fill="#d9b44a"/><text x="79" y="70" fill="#fff">128</text></g></svg>';
const SOKOBAN_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g fill="var(--muted)"><rect x="18" y="14" width="84" height="8" rx="3"/><rect x="18" y="70" width="84" height="8" rx="3"/></g><rect x="38" y="36" width="24" height="24" rx="5" fill="var(--accent)"/><circle cx="82" cy="48" r="5" fill="#5f7f5a"/><circle cx="24" cy="48" r="9" fill="var(--accent-strong)"/></svg>';
const LANES_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><g stroke="var(--line-strong)" stroke-width="2" stroke-dasharray="6 5"><line x1="43" y1="6" x2="43" y2="86"/><line x1="77" y1="6" x2="77" y2="86"/></g><rect x="14" y="14" width="22" height="18" rx="5" fill="var(--accent-strong)"/><rect x="84" y="30" width="22" height="18" rx="5" fill="var(--accent-strong)"/><rect x="49" y="58" width="22" height="22" rx="6" fill="var(--accent)"/></svg>';
const SHOOTER_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><rect x="0" y="0" width="120" height="92" fill="#1b2130"/><g fill="#fff"><rect x="14" y="12" width="2" height="2"/><rect x="96" y="20" width="2" height="2"/><rect x="40" y="30" width="2" height="2"/><rect x="104" y="64" width="2" height="2"/></g><path d="M60 8 L66 20 L78 30 L78 34 L68 30 L64 36 L56 36 L52 30 L42 34 L42 30 L54 20Z" fill="#c4503f" transform="rotate(180 60 22)"/><path d="M60 52 L66 66 L80 78 L80 82 L68 78 L64 84 L56 84 L52 78 L40 82 L40 78 L54 66Z" fill="var(--accent)"/><rect x="59" y="36" width="2" height="8" rx="1" fill="#ffe9a8"/></svg>';
const OWARE_THUMB = '<svg viewBox="0 0 120 92" aria-hidden="true"><rect x="6" y="14" width="108" height="64" rx="16" fill="#a8703f"/><rect x="11" y="20" width="14" height="52" rx="7" fill="#6b4423"/><rect x="95" y="20" width="14" height="52" rx="7" fill="#6b4423"/><g fill="#6b4423">'+[0,1,2,3,4,5].map(i=>`<circle cx="${34+i*10.4}" cy="35" r="5"/><circle cx="${34+i*10.4}" cy="57" r="5"/>`).join('')+'</g><g><circle cx="45" cy="57" r="1.8" fill="#f2e2c0"/><circle cx="48" cy="59" r="1.8" fill="#e0654f"/><circle cx="66" cy="35" r="1.8" fill="#4fa3d9"/><circle cx="102" cy="52" r="1.8" fill="#d9b44a"/><circle cx="102" cy="57" r="1.8" fill="#f2e2c0"/></g></svg>';
// Games list: id (matches the database), title, blurb, thumbnail and the function that starts it.
export const GAMES = [
  { id: 'snake', title: 'Snake', blurb: 'Eat, grow, and do not crash.', thumb: SNAKE_THUMB, higher: true, mount: mountSnake, controls: 'dpad' },
  { id: 'lanes', title: 'Lane Dodger', blurb: 'Switch lanes and dodge the blocks.', thumb: LANES_THUMB, higher: true, mount: mountLanes, controls: 'lr' },
  { id: 'g2048', title: '2048', blurb: 'Slide and merge the numbers.', thumb: G2048_THUMB, higher: true, mount: mount2048, controls: 'dpad' },
  { id: 'memory', title: 'Memory Match', blurb: 'Find all the pairs in few moves.', thumb: MEMORY_THUMB, higher: false, mount: mountMemory, controls: 'none', label: 'Moves' },
  { id: 'sokoban', title: 'Sokoban', blurb: 'Push the boxes onto the spots.', thumb: SOKOBAN_THUMB, higher: true, mount: mountSokoban, controls: 'none', label: 'Levels' },
  { id: 'shooter', title: 'Space Shooter', blurb: 'Shoot the waves and grab power-ups.', thumb: SHOOTER_THUMB, higher: true, mount: mountShooter, controls: 'none' },
  { id: 'oware', title: 'Oware', blurb: 'Pass the beads round. Play the computer or a friend.', thumb: OWARE_THUMB, higher: true, kind: 'board', mountBoard: mountOware, newState: newOware }
];
const gameById = id => GAMES.find(g => g.id === id);
const gameByTitle = title => GAMES.find(g => g.title === title);
let current = null;
export function stopGame() { if (current) { try { current.destroy(); } catch { /* ignore */ } current = null; } }
const scoreText = value => (value === null || value === undefined ? '–' : String(value));

// Challenge and result messages are normal chat text that the chat shows as cards.
const CHALLENGE_RE = /^\u{1F3AE} (.+?) challenge: I scored (\d+)\. Can you beat it\?$/u;
const INVITE_RE = /^\u{1F3B2} (.+?) match invite: ([0-9a-f-]{36})$/u;
const RESULT_RE = /^\u{1F3AE} (.+?) result: (.+)$/u;
export function challengeCardMarkup(body, mine, senderId) {
  const invite = INVITE_RE.exec(body || '');
  const boardGame = invite && gameByTitle(invite[1]);
  if (boardGame) return `<div class="challenge-card"><strong>\u{1F3B2} ${esc(boardGame.title)} match</strong><small>${mine ? 'You invited them to play' : 'You are invited to play'}</small><button type="button" class="button primary" data-open-match="${esc(invite[2])}" data-game="${boardGame.id}">Open the match</button></div>`;
  const challenge = CHALLENGE_RE.exec(body || '');
  const game = challenge && gameByTitle(challenge[1]);
  if (game) {
    const score = Number(challenge[2]);
    return `<div class="challenge-card"><strong>\u{1F3AE} ${esc(game.title)} challenge</strong><span class="challenge-score">${score}</span><small>${game.higher ? 'to beat' : 'to beat (lower wins)'}</small>${mine ? '' : `<button type="button" class="button primary" data-play-challenge="${game.id}" data-beat="${score}" data-from="${esc(senderId)}">Play and beat ${score}</button>`}</div>`;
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
  if (game && game.kind === 'board') return renderBoardGame(game, params.get('match') || '');
  if (game) return renderPlay(game, Number(params.get('beat')) || 0, params.get('from') || '');
  const { bests, error } = await loadBests();
  dom.viewContainer.innerHTML = pageHead('Games', 'Beat your best score and your friends’ scores.') +
    (error ? '<p class="muted">Scores are unavailable right now. You can still play.</p>' : '') +
    `<div class="games-grid">${GAMES.map(g => `<div class="game-card"><div class="game-card-art">${g.thumb}</div><b>${esc(g.title)}</b><small>${esc(g.blurb)}</small>${g.kind === 'board' ? '' : `<small class="game-best">Best: ${esc(scoreText(bests[g.id]))}</small>`}<div class="game-card-actions"><button type="button" class="button primary" data-open-game="${g.id}">Play</button><button type="button" class="button" data-open-board="${g.id}">Leaderboard</button></div></div>`).join('')}</div>
    <p class="muted games-more">More games are on the way.</p>`;
}

async function renderBoard(game) {
  dom.viewContainer.innerHTML = `<div class="game-screen"><div class="game-bar"><button type="button" class="button subtle" data-games-back>‹ Games</button><h2 class="board-title">${esc(game.title)} ${game.kind === 'board' ? 'wins' : 'leaderboard'}</h2></div><div class="card" id="board-body"><p class="muted">Loading…</p></div><div class="board-actions"><button type="button" class="button primary" data-open-game="${game.id}">Play ${esc(game.title)}</button></div></div>`;
  const { data, error } = await ps.supabase.rpc(game.kind === 'board' ? 'board_leaderboard' : 'game_leaderboard', { p_game: game.id });
  const box = $('#board-body');
  if (!box) return;
  if (error) { box.innerHTML = '<p class="muted">Could not load the leaderboard. Please try again later.</p>'; return; }
  const medals = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
  box.innerHTML = (data || []).length
    ? `<ol class="rank-list">${data.map((r, i) => `<li${r.is_me ? ' class="me"' : ''}><span class="rank">${medals[i] || i + 1}</span>${avatarMarkup(r, 'sm')}<span class="rank-name">${esc(r.is_me ? 'You' : (r.display_name || r.username))}</span><b>${esc(String(r.score))}</b></li>`).join('')}</ol>`
    : `<p class="muted">${game.kind === 'board' ? 'No wins yet. Beat a friend to get on the board.' : 'No scores yet. Play to be the first.'}</p>`;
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
    <div class="game-bar"><button type="button" class="button subtle" data-games-back>‹ Games</button><div class="game-stats"><span>${esc(game.label || 'Score')} <b id="game-score">0</b></span><span>Best <b id="game-best">${esc(scoreText(best))}</b></span></div><button type="button" class="icon-button" id="game-pause" aria-label="Pause">${icon('pause')}</button></div>
    ${rival ? `<div class="challenge-banner">\u{1F3AE} Beat ${esc(rival)}’s ${beat}</div>` : ''}
    <div class="game-board" id="game-board"><div class="game-overlay" id="game-overlay" hidden></div></div>
    ${game.controls === 'lr' ? `<div class="dpad lr" aria-label="Lane buttons"><button type="button" data-dpad="left" aria-label="Left">◀</button><button type="button" data-dpad="right" aria-label="Right">▶</button></div>` : ''}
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
    async gameOver(score, won, title) {
      const improved = best === null || (game.higher ? score > best : score < best);
      let saveFailed = false;
      if (score > 0) {
        const { data, error } = await ps.supabase.rpc('submit_game_score', { p_game: game.id, p_score: score });
        if (error) saveFailed = true; else if (data !== null && data !== undefined) best = data;
      }
      const bestEl = $('#game-best'); if (bestEl) bestEl.textContent = scoreText(best);
      const beaten = beat > 0 && (game.higher ? score > beat : score < beat);
      const lines = [`${game.label || 'Score'} ${score}${improved && score > 0 && !saveFailed ? ' — new best!' : ''}`];
      if (beat > 0) lines.push(beaten ? `You beat ${rival}’s ${beat}!` : `${rival}’s ${beat} still stands.`);
      if (saveFailed) lines.push('Your score could not be saved.');
      const buttons = [{ label: 'Play again', action: () => { $('#challenge-box').innerHTML = ''; handle.restart(); }, primary: true }];
      if (beat > 0 && fromId && !resultSent) buttons.push({ label: `Send result to ${rival}`, action: async () => {
        const text = `\u{1F3AE} ${game.title} result: ` + (beaten ? `I scored ${score} and beat your ${beat}!` : `I scored ${score}. Your ${beat} still stands.`);
        if (await sendMessage(fromId, text)) { resultSent = true; toast(`Result sent to ${rival}.`); api.gameOver(score, won, title); } else toast('Could not send the result.');
      } });
      if (score > 0 && beat === 0) buttons.push({ label: 'Challenge a friend', action: () => challenge(game, score) });
      api.showOverlay({ title: title || (beaten ? 'You win!' : won ? 'Well done!' : 'Game over'), text: lines.join(' · '), buttons });
    }
  };
  const handle = game.mount($('#game-board'), api);
  current = handle;
  $('#game-pause').addEventListener('click', () => { if (handle.state === 'playing') handle.pause(); else if (handle.state === 'paused') handle.resume(); });
  dom.viewContainer.querySelectorAll('[data-dpad]').forEach(btn => btn.addEventListener('pointerdown', e => { e.preventDefault(); handle.turn(btn.dataset.dpad); }));
}

// ---- board games (played against the computer or a friend)
const RULES = {
  oware: ['Each player has six pits on their side and a score pit on the right. Every pit starts with 4 beads.', 'On your turn, pick one of your pits and drop its beads one by one into the pits ahead of you, going round the board. Your opponent’s score pit is always skipped. Your own score pit is skipped too, unless the bead is your very last one.', 'If your last bead drops into your score pit, you play again.', 'If your last bead lands in an empty pit on your side and the pit across from it has beads, you take those beads. Your last bead goes with them into your score pit.', 'When one side has no beads left, the game ends. The other player keeps the beads left on their side. Whoever has more in their score pit wins.']
};
async function playerNames(ids) {
  if (!ids.length) return {};
  const { data } = await ps.supabase.from('profiles').select('id,username,display_name').in('id', ids);
  return Object.fromEntries((data || []).map(p => [p.id, p.display_name || p.username]));
}
const boardHeader = (game, subtitle) => `<div class="game-bar"><button type="button" class="button subtle" data-games-back>‹ Games</button><h2 class="board-title">${esc(game.title)}${subtitle ? ` <small>${esc(subtitle)}</small>` : ''}</h2></div>`;

async function renderBoardGame(game, matchId) {
  if (matchId) return renderMatch(game, matchId);
  dom.viewContainer.innerHTML = `<div class="game-screen board-screen">${boardHeader(game)}
    <div class="card"><h3>Play the computer</h3><div class="level-row">${Object.entries(LEVELS).map(([id, name]) => `<button type="button" class="button primary" data-level="${id}">${name}</button>`).join('')}</div></div>
    <div class="card"><h3>Play a friend</h3><div id="friend-pick"><p class="muted">Loading…</p></div></div>
    <div class="card" id="my-matches" hidden><h3>Your matches</h3><div id="match-list"></div></div>
    <details class="card"><summary>How to play</summary>${(RULES[game.id] || []).map(line => `<p>${esc(line)}</p>`).join('')}</details></div>`;
  const screen = dom.viewContainer.querySelector('.board-screen');
  screen.querySelector('.level-row').addEventListener('click', event => { const level = event.target.closest('[data-level]')?.dataset.level; if (level) renderComputerGame(game, level); });
  const [people, mine] = await Promise.all([friendList(), activeMatches(game.id)]);
  if (!$('#friend-pick')) return;
  const pick = $('#friend-pick');
  if (people === null) pick.innerHTML = '<p class="muted">Could not load your friends.</p>';
  else if (!people.length) pick.innerHTML = '<p class="muted">Add a friend first, then you can play them here.</p>';
  else pick.innerHTML = `<div class="challenge-list">${people.map(p => `<button type="button" class="button subtle" data-match-friend="${p.id}" data-name="${esc(p.display_name || p.username)}">${esc(p.display_name || p.username)}</button>`).join('')}</div>`;
  pick.addEventListener('click', async event => {
    const button = event.target.closest('[data-match-friend]');
    if (!button) return;
    button.disabled = true;
    const { id, error } = await createMatch(game.id, button.dataset.matchFriend, game.newState());
    if (error || !id) { button.disabled = false; toast(error?.message || 'Could not start the match.'); return; }
    await sendMessage(button.dataset.matchFriend, `\u{1F3B2} ${game.title} match invite: ${id}`);
    history.pushState({}, '', `games.html?game=${game.id}&match=${id}`);
    renderMatch(game, id);
  });
  if (mine.matches.length) {
    const names = await playerNames(mine.matches.map(m => opponentOf(m, ps.currentUser.id)));
    $('#my-matches').hidden = false;
    $('#match-list').innerHTML = mine.matches.map(m => {
      const myTurn = m.turn === seatOf(m, ps.currentUser.id);
      return `<button type="button" class="match-row" data-open-match="${m.id}" data-game="${game.id}"><b>${esc(names[opponentOf(m, ps.currentUser.id)] || 'Friend')}</b><span class="${myTurn ? 'your-turn' : 'muted'}">${myTurn ? 'Your turn' : 'Waiting'}</span></button>`;
    }).join('');
  }
}

function renderComputerGame(game, level) {
  dom.viewContainer.innerHTML = `<div class="game-screen board-screen">${boardHeader(game, `vs Computer (${LEVELS[level]})`)}<div id="board-root"></div></div>`;
  current = { destroy() { handle.destroy(); } };
  const handle = game.mountBoard($('#board-root'), { seat: 1, level, online: false, opponentName: 'Computer' });
}

async function renderMatch(game, matchId) {
  dom.viewContainer.innerHTML = `<div class="game-screen board-screen">${boardHeader(game)}<div id="board-root"><p class="muted">Loading…</p></div></div>`;
  const { match, error } = await loadMatch(matchId);
  const root = $('#board-root');
  if (!root) return;
  const me = ps.currentUser.id, seat = match ? seatOf(match, me) : 0;
  if (error || !match || !seat || match.game !== game.id) { root.innerHTML = '<p class="muted">This match could not be found.</p>'; return; }
  if (!Array.isArray(match.state?.board)) { root.innerHTML = '<p class="muted">This match was played with older rules and cannot be opened.</p>'; return; }
  const rivalId = opponentOf(match, me), names = await playerNames([rivalId]), rival = names[rivalId] || 'Friend';
  dom.viewContainer.querySelector('.board-title').innerHTML = `${esc(game.title)} <small>vs ${esc(rival)}</small>`;
  const winnerSeat = m => (m.status !== 'finished' ? 0 : m.winner === m.player1 ? 1 : m.winner === m.player2 ? 2 : 3);
  const handle = game.mountBoard(root, {
    seat, state: match.state, online: true, opponentName: rival,
    onMove: async state => { const { error: moveError } = await submitMove(match.id, state); if (moveError) { toast(moveError.message || 'Could not send your move.'); return false; } return true; },
    onResign: async () => {
      if (!window.confirm('Give up this match? Your friend will win.')) return;
      const { error: resignError } = await resignMatch(match.id);
      if (resignError) { toast('Could not give up the match.'); return; }
      handle.forceEnd(3 - seat);
    }
  });
  if (match.status === 'finished') handle.forceEnd(winnerSeat(match));
  const stop = watchMatch(match.id, latest => {
    if (latest.state && latest.state.moves > handle.state.moves) handle.remote(latest.state);
    if (latest.status === 'finished' && !handle.state.over) handle.forceEnd(winnerSeat(latest));
  });
  current = { destroy() { stop(); handle.destroy(); } };
}
