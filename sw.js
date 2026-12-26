const CACHE_NAME = 'skontio-v51';
const ASSETS = [
  './',
  './index.html',
  './datenschutz.html',
  './styles.css?v=51',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './js/app.js?v=51',
  './js/config.js?v=51',
  './js/diagnostics.js?v=51',
  './js/db.js?v=51',
  './js/icons.js?v=51',
  './js/motion.js?v=51',
  './js/categories.js?v=51',
  './js/calculator.js?v=51',
  './js/openfoodfacts.js?v=51',
  './js/receipt.js?v=51',
  './js/scanner.js?v=51',
  './js/shopping.js?v=51',
  './js/extras.js?v=51',
  './js/notice.js?v=51',
  './js/recognize.js?v=51',
  './js/ui.js?v=51',
  './vendor/fonts/playpen-sans-latin.woff2',
  './vendor/html5-qrcode.min.js',
  './vendor/barcode/ponyfill.min.js',
  './vendor/barcode/zxing_reader.wasm',
  './vendor/tesseract/tesseract.esm.min.js',
  './vendor/tesseract/worker.min.js',
  './vendor/tesseract/tesseract-core-lstm.wasm.js',
  './vendor/tesseract/tesseract-core-simd-lstm.wasm.js',
  './vendor/tesseract/deu.traineddata.gz'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first: immer sofort die neueste Version laden, Offline-Cache als Fallback
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(request).then((hit) => hit || caches.match(request, { ignoreSearch: true }))
      )
  );
});
