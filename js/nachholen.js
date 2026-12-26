import { getEntries, getProductByBarcode, replaceEntries, upsertProduct } from './db.js?v=65';
import { lookupBarcode, lookupUrls } from './openfoodfacts.js?v=65';

/**
 * Ohne Internet gescannt: Der Einkauf ist sofort gespeichert, Name und Bild werden nachgeholt,
 * sobald es wieder Internet gibt. Wo der Browser es kann (Android), fragt sw.js auch bei
 * geschlossener App schon nach. Das iPhone erlaubt das nicht, dort passiert es beim nächsten Öffnen.
 */
const KEY = 'skontio_nachholen_v1';
const CACHE = 'skontio-nachholen';

export const placeholderName = (barcode) => `Artikel ${barcode}`;

export function waitingBarcodes() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    // Gelöschte Produkte warten auf nichts mehr
    return Array.isArray(list) ? list.filter((code) => getProductByBarcode(code)) : [];
  } catch {
    return [];
  }
}

function save(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export async function waitFor(barcode) {
  save([...new Set([...waitingBarcodes(), barcode])]);
  try {
    const cache = await caches.open(CACHE);
    await cache.put('./warteschlange.json', new Response(JSON.stringify(waitingBarcodes().flatMap(lookupUrls))));
    const registration = await navigator.serviceWorker.ready;
    await registration.sync?.register('nachholen');
  } catch { /* kein Hintergrund-Abruf möglich, dann beim nächsten Öffnen */ }
}

async function forget(barcode) {
  save(waitingBarcodes().filter((code) => code !== barcode));
  try {
    const cache = await caches.open(CACHE);
    await Promise.all(lookupUrls(barcode).map((url) => cache.delete(url)));
  } catch { /* noop */ }
}

function fillIn(result) {
  const { barcode } = result;
  const product = getProductByBarcode(barcode);
  if (!product) return;
  const unnamed = product.name === placeholderName(barcode);
  const uncategorized = product.categoryId === 'sonstiges';
  const name = unnamed ? result.name : product.name;
  const category = uncategorized
    ? { categoryId: result.categoryId, subcategoryId: result.subcategoryId }
    : { categoryId: product.categoryId, subcategoryId: product.subcategoryId };
  upsertProduct({ barcode, name, ...category, brand: result.brand, imageUrl: product.imageUrl || result.imageUrl });
  // Selbst Getipptes bleibt, nur Platzhalter werden ersetzt
  replaceEntries(getEntries().map((e) => (e.barcode !== barcode ? e : {
    ...e,
    name: e.name === placeholderName(barcode) ? name : e.name,
    ...(e.categoryId === 'sonstiges' ? category : {})
  })));
}

let running = false;

/** Liefert { found, missing }: Namen der ergänzten Artikel und Barcodes, die keine Datenbank kennt. */
export async function catchUp() {
  const done = { found: [], missing: [] };
  if (running) return done;
  running = true;
  try {
    for (const barcode of waitingBarcodes()) {
      const result = await lookupBarcode(barcode);
      if (result.source === 'offline') break;
      if (result.found) {
        fillIn(result);
        done.found.push(result.name);
      } else if (getProductByBarcode(barcode)?.name === placeholderName(barcode)) {
        done.missing.push(barcode);
      }
      await forget(barcode);
    }
  } finally {
    running = false;
  }
  return done;
}
