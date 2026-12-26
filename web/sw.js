const SHELL_CACHE = 'rvx-shell-v2.2.23';
const METADATA_CACHE = 'rvx-metadata-v2';
const ARTIFACT_CACHE = 'rvx-immutable-v1';

const SHELL_ASSETS = [
  './index.html',
  './style.css',
  './css/base.css',
  './css/morphe.css',
  './css/doctor-microg.css',
  './css/wizard.css',
  './css/wizard-sources.css',
  './css/wizard-selection.css',
  './css/tui.css',
  './css/smart-recovery.css',
  './css/responsive.css',
  './css/editorial.css',
  './css/editorial-base.css',
  './css/editorial-overlays.css',
  './css/editorial-curation.css',
  './css/editorial-workbench.css',
  './css/storage.css',
  './css/wizard-flow.css',
  './css/material3-tokens.css',
  './css/material3.css',
  './js/runtime.js',
  './js/state.js',
  './js/ui-model.js',
  './js/ui-workflow.js',
  './js/ui-dependencies.js',
  './js/ui-wizard-flow.js',
  './js/artifact-store.js',
  './js/local-engine.js',
  './js/api-registry.js',
  './js/api-releases.js',
  './js/api.js',
  './js/ui-patch-options.js',
  './js/ui-storage-consent.js',
  './js/ui-morphe.js',
  './js/ui-wizard-apps.js',
  './js/ui-source-details.js',
  './js/ui-wizard-sources.js',
  './js/ui-wizard.js',
  './js/ui-theme.js',
  './js/ui-microg.js',
  './js/ui-morphe-engine.js',
  './js/ui-module-maker.js',
  './js/ui-preset.js',
  './js/ui-smart-recovery.js',
  './js/ui-dashboard.js',
  './js/ui-tui.js',
  './js/ui-navigation.js',
  './workers/rvx-engine-worker.js',
  './app.js',
  './manifest.json',
  './assets/branding/rvext-patcher-icon-192.png',
  './assets/branding/rvext-patcher-icon-512.png',
  './config/sources.json',
  './config/golden-preset.json',
  './registry/v2/index.json',
  './engine/v1/manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  const allowed = new Set([SHELL_CACHE, METADATA_CACHE, ARTIFACT_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => !allowed.has(key)).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    return (await caches.match(request, { ignoreSearch: true })) || (await caches.match('./index.html'));
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(METADATA_CACHE);
  const cached = await cache.match(request);
  const update = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  return cached || update || Response.error();
}

async function cacheFirstImmutable(request) {
  const cache = await caches.open(ARTIFACT_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.includes('/artifacts/')) {
    event.respondWith(cacheFirstImmutable(request));
    return;
  }
  if (url.pathname.includes('/registry/v2/') || url.pathname.endsWith('/engine/v1/manifest.json')) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
  event.respondWith(caches.match(request, { cacheName: SHELL_CACHE, ignoreSearch: true }).then(cached => cached || fetch(request)));
});
