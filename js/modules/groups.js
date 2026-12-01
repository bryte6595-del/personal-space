// Group chats: the list entries, opening a group, creating one and managing members.
import { ensureTypingChannel, messageBubbles, renderChats, resetAttachment, setComposerEnabled } from './chats.js';
import { refreshNotificationBadges } from './realtime.js';
import { dom, ps } from './state.js';
import { $, $$, empty, esc, initials, profileLink, setBusy, toast } from './utils.js';

// Finds my groups. If the group tables do not exist yet (script 05 not run), groups are simply switched off.
export async function loadGroups() {
  const mine = await ps.supabase.from('group_members').select('group_id,user_id,role,last_read_at').order('joined_at', { ascending: true });
  if (mine.error) return { available: false, items: [] };
  const groupIds = [...new Set((mine.data || []).filter(r => r.user_id === ps.currentUser.id).map(r => r.group_id))];
  if (!groupIds.length) return { available: true, items: [] };
  const [chats, msgs] = await Promise.all([
    ps.supabase.from('group_chats').select('id,name,created_by,created_at').in('id', groupIds),
    ps.supabase.from('group_messages').select('id,group_id,sender_id,body,media_path,created_at').in('group_id', groupIds).order('created_at', { ascending: false }).limit(250)
  ]);
  if (chats.error) throw chats.error;
  if (msgs.error) throw msgs.error;
  const missing = [...new Set((msgs.data || []).map(m => m.sender_id))].filter(id => id !== ps.currentUser.id && !ps.chatProfiles[id]);
  if (missing.length) {
    const r = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', missing);
    for (const p of r.data || []) ps.chatProfiles[p.id] = p;
  }
  const items = (chats.data || []).map(chat => {
    const members = (mine.data || []).filter(r => r.group_id === chat.id);
    const me = members.find(r => r.user_id === ps.currentUser.id);
    const all = (msgs.data || []).filter(m => m.group_id === chat.id);
    const unread = all.filter(m => m.sender_id !== ps.currentUser.id && me && m.created_at > me.last_read_at).length;
    return { ...chat, members, last: all[0] || null, unread };
  });
  return { available: true, items };
}
export function groupItemMarkup(group, active) {
  const last = group.last;
  const who = last ? (last.sender_id === ps.currentUser.id ? 'You' : (ps.chatProfiles[last.sender_id]?.display_name || 'Someone').split(' ')[0]) : '';
  const preview = last ? `${who}: ${String(last.body || '📷 Image').slice(0, 48)}` : 'No messages yet';
  return `<button type="button" class="friend-chat-item${active ? ' active' : ''}" data-chat-group="${group.id}"><span class="avatar mini group-avatar">${esc(initials(group.name))}</span><span class="friend-chat-info"><strong>${esc(group.name)}</strong><small>Group · ${group.members.length} people</small><span class="conversation-preview">${esc(preview)}</span></span><span class="friend-chat-status">${group.unread ? `<b class="conversation-unread">${group.unread > 99 ? '99+' : group.unread}</b>` : ''}</span></button>`;
}
// How many group messages are waiting for me (used for the Chats badge).
export async function groupUnreadCount() {
  const mine = await ps.supabase.from('group_members').select('group_id,last_read_at').eq('user_id', ps.currentUser.id);
  if (mine.error || !(mine.data || []).length) return 0;
  const oldest = mine.data.reduce((a, r) => (r.last_read_at < a ? r.last_read_at : a), mine.data[0].last_read_at);
  const msgs = await ps.supabase.from('group_messages').select('group_id,created_at').neq('sender_id', ps.currentUser.id).gt('created_at', oldest).limit(500);
  if (msgs.error) return 0;
  const readAt = Object.fromEntries(mine.data.map(r => [r.group_id, r.last_read_at]));
  return (msgs.data || []).filter(m => m.created_at > readAt[m.group_id]).length;
}
export function submitGroupMessage(groupId, body, media) {
  return ps.supabase.from('group_messages').insert({ group_id: groupId, sender_id: ps.currentUser.id, body, ...media }).select('*').single();
}
export async function openGroup(groupId) {
  if (ps.activeChatGroup !== groupId) resetAttachment();
  ps.activeChatGroup = groupId;
  ps.activeChatUser = null;
  const url = 'chats.html?group=' + encodeURIComponent(groupId);
  if (location.pathname.split('/').pop() === 'chats.html' && location.search !== '?group=' + encodeURIComponent(groupId)) history.replaceState({ view: 'messages', group: groupId }, '', url);
  dom.viewContainer.classList.add('messages-view', 'has-active-chat');
  const box = $('#chat-messages');
  if (!box || !$('#message-form')) return;
  $$('.friend-chat-item').forEach(b => b.classList.toggle('active', b.dataset.chatGroup === groupId));
  setComposerEnabled(true);
  box.innerHTML = '<p class="muted">Loading conversation…</p>';
  const [chat, members, msgs] = await Promise.all([
    ps.supabase.from('group_chats').select('id,name,created_by').eq('id', groupId).maybeSingle(),
    ps.supabase.from('group_members').select('user_id,role,last_read_at').eq('group_id', groupId),
    ps.supabase.from('group_messages').select('*').eq('group_id', groupId).order('created_at', { ascending: true })
  ]);
  if (ps.activeChatGroup !== groupId) return;   // you opened something else while this was loading
  if (chat.error || members.error || msgs.error) { box.innerHTML = `<p class="error-text">${esc((chat.error || members.error || msgs.error).message)}</p>`; return; }
  if (!chat.data) { box.innerHTML = empty('This group is no longer available.'); setComposerEnabled(false); return; }
  const need = (members.data || []).map(m => m.user_id).filter(id => !ps.chatProfiles[id]);
  if (need.length) {
    const r = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', need);
    for (const p of r.data || []) ps.chatProfiles[p.id] = p;
  }
  ps.activeGroup = { id: groupId, name: chat.data.name, members: members.data || [] };
  const nameOf = id => ps.chatProfiles[id]?.display_name || 'Member';
  $('#chat-peer-header').innerHTML = `<button type="button" class="chat-back-button" data-chat-back aria-label="Back to chats">‹</button><span class="group-title"><strong>${esc(chat.data.name)}</strong><small>${ps.activeGroup.members.length} people</small><span class="typing-line" id="typing-line"></span></span><button type="button" class="button subtle" data-group-info aria-expanded="false">Members</button>`;
  ensureTypingChannel();
  const panel = $('#group-panel'); if (panel) { panel.hidden = true; panel.innerHTML = ''; }
  const html = await messageBubbles(msgs.data || [], { showNames: true, nameOf });
  if (ps.activeChatGroup !== groupId) return;
  box.innerHTML = html || empty('No messages yet. Say hello.');
  box.dataset.pinned = '1';
  box.scrollTop = box.scrollHeight;
  await ps.supabase.from('group_members').update({ last_read_at: new Date().toISOString() }).eq('group_id', groupId).eq('user_id', ps.currentUser.id);
  $(`.friend-chat-item[data-chat-group="${groupId}"] .conversation-unread`)?.remove();
  refreshNotificationBadges();
}
export function showNewGroupForm() {
  ps.activeChatUser = null;
  ps.activeChatGroup = null;
  ps.activeGroup = null;
  resetAttachment();
  if (location.pathname.split('/').pop() === 'chats.html') history.replaceState({ view: 'messages' }, '', 'chats.html');
  dom.viewContainer.classList.add('messages-view', 'has-active-chat');
  $$('.friend-chat-item').forEach(b => b.classList.remove('active'));
  setComposerEnabled(false);
  const panel = $('#group-panel'); if (panel) panel.hidden = true;
  $('#chat-peer-header').innerHTML = '<button type="button" class="chat-back-button" data-chat-back aria-label="Back to chats">‹</button><span class="group-title"><strong>New group</strong></span>';
  const friends = ps.chatFriendIds.map(id => ps.chatProfiles[id]).filter(Boolean);
  const choices = friends.length
    ? friends.map(p => `<label class="check-row"><input type="checkbox" name="member" value="${p.id}"><span>${esc(p.display_name)} <small class="muted">@${esc(p.username)}</small></span></label>`).join('')
    : '<p class="muted">You need at least one friend to start a group.</p>';
  $('#chat-messages').innerHTML = `<form id="group-create-form" class="content-form group-form"><label>Group name<input name="name" maxlength="60" required placeholder="For example: Weekend plans"></label><fieldset class="check-list"><legend>Who should be in it?</legend>${choices}</fieldset><small class="muted">You can add more friends later. A group can have up to 30 people.</small><button class="button primary" type="submit"${friends.length ? '' : ' disabled'}>Create group</button></form>`;
}
export async function createGroup(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const members = fd.getAll('member').map(String);
  if (!name) return toast('Give the group a name.');
  if (!members.length) return toast('Pick at least one friend.');
  setBusy(form, true, 'Creating…');
  const { data, error } = await ps.supabase.rpc('create_group', { p_name: name, p_members: members });
  setBusy(form, false);
  if (error) return toast(error.message);
  toast('Group created.');
  ps.activeChatGroup = data;
  await renderChats();
}
// The Members panel under the group title.
export function toggleGroupPanel(force) {
  const panel = $('#group-panel');
  const g = ps.activeGroup;
  if (!panel || !g) return;
  const show = force ?? panel.hidden;
  const button = $('[data-group-info]'); if (button) button.setAttribute('aria-expanded', String(show));
  if (!show) { panel.hidden = true; return; }
  const iAmOwner = g.members.some(m => m.user_id === ps.currentUser.id && m.role === 'owner');
  const memberIds = new Set(g.members.map(m => m.user_id));
  const rows = g.members.map(m => {
    const person = m.user_id === ps.currentUser.id ? { id: m.user_id, ...(ps.currentProfile || {}), display_name: 'You' } : (ps.chatProfiles[m.user_id] || { id: m.user_id, display_name: 'Member', username: 'unknown' });
    return `<li class="connection-row">${m.user_id === ps.currentUser.id ? `<span>You</span>` : profileLink(person)}<span class="connection-actions">${m.role === 'owner' ? '<span class="relationship-label">Owner</span>' : ''}${iAmOwner && m.user_id !== ps.currentUser.id ? `<button type="button" class="button subtle" data-group-remove="${m.user_id}">Remove</button>` : ''}</span></li>`;
  }).join('');
  const addable = ps.chatFriendIds.filter(id => !memberIds.has(id)).map(id => ps.chatProfiles[id]).filter(Boolean);
  const add = addable.length
    ? `<form id="group-add-form" class="group-add"><fieldset class="check-list"><legend>Add friends</legend>${addable.map(p => `<label class="check-row"><input type="checkbox" name="member" value="${p.id}"><span>${esc(p.display_name)}</span></label>`).join('')}</fieldset><button class="button" type="submit">Add selected</button></form>`
    : '<p class="muted">All your friends are already in this group.</p>';
  const rename = iAmOwner ? `<form id="group-rename-form" class="group-rename"><label>Group name<input name="name" maxlength="60" required value="${esc(g.name)}"></label><button class="button" type="submit">Rename</button></form>` : '';
  panel.innerHTML = `<h4>People in this group (${g.members.length})</h4><ul class="plain-list">${rows}</ul>${add}${rename}<button type="button" class="button danger" data-group-leave>Leave group</button>`;
  panel.hidden = false;
}
export async function addGroupMembers(form) {
  const ids = new FormData(form).getAll('member').map(String);
  if (!ids.length) return toast('Pick at least one friend to add.');
  setBusy(form, true, 'Adding…');
  const { error } = await ps.supabase.rpc('add_group_members', { p_group: ps.activeGroup.id, p_members: ids });
  setBusy(form, false);
  if (error) return toast(error.message);
  toast('Added.');
  const id = ps.activeGroup.id;
  await openGroup(id);
  toggleGroupPanel(true);
}
export async function renameGroup(form) {
  const name = String(new FormData(form).get('name') || '').trim();
  if (!name) return toast('Give the group a name.');
  const id = ps.activeGroup.id;
  const { error } = await ps.supabase.from('group_chats').update({ name }).eq('id', id);
  if (error) return toast(error.message);
  toast('Group renamed.');
  ps.activeChatGroup = id;
  await renderChats();
  toggleGroupPanel(true);
}
export async function removeGroupMember(userId) {
  if (!confirm('Remove this person from the group?')) return;
  const id = ps.activeGroup.id;
  const { error } = await ps.supabase.rpc('remove_group_member', { p_group: id, p_user: userId });
  if (error) return toast(error.message);
  toast('Removed.');
  await openGroup(id);
  toggleGroupPanel(true);
}
export async function leaveGroup() {
  if (!confirm('Leave this group? You will not see its messages any more.')) return;
  const { error } = await ps.supabase.rpc('leave_group', { p_group: ps.activeGroup.id });
  if (error) return toast(error.message);
  toast('You left the group.');
  ps.activeChatGroup = null;
  ps.activeGroup = null;
  history.replaceState({ view: 'messages' }, '', 'chats.html');
  await renderChats();
}
