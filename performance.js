(() => {
  'use strict';
  const root = document.documentElement;
  const KEY = 'aboYazanQuranDataSaver';
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const readSaved = () => { try { return localStorage.getItem(KEY) === '1'; } catch (_) { return false; } };
  let manualSaver = readSaved();
  const isSlowNetwork = () => !!(connection && (connection.saveData || /^(slow-2g|2g)$/.test(connection.effectiveType || '')));
  const saverOn = () => manualSaver || isSlowNetwork();
  function applyProfile() {
    const saver = saverOn();
    root.classList.toggle('quran-lite-mode', saver);
    root.dataset.connection = connection && connection.effectiveType ? connection.effectiveType : 'unknown';
    root.dataset.dataSaver = saver ? 'on' : 'off';
    const label = document.getElementById('quranNetworkMode');
    if (label) label.textContent = saver ? 'وضع توفير البيانات مفعّل' : 'الوضع المتوازن مفعّل';
    const button = document.getElementById('quranDataSaver');
    if (button) {
      button.textContent = manualSaver ? 'إيقاف توفير البيانات' : 'تشغيل توفير البيانات';
      button.setAttribute('aria-pressed', manualSaver ? 'true' : 'false');
    }
  }
  window.quranSetDataSaver = enabled => {
    manualSaver = !!enabled;
    try { localStorage.setItem(KEY, manualSaver ? '1' : '0'); } catch (_) {}
    applyProfile();
  };
  document.addEventListener('click', event => {
    if (event.target && event.target.id === 'quranDataSaver') window.quranSetDataSaver(!manualSaver);
  });
  if (connection && connection.addEventListener) connection.addEventListener('change', applyProfile);
  window.addEventListener('online', applyProfile);
  window.addEventListener('offline', applyProfile);
  applyProfile();

  async function updateDiagnostics() {
    const out = document.getElementById('quranPerfReport');
    if (!out) return;
    const parts = [];
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav && nav.domContentLoadedEventEnd) parts.push('زمن تجهيز الصفحة: ' + (nav.domContentLoadedEventEnd / 1000).toFixed(2) + ' ثانية');
    if (connection && connection.effectiveType) parts.push('نوع الاتصال: ' + connection.effectiveType);
    if (navigator.deviceMemory) parts.push('ذاكرة الجهاز التقريبية: ' + navigator.deviceMemory + ' GB');
    if (navigator.onLine !== undefined) parts.push(navigator.onLine ? 'حالة الشبكة: متصل' : 'حالة الشبكة: دون اتصال');
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        if (estimate.usage != null) parts.push('التخزين المستخدم: ' + (estimate.usage / 1048576).toFixed(1) + ' MB');
      }
    } catch (_) {}
    try {
      if (performance.memory && performance.memory.usedJSHeapSize) parts.push('ذاكرة JavaScript: ' + (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB');
    } catch (_) {}
    out.textContent = parts.join(' · ') || 'لا يوفر هذا المتصفح بيانات قياس تفصيلية.';
  }
  document.addEventListener('click', event => {
    if (event.target && event.target.id === 'quranRunDiagnostics') updateDiagnostics();
  });
  window.addEventListener('load', () => setTimeout(updateDiagnostics, 500), { once: true });
  window.addEventListener('online', updateDiagnostics);
  window.addEventListener('offline', updateDiagnostics);

  const origins = ['https://raw.githubusercontent.com', 'https://api.alquran.cloud', 'https://everyayah.com'];
  for (const href of origins) {
    if (!document.querySelector('link[rel="preconnect"][href="' + href + '"]')) {
      const link = document.createElement('link');
      link.rel = 'preconnect'; link.href = href; link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    }
  }

  let lastPrefetched = '';
  function prefetchNextPage(page) {
    if (saverOn() || !navigator.onLine || !('requestIdleCallback' in window)) return;
    const match = document.getElementById('book');
    const step = match && match.classList.contains('single-page') ? 1 : 2;
    const next = Math.min(604, Math.max(1, Number(page) + step));
    const url = 'https://raw.githubusercontent.com/quran-ws/quran-svg/main/mushafs/hafs/kfgqpc-1441/svg/' + String(next).padStart(3, '0') + '.svg';
    if (url === lastPrefetched) return;
    lastPrefetched = url;
    requestIdleCallback(() => {
      if (!saverOn() && navigator.onLine) fetch(url, { cache: 'force-cache', priority: 'low' }).catch(() => {});
    }, { timeout: 1800 });
  }
  window.addEventListener('quran-page-change', event => prefetchNextPage(event.detail && event.detail.page));
  window.addEventListener('load', () => {
    const page = document.getElementById('pageNo');
    if (page) prefetchNextPage(page.value);
  }, { once: true });

  try {
    if ('storage' in navigator && navigator.storage.persist) {
      window.addEventListener('load', () => navigator.storage.persist().catch(() => {}), { once: true });
    }
  } catch (_) {}
})();
