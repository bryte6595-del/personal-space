// Lets the site be installed on a phone and makes it open fast.
// Site files are shown from the saved copy straight away and refreshed quietly in the background,
// so a new version appears the next time you open the site. The Supabase library (esm.sh) is saved too.
// Your data (posts, chats, pictures from the database) is never saved here.
const CACHE = 'personal-space-v6';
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
    // If the site is open and in front, the in-app pop-up and sound already tell you.
    if (windows.some(w => w.visibilityState === 'visible')) return;
    await self.registration.showNotification(data.title || 'Personal Space', {
      body: data.body || '',
      icon: 'assets/icon-192.png',
      badge: 'assets/icon-192.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || './' }
    });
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
