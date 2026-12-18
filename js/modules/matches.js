// Live board matches between two friends: start, load, play a move, give up, and watch for the other player's moves.
import { ps } from './state.js';

export const seatOf = (match, userId) => (match.player1 === userId ? 1 : match.player2 === userId ? 2 : 0);
export const opponentOf = (match, userId) => (match.player1 === userId ? match.player2 : match.player1);

export async function createMatch(gameId, opponentId, state) {
  const { data, error } = await ps.supabase.rpc('create_board_match', { p_game: gameId, p_opponent: opponentId, p_state: state });
  return { id: data, error };
}
export async function loadMatch(id) {
  const { data, error } = await ps.supabase.from('board_matches').select('*').eq('id', id).maybeSingle();
  return { match: data, error };
}
export async function activeMatches(gameId) {
  const { data, error } = await ps.supabase.from('board_matches').select('*').eq('game', gameId).eq('status', 'active').order('updated_at', { ascending: false });
  return { matches: data || [], error };
}
// result: 0 game goes on, 1 or 2 that player won, 3 draw.
export async function submitMove(id, state) {
  const { error } = await ps.supabase.rpc('submit_board_move', { p_match: id, p_state: state, p_next_turn: state.turn, p_result: state.over ? state.winner : 0 });
  return { error };
}
export async function resignMatch(id) {
  const { error } = await ps.supabase.rpc('resign_board_match', { p_match: id });
  return { error };
}
// Calls onChange(match) whenever the match changes. Uses live updates, with a slow check as a backup. Returns a stop function.
export function watchMatch(id, onChange) {
  let lastStamp = '', stopped = false, channel = null;
  const deliver = match => { if (stopped || !match) return; const stamp = match.updated_at + match.status; if (stamp === lastStamp) return; lastStamp = stamp; onChange(match); };
  try {
    channel = ps.supabase.channel(`board-match-${id}-${Date.now()}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'board_matches', filter: `id=eq.${id}` }, payload => deliver(payload.new))
      .subscribe();
  } catch { channel = null; }
  const timer = setInterval(async () => { const { match } = await loadMatch(id); deliver(match); }, 4000);
  loadMatch(id).then(({ match }) => { if (match) lastStamp = match.updated_at + match.status; });
  return () => { stopped = true; clearInterval(timer); if (channel) ps.supabase.removeChannel(channel); };
}
