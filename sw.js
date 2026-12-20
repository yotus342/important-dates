const prefix = `important-dates:${self.registration.scope}:`;
const version = `${prefix}3`;
const page = new URL('./index.html', self.registration.scope).href;
const assets = [
  './index.html', './style.css', './app.js', './calendar.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png',
].map((path) => new URL(path, self.registration.scope).href);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) =>
    cache.addAll(assets.map((url) => new Request(url, {
      cache: 'reload', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== version)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const root = new URL(self.registration.scope);
  const isPage = event.request.mode === 'navigate' &&
    (url.pathname === root.pathname || url.pathname === new URL(page).pathname) &&
    url.origin === root.origin;
  const key = isPage ? page : url.href;
  if (!assets.includes(key)) return;
  if (event.request.destination === 'iframe' || event.request.destination === 'frame') {
    event.respondWith(Response.error());
    return;
  }
  event.respondWith(caches.open(version).then(async (cache) =>
    (await cache.match(key)) ?? fetch(key, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    })));
});
