const CACHE_NAME = 'skontio-v56';
const ASSETS = [
  './',
  './index.html',
  './datenschutz.html',
  './styles.css?v=56',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './js/app.js?v=56',
  './js/config.js?v=56',
  './js/diagnostics.js?v=56',
  './js/db.js?v=56',
  './js/icons.js?v=56',
  './js/motion.js?v=56',
  './js/categories.js?v=56',
  './js/calculator.js?v=56',
  './js/openfoodfacts.js?v=56',
  './js/receipt.js?v=56',
  './js/scanner.js?v=56',
  './js/shopping.js?v=56',
  './js/extras.js?v=56',
  './js/housebrands.js?v=56',
  './js/notice.js?v=56',
  './js/recognize.js?v=56',
  './js/ui.js?v=56',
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
