const SCOPE = new URL(self.registration.scope);
const CACHE = `chords-shell-v5-${SCOPE.pathname}`;
const CACHE_SUFFIX = `-${SCOPE.pathname}`;
const SHELL = [new URL('./', SCOPE).href, new URL('index.html', SCOPE).href];

self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
));

self.addEventListener('activate', event => event.waitUntil(
  caches.keys()
    .then(names => Promise.all(names
      .filter(name => name.startsWith('chords-shell-') && name.endsWith(CACHE_SUFFIX) && name !== CACHE)
      .map(name => caches.delete(name))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.headers.has('authorization')) return;
  if (request.mode === 'navigate') {
    const shell = SHELL.includes(new URL(request.url).href);
    event.respondWith(fetch(request).then(async response => {
      if (shell) await caches.open(CACHE).then(cache => cache.put(SHELL[1], response.clone()));
      return response;
    }).catch(() => caches.match(shell ? SHELL[1] : request)));
    return;
  }
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(async response => {
    if (response.ok) await caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  })));
});
