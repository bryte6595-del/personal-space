// Settings page: a few short cards.
import { icon } from './icons.js';
import { dom, ps } from './state.js';
import { ACCENTS, MODES, getPrefs } from './theme.js';
import { canInvite, inviteCardMarkup, loadInvites } from './invites.js';
import { renderPushStatus } from './push.js';
import { soundOn } from './sound.js';
import { $$, esc } from './utils.js';

export function showInstallButton() { const b = document.getElementById('install-app'); if (b) b.hidden = !ps.installPrompt; }
export function renderSettings() {
  const { mode, accent } = getPrefs();
  const modeButtons = MODES.map(([id, label]) => `<button class="choice" type="button" data-set-mode="${id}" aria-pressed="${id === mode}">${esc(label)}</button>`).join('');
  const accentButtons = ACCENTS.map(([id, label]) => `<button class="swatch swatch-${id}" type="button" data-set-accent="${id}" aria-pressed="${id === accent}" aria-label="${esc(label)}"><span class="swatch-dot"></span><span>${esc(label)}</span></button>`).join('');
  dom.viewContainer.innerHTML = `<div class="settings-stack">
    <section class="card"><h2>Appearance</h2><div class="choice-row" role="group" aria-label="Mode">${modeButtons}</div><div class="swatch-row" role="group" aria-label="Accent colour">${accentButtons}</div></section>
    ${canInvite() ? inviteCardMarkup() : ''}
    <section class="card"><h2>Notifications</h2><div class="setting-row"><p class="muted">Play a soft sound when something new arrives while the site is open.</p><button class="choice" type="button" data-toggle-sound aria-pressed="${soundOn()}">${soundOn() ? 'Sound on' : 'Sound off'}</button></div><div id="push-box"></div></section>
    <section class="card"><h2>Install on your phone</h2><button class="button primary" id="install-app" type="button" hidden>${icon('plus')}<span>Install app</span></button><p class="muted" id="install-help"><strong>Android:</strong> browser menu, then “Install app”.<br><strong>iPhone:</strong> Share, then “Add to Home Screen”.</p></section>
    <section class="card"><h2>Account</h2><p>${esc(ps.currentUser.email || '')}<br><span class="muted">@${esc(ps.currentProfile.username)}</span></p><button class="button" id="reset-password" type="button">Send password reset email</button></section>
    <section class="card"><h2>Privacy</h2><ul class="plain-points muted"><li>Each post is Public, Friends only or Private. You can change it later with Edit.</li><li>Your profile can be shown to Everyone or to Friends only (Profile, Edit profile).</li><li>Your photo library is only for you.</li><li>Group chats show your name and picture to the other members, even if you are not friends.</li><li>Someone you block cannot see your posts or message you.</li></ul></section>
  </div>`;
  showInstallButton();
  renderPushStatus();
  if (canInvite()) loadInvites();
}
// Keeps the Mode / Accent buttons in step when the theme changes (including the moon/sun button in the top bar).
export function syncAppearanceControls() {
  const { mode, accent } = getPrefs();
  $$('[data-set-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.setMode === mode)));
  $$('[data-set-accent]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.setAccent === accent)));
}
