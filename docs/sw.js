// Service worker XORUS. Версия подставляется при сборке.
const BUILD = "202612151420";
const CACHE = "xorus-" + BUILD;
const PRECACHE = ["./", "./index.html", "./assets/main-awqpkc27.js", "./assets/main-vebs2ghk.css"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("xorus-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // API никогда не кэшируем вместе с сайтом
  if (req.mode === "navigate" || url.pathname.endsWith("index.html") || url.pathname.endsWith("version.json")) {
    e.respondWith(fetch(req, { cache: "no-store" }).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return r; }).catch(() => caches.match(req).then((r) => r || caches.match("./index.html"))));
    return;
  }
  if (url.pathname.includes("/assets/")) e.respondWith(caches.match(req).then((r) => r || fetch(req).then((n) => { const cp = n.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return n; })));
});
