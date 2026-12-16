// Prima la rete (cosi gli aggiornamenti arrivano da soli), poi la copia salvata.
const CACHE = "diario-v10";
const FILES = ["./", "index.html", "style.css", "app.js", "tema.js", "grafica.js", "parser.js", "foods.js", "foods-crea.js", "manifest.webmanifest", "logo-192.png", "logo-512.png", "logo-maschera-512.png", "ciotola.png", "manrope-latin-400-normal.woff2", "manrope-latin-600-normal.woff2", "manrope-latin-800-normal.woff2"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  // solo le cache di questa app: l'indirizzo github.io e condiviso con gli altri tuoi siti
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("diario-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});
