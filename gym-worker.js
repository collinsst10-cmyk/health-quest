const prefix = 'yongwon-gym-shell-';
const version = prefix + '4';
const assets = [
  './', './index.html', './app.js', './style.css', './gym.css', './manifest.webmanifest', './gym-icon.svg',
  './js/config.js',
  './js/data/exerciseDb.js',
  './js/router.js',
  './js/social/payload.js',
  './js/social/social.js',
  './js/ui/charts.js',
  './js/ui/components.js',
  './js/ui/format.js',
  './js/ui/share.js',
  './js/ui/sheet.js',
  './js/ui/sortable.js',
  './js/utils/date.js',
  './js/utils/dom.js',
  './js/views/analytics.js',
  './js/views/community.js',
  './js/views/history.js',
  './js/views/home.js',
  './js/views/library.js',
  './js/views/logger.js',
  './js/views/mypage.js',
  './js/views/routine.js',
  './js/views/shareSheet.js',
  './js/views/shared.js',
  './js/views/training.js',
  './js/workout/calc.js',
  './js/workout/migrate.js',
  './js/workout/state.js',
  './js/workout/store.js',
  './js/data/catalog.js',
  './js/ui/exerciseArt.js',
  './js/ui/muscleMap.js',
  './js/views/admin.js',
  './js/data/entryTypes.js',
  './js/game/rules.js',
  './js/game/definitions.js',
  './js/social/adminAuth.js',
  './js/ui/mobilePreview.js',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(assets)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const inShell = assets.some(file => new URL(file, self.registration.scope).href === url.href);
  // An authentication redirect must still reach the existing auth handler.
  const navigation = request.mode === 'navigate' && !url.search && url.href.startsWith(self.registration.scope);
  if (!inShell && !navigation) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    try {
      const live = await fetch(request);
      if (live.ok) {
        await cache.put(request, live.clone()).catch(() => {});
        return live;
      }
      return (await cache.match(request)) || live;
    } catch {
      return (await cache.match(request)) || (navigation ? await cache.match('./index.html') : null) || Response.error();
    }
  })());
});
