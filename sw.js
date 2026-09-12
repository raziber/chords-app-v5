const SCOPE = new URL(self.registration.scope);
const CACHE = `chords-shell-v3-${SCOPE.pathname}`;
const SHELL = [new URL('./', SCOPE).href, new URL('index.html', SCOPE).href];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).then(r=>{caches.open(CACHE).then(c=>c.put(SHELL[1],r.clone()));return r;}).catch(()=>caches.match(SHELL[1])));return;}if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(x=>{const copy=x.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return x;})));});
