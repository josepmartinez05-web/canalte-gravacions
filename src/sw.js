'use strict';
/* Service worker de CanalTE Gravacions (versió web / mòbil).
   Guarda una còpia de l'app (no de la fulla: aquesta es llegeix sempre de Google) perquè s'obri ràpid
   i sense connexió. Cada versió publicada canvia VERSIO: el mòbil descarrega la nova i es recarrega. */
const VERSIO = '__VERSION__';
const CACHE = 'canalte-' + VERSIO;
const FITXERS = [
  './', 'index.html', 'styles.css', 'config.js', 'dades.js', 'nuvol.js', 'icones.js', 'app.js', 'admin.js', 'web.js', 'vendor/firebase.js',
  'manifest.webmanifest', 'version.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png',
  'fonts/montserrat-latin-700-normal.woff2', 'fonts/montserrat-latin-800-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FITXERS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('canalte-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Google i Firebase: directe a internet
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req)));
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((r) => {
      if (r) return r;
      if (req.mode === 'navigate') return caches.match('index.html').then((i) => i || fetch(req, { cache: 'no-cache' }));
      return fetch(req, { cache: 'no-cache' });
    })
  );
});

// ---------- Avís del matí (l'envia GitHub Actions cada dia a les 8) ----------
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch (_) {
    d = { titol: 'CanalTE Gravacions', cos: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.titol || 'CanalTE Gravacions', {
      body: d.cos || '',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: d.tag || undefined,
      data: { dia: d.dia || '', vista: d.vista || '' },
    })
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const dia = (e.notification.data && e.notification.data.dia) || '';
  const vista = (e.notification.data && e.notification.data.vista) || '';
  const url = new URL('./' + (vista ? '#vista=' + vista : dia ? '#dia=' + dia : ''), self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
      for (const w of ws) {
        if ('focus' in w) {
          w.postMessage({ obrirDia: dia, obrirVista: vista });
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
