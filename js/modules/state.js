// Shared state.
import { PEOPLE_TABS, PROFILE_TABS, tabFromLocation, viewFromLocation } from './routes.js';

export const titles = { home:'Home', profile:'Profile', 'public-profile':'Profile', people:'People', messages:'Chats', settings:'Settings', games:'Games' };
export const PAGE_SIZE = 10;
// Shared state for the whole app. Every module imports `ps` (personal space) and reads or writes its fields.
// `dom` looks elements up when asked, because the page shell is built by JavaScript after the page loads.
// (the `titles` and `PAGE_SIZE` constants are moved in here by the build step)
const params = new URLSearchParams(location.search);
export const ps = {
  supabase: null,
  currentUser: null,
  currentProfile: null,
  currentView: viewFromLocation(titles),
  activeChatUser: params.get('chat'),
  activeChatGroup: params.get('group'),
  chatFriendIds: [],
  groupChannel: null,
  installPrompt: null,
  chatProfiles: {},
  viewedProfileId: params.get('member'),
  profileTab: PROFILE_TABS.includes(tabFromLocation()) ? tabFromLocation() : 'posts',
  peopleTab: PEOPLE_TABS.includes(tabFromLocation()) ? tabFromLocation() : 'discover',
  renderToken: 0,
  realtimeChannel: null,
  realtimeUserId: null,
  presenceChannel: null,
  onlineUserIds: new Set(),
  realtimeRefreshTimer: null,
  notificationPanelOpen: false,
  notificationRefreshTimer: null,
  activeCropper: null,
  messagePreviewUrl: null,
  feedContext: null,
  activeGroup: null,
  panelToken: 0,
  publicProfile: null
};
export const dom = {
  get authScreen() { return document.getElementById('auth-screen'); },
  get app() { return document.getElementById('app'); },
  get viewContainer() { return document.getElementById('view-container'); }
};
