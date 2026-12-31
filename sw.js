/* MMI Production — Service Worker (app-shell cache, hors-ligne lecture) */
const CACHE = "mmi-v10.3.0";
const SHELL = [
  "./", "./index.html", "./style.css", "./app.js", "./mobile.js", "./ops.js", "./config.js",
  "./manifest.webmanifest", "assets/logo.png",
  "assets/icon-192.png", "assets/icon-512.png", "assets/apple-touch-icon.png",
  "assets/favicon-32.png", "assets/favicon-16.png",
  "assets/fonts/Plex-400.woff2", "assets/fonts/Plex-600.woff2", "assets/fonts/PlexCond-400.woff2", "assets/fonts/PlexCond-600.woff2"
];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // API Apps Script : toujours réseau (jamais de cache), échec = file d'attente côté app
  if (url.hostname.includes("script.google.com") || url.pathname.includes("/exec")) return;
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
