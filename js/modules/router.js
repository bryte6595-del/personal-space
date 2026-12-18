// Moves between sections (go) and draws the current one (renderView).
import { renderChats } from './chats.js';
import { renderGames, stopGame } from './games.js';
import { renderPeople } from './people.js';
import { renderHome } from './posts.js';
import { loadProfile, renderProfile, renderPublicProfile } from './profile.js';
import { PEOPLE_TABS, PROFILE_TABS, pageRoutes, resolveView } from './routes.js';
import { renderSettings } from './settings.js';
import { showAuth, syncTabs } from './shell.js';
import { dom, ps, titles } from './state.js';
import { errorText, esc, pageHead } from './utils.js';

// go('profile'), go('people', { tab: 'requests' }), go('messages', { chat: id }). Older names (posts, friends...) still work.
export async function go(view, options = {}) {
  const resolved = resolveView(view, options.tab);
  const nextView = resolved.view in titles ? resolved.view : 'home';
  const route = pageRoutes[nextView] || 'index.html';
  const params = new URLSearchParams();
  if (nextView === 'public-profile' && ps.viewedProfileId) params.set('member', ps.viewedProfileId);
  if (nextView === 'messages' && options.chat) params.set('chat', options.chat);
  if (nextView === 'messages' && options.group) params.set('group', options.group);
  if (nextView === 'games' && options.game) {
    params.set('game', options.game);
    if (options.board) params.set('board', '1');
    if (options.match) params.set('match', options.match);
    if (options.beat) { params.set('beat', String(options.beat)); if (options.from) params.set('from', options.from); }
  }
  const tab = resolved.tab;
  const defaultTab = nextView === 'people' ? 'discover' : 'posts';
  if ((nextView === 'profile' || nextView === 'people') && tab && tab !== defaultTab) params.set('tab', tab);
  const query = params.toString();
  const target = route + (query ? '?' + query : '');
  const currentPath = location.pathname.split('/').pop() || 'index.html';
  const currentQuery = location.search.replace(/^\?/, '');
  if (currentPath !== route || currentQuery !== query) {
    // Moving around inside the site never reloads it (that is what made pages feel slow).
    // Only a different tab on the same page replaces the address instead of adding a history step.
    const sameBase = currentPath === route && currentQuery.replace(/(^|&)tab=[^&]*/, '') === query.replace(/(^|&)tab=[^&]*/, '');
    history[sameBase ? 'replaceState' : 'pushState']({}, '', target);
    if (!sameBase) window.scrollTo(0, 0);
  }
  if (nextView === 'messages' && ps.currentView !== 'messages' && !options.chat && !options.group) { ps.activeChatUser = null; ps.activeChatGroup = null; }
  ps.currentView = nextView;
  if (nextView === 'messages' && options.chat) { ps.activeChatUser = options.chat; ps.activeChatGroup = null; }
  if (nextView === 'messages' && options.group) { ps.activeChatGroup = options.group; ps.activeChatUser = null; }
  if (nextView === 'profile') ps.profileTab = PROFILE_TABS.includes(tab) ? tab : 'posts';
  if (nextView === 'people') ps.peopleTab = PEOPLE_TABS.includes(tab) ? tab : 'discover';
  await renderView();
}
export async function renderView() {
  document.title = `${titles[ps.currentView] || 'Home'} | Personal Space`;
  stopGame();
  if (!ps.currentUser) return showAuth();
  const token = ++ps.renderToken;
  dom.viewContainer.classList.remove('messages-view', 'has-active-chat', 'home-view', 'profile-view');
  syncTabs();
  dom.viewContainer.innerHTML = '<p class="muted loading">Loading…</p>';
  try {
    if (!ps.currentProfile) await loadProfile();
    if (token !== ps.renderToken) return;
    const pages = { home: renderHome, profile: renderProfile, 'public-profile': renderPublicProfile, people: renderPeople, messages: renderChats, settings: renderSettings, games: renderGames };
    await (pages[ps.currentView] || renderHome)();
  } catch (error) {
    if (token === ps.renderToken) dom.viewContainer.innerHTML = pageHead('Something went wrong', 'We could not load this page.') + `<p class="error-text">${esc(errorText(error))}</p><button class="button" type="button" data-action="retry">Try again</button>`;
  }
}
