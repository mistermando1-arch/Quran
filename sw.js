const CACHE = "quran-mushaf-v10";
const REMOTE_CACHE = "quran-remote-v2";
const AUDIO_CACHE = "quran-audio-v1";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.svg", "./icons/icon-512.svg"];
const REMOTE_HOSTS = new Set(["cdn.quran.ws", "raw.githubusercontent.com", "api.alquran.cloud", "everyayah.com"]);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => ![CACHE, REMOTE_CACHE, AUDIO_CACHE].includes(key)).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response && response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
      return response;
    }).catch(() => request.mode === "navigate" ? caches.match("./index.html") : new Response("المورد غير متاح دون اتصال.", {status:503}))));
    return;
  }
  if (!REMOTE_HOSTS.has(url.hostname)) return;
  event.respondWith((async () => {
    const audioCache = url.hostname === "everyayah.com" ? await caches.open(AUDIO_CACHE) : null;
    const cache = await caches.open(REMOTE_CACHE);
    if (audioCache) {
      const savedAudio = await audioCache.match(request);
      if (savedAudio) return savedAudio;
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === "opaque")) {
        try {
          if (audioCache) await audioCache.put(request, response.clone());
          else await cache.put(request, response.clone());
        } catch (_) {}
      }
      return response;
    } catch (error) {
      return new Response("هذا المورد لم يُحفظ بعد للاستخدام دون اتصال.", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
    }
  })());
});