/* Safe performance helpers for Mushaf Abu Yazan.
   This file does not touch page rendering, SVG hit targets, ayah highlighting,
   gestures, or page-turn handlers. It only preloads nearby data and deduplicates
   Quran page-data/SVG fetches in a small bounded memory cache. */
(() => {
  'use strict';
  if (window.__quranSafeSpeedLoaded) return;
  window.__quranSafeSpeedLoaded = true;

  const nativeFetch = window.fetch.bind(window);
  const API_PAGE = /\/v1\/page\/(\d+)\/quran-uthmani(?:\?|$)/;
  const SVG_PAGE = /\/mushafs\/hafs\/kfgqpc-1441\/svg\/(\d{3})\.svg(?:\?|$)/;
  const apiCache = new Map();
  const svgCache = new Map();
  const pending = new Map();
  const MAX_API = 6;
  const MAX_SVG = 6;

  function touch(map, key, value, limit) {
    map.delete(key);
    map.set(key, value);
    while (map.size > limit) map.delete(map.keys().next().value);
  }
  function cloneResponse(response) {
    return response.clone();
  }
  function isGet(init, input) {
    const method = (init && init.method) || (input && input.method) || 'GET';
    return method.toUpperCase() === 'GET';
  }

  window.fetch = function(input, init) {
    if (!isGet(init, input)) return nativeFetch(input, init);
    let url;
    try { url = new URL(typeof input === 'string' ? input : input.url, location.href); }
    catch (_) { return nativeFetch(input, init); }
    const key = url.href;
    const isApi = API_PAGE.test(key);
    const isSvg = SVG_PAGE.test(key);
    if (!isApi && !isSvg) return nativeFetch(input, init);

    const cache = isApi ? apiCache : svgCache;
    if (cache.has(key)) {
      const saved = cache.get(key);
      touch(cache, key, saved, isApi ? MAX_API : MAX_SVG);
      return Promise.resolve(cloneResponse(saved));
    }
    if (pending.has(key)) return pending.get(key).then(cloneResponse);

    const task = nativeFetch(input, init).then(response => {
      if (response && response.ok) {
        touch(cache, key, response.clone(), isApi ? MAX_API : MAX_SVG);
      }
      return response;
    }).finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };

  const imageRefs = new Map();
  function pageSvgUrl(n) {
    return 'https://raw.githubusercontent.com/quran-ws/quran-svg/main/mushafs/hafs/kfgqpc-1441/svg/' +
      String(n).padStart(3, '0') + '.svg';
  }
  function validPage(n) { return Number.isInteger(n) && n >= 1 && n <= 604; }

  async function warmPage(n) {
    if (!validPage(n)) return;
    const apiUrl = 'https://api.alquran.cloud/v1/page/' + n + '/quran-uthmani';
    const svgUrl = pageSvgUrl(n);
    const jobs = [];
    if (!apiCache.has(apiUrl)) jobs.push(window.fetch(apiUrl, { cache: 'force-cache' }).catch(() => null));
    if (!svgCache.has(svgUrl)) jobs.push(window.fetch(svgUrl, { cache: 'force-cache' }).catch(() => null));

    // Warm the same SVG image URL used by the reader; keep only a tiny number
    // of preload objects alive so this cannot grow memory with reading time.
    if (!imageRefs.has(n)) {
      const image = new Image();
      image.decoding = 'async';
      image.src = svgUrl;
      imageRefs.set(n, image);
      while (imageRefs.size > 4) imageRefs.delete(imageRefs.keys().next().value);
    }
    await Promise.all(jobs);
  }

  function currentPage() {
    const field = document.getElementById('pageNo');
    const n = Number(field && field.value);
    return validPage(n) ? n : 1;
  }
  function pageStep() {
    const mode = document.getElementById('viewMode');
    return mode && mode.value === 'spread' ? 2 : 1;
  }
  let scheduleToken = 0;
  function scheduleNearby() {
    const token = ++scheduleToken;
    const p = currentPage();
    const step = pageStep();
    const candidates = step === 2
      ? [p + 2, p + 3, p - 2, p - 1]
      : [p + 1, p - 1];
    const pages = candidates.filter(validPage);
    const run = async () => {
      if (token !== scheduleToken || document.visibilityState === 'hidden') return;
      // Low-priority, sequential prefetch avoids competing with the visible page.
      for (const n of pages) {
        if (token !== scheduleToken) return;
        await warmPage(n);
      }
    };
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => { run().catch(() => {}); }, { timeout: 1200 });
    } else {
      window.setTimeout(() => { run().catch(() => {}); }, 180);
    }
  }

  window.addEventListener('load', scheduleNearby, { once: true });
  const pageField = document.getElementById('pageNo');
  const modeField = document.getElementById('viewMode');
  if (pageField) {
    pageField.addEventListener('change', scheduleNearby);
    pageField.addEventListener('input', () => {
      // Ignore intermediate typing; the final change event schedules prefetch.
    });
  }
  if (modeField) modeField.addEventListener('change', scheduleNearby);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleNearby();
  });
  window.addEventListener('online', scheduleNearby);
})();