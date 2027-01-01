const CACHE = "quran-mushaf-v40";
const REMOTE_CACHE = "quran-remote-v4";
const AUDIO_CACHE = "quran-audio-v1";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./performance.js", "./icons/icon.svg", "./icons/icon-192.svg", "./icons/icon-512.svg"];
const REMOTE_HOSTS = new Set(["cdn.quran.ws", "raw.githubusercontent.com", "api.alquran.cloud", "everyayah.com"]);
const isAudioHost = host => host === "everyayah.com" || host.endsWith(".mp3quran.net") || host === "mp3quran.net";
const timeoutFetch = async (request, ms = 4500) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(request, { signal: controller.signal }); }
  finally { clearTimeout(timer); }
};
async function trimAudioCache(cache, maxEntries = 40) {
  try {
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - maxEntries))) await cache.delete(key);
  } catch (_) {}
}
async function updateCache(cache, request, response) {
  if (!response || !(response.ok || response.type === "opaque")) return;
  try { await cache.put(request, response.clone()); } catch (_) {}
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(async path => {
      try {
        const response = await fetch(path, { cache: "no-cache" });
        if (response.ok) await cache.put(path, response);
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => (key.startsWith("quran-mushaf-") || key.startsWith("quran-remote-")) && key !== CACHE && key !== REMOTE_CACHE && key !== AUDIO_CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const isNavigation = request.mode === "navigate" || (request.headers.get("accept") || "").includes("text/html");

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      if (isNavigation) {
        try {
          const fresh = await timeoutFetch(request, 3500);
          if (fresh && fresh.ok) event.waitUntil(updateCache(cache, request, fresh));
          return fresh;
        } catch (_) {
          return (await cache.match(request)) || (await cache.match("./index.html")) ||
            new Response("المصحف غير متاح حالياً. افتح التطبيق بعد الاتصال بالإنترنت مرة واحدة.", {
              status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
            });
        }
      }
      const cached = await cache.match(request);
      const refresh = fetch(request).then(response => {
        if (response && response.ok) return updateCache(cache, request, response).then(() => response);
        return response;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(refresh);
        return cached;
      }
      const fresh = await refresh;
      return fresh || new Response("المورد غير متاح دون اتصال.", {
        status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    })());
    return;
  }

  if (!REMOTE_HOSTS.has(url.hostname) && !isAudioHost(url.hostname)) return;
  if (isAudioHost(url.hostname) && request.headers.has("range")) return;

  event.respondWith((async () => {
    const cache = await caches.open(isAudioHost(url.hostname) ? AUDIO_CACHE : REMOTE_CACHE);
    const cached = await cache.match(request);

    if (isAudioHost(url.hostname)) {
      if (cached) return cached;
      try {
        const response = await fetch(request);
        const length = Number(response.headers.get("content-length") || 0);
        if (response.status === 200 && (!length || length <= 12 * 1024 * 1024)) {
          event.waitUntil((async () => {
            await updateCache(cache, request, response);
            await trimAudioCache(cache, 40);
          })());
        }
        return response;
      } catch (_) {
        return new Response("التلاوة غير متاحة دون اتصال. شغّلها مرة أثناء الاتصال لحفظها.", {
          status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    }

    const refresh = timeoutFetch(request, 5000).then(response => {
      if (response && (response.ok || response.type === "opaque")) {
        event.waitUntil(updateCache(cache, request, response));
      }
      return response;
    }).catch(() => null);
    if (cached) {
      event.waitUntil(refresh);
      return cached;
    }
    const fresh = await refresh;
    return fresh || new Response("هذا المورد غير متاح حالياً دون اتصال.", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  })());
});
