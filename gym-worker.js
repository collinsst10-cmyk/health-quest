const prefix = 'yongwon-gym-shell-';
// 버전은 js/version.js의 APP_VERSION을 app.js가 등록 주소(?v=)로 넘겨 준다
const version = prefix + (new URL(self.location.href).searchParams.get('v') || 'dev');
// 운동 그림 라이브러리: 버전 폴더(v1, v2…)의 파일은 절대 바뀌지 않으므로 한 번 받으면 앱 버전이 바뀌어도 계속 쓴다
const mediaCache = 'yongwon-gym-media-v1';
const isLibraryImage = url => /\/assets\/exercises\/[a-z0-9-]+\/[a-z0-9-]+\/v\d+\/[a-z]+\.(?:png|jpe?g|webp)$/.test(url.pathname);
const assets = [
  './', './index.html', './app.js', './style.css', './gym.css', './game.css', './mobile.css', './login.css', './home.css', './workout.css', './mypage.css', './poke.css', './meet.css', './chat.css', './crew.css', './coach.css', './assets/home/athlete.png', './assets/login/hero.webp', './assets/fonts/paperlogy-800.woff2', './assets/crew/king-days.webp', './assets/crew/king-growth.webp', './assets/crew/king-upper.webp', './assets/crew/king-lower.webp', './assets/coach/trainer-check.webp', './assets/coach/trainer-face.webp', './assets/coach/trainer-stern.webp', './assets/coach/trainer-face-stern.webp', './assets/coach/praise-trophy.webp', './assets/coach/praise-flag.webp', './assets/coach/praise-up.webp', './assets/coach/praise-barbell.webp', './assets/coach/praise-target.webp', './assets/coach/praise-flame.webp', './assets/coach/praise-helmet.webp', './assets/coach/praise-shield.webp', './assets/coach/praise-moon.webp', './manifest.webmanifest', './gym-icon.svg',
  './js/config.js',
  './js/version.js',
  './js/data/exerciseDb.js',
  './js/data/bodyParts.js',
  './js/data/exerciseMore.js',
  './js/data/exerciseTiers.js',
  './js/views/status.js',
  './js/views/posture.js',
  './js/data/subParts.js',
  './assets/workout/sub/chest-upper.webp', './assets/workout/sub/chest-mid.webp', './assets/workout/sub/chest-lower.webp',
  './assets/workout/sub/shoulder-front.webp', './assets/workout/sub/shoulder-side.webp', './assets/workout/sub/shoulder-rear.webp', './assets/workout/rest-bg.webp',
  './js/views/picker.js',
  './js/router.js',
  './js/social/payload.js',
  './js/social/social.js',
  './js/vendor/supabase.js',
  './js/ui/charts.js',
  './js/ui/components.js',
  './js/ui/format.js',
  './js/ui/share.js',
  './js/ui/trainer.js',
  './js/ui/sheet.js',
  './js/ui/sortable.js',
  './js/utils/date.js',
  './js/utils/dom.js',
  './js/views/analytics.js',
  './js/views/community.js',
  './js/views/poke.js',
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
  './js/workout/restSound.js',
  './js/workout/restPush.js',
  './js/data/catalog.js',
  './js/ui/exerciseArt.js',
  './js/ui/exerciseImage.js',
  './js/views/adminImages.js',
  './assets/exercises/library.js',
  './js/ui/muscleMap.js',
  './js/views/admin.js',
  './js/data/entryTypes.js',
  './js/game/rules.js',
  './js/game/definitions.js',
  './js/social/adminAuth.js',
  './js/ui/mobilePreview.js',
  './js/game/growth.js',
  './js/views/game.js',
  './js/views/growth.js',
  './js/ui/install.js',
  './js/workout/backup.js',
  './js/sync/items.js',
  './js/sync/sync.js',
  './js/views/login.js',
  // 운동 기록 화면·크루 탭이 불러오는 모듈 — 빠지면 인터넷이 안 되는 헬스장에서 앱이 열리지 않는다
  './js/workout/superset.js',
  './js/workout/warmup.js',
  './js/workout/plates.js',
  './js/views/body.js',
  // 업데이트 소식(새 버전 알림·패치 노트)
  './js/data/patchNotes.js',
  './js/ui/updates.js',
  './js/views/updates.js',
  './js/utils/photoStore.js',
  './js/utils/bodyLog.js',
  './js/views/crewRank.js',
  './js/utils/crewRank.js',
  './js/views/crewCalendar.js',
  './js/utils/crewCal.js',
  './js/views/meetup.js',
  './js/utils/meetup.js',
  './js/views/chat.js',
  './js/utils/chat.js',
  // 분석 리포트 (나의 현황 「이번 주 할 일」)
  './js/views/report.js',
  // 만능 트레이너
  './js/views/coach.js',
  './js/analysis/coach.js', './js/data/coachQuotes.js', './js/analysis/praise.js',
  './js/analysis/insights.js',
  './js/analysis/evidence.js',
  './js/analysis/muscles.js',
  ...['icon-192', 'icon-512', 'maskable-192', 'maskable-512', 'favicon-32'].map(f => './assets/icons/' + f + '.png'),
  './assets/icons/apple-touch-icon.png?v=2', './assets/icons/badge-96.png',
  // 앱 안 로딩 화면 첫 장면(아이폰 시작 사진과 같은 그림)
  ...['1206x2622', '1179x2556', '1320x2868', '1290x2796'].map(s => './assets/icons/splash-' + s + '.png'),
  ...['chest', 'back', 'shoulders', 'legs', 'arms', 'abs', 'cardio', 'full-body'].map(f => './assets/workout/body-parts/' + f + '.webp'),
  ...['anatomy-front',
 'anatomy-back', 'char-tired', ...[1, 2, 3, 4, 5, 6, 7].map(n => 'char-' + n)].map(f => './assets/game/' + f + '.webp'),
];

self.addEventListener('install', event => {
  // 항상 서버 우선이라 새 버전을 기다리지 않고 바로 적용해도 안전하다
  // 그림(사진·아이콘)은 이전 버전이 받아 둔 것을 그대로 옮겨 담고, 없는 것만 받는다 — 업데이트마다 그림 2~3MB를 다시 받지 않게
  // (그림도 화면에 쓰일 때 뒤에서 새로 받아 바뀐 게 있으면 갱신된다)
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    const fresh = [];
    await Promise.all(assets.map(async file => {
      const old = /\.(?:png|jpe?g|webp|svg|woff2)(?:\?|$)/.test(file) && await caches.match(file).catch(() => null);
      if (old) await cache.put(file, old); else fresh.push(file);
    }));
    await cache.addAll(fresh);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// 인터넷이 느리다고 판단한 때까지(이 시각 전에는 서버를 기다리지 않고 저장본을 바로 쓴다)
let slowUntil = 0;
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (isLibraryImage(url)) {
    event.respondWith(caches.open(mediaCache).then(async cache => {
      const hit = await cache.match(request);
      if (hit) return hit;
      const live = await fetch(request);
      if (live.ok) await cache.put(request, live.clone()).catch(() => {});
      return live;
    }));
    return;
  }
  const inShell = assets.some(file => new URL(file, self.registration.scope).href === url.href);
  // An authentication redirect must still reach the existing auth handler.
  const navigation = request.mode === 'navigate' && !url.search && url.href.startsWith(self.registration.scope);
  if (!inShell && !navigation) return;
  // 앱 안 그림(사진·아이콘)은 저장해 둔 것을 바로 보여 주고, 새 파일은 뒤에서 받아 둔다 — 켤 때 사진이 늦게 뜨며 끊기지 않게
  if (inShell && /\.(?:png|jpe?g|webp|svg|woff2)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(version);
      const hit = await cache.match(request);
      const refresh = fetch(request, { cache: 'no-cache' }).then(live => {
        if (live.ok) cache.put(request, live.clone()).catch(() => {});
        return live;
      });
      if (hit) { event.waitUntil(refresh.catch(() => {})); return hit; }
      return refresh.catch(() => Response.error());
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(version);
    // GitHub Pages는 파일을 10분 캐시한다. 배포 직후 새 파일과 옛 파일이 섞이지 않도록 매번 서버에 최신인지 확인한다.
    const net = fetch(request, { cache: 'no-cache' }).then(async live => {
      if (live.ok) await cache.put(request, live.clone()).catch(() => {});
      return live;
    });
    event.waitUntil(net.catch(() => {}));
    try {
      // 인터넷이 약해(헬스장 지하 등) 3초 안에 답이 없으면 저장해 둔 파일로 먼저 연다 — 받는 중인 새 파일은 다음에 켤 때 쓰인다
      // 한 파일이라도 늦었으면 잠깐(15초) 동안은 나머지 파일도 기다리지 않고 저장본으로 — 파일이 줄줄이 불러와져서 3초씩 쌓이지 않게
      const saved = cache.match(request);
      const wait = Date.now() < slowUntil ? 0 : 3000;
      const slow = new Promise(r => setTimeout(r, wait)).then(async () => {
        const hit = await saved;
        if (hit && wait) slowUntil = Date.now() + 15000;
        return hit || net;
      });
      const live = await Promise.race([net, slow]);
      if (live.ok) return live;
      return (await saved) || live;
    } catch {
      return (await cache.match(request)) || (navigation ? await cache.match('./index.html') : null) || Response.error();
    }
  })());
});

// 서버가 보낸 휴식 끝 알림 (화면이 꺼져 있거나 앱이 뒤에 있어도 온다)
// 아이폰은 푸시를 받고 알림을 안 띄우면 구독을 끊어 버리므로 항상 띄운다
self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { /* 내용 없음 */ }
  // 끝·20초·40초 알림은 서로 다른 이름표(tag)로 띄워 매번 새로 울리고 잠금 화면에 쌓이게 한다
  event.waitUntil(self.registration.showNotification(d.title || '휴식 끝 · 다음 세트!', {
    body: d.body || '다음 세트를 시작하세요',
    tag: d.tag || 'zt-rest', renotify: true, requireInteraction: true, data: { url: d.url || '' },
    vibrate: [700, 200, 700, 200, 700, 200, 1000],
    icon: './assets/icons/icon-192.png', badge: './assets/icons/badge-96.png',
  }));
});

// 알림을 누르면 열려 있는 앱으로 돌아간다. 모임 알림처럼 갈 곳(url, 예: #/community?tab=meet)이 실려 오면 그 화면으로
self.addEventListener('notificationclick', event => {
  event.notification.close();
  // 콕 찌르기는 크루 멤버 화면, 박수는 크루 달력으로 (서버가 url을 싣지 않는 알림)
  const byTag = { 'zt-poke': '#/community?tab=members', 'zt-cheer': '#/community?tab=cal' }[event.notification.tag] || '';
  const hash = String(event.notification.data?.url || '').startsWith('#/') ? event.notification.data.url : byTag;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => 'focus' in c);
    if (!win) return self.clients.openWindow(`./${hash}`);
    if (hash) win.postMessage({ type: 'open', hash });
    return win.focus();
  }));
});
