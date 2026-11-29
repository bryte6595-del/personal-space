// People: browse and search members, then add them as friends or follow them.
import { dom, ps } from './state.js';
import { $, empty, esc, pageHead, profileLink } from './utils.js';

let searchRun = 0;

export async function renderPeople() {
  dom.viewContainer.innerHTML = pageHead('People', 'Find members, then add them as friends or follow them.') +
    `<form id="people-form" class="content-form connection-search" role="search"><label>Search by name or username<input id="people-search" type="search" placeholder="Start typing a name…" autocomplete="off" maxlength="60"></label></form>` +
    `<section class="section"><h3 class="section-title" id="people-title">Members</h3><div id="people-results"><p class="muted">Loading…</p></div></section>`;
  await loadPeople('');
}

// Characters that would break the search filter are removed before it is sent.
function cleanQuery(text) { return String(text || '').replace(/[%,()*\\"'`;:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); }

export async function loadPeople(rawQuery) {
  const run = ++searchRun;
  const query = cleanQuery(rawQuery);
  const box = $('#people-results');
  if (!box) return;
  let request = ps.supabase.from('profiles').select('id,username,display_name,avatar_url').neq('id', ps.currentUser.id).order('display_name', { ascending: true }).limit(40);
  if (query) request = request.or(`username.ilike.%${query}%,display_name.ilike.%${query}%`);
  const [found, links, follows] = await Promise.all([
    request,
    ps.supabase.from('friendships').select('requester_id,addressee_id,status').or(`requester_id.eq.${ps.currentUser.id},addressee_id.eq.${ps.currentUser.id}`),
    ps.supabase.from('follows').select('followed_id').eq('follower_id', ps.currentUser.id)
  ]);
  if (run !== searchRun || !$('#people-results')) return;   // a newer search replaced this one
  if (found.error || links.error || follows.error) { box.innerHTML = `<p class="error-text">${esc((found.error || links.error || follows.error).message)}</p>`; return; }
  const relation = {};
  for (const row of links.data || []) relation[row.requester_id === ps.currentUser.id ? row.addressee_id : row.requester_id] = { status: row.status, mine: row.requester_id === ps.currentUser.id };
  const following = new Set((follows.data || []).map(x => x.followed_id));
  $('#people-title').textContent = query ? `Results for “${query}”` : 'Members';
  const people = found.data || [];
  if (!people.length) { box.innerHTML = empty(query ? 'Nobody matches that search. Private profiles only show up for friends.' : 'No other members to show yet.'); return; }
  box.innerHTML = `<ul class="plain-list">${people.map(p => {
    const rel = relation[p.id];
    const friendAction = rel?.status === 'accepted' ? `<span class="relationship-label">Friends</span><button class="button subtle" type="button" data-message-user="${p.id}">Message</button>`
      : rel?.status === 'pending' ? `<span class="muted">${rel.mine ? 'Request sent' : 'Wants to be friends'}</span>`
      : rel ? '' : `<button class="button" type="button" data-add-friend="${p.id}">Add friend</button>`;
    return `<li class="connection-row">${profileLink(p)}<span class="connection-actions">${friendAction}<button class="button subtle" type="button" data-toggle-follow="${p.id}">${following.has(p.id) ? 'Unfollow' : 'Follow'}</button></span></li>`;
  }).join('')}</ul>`;
}
