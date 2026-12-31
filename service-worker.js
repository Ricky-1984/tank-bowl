// Service worker Tank Bowl: app shell precache + runtime cache per
// gli asset statici same-origin, così il gioco si apre anche offline.
// La registrazione avviene in src/ui/app.js; qui solo cache.
// A ogni deploy con JS/CSS cambiati va alzata la versione cache,
// perché gli asset sono cache-first (la navigazione è network-first).
const CACHE_NAME = 'tank-bowl-v147';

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
  './assets/img/screenshot-home-en.svg',
  './assets/img/screenshot-lega-en.svg',
  './assets/img/screenshot-stadio-en.svg',
  './assets/img/screenshot-home-es.svg',
  './assets/img/screenshot-lega-es.svg',
  './assets/img/screenshot-stadio-es.svg',
  './manifest.webmanifest',
  './manifests/acciaio-e-oro-dark.webmanifest',
  './manifests/acciaio-e-oro-dark-en.webmanifest',
  './manifests/acciaio-e-oro-dark-es.webmanifest',
  './manifests/acciaio-e-oro-light.webmanifest',
  './manifests/acciaio-e-oro-light-en.webmanifest',
  './manifests/acciaio-e-oro-light-es.webmanifest',
  './manifests/ametista-notturna-dark.webmanifest',
  './manifests/ametista-notturna-dark-en.webmanifest',
  './manifests/ametista-notturna-dark-es.webmanifest',
  './manifests/ametista-notturna-light.webmanifest',
  './manifests/ametista-notturna-light-en.webmanifest',
  './manifests/ametista-notturna-light-es.webmanifest',
  './manifests/argento-reale-dark.webmanifest',
  './manifests/argento-reale-dark-en.webmanifest',
  './manifests/argento-reale-dark-es.webmanifest',
  './manifests/argento-reale-light.webmanifest',
  './manifests/argento-reale-light-en.webmanifest',
  './manifests/argento-reale-light-es.webmanifest',
  './manifests/aurora-viola-dark.webmanifest',
  './manifests/aurora-viola-dark-en.webmanifest',
  './manifests/aurora-viola-dark-es.webmanifest',
  './manifests/aurora-viola-light.webmanifest',
  './manifests/aurora-viola-light-en.webmanifest',
  './manifests/aurora-viola-light-es.webmanifest',
  './manifests/baia-scarlatta-dark.webmanifest',
  './manifests/baia-scarlatta-dark-en.webmanifest',
  './manifests/baia-scarlatta-dark-es.webmanifest',
  './manifests/baia-scarlatta-light.webmanifest',
  './manifests/baia-scarlatta-light-en.webmanifest',
  './manifests/baia-scarlatta-light-es.webmanifest',
  './manifests/brace-di-mezzanotte-dark.webmanifest',
  './manifests/brace-di-mezzanotte-dark-en.webmanifest',
  './manifests/brace-di-mezzanotte-dark-es.webmanifest',
  './manifests/brace-di-mezzanotte-light.webmanifest',
  './manifests/brace-di-mezzanotte-light-en.webmanifest',
  './manifests/brace-di-mezzanotte-light-es.webmanifest',
  './manifests/brezza-oceanica-dark.webmanifest',
  './manifests/brezza-oceanica-dark-en.webmanifest',
  './manifests/brezza-oceanica-dark-es.webmanifest',
  './manifests/brezza-oceanica-light.webmanifest',
  './manifests/brezza-oceanica-light-en.webmanifest',
  './manifests/brezza-oceanica-light-es.webmanifest',
  './manifests/canyon-al-tramonto-dark.webmanifest',
  './manifests/canyon-al-tramonto-dark-en.webmanifest',
  './manifests/canyon-al-tramonto-dark-es.webmanifest',
  './manifests/canyon-al-tramonto-light.webmanifest',
  './manifests/canyon-al-tramonto-light-en.webmanifest',
  './manifests/canyon-al-tramonto-light-es.webmanifest',
  './manifests/cascata-azzurra-dark.webmanifest',
  './manifests/cascata-azzurra-dark-en.webmanifest',
  './manifests/cascata-azzurra-dark-es.webmanifest',
  './manifests/cascata-azzurra-light.webmanifest',
  './manifests/cascata-azzurra-light-en.webmanifest',
  './manifests/cascata-azzurra-light-es.webmanifest',
  './manifests/cielo-dacciaio-dark.webmanifest',
  './manifests/cielo-dacciaio-dark-en.webmanifest',
  './manifests/cielo-dacciaio-dark-es.webmanifest',
  './manifests/cielo-dacciaio-light.webmanifest',
  './manifests/cielo-dacciaio-light-en.webmanifest',
  './manifests/cielo-dacciaio-light-es.webmanifest',
  './manifests/deserto-scarlatto-dark.webmanifest',
  './manifests/deserto-scarlatto-dark-en.webmanifest',
  './manifests/deserto-scarlatto-dark-es.webmanifest',
  './manifests/deserto-scarlatto-light.webmanifest',
  './manifests/deserto-scarlatto-light-en.webmanifest',
  './manifests/deserto-scarlatto-light-es.webmanifest',
  './manifests/faro-atlantico-dark.webmanifest',
  './manifests/faro-atlantico-dark-en.webmanifest',
  './manifests/faro-atlantico-dark-es.webmanifest',
  './manifests/faro-atlantico-light.webmanifest',
  './manifests/faro-atlantico-light-en.webmanifest',
  './manifests/faro-atlantico-light-es.webmanifest',
  './manifests/ferro-di-cavallo-dark.webmanifest',
  './manifests/ferro-di-cavallo-dark-en.webmanifest',
  './manifests/ferro-di-cavallo-dark-es.webmanifest',
  './manifests/ferro-di-cavallo-light.webmanifest',
  './manifests/ferro-di-cavallo-light-en.webmanifest',
  './manifests/ferro-di-cavallo-light-es.webmanifest',
  './manifests/fiamma-dorata-dark.webmanifest',
  './manifests/fiamma-dorata-dark-en.webmanifest',
  './manifests/fiamma-dorata-dark-es.webmanifest',
  './manifests/fiamma-dorata-light.webmanifest',
  './manifests/fiamma-dorata-light-en.webmanifest',
  './manifests/fiamma-dorata-light-es.webmanifest',
  './manifests/fiume-dacciaio-dark.webmanifest',
  './manifests/fiume-dacciaio-dark-en.webmanifest',
  './manifests/fiume-dacciaio-dark-es.webmanifest',
  './manifests/fiume-dacciaio-light.webmanifest',
  './manifests/fiume-dacciaio-light-en.webmanifest',
  './manifests/fiume-dacciaio-light-es.webmanifest',
  './manifests/foresta-dorata-dark.webmanifest',
  './manifests/foresta-dorata-dark-en.webmanifest',
  './manifests/foresta-dorata-dark-es.webmanifest',
  './manifests/foresta-dorata-light.webmanifest',
  './manifests/foresta-dorata-light-en.webmanifest',
  './manifests/foresta-dorata-light-es.webmanifest',
  './manifests/fulmine-pastello-dark.webmanifest',
  './manifests/fulmine-pastello-dark-en.webmanifest',
  './manifests/fulmine-pastello-dark-es.webmanifest',
  './manifests/fulmine-pastello-light.webmanifest',
  './manifests/fulmine-pastello-light-en.webmanifest',
  './manifests/fulmine-pastello-light-es.webmanifest',
  './manifests/ghiaccio-e-brace-dark.webmanifest',
  './manifests/ghiaccio-e-brace-dark-en.webmanifest',
  './manifests/ghiaccio-e-brace-dark-es.webmanifest',
  './manifests/ghiaccio-e-brace-light.webmanifest',
  './manifests/ghiaccio-e-brace-light-en.webmanifest',
  './manifests/ghiaccio-e-brace-light-es.webmanifest',
  './manifests/giungla-dorata-dark.webmanifest',
  './manifests/giungla-dorata-dark-en.webmanifest',
  './manifests/giungla-dorata-dark-es.webmanifest',
  './manifests/giungla-dorata-light.webmanifest',
  './manifests/giungla-dorata-light-en.webmanifest',
  './manifests/giungla-dorata-light-es.webmanifest',
  './manifests/grattacielo-blu-dark.webmanifest',
  './manifests/grattacielo-blu-dark-en.webmanifest',
  './manifests/grattacielo-blu-dark-es.webmanifest',
  './manifests/grattacielo-blu-light.webmanifest',
  './manifests/grattacielo-blu-light-en.webmanifest',
  './manifests/grattacielo-blu-light-es.webmanifest',
  './manifests/lago-profondo-dark.webmanifest',
  './manifests/lago-profondo-dark-en.webmanifest',
  './manifests/lago-profondo-dark-es.webmanifest',
  './manifests/lago-profondo-light.webmanifest',
  './manifests/lago-profondo-light-en.webmanifest',
  './manifests/lago-profondo-light-es.webmanifest',
  './manifests/laguna-di-mezzanotte-dark.webmanifest',
  './manifests/laguna-di-mezzanotte-dark-en.webmanifest',
  './manifests/laguna-di-mezzanotte-dark-es.webmanifest',
  './manifests/laguna-di-mezzanotte-light.webmanifest',
  './manifests/laguna-di-mezzanotte-light-en.webmanifest',
  './manifests/laguna-di-mezzanotte-light-es.webmanifest',
  './manifests/notte-dargento-dark.webmanifest',
  './manifests/notte-dargento-dark-en.webmanifest',
  './manifests/notte-dargento-dark-es.webmanifest',
  './manifests/notte-dargento-light.webmanifest',
  './manifests/notte-dargento-light-en.webmanifest',
  './manifests/notte-dargento-light-es.webmanifest',
  './manifests/pioggia-neon-dark.webmanifest',
  './manifests/pioggia-neon-dark-en.webmanifest',
  './manifests/pioggia-neon-dark-es.webmanifest',
  './manifests/pioggia-neon-light.webmanifest',
  './manifests/pioggia-neon-light-en.webmanifest',
  './manifests/pioggia-neon-light-es.webmanifest',
  './manifests/stella-del-sud-dark.webmanifest',
  './manifests/stella-del-sud-dark-en.webmanifest',
  './manifests/stella-del-sud-dark-es.webmanifest',
  './manifests/stella-del-sud-light.webmanifest',
  './manifests/stella-del-sud-light-en.webmanifest',
  './manifests/stella-del-sud-light-es.webmanifest',
  './manifests/strisce-di-brace-dark.webmanifest',
  './manifests/strisce-di-brace-dark-en.webmanifest',
  './manifests/strisce-di-brace-dark-es.webmanifest',
  './manifests/strisce-di-brace-light.webmanifest',
  './manifests/strisce-di-brace-light-en.webmanifest',
  './manifests/strisce-di-brace-light-es.webmanifest',
  './manifests/terra-bruciata-dark.webmanifest',
  './manifests/terra-bruciata-dark-en.webmanifest',
  './manifests/terra-bruciata-dark-es.webmanifest',
  './manifests/terra-bruciata-light.webmanifest',
  './manifests/terra-bruciata-light-en.webmanifest',
  './manifests/terra-bruciata-light-es.webmanifest',
  './manifests/tramonto-reale-dark.webmanifest',
  './manifests/tramonto-reale-dark-en.webmanifest',
  './manifests/tramonto-reale-dark-es.webmanifest',
  './manifests/tramonto-reale-light.webmanifest',
  './manifests/tramonto-reale-light-en.webmanifest',
  './manifests/tramonto-reale-light-es.webmanifest',
  './manifests/vela-rossa-dark.webmanifest',
  './manifests/vela-rossa-dark-en.webmanifest',
  './manifests/vela-rossa-dark-es.webmanifest',
  './manifests/vela-rossa-light.webmanifest',
  './manifests/vela-rossa-light-en.webmanifest',
  './manifests/vela-rossa-light-es.webmanifest',
  './manifests/velluto-antico-dark.webmanifest',
  './manifests/velluto-antico-dark-en.webmanifest',
  './manifests/velluto-antico-dark-es.webmanifest',
  './manifests/velluto-antico-light.webmanifest',
  './manifests/velluto-antico-light-en.webmanifest',
  './manifests/velluto-antico-light-es.webmanifest',
  './manifests/verde-metropoli-dark.webmanifest',
  './manifests/verde-metropoli-dark-en.webmanifest',
  './manifests/verde-metropoli-dark-es.webmanifest',
  './manifests/verde-metropoli-light.webmanifest',
  './manifests/verde-metropoli-light-en.webmanifest',
  './manifests/verde-metropoli-light-es.webmanifest',
  './manifests/vino-e-oro-dark.webmanifest',
  './manifests/vino-e-oro-dark-en.webmanifest',
  './manifests/vino-e-oro-dark-es.webmanifest',
  './manifests/vino-e-oro-light.webmanifest',
  './manifests/vino-e-oro-light-en.webmanifest',
  './manifests/vino-e-oro-light-es.webmanifest',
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
  './src/ui/components/team-mascot.js',
  './src/ui/i18n.js',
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
  './src/utils/language.js',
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
