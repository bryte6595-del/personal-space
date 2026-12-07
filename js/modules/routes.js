// Which page file belongs to which section, and how old page addresses map onto the new layout.
// Sections: home, profile (with tabs), public-profile, people (with tabs), messages, settings.
export const PROFILE_TABS = ['posts', 'photos', 'projects', 'movies', 'recommendations'];
export const PEOPLE_TABS = ['discover', 'friends', 'requests', 'blocked'];

export const pageRoutes = {
  home: 'index.html', profile: 'profile.html', 'public-profile': 'profile.html', people: 'people.html', messages: 'chats.html', settings: 'settings.html', games: 'games.html'
};

// Older section names (and addresses from earlier versions) now live inside Profile or People.
const ALIASES = {
  posts: ['profile', 'posts'], images: ['profile', 'photos'], videos: ['profile', 'photos'], audio: ['profile', 'photos'],
  projects: ['profile', 'projects'], movies: ['profile', 'movies'], recommendations: ['profile', 'recommendations'],
  friends: ['people', 'friends']
};
// Turns any section name into { view, tab }.
export function resolveView(view, tab = '') {
  if (ALIASES[view]) { const [v, t] = ALIASES[view]; return { view: v, tab: tab || t }; }
  return { view, tab };
}
export function viewFromLocation(titles) {
  const path = location.pathname.split('/').pop() || 'index.html';
  const params = new URLSearchParams(location.search);
  if (path === 'profile.html' && params.has('member')) return 'public-profile';
  const map = {
    'index.html': 'home', 'profile.html': 'profile', 'people.html': 'people', 'chats.html': 'messages', 'settings.html': 'settings', 'games.html': 'games'
  };
  if (map[path]) return map[path];
  const legacyHash = location.hash.slice(1);
  return resolveView(legacyHash).view in titles ? resolveView(legacyHash).view : 'home';
}
// Which tab the address asks for (?tab=...).
export function tabFromLocation() {
  const path = location.pathname.split('/').pop() || 'index.html';
  const asked = new URLSearchParams(location.search).get('tab') || '';
  return asked;
}
