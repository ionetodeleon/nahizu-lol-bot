/* Service worker mínimo de Nahizu Sensei: deja instalada la "cáscara" de la app (HTML, JS, CSS, íconos) para que abra rápido y muestre algo
 * aunque el server tarde. NUNCA guarda datos de la partida: /api, /ws y todo lo que no sea de la propia web va directo a la red. */
const CACHE = 'nahizu-shell-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['/', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (
    req.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api') ||
    url.pathname === '/ws'
  )
    return;
  // La web: primero la red (siempre la versión nueva) y, si no hay, lo guardado.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
  );
});
