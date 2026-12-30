// Service worker XORUS. Версия подставляется при сборке.
const BUILD = "studio-20261230223513";
const CACHE = "xorus-" + BUILD;
const PRECACHE = ["./", "./index.html", "./assets/main-jm8951f7.js", "./assets/main-s33tssdq.css", "./assets/theme-init.js"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("xorus-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // API никогда не кэшируем вместе с сайтом
  if (req.mode === "navigate" || url.pathname.endsWith("index.html") || url.pathname.endsWith("version.json")) {
    e.respondWith(fetch(req, { cache: "no-store" }).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req).then((r) => r || caches.match("./index.html"))));
    return;
  }
  if (["/assets/", "/fonts/", "/icons/"].some(path => url.pathname.includes(path)) || url.pathname.endsWith("/manifest.webmanifest")) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((n) => { if (n.ok) { const cp = n.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return n; })));
  }
});

// Zero-payload Web Push. No names, chat contents, or financial data on the lock screen.
self.addEventListener("push",e=>e.waitUntil(self.registration.showNotification("XORUS",{
  body:"Есть новые события. Открой приложение, чтобы посмотреть.",
  icon:"./icons/icon-192.png",tag:"xorus",data:{path:"#/profile"}
})));
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  e.waitUntil((async()=>{
    const root=self.registration.scope;
    for(const client of await self.clients.matchAll({type:"window",includeUncontrolled:true})){
      if(client.url.startsWith(root)){await client.focus();client.postMessage("xorus-bell");return;}
    }
    return self.clients.openWindow(root+"?bell=1");
  })());
});
