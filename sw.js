// Service worker: lets the site be installed and open quickly.
// Site files are served from the saved copy and refreshed in the background, so a new version
// appears on the next visit. The Supabase library (esm.sh) is saved too.
// Data from the database (posts, chats, pictures) is never saved here.
const CACHE = 'personal-space-v10';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const mine = url.origin === self.location.origin;
  const library = url.hostname === 'esm.sh';
  if (!mine && !library) return;   // Supabase data and other sites are never touched
  event.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(request);
    if (library && hit) return hit;   // pinned library versions never change
    const refresh = fetch(request).then(response => { if (response.ok) cache.put(request, response.clone()); return response; });
    if (hit) { refresh.catch(() => {}); return hit; }
    return refresh.catch(() => (request.mode === 'navigate' ? cache.match('index.html') : Response.error()));
  }));
});

// ---- Push notifications (alerts when the site is closed) ----
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // If the site is open and in front, the in-app pop-up and sound are used instead.
    if (windows.some(w => w.visibilityState === 'visible')) return;
    await self.registration.showNotification(data.title || 'Personal Space', {
      body: data.body || '',
      icon: 'assets/icon-192.png',
      badge: 'assets/badge-96.png',
      vibrate: [200, 100, 200],
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || './' }
    });
    // Show the number of waiting notifications on the app icon where the phone supports it.
    try {
      const waiting = self.registration.getNotifications ? await self.registration.getNotifications() : [];
      if (self.navigator && self.navigator.setAppBadge) await self.navigator.setAppBadge(Math.max(1, waiting.length));
    } catch { /* badges are optional */ }
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(w => w.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); if ('navigate' in open) { try { await open.navigate(target); } catch { /* ignore */ } } return; }
    await self.clients.openWindow(target);
  })());
});
