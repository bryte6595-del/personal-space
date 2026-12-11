// Private chat between friends. Group chats live in groups.js and share this page.
import { loadGroups, groupItemMarkup, openGroup, submitGroupMessage } from './groups.js';
import { refreshNotificationBadges, updatePresenceDots } from './realtime.js';
import { challengeCardMarkup } from './games.js';
import { icon } from './icons.js';
import { dom, ps } from './state.js';
import { $, $$, blockedMessage, dayKey, dayLabel, empty, esc, initials, prepareImage, profileLink, safeHttpUrl, toast } from './utils.js';

const EMOJI = ["😀","😂","🥰","😍","😉","😊","😎","😭","😢","😡","👍","👎","👏","🙏","❤️","🔥","🎉","💯","🤔","🙌","😘","🤣","😅","💔","✨","🌹","☀️","💪"];
export const CHAT_IMAGE_TYPES = ['image/jpeg','image/png','image/webp','image/gif'];

export async function renderChats() {
  const keepChat = ps.activeChatUser;
  const keepGroup = ps.activeChatGroup;
  const { data: friends, error } = await ps.supabase.from('friendships').select('requester_id,addressee_id,status').eq('status', 'accepted').or(`requester_id.eq.${ps.currentUser.id},addressee_id.eq.${ps.currentUser.id}`);
  if (error) throw error;
  const friendIds = [...new Set((friends || []).map(f => f.requester_id === ps.currentUser.id ? f.addressee_id : f.requester_id))];
  ps.chatFriendIds = friendIds;
  const [recentResult, unreadResult] = await Promise.all([
    ps.supabase.from('messages').select('id,sender_id,recipient_id,body,media_path,created_at').or(`sender_id.eq.${ps.currentUser.id},recipient_id.eq.${ps.currentUser.id}`).order('created_at', { ascending: false }).limit(250),
    ps.supabase.from('messages').select('id,sender_id').eq('recipient_id', ps.currentUser.id).is('read_at', null).order('created_at', { ascending: false })
  ]);
  if (recentResult.error) throw recentResult.error;
  if (unreadResult.error) throw unreadResult.error;
  const latestByPerson = new Map();
  for (const m of recentResult.data || []) { const other = m.sender_id === ps.currentUser.id ? m.recipient_id : m.sender_id; if (friendIds.includes(other) && !latestByPerson.has(other)) latestByPerson.set(other, m); }
  const unreadByPerson = {};
  for (const m of unreadResult.data || []) if (friendIds.includes(m.sender_id)) unreadByPerson[m.sender_id] = (unreadByPerson[m.sender_id] || 0) + 1;
  ps.chatProfiles = {};
  if (friendIds.length) {
    const r = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', friendIds);
    if (r.error) throw r.error;
    ps.chatProfiles = Object.fromEntries((r.data || []).map(p => [p.id, p]));
  }
  const groupData = await loadGroups();
  const people = friendIds.map(id => ps.chatProfiles[id] || { id, username: 'unknown', display_name: 'Member' });
  const entries = people.map(p => {
    const last = latestByPerson.get(p.id);
    const unread = unreadByPerson[p.id] || 0;
    const preview = last ? `${last.sender_id === ps.currentUser.id ? 'You: ' : ''}${String(last.body || (last.media_path ? '📷 Image' : '')).slice(0, 54)}` : 'Start a conversation';
    return { time: last?.created_at || '', name: p.display_name || '', html: `<button type="button" class="friend-chat-item${keepChat === p.id ? ' active' : ''}" data-chat-user="${p.id}"><span class="avatar mini">${p.avatar_url ? `<img src="${esc(safeHttpUrl(p.avatar_url))}" alt="">` : esc(initials(p.display_name))}</span><span class="friend-chat-info"><strong>${esc(p.display_name)}</strong><small>@${esc(p.username)}</small><span class="conversation-preview">${esc(preview)}</span></span><span class="friend-chat-status"><i class="presence-dot${ps.onlineUserIds.has(p.id) ? ' is-online' : ''}" data-presence-user="${p.id}" aria-label="${ps.onlineUserIds.has(p.id) ? 'Online' : 'Offline'}"></i>${unread ? `<b class="conversation-unread">${unread > 99 ? '99+' : unread}</b>` : ''}</span></button>` };
  });
  for (const g of groupData.items) entries.push({ time: g.last?.created_at || g.created_at || '', name: g.name, html: groupItemMarkup(g, keepGroup === g.id) });
  entries.sort((a, b) => b.time.localeCompare(a.time) || a.name.localeCompare(b.name));
  const list = entries.length ? entries.map(e => e.html).join('') : empty('You need an accepted friend connection before messaging.');
  dom.viewContainer.classList.add('messages-view');
  dom.viewContainer.innerHTML =
    `<div class="message-layout friends-message-layout"><aside class="conversation-list"><div class="conversation-head"><strong>Chats</strong>${groupData.available ? '<button class="button subtle" type="button" data-new-group>＋ New group</button>' : ''}</div><label class="message-search-label"><span class="sr-only">Search chats</span><input id="message-friend-search" type="search" placeholder="Search chats…" autocomplete="off"></label><div id="message-friend-list">${list}</div><p id="message-no-results" class="muted" hidden>No matching chats.</p></aside><section class="chat-panel"><div class="chat-peer-header" id="chat-peer-header">${empty('Select a chat to start.')}</div><div id="group-panel" class="group-panel" hidden></div><div class="chat-messages" id="chat-messages">${empty('Your conversation will appear here.')}</div><div id="message-image-preview" class="message-image-preview" hidden></div><div id="reply-strip" class="reply-strip" hidden><div class="reply-strip-text" id="reply-strip-text"></div><button type="button" class="icon-button" data-cancel-reply aria-label="Cancel reply">${icon('close')}</button></div><form id="message-form" class="chat-compose"><label class="message-attach" title="Attach an image" aria-label="Attach an image">${icon('clip')}<input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden disabled></label><div class="emoji-picker-wrap"><button type="button" class="emoji-toggle" data-toggle-emoji disabled aria-label="Choose emoji" title="Choose emoji">${icon('smile')}</button><div class="emoji-picker" id="message-emoji-picker" hidden>${EMOJI.map(emoji => `<button type="button" data-insert-emoji="${emoji}">${emoji}</button>`).join('')}</div></div><textarea name="body" rows="1" placeholder="Write a message…" aria-label="Message" maxlength="5000" enterkeyhint="enter" disabled></textarea><button class="send-button" type="submit" disabled aria-label="Send">${icon('send')}</button></form></section></div>`;
  const selectedGroup = keepGroup && groupData.items.find(g => g.id === keepGroup);
  const selected = people.find(p => p.id === keepChat);
  ps.activeChatUser = null;
  ps.activeChatGroup = null;
  if (selectedGroup) await openGroup(selectedGroup.id);
  else if (selected) await openChat(selected.id);
}
// Turns the message box on (a chat is open) or off (nothing selected).
export function setComposerEnabled(enabled) {
  const form = $('#message-form');
  if (!form) return;
  form.querySelector('textarea[name=body]').disabled = !enabled;
  form.querySelector('input[name=image]').disabled = !enabled;
  form.querySelector('[data-toggle-emoji]').disabled = !enabled;
  form.querySelector('button[type=submit]').disabled = !enabled;
}
// Clears a picked-but-unsent image when switching chats.
export function resetAttachment() {
  clearReply();
  const oldInput = $('#message-form input[name="image"]'); if (oldInput) oldInput.value = '';
  if (ps.messagePreviewUrl) URL.revokeObjectURL(ps.messagePreviewUrl);
  ps.messagePreviewUrl = null;
  const oldPreview = $('#message-image-preview'); if (oldPreview) { oldPreview.hidden = true; oldPreview.innerHTML = ''; }
}
const clockTime = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const ticksMarkup = m => (m.group_id ? '' : `<span class="ticks${m.read_at ? ' read' : ''}" data-ticks="${m.id}" title="${m.read_at ? 'Read' : 'Sent'}">${icon(m.read_at ? 'checks' : 'check')}</span>`);
export function markRead(messageId) {
  const el = $(`[data-ticks="${messageId}"]`);
  if (el) { el.classList.add('read'); el.title = 'Read'; el.innerHTML = icon('checks'); }
}
// Draws the speech bubbles for a list of messages (private or group). "prev" describes the bubble just above (when adding one).
export async function messageBubbles(messages, { showNames = false, nameOf = () => '', prev = null } = {}) {
  const byId = Object.fromEntries(messages.map(m => [m.id, m]));
  const rows = await Promise.all(messages.map(async (m, i) => {
    const before = i === 0 ? prev : { sender: messages[i - 1].sender_id, day: dayKey(messages[i - 1].created_at), ts: new Date(messages[i - 1].created_at).getTime() };
    const day = dayKey(m.created_at);
    const ts = new Date(m.created_at).getTime();
    let imageMarkup = '';
    if (m.media_path) {
      const signed = await ps.supabase.storage.from('message-media').createSignedUrl(m.media_path, 3600);
      if (!signed.error && signed.data?.signedUrl) imageMarkup = `<button type="button" class="chat-image-open" data-chat-image="${esc(signed.data.signedUrl)}" aria-label="View attached image"><img src="${esc(signed.data.signedUrl)}" alt="${esc(m.media_name || 'Image attachment')}"></button>`;
      else imageMarkup = '<span class="muted chat-image-unavailable">Image unavailable</span>';
    }
    const mine = m.sender_id === ps.currentUser.id;
    const newGroup = !before || before.sender !== m.sender_id || before.day !== day || ts - before.ts > 5 * 60 * 1000;
    const who = showNames && !mine && newGroup ? `<span class="chat-sender">${esc(nameOf(m.sender_id))}</span>` : '';
    const chip = !before || before.day !== day ? `<div class="day-chip"><span>${esc(dayLabel(m.created_at))}</span></div>` : '';
    let quote = '';
    if (m.reply_to) {
      const original = byId[m.reply_to];
      const domText = $(`[data-message="${m.reply_to}"] .chat-text`)?.textContent;
      const domSender = $(`[data-message="${m.reply_to}"]`)?.dataset.sender;
      const senderId = original?.sender_id || domSender;
      const text = original ? (original.body || (original.media_path ? 'Photo' : '')) : (domText ?? '');
      quote = `<button type="button" class="chat-quote" data-goto-message="${m.reply_to}"><strong>${senderId ? (senderId === ps.currentUser.id ? 'You' : esc(ps.chatProfiles[senderId]?.display_name || nameOf(senderId) || 'Member')) : 'Earlier message'}</strong><span>${esc(String(text).slice(0, 90))}</span></button>`;
    }
    return `${chip}<div class="chat-bubble-row ${mine ? 'sent' : 'received'} ${newGroup ? 'tail' : 'cont'}" data-message="${m.id}" data-sender="${m.sender_id}" data-day="${day}" data-ts="${ts}"><div class="chat-bubble">${who}${quote}${m.body ? (challengeCardMarkup(m.body, mine, m.sender_id) || `<div class="chat-text">${esc(m.body)}</div>`) : ''}${imageMarkup}<span class="chat-meta"><time>${clockTime(m.created_at)}</time>${mine ? ticksMarkup(m) : ''}</span></div><button type="button" class="bubble-reply" data-reply-message="${m.id}" aria-label="Reply to this message" title="Reply">${icon('reply')}</button></div>`;
  }));
  return rows.join('');
}
// Adds one message to the open chat without reloading it.
export async function appendMessage(row) {
  const box = $('#chat-messages');
  if (!box || !row?.id || $(`[data-message="${row.id}"]`)) return;
  const bubbles = box.querySelectorAll('.chat-bubble-row');
  const last = bubbles[bubbles.length - 1];
  const nearBottom = row.sender_id === ps.currentUser.id || box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  box.querySelectorAll('.empty-state').forEach(el => el.remove());
  const html = await messageBubbles([row], { showNames: Boolean(row.group_id), nameOf: id => ps.chatProfiles[id]?.display_name || 'Member', prev: last ? { sender: last.dataset.sender, day: last.dataset.day, ts: Number(last.dataset.ts) } : null });
  if ($(`[data-message="${row.id}"]`)) return;
  box.insertAdjacentHTML('beforeend', html);
  if (nearBottom) box.scrollTop = box.scrollHeight;
}
// --- Reply to a message ---
export function startReply(messageId) {
  const bubble = $(`[data-message="${messageId}"]`);
  if (!bubble) return;
  const sender = bubble.dataset.sender;
  const name = sender === ps.currentUser.id ? 'You' : (ps.chatProfiles[sender]?.display_name || 'Member');
  const text = bubble.querySelector('.chat-text')?.textContent || bubble.querySelector('.challenge-card strong')?.textContent || 'Photo';
  ps.replyTo = { id: messageId, name, text };
  const strip = $('#reply-strip');
  if (strip) { $('#reply-strip-text').innerHTML = `<strong>${esc(name)}</strong><span>${esc(text.slice(0, 120))}</span>`; strip.hidden = false; }
  $('#message-form textarea[name=body]')?.focus();
}
export function clearReply() {
  ps.replyTo = null;
  const strip = $('#reply-strip');
  if (strip) strip.hidden = true;
}
export function gotoMessage(messageId) {
  const el = $(`[data-message="${messageId}"]`);
  if (!el) return toast('That message is not on screen.');
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('flash'); window.setTimeout(() => el.classList.remove('flash'), 1400);
}
// --- "typing…" (a free live channel, nothing is stored) ---
function typingKey() {
  if (ps.activeChatGroup) return 'g-' + ps.activeChatGroup;
  if (ps.activeChatUser) return 'u-' + [ps.currentUser.id, ps.activeChatUser].sort().join('-');
  return null;
}
export function ensureTypingChannel() {
  const key = typingKey();
  if (!key || !ps.supabase.channel) return;
  if (ps.typing?.key === key) return;
  leaveTypingChannel();
  const channel = ps.supabase.channel('typing-' + key, { config: { broadcast: { self: false } } });
  channel.on('broadcast', { event: 'typing' }, message => showTyping(message?.payload?.user));
  channel.subscribe(() => {});
  ps.typing = { key, channel, last: 0, timer: null };
}
export function leaveTypingChannel() {
  if (!ps.typing) return;
  window.clearTimeout(ps.typing.timer);
  try { ps.supabase.removeChannel(ps.typing.channel); } catch { /* nothing to do */ }
  ps.typing = null;
  $('#chat-peer-header')?.classList.remove('is-typing');
}
export function notifyTyping() {
  const t = ps.typing;
  if (!t || Date.now() - t.last < 2000) return;
  t.last = Date.now();
  try { t.channel.send({ type: 'broadcast', event: 'typing', payload: { user: ps.currentUser.id } }); } catch { /* ignore */ }
}
function showTyping(userId) {
  const header = $('#chat-peer-header');
  const line = $('#typing-line');
  if (!header || !line || !userId || userId === ps.currentUser.id || !ps.typing) return;
  line.textContent = ps.activeChatGroup ? `${ps.chatProfiles[userId]?.display_name?.split(' ')[0] || 'Someone'} is typing…` : 'typing…';
  header.classList.add('is-typing');
  window.clearTimeout(ps.typing.timer);
  ps.typing.timer = window.setTimeout(() => header.classList.remove('is-typing'), 3500);
}
export async function openChat(userId) {
  if (ps.activeChatUser !== userId) resetAttachment();
  ps.activeChatUser = userId;
  ps.activeChatGroup = null;
  ps.activeGroup = null;
  const chatUrl = 'chats.html?chat=' + encodeURIComponent(userId);
  if (location.pathname.split('/').pop() === 'chats.html' && location.search !== '?chat=' + encodeURIComponent(userId)) history.replaceState({ view:'messages', chat:userId }, '', chatUrl);
  dom.viewContainer.classList.add('messages-view', 'has-active-chat');
  const box = $('#chat-messages');
  const form = $('#message-form');
  if (!box || !form) return;
  $$('.friend-chat-item').forEach(button => button.classList.toggle('active', button.dataset.chatUser === userId));
  const groupPanel = $('#group-panel'); if (groupPanel) groupPanel.hidden = true;
  setComposerEnabled(true);
  box.innerHTML = '<p class="muted">Loading conversation…</p>';
  if (!ps.chatProfiles[userId]) {
    const profileResult = await ps.supabase.from('profiles').select('id,username,display_name,avatar_url').eq('id', userId).maybeSingle();
    if (profileResult.data) ps.chatProfiles[userId] = profileResult.data;
  }
  const peer = ps.chatProfiles[userId] || { id: userId, display_name: 'Friend', username: 'unknown' };
  const peerHeader = $('#chat-peer-header');
  if (peerHeader) peerHeader.innerHTML = `<button type="button" class="chat-back-button" data-chat-back aria-label="Back to chats">‹</button>${profileLink(peer, 'View profile')}<span class="chat-peer-presence"><i class="presence-dot${ps.onlineUserIds.has(userId) ? ' is-online' : ''}" data-presence-user="${userId}"></i>${ps.onlineUserIds.has(userId) ? 'Online' : 'Offline'}</span><span class="typing-line" id="typing-line"></span>`;
  ensureTypingChannel();
  const { data, error } = await ps.supabase.from('messages').select('*').or(`and(sender_id.eq.${ps.currentUser.id},recipient_id.eq.${userId}),and(sender_id.eq.${userId},recipient_id.eq.${ps.currentUser.id})`).order('created_at', { ascending: true });
  if (error) { box.innerHTML = `<p class="error-text">${esc(error.message)}</p>`; return; }
  if (ps.activeChatUser !== userId) return;   // another chat was opened while this one loaded
  const html = await messageBubbles(data || []);
  box.innerHTML = html || empty('No messages yet. Start the conversation.');
  box.dataset.pinned = '1';
  box.scrollTop = box.scrollHeight;
  await ps.supabase.from('messages').update({ read_at: new Date().toISOString() }).eq('sender_id', userId).eq('recipient_id', ps.currentUser.id).is('read_at', null);
  $(`.friend-chat-item[data-chat-user="${userId}"] .conversation-unread`)?.remove();
  refreshNotificationBadges();
  updatePresenceDots();
}
export async function submitMessage(form) {
  if (!ps.activeChatUser && !ps.activeChatGroup) return toast('Choose a chat first.');
  const fd = new FormData(form);
  const body = String(fd.get('body') || '').trim();
  let file = form.querySelector('input[name="image"]')?.files?.[0] || null;
  if (!body && !file) return toast('Write a message or attach an image.');
  if (body.length > 5000) return toast('Messages must be 5,000 characters or fewer.');
  if (file && !CHAT_IMAGE_TYPES.includes(file.type)) return toast('Use JPG, PNG, WEBP or GIF images.');
  if (file) file = await prepareImage(file);
  if (file && file.size > 10 * 1024 * 1024) return toast('Images must be 10 MB or smaller.');
  const chatUser = ps.activeChatUser;
  const chatGroup = ps.activeChatGroup;
  let mediaPath = null;
  if (file) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'image';
    mediaPath = `${ps.currentUser.id}/${crypto.randomUUID()}-${safeName}`;
    const upload = await ps.supabase.storage.from('message-media').upload(mediaPath, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
    if (upload.error) return toast(upload.error.message);
  }
  const media = { media_path: mediaPath, media_type: file?.type || null, media_name: file?.name || null, media_size: file?.size || null };
  const extra = ps.replyTo ? { reply_to: ps.replyTo.id } : {};
  const { data: sent, error } = chatGroup
    ? await submitGroupMessage(chatGroup, body, { ...media, ...extra })
    : await ps.supabase.from('messages').insert({ sender_id: ps.currentUser.id, recipient_id: chatUser, body, ...media, ...extra }).select('*').single();
  if (error) {
    if (mediaPath) await ps.supabase.storage.from('message-media').remove([mediaPath]);
    return toast(chatGroup ? error.message : blockedMessage(error, 'You cannot message this person.'));
  }
  if (ps.messagePreviewUrl) URL.revokeObjectURL(ps.messagePreviewUrl);
  ps.messagePreviewUrl = null;
  form.reset();
  const preview = $('#message-image-preview'); if (preview) { preview.hidden = true; preview.innerHTML = ''; }
  clearReply();
  const box = $('#chat-messages');
  const textarea = form.querySelector('textarea[name=body]'); if (textarea) textarea.style.height = '';
  if (sent && ((chatGroup && ps.activeChatGroup === chatGroup) || (chatUser && ps.activeChatUser === chatUser)) && box) {
    await appendMessage(sent);
    const preview = $(chatGroup ? `.friend-chat-item[data-chat-group="${chatGroup}"] .conversation-preview` : `.friend-chat-item[data-chat-user="${chatUser}"] .conversation-preview`);
    if (preview) preview.textContent = `You: ${(body || '📷 Image').slice(0, 54)}`;
  } else if (chatGroup) await openGroup(chatGroup); else await openChat(chatUser);
}
