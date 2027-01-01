const CACHE = "quran-mushaf-v32";
const REMOTE_CACHE = "quran-remote-v2";
const AUDIO_CACHE = "quran-audio-v1";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.svg", "./icons/icon-512.svg"];
const REMOTE_HOSTS = new Set(["cdn.quran.ws", "raw.githubusercontent.com", "api.alquran.cloud", "everyayah.com"]);
const isAudioHost = host => host === "everyayah.com" || host.endsWith(".mp3quran.net") || host === "mp3quran.net";

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("quran-mushaf-") && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(new Request(request, {cache: "no-store"}));
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(cache.put(request, copy).catch(() => {}));
        }
        return response;
      } catch (error) {
        const cached = await cache.match(request) || await cache.match("./index.html");
        return cached || new Response("المورد غير متاح دون اتصال.", {
          status: 503,
          headers: {"Content-Type": "text/plain; charset=utf-8"}
        });
      }
    })());
    return;
  }

  if (!REMOTE_HOSTS.has(url.hostname) && !isAudioHost(url.hostname)) return;
  event.respondWith((async () => {
    const audioCache = isAudioHost(url.hostname) ? await caches.open(AUDIO_CACHE) : null;
    const cache = await caches.open(REMOTE_CACHE);

    // Keep audio handling unchanged: saved recitations are returned as before.
    if (audioCache) {
      const savedAudio = await audioCache.match(request);
      if (savedAudio) return savedAudio;
    }

    const cached = await cache.match(request);

    // Static Quran SVG/page data: serve a cached copy immediately, then refresh it.
    // This changes network timing only; it never modifies SVG markup or ayah hit targets.
    if (!audioCache && cached) {
      event.waitUntil((async () => {
        try {
          const fresh = await fetch(request);
          if (fresh && (fresh.ok || fresh.type === "opaque")) {
            await cache.put(request, fresh.clone());
          }
        } catch (_) {}
      })());
      return cached;
    }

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
      if (cached) return cached;
      return new Response("هذا المورد غير متاح حالياً دون اتصال.", {
        status: 503,
        headers: {"Content-Type": "text/plain; charset=utf-8"}
      });
    }
  })());
});
