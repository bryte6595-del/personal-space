// "Invite a friend" card in Settings (shown to members allowed to invite).
import { ps } from './state.js';
import { $, esc, toast } from './utils.js';

export const canInvite = () => Boolean(ps.currentProfile?.can_invite);
export const inviteCardMarkup = () => `<section class="card" id="invite-card"><h2>Invite a friend</h2><p class="muted">Each invite code works once and expires after 7 days. You can have up to 3 unused invites at a time.</p><div class="setting-row"><input id="invite-note" type="text" maxlength="60" placeholder="Who is it for? (optional)" aria-label="Who is the invite for"><button class="button primary" type="button" data-create-invite>Create invite</button></div><div id="invite-result"></div><div id="invite-list"></div></section>`;

const siteUrl = () => new URL('./', location.href).href;
const inviteLink = code => `${siteUrl()}?invite=${encodeURIComponent(code)}`;
const messageFor = code => `Hi! Join me on Personal Space. Open this link and fill in the Create account form (your invite code is already filled in):\n${inviteLink(code)}\nInvite code: ${code}\n(It works once and expires in 7 days.)`;
const dayText = iso => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
function statusOf(row) {
  if (row.uses >= row.max_uses) return row.joined_name ? `Used by ${esc(row.joined_name)}` : 'Used';
  if (row.expires_at && new Date(row.expires_at) <= new Date()) return 'Expired';
  return `Unused, expires ${dayText(row.expires_at)}`;
}
export async function loadInvites() {
  const list = $('#invite-list');
  if (!list) return;
  const { data, error } = await ps.supabase.rpc('my_invites');
  if (error) { list.innerHTML = `<p class="muted">Could not load your invites right now.</p>`; return; }
  list.innerHTML = (data || []).length ? `<ul class="plain-points">${data.map(r => `<li><strong>${esc(r.code)}</strong>${r.note ? ` · ${esc(r.note)}` : ''} <span class="muted">· ${statusOf(r)}</span>${r.uses < r.max_uses && (!r.expires_at || new Date(r.expires_at) > new Date()) ? ` <button class="button subtle" type="button" data-copy-invite="${esc(r.code)}">Copy message</button>` : ''}</li>`).join('')}</ul>` : '';
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try { const area = document.createElement('textarea'); area.value = text; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.appendChild(area); area.select(); const ok = document.execCommand('copy'); area.remove(); return ok; } catch { return false; }
}
export async function copyInvite(code) {
  toast(await copyText(messageFor(code)) ? 'Invite message copied. Paste it into WhatsApp or a text.' : 'Could not copy. Select the code and share it yourself.');
}
export async function createInvite(button) {
  button.disabled = true;
  const note = $('#invite-note')?.value || '';
  const { data, error } = await ps.supabase.rpc('create_my_invite', { p_note: note });
  button.disabled = false;
  if (error) { toast(error.message || 'Could not create the invite.'); return; }
  const box = $('#invite-result');
  if (box) box.innerHTML = `<div class="invite-new"><p>Your new invite code</p><strong class="invite-code">${esc(data)}</strong><button class="button primary" type="button" data-copy-invite="${esc(data)}">Copy invite message</button></div>`;
  const input = $('#invite-note'); if (input) input.value = '';
  await loadInvites();
}
