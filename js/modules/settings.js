// Settings page.
import { dom, ps } from './state.js';
import { ACCENTS, MODES, getPrefs } from './theme.js';
import { $$, esc, pageHead, section } from './utils.js';

export function showInstallButton() { const b = document.getElementById('install-app'); if (b) b.hidden = !ps.installPrompt; }
export function renderSettings() {
  const { mode, accent } = getPrefs();
  const modeButtons = MODES.map(([id, label]) => `<button class="choice" type="button" data-set-mode="${id}" aria-pressed="${id === mode}">${esc(label)}</button>`).join('');
  const accentButtons = ACCENTS.map(([id, label]) => `<button class="swatch swatch-${id}" type="button" data-set-accent="${id}" aria-pressed="${id === accent}"><span class="swatch-dot"></span>${esc(label)}</button>`).join('');
  dom.viewContainer.innerHTML = pageHead('Settings', 'Manage your account and appearance.') +
    section('Appearance', `<p class="muted appearance-note">Your choice is saved to your account, so it follows you to other devices.</p><p><strong>Mode</strong></p><div class="choice-row" role="group" aria-label="Mode">${modeButtons}</div><p><strong>Accent color</strong></p><div class="swatch-row" role="group" aria-label="Accent color">${accentButtons}</div>`) +
    section('Install on your phone', `<p class="muted">Add Personal Space to your home screen so it opens like an app.</p><button class="button primary" id="install-app" type="button" hidden>Install app</button><p class="muted" id="install-help"><strong>Android (Chrome):</strong> open the browser menu and choose “Install app” or “Add to Home screen”.<br><strong>iPhone (Safari):</strong> tap the Share button, then “Add to Home Screen”.</p>`) +
    section('Account', `<p>Email: ${esc(ps.currentUser.email || '')}</p><p>Username: @${esc(ps.currentProfile.username)}</p><p class="muted">Use the log out button to end this session (in the sidebar on a computer, or at the top of your profile on a phone).</p><button class="button" id="reset-password">Send password reset email</button>`) +
    section('Privacy', '<p class="muted">Your posts use Public, Friends only or Private visibility. Media files are private to their owner. Projects, movies and recommendations are private unless you mark them Public. Do not upload sensitive documents.</p>');
  showInstallButton();
}
// Keeps the Mode / Accent buttons in step when the theme changes (including the moon/sun button in the top bar).
export function syncAppearanceControls() {
  const { mode, accent } = getPrefs();
  $$('[data-set-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.setMode === mode)));
  $$('[data-set-accent]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.setAccent === accent)));
}
