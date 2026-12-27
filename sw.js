const CACHE_NAME = 'skontio-v78';
// Antworten der Produktdatenbanken, die im Hintergrund geholt wurden (siehe js/nachholen.js)
const WAITING_CACHE = 'skontio-nachholen';
const ASSETS = [
  './',
  './index.html',
  './datenschutz.html',
  './styles.css?v=78',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './js/app.js?v=78',
  './js/anleitung.js?v=78',
  './js/rabatt.js?v=78',
  './js/papier.js?v=78',
  './js/ziffern.js?v=78',
  './js/config.js?v=78',
  './js/diagnostics.js?v=78',
  './js/db.js?v=78',
  './js/icons.js?v=78',
  './js/motion.js?v=78',
  './js/categories.js?v=78',
  './js/calculator.js?v=78',
  './js/openfoodfacts.js?v=78',
  './js/receipt.js?v=78',
  './js/scanner.js?v=78',
  './js/shopping.js?v=78',
  './js/extras.js?v=78',
  './js/housebrands.js?v=78',
  './js/stores.js?v=78',
  './js/suche.js?v=78',
  './js/nachholen.js?v=78',
  './js/preise.js?v=78',
  './js/angebote.js?v=78',
  './js/postit.js?v=78',
  './js/notice.js?v=78',
  './js/hinweis-karte.js?v=78',
  './js/monat.js?v=78',
  './js/ziehen.js?v=78',
  './js/wischen.js?v=78',
  './js/recognize.js?v=78',
  './js/ui.js?v=78',
  './vendor/fonts/figtree-latin.woff2',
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
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== WAITING_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Ohne Internet gescannt: Sobald wieder Netz da ist, weckt der Browser diese Datei, auch bei geschlossener App
self.addEventListener('sync', (event) => {
  if (event.tag !== 'nachholen') return;
  event.waitUntil((async () => {
    const cache = await caches.open(WAITING_CACHE);
    const list = await cache.match('./warteschlange.json');
    for (const url of list ? await list.json() : []) {
      if (await cache.match(url)) continue;
      const res = await fetch(url, { credentials: 'omit' });
      if (res.status === 429 || res.status >= 500) throw new Error('später noch einmal');
      await cache.put(url, res);
    }
  })());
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
