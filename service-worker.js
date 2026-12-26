// Service worker Tank Bowl: app shell precache + runtime cache per
// gli asset statici same-origin, così il gioco si apre anche offline.
// La registrazione avviene in src/ui/app.js; qui solo cache.
// A ogni deploy con JS/CSS cambiati va alzata la versione cache,
// perché gli asset sono cache-first (la navigazione è network-first).
const CACHE_NAME = 'tank-bowl-v127';

const PRECACHE_URLS = [
  './',
  './index.html',
  './gioco.html',
  './benvenuto.html',
  './assets/css/landing.css',
  './assets/css/dialogs.css',
  './assets/img/screenshot-home.svg',
  './assets/img/screenshot-lega.svg',
  './assets/img/screenshot-stadio.svg',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/css/style.css',
  './assets/css/match.css',
  './assets/css/season.css',
  './assets/css/management.css',
  './assets/css/market.css',
  './assets/css/stadium.css',
  './assets/css/identity.css',
  './assets/css/mobile.css',
  './src/data/names.js',
  './src/data/statistics.js',
  './src/engine/calendar.js',
  './src/engine/career-history.js',
  './src/engine/finances.js',
  './src/engine/global-search.js',
  './src/engine/hall-of-fame.js',
  './src/engine/league.js',
  './src/engine/management.js',
  './src/engine/market.js',
  './src/engine/match-engine.js',
  './src/engine/news.js',
  './src/engine/player-compare.js',
  './src/engine/roles.js',
  './src/engine/scouting.js',
  './src/engine/season.js',
  './src/engine/stadium.js',
  './src/engine/stadium-visual.js',
  './src/engine/team-generator.js',
  './src/engine/team-identity.js',
  './src/state/game-state.js',
  './src/state/save-load.js',
  './src/ui/app.js',
  './src/ui/components/box-score.js',
  './src/ui/components/champions-modal.js',
  './src/ui/components/continue-button.js',
  './src/ui/components/info-tooltip.js',
  './src/ui/components/install-app.js',
  './src/ui/components/message-dialog.js',
  './src/ui/components/mobile-index.js',
  './src/ui/components/new-career-dialog.js',
  './src/ui/components/player-avatar.js',
  './src/ui/components/player-compare.js',
  './src/ui/components/stadium-3d.js',
  './src/ui/components/playoff-bracket.js',
  './src/ui/components/renewal-dialog.js',
  './src/ui/components/tabs.js',
  './src/ui/components/team-badge.js',
  './src/ui/components/team-kit.js',
  './src/ui/landing.js',
  './src/ui/mobile-nav.js',
  './src/ui/pages/career-history.js',
  './src/ui/pages/finances.js',
  './src/ui/pages/hall-of-fame.js',
  './src/ui/pages/home.js',
  './src/ui/pages/inbox.js',
  './src/ui/pages/league.js',
  './src/ui/pages/market.js',
  './src/ui/pages/match.js',
  './src/ui/pages/placeholder.js',
  './src/ui/pages/player.js',
  './src/ui/pages/roster.js',
  './src/ui/pages/settings.js',
  './src/ui/pages/stadium.js',
  './src/ui/pages/statistics.js',
  './src/ui/pages/tactics.js',
  './src/ui/pages/training.js',
  './src/ui/theme.js',
  './src/utils/random.js',
  './assets/vendor/three.module.min.js',
  './assets/vendor/three.core.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Precache resiliente: un singolo file mancante (es. un CSS non
    // ancora presente in una build) non deve far fallire tutta
    // l'installazione; verrà recuperato a runtime alla prima visita.
    await Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((cacheName) => cacheName !== CACHE_NAME)
      .map((cacheName) => caches.delete(cacheName)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigazione: network-first per avere sempre le pagine aggiornate,
  // fallback alla copia in cache quando si è offline.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        // Offline: la root e la vetrina tornano alla landing (index),
        // il gioco alla sua pagina; i vecchi link benvenuto alla root.
        const fallback = url.pathname.endsWith('/gioco.html')
          ? './gioco.html'
          : './index.html';
        return (await cache.match(request, { ignoreSearch: true }))
          ?? (await cache.match(fallback))
          ?? (await cache.match('./'))
          ?? Response.error();
      }
    })());
    return;
  }

  // Asset statici same-origin (JS, CSS, manifest, icona, Three.js
  // già in precache per lo stadio 3D offline al primo avvio):
  // cache-first, con riempimento runtime alla prima richiesta.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  })());
});

// Stato offline verificabile: la pagina chiede e il worker conta
// quanti file della precache sono davvero in cache, così "Offline
// pronto" compare solo a download completo (la precache è resiliente
// e un file mancante non deve passare inosservato).
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'tank-bowl-offline-status') return;
  const port = event.ports?.[0];
  if (!port) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const checks = await Promise.all(
      PRECACHE_URLS.map((url) => cache.match(url, { ignoreSearch: true })),
    );
    const cached = checks.filter(Boolean).length;
    port.postMessage({
      ready: cached === PRECACHE_URLS.length,
      cached,
      total: PRECACHE_URLS.length,
      cacheName: CACHE_NAME,
    });
  })());
});
