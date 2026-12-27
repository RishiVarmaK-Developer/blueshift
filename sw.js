// Caches the app shell only. Video is never stored here (it lives in OPFS).
// Network first, so a new release is picked up on the next online load.
const CACHE = "blueshift-v3"; // bump on each release
const SHELL = [
  "./", "./index.html", "./privacy.html", "./terms.html", "./support.html", "./status.html", "./manifest.json",
  "./css/tokens.css", "./css/motion.css", "./css/app.css",
  "./js/config.js", "./js/codes.js", "./js/schedule.js", "./js/time.js", "./js/storage.js",
  "./js/downloader.js", "./js/download.worker.js", "./js/viewers.js", "./js/player.js", "./js/main.js",
  "./icons/192.png", "./icons/512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("blueshift-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.headers.has("range") || /\.(mp4|webm|mov|m4v)$/i.test(url.pathname)) return;
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(c => c.put(request, copy)));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }))
  );
});
