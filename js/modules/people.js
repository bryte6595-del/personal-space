// People: find members, and manage friends, requests and blocked people.
import { icon } from './icons.js';
import { refreshNotificationBadges } from './realtime.js';
import { renderView } from './router.js';
import { dom, ps } from './state.js';
import { $, $$, blockedMessage, empty, esc, profileLink, toast } from './utils.js';

let searchRun = 0;
const TABS = [['discover', 'Discover'], ['friends', 'Friends'], ['requests', 'Requests'], ['blocked', 'Blocked']];

export async function renderPeople() {
  if (!TABS.some(([id]) => id === ps.peopleTab)) ps.peopleTab = 'discover';
  dom.viewContainer.innerHTML = `<form id="people-form" class="search-bar" role="search">${icon('search')}<input id="people-search" type="search" placeholder="Search people by name or username" aria-label="Search people" autocomplete="off" maxlength="60"></form>` +
    `<nav class="tabs" role="tablist" aria-label="People">${TABS.map(([id, label]) => `<button type="button" role="tab" class="tab${id === ps.peopleTab ? ' active' : ''}" data-people-tab="${id}" aria-selected="${id === ps.peopleTab}">${label}<span class="tab-count" data-tab-count="${id}" hidden></span></button>`).join('')}</nav><div id="people-panel" class="tab-panel"></div>`;
  await loadPeopleTab(ps.peopleTab);
}
export function switchPeopleTab(tab) {
  ps.peopleTab = tab;
  $$('[data-people-tab]').forEach(b => { const on = b.dataset.peopleTab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  history.replaceState({}, '', 'people.html' + (tab === 'discover' ? '' : `?tab=${tab}`));
  return loadPeopleTab(tab);
}
export async function loadPeopleTab(tab, { quiet = false } = {}) {
  const panel = $('#people-panel');
  if (!panel) return;
  const run = ++searchRun;
  if (!quiet) panel.innerHTML = '<p class="muted">Loading…</p>';
  try {
    let html;
    if (tab === 'discover') html = await discoverMarkup($('#people-search')?.value || '');
    else html = await connectionsMarkup(tab);
    if (run !== searchRun || !$('#people-panel')) return;
    panel.innerHTML = html;
  } catch (error) { if (run === searchRun && $('#people-panel')) panel.innerHTML = `<p class="error-text">${esc(error?.message || 'Could not load.')}</p>`; }
}
// Characters that would break the search filter are removed before it is sent.
function cleanQuery(text) { return String(text || '').replace(/[%,()*\\"'`;:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); }

async function discoverMarkup(rawQuery) {
  const query = cleanQuery(rawQuery);
  let request = ps.supabase.from('profiles').select('id,username,display_name,avatar_url').neq('id', ps.currentUser.id).order('display_name', { ascending: true }).limit(40);
  if (query) request = request.or(`username.ilike.%${query}%,display_name.ilike.%${query}%`);
  const [found, links, follows] = await Promise.all([
    request,
    ps.supabase.from('friendships').select('requester_id,addressee_id,status').or(`requester_id.eq.${ps.currentUser.id},addressee_id.eq.${ps.currentUser.id}`),
    ps.supabase.from('follows').select('followed_id').eq('follower_id', ps.currentUser.id)
  ]);
  const err = found.error || links.error || follows.error;
  if (err) throw err;
  const relation = {};
  for (const row of links.data || []) relation[row.requester_id === ps.currentUser.id ? row.addressee_id : row.requester_id] = { status: row.status, mine: row.requester_id === ps.currentUser.id };
  const following = new Set((follows.data || []).map(x => x.followed_id));
  const people = found.data || [];
  if (!people.length) return empty(query ? 'Nobody matches that search.' : 'No other members yet.');
  return `<ul class="people-list">${people.map(p => {
    const rel = relation[p.id];
    const friendAction = rel?.status === 'accepted' ? `<span class="relationship-label">Friends</span><button class="button subtle" type="button" data-message-user="${p.id}">Message</button>`
      : rel?.status === 'pending' ? `<span class="muted">${rel.mine ? 'Request sent' : 'Wants to be friends'}</span>`
      : rel ? '' : `<button class="button" type="button" data-add-friend="${p.id}">Add friend</button>`;
    return `<li class="connection-row">${profileLink(p)}<span class="connection-actions">${friendAction}<button class="button subtle" type="button" data-toggle-follow="${p.id}">${following.has(p.id) ? 'Unfollow' : 'Follow'}</button></span></li>`;
  }).join('')}</ul>`;
}
// The text box filters Discover. Typing while on another tab jumps back to Discover.
export async function searchPeople(text) {
  if (ps.peopleTab !== 'discover') await switchPeopleTab('discover');
  const run = ++searchRun;
  const html = await discoverMarkup(text).catch(error => `<p class="error-text">${esc(error.message)}</p>`);
  if (run === searchRun && $('#people-panel')) $('#people-panel').innerHTML = html;
}

async function connectionsMarkup(tab) {
  const me = ps.currentUser.id;
  const [links, follows, blockRows] = await Promise.all([
    ps.supabase.from('friendships').select('*').or(`requester_id.eq.${me},addressee_id.eq.${me}`).order('created_at', { ascending: false }),
    ps.supabase.from('follows').select('*').or(`follower_id.eq.${me},followed_id.eq.${me}`),
    ps.supabase.from('blocks').select('blocked_id').eq('blocker_id', me)
  ]);
  const err = links.error || follows.error || blockRows.error;
  if (err) throw err;
  const accepted = (links.data || []).filter(x => x.status === 'accepted');
  const incoming = (links.data || []).filter(x => x.status === 'pending' && x.addressee_id === me);
  const sent = (links.data || []).filter(x => x.status === 'pending' && x.requester_id === me);
  const followers = (follows.data || []).filter(x => x.followed_id === me);
  const following = (follows.data || []).filter(x => x.follower_id === me);
  const blocked = blockRows.data || [];
  setCount('requests', incoming.length);
  const otherIds = [...new Set([...(links.data || []).map(x => x.requester_id === me ? x.addressee_id : x.requester_id), ...(follows.data || []).map(x => x.follower_id === me ? x.followed_id : x.follower_id), ...blocked.map(x => x.blocked_id)])];
  let people = [];
  if (otherIds.length) { const r = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', otherIds); if (r.error) throw r.error; people = r.data || []; }
  const byId = Object.fromEntries(people.map(p => [p.id, p]));
  const rows = (list, getId, action = () => '') => `<ul class="people-list">${list.map(row => { const id = getId(row); return `<li class="connection-row">${profileLink({ id, ...(byId[id] || {}) })}<span class="connection-actions">${action(row, id)}</span></li>`; }).join('')}</ul>`;
  const group = (title, list, html) => list.length ? `<h3 class="people-group">${title}<span>${list.length}</span></h3>${html}` : '';
  if (tab === 'friends') {
    const friendsHtml = group('Friends', accepted, rows(accepted, x => x.requester_id === me ? x.addressee_id : x.requester_id, (x, id) => `<button class="button subtle" type="button" data-message-user="${id}">Message</button>`));
    const followingHtml = group('Following', following, rows(following, x => x.followed_id, (x, id) => `<button class="button subtle" type="button" data-toggle-follow="${id}">Unfollow</button>`));
    const followersHtml = group('Followers', followers, rows(followers, x => x.follower_id, (x, id) => `<button class="button subtle" type="button" data-toggle-follow="${id}">${following.some(f => f.followed_id === id) ? 'Unfollow' : 'Follow back'}</button>`));
    return (friendsHtml + followingHtml + followersHtml) || empty('No friends yet. Find people in Discover.');
  }
  if (tab === 'requests') {
    const inc = group('Waiting for you', incoming, rows(incoming, x => x.requester_id, x => `<button class="button primary" type="button" data-accept-friend="${x.id}">Accept</button><button class="button subtle" type="button" data-decline-friend="${x.id}">Decline</button>`));
    const out = group('Sent by you', sent, rows(sent, x => x.addressee_id, x => `<span class="muted">Pending</span><button class="button subtle" type="button" data-cancel-friend="${x.id}">Cancel</button>`));
    return (inc + out) || empty('No requests right now.');
  }
  return blocked.length ? rows(blocked, x => x.blocked_id, (x, id) => `<button class="button subtle" type="button" data-unblock-user="${id}">Unblock</button>`) : empty('You haven’t blocked anyone.');
}
function setCount(tab, n) {
  const el = $(`[data-tab-count="${tab}"]`);
  if (el) { el.textContent = String(n); el.hidden = n === 0; }
}
// After adding, accepting, declining, blocking: update the list in place when on People, else reload the page.
export async function refreshConnections() {
  if (ps.currentView === 'people' && $('#people-panel')) { await loadPeopleTab(ps.peopleTab, { quiet: true }); refreshNotificationBadges(); }
  else await renderView();
}
export async function sendFriendRequest(id) {
  const { error } = await ps.supabase.from('friendships').insert({ requester_id: ps.currentUser.id, addressee_id: id, status: 'pending' });
  toast(error ? blockedMessage(error, 'You cannot send a request to this person.') : 'Friend request sent.');
  if (!error) await refreshConnections();
}
export async function acceptFriend(id) {
  const { error } = await ps.supabase.from('friendships').update({ status: 'accepted' }).eq('id', id).eq('addressee_id', ps.currentUser.id);
  toast(error ? error.message : 'Friend request accepted.');
  if (!error) await refreshConnections();
}
