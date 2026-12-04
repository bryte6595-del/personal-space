// Page frame: login screen, sidebar, top bar and the functions that show or hide them.
import { icon } from './icons.js';
import { dom, ps } from './state.js';
import { $, $$, esc, initials } from './utils.js';

export function setAuthMessage(message, isError = false) {
  const el = $('#auth-message');
  el.textContent = message || '';
  el.style.color = isError ? 'var(--danger)' : 'var(--muted)';
}
export function setAuthTab(tab) {
  $$('.auth-tab').forEach(b => b.classList.toggle('active', b.dataset.authTab === tab));
  $('#login-form').hidden = tab !== 'login';
  $('#register-form').hidden = tab !== 'register';
  setAuthMessage('');
}
export function showAuth(tab = new URLSearchParams(location.search).has('invite') ? 'register' : 'login') { hideBoot(); dom.authScreen.hidden = false; dom.app.hidden = true; setAuthTab(tab); }
export function showApp() { hideBoot(); dom.authScreen.hidden = true; dom.app.hidden = false; }
export function updateIdentity() {
  const name = ps.currentProfile?.display_name || ps.currentUser?.user_metadata?.display_name || 'Your name';
  const username = ps.currentProfile?.username || ps.currentUser?.user_metadata?.username || 'username';
  $('#side-name').textContent = name;
  $('#side-handle').textContent = '@' + username;
  $('#side-avatar').textContent = initials(name);
  if (ps.currentProfile?.avatar_url) $('#side-avatar').innerHTML = `<img src="${esc(ps.currentProfile.avatar_url)}" alt="">`;
}
// The page frame (login screen, sidebar, top bar, bottom bar) is built here once, so every page file stays tiny.
// Desktop sidebar: four places, then Settings and Log out at the bottom. Phones get the bottom bar instead.
const NAV = [['home', 'index.html', 'home', 'Home'], ['messages', 'chats.html', 'chat', 'Chats'], ['people', 'people.html', 'people', 'People'], ['profile', 'profile.html', 'user', 'Profile']];
const GAMES_NAV = ['games', 'games.html', 'gamepad', 'Games'];
export function sectionFor(view) { return view === 'public-profile' ? 'people' : view; }
export function syncTabs() {
  const active = sectionFor(ps.currentView);
  $$('.nav-link, .tab-link').forEach(a => { const on = a.dataset.view === active; a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const side = $('.side-profile');
  if (side) side.classList.toggle('active', ps.currentView === 'profile');
}
function linkMarkup(cls, [view, href, ic, label], active) {
  return `<a href="${esc(href)}" class="${cls}${view === active ? ' active' : ''}" data-view="${view}">${icon(ic)}<span class="${cls}-label">${esc(label)}</span></a>`;
}
// The Settings and Log out buttons shown at the top of the Profile page on phones.
export function phoneAccountMarkup() {
  return `<div class="phone-account"><a href="games.html" class="hub-link" data-view="games">${icon('gamepad')}<span>Games</span>${icon('chevronRight', 'hub-arrow')}</a><a href="settings.html" class="hub-link" data-view="settings">${icon('gear')}<span>Settings</span>${icon('chevronRight', 'hub-arrow')}</a><button type="button" class="hub-link hub-logout" data-logout>${icon('out')}<span>Log out</span></button></div>`;
}
export function renderShell() {
  const active = sectionFor(ps.currentView);
  document.body.insertAdjacentHTML('afterbegin', `
  <div id="auth-screen" class="auth-screen" hidden>
    <section class="auth-panel">
      <p class="eyebrow">your corner of the web</p>
      <h1>Personal Space</h1>
      <div id="setup-notice" class="notice" hidden>
        <strong>Backend setup required</strong>
        <p>This project is ready for Supabase, but it is not connected yet. Add your project URL and public anon key in <code>js/config.js</code>, then run the database script in <code>supabase/schema.sql</code>.</p>
      </div>
      <div class="auth-tabs" role="tablist" aria-label="Account access">
        <button class="auth-tab active" data-auth-tab="login" type="button">Log in</button>
        <button class="auth-tab" data-auth-tab="register" type="button">Create account</button>
      </div>
      <form id="login-form" class="form-stack">
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required minlength="8"></label>
        <button class="button primary" type="submit">Log in</button>
        <button class="text-button" id="forgot-password" type="button">Forgot password?</button>
      </form>
      <form id="register-form" class="form-stack" hidden>
        <label>Display name<input name="display_name" autocomplete="name" required maxlength="60"></label>
        <label>Username<input name="username" autocomplete="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]+"><small>Letters, numbers and underscores only.</small></label>
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="new-password" required minlength="8"></label>
        <label>Invite code<input name="invite_code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" value="${esc(new URLSearchParams(location.search).get('invite') || '')}"><small>Ask the person who invited you.</small></label>
        <button class="button primary" type="submit">Create account</button>
      </form>
      <p id="auth-message" class="form-message" role="status"></p>
    </section>
  </div>

  <div id="app" class="app-shell" hidden>
    <aside id="sidebar" class="sidebar">
      <div class="brand-row"><a class="brand" href="index.html" data-view="home"><span class="brand-mark">P</span><span class="brand-text"><strong>Personal Space</strong><em>your corner of the web</em></span></a><button id="collapse-sidebar" class="icon-button desktop-collapse" type="button" aria-label="Collapse sidebar" title="Collapse sidebar">${icon('chevronLeft')}</button></div>
      <a class="side-profile${ps.currentView === 'profile' ? ' active' : ''}" href="profile.html" data-view="profile" aria-label="Your profile"><span class="avatar" id="side-avatar">?</span><span class="side-profile-text"><strong id="side-name">Your name</strong><span id="side-handle">@username</span></span></a>
      <nav class="navigation" aria-label="Main navigation">${NAV.map(item => linkMarkup('nav-link', item, active)).join('')}${linkMarkup('nav-link', GAMES_NAV, active)}</nav>
      <div class="side-foot">
        <a href="settings.html" class="nav-link${active === 'settings' ? ' active' : ''}" data-view="settings">${icon('gear')}<span class="nav-link-label">Settings</span></a>
        <button id="logout-button" class="nav-link logout-button" type="button">${icon('out')}<span class="nav-link-label">Log out</span></button>
      </div>
    </aside>

    <main class="main-area">
      <header class="topbar"><a class="topbar-brand" href="index.html" data-view="home"><span class="brand-mark">P</span><strong>Personal Space</strong></a><div class="topbar-actions"><button id="theme-toggle" class="icon-button topbar-icon" type="button" aria-label="Switch to dark theme" title="Dark theme">${icon('moon')}</button></div></header>
      <div id="app-notice" class="app-notice" hidden></div>
      <section id="view-container" class="view-container" aria-live="polite"></section>
    </main>
    <nav id="tabbar" class="tabbar" aria-label="Main">${NAV.map(item => linkMarkup('tab-link', item, active)).join('')}</nav>
  </div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>`);
}
function hideBoot() { const boot = document.getElementById('boot'); if (boot) boot.remove(); }
