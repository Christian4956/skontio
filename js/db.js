/**
 * Lokale Datenhaltung (100 % offline & kostenlos – kein Server nötig).
 * Speichert Ausgaben, Produkt-Datenbank (inkl. eigenem Foto & ★ Favoriten-Geschäft),
 * eigene Geschäfte und Monatsbudget.
 *
 * Für späteren Play Store / App Store (Capacitor):
 * Alle Daten liegen gekapselt in diesem Modul und lassen sich beim Wechsel
 * auf Android Auto Backup / iCloud Backup (Preferences / SQLite) an genau
 * dieser einen Stelle anbinden.
 */

import { getCategory, getCustomCategories, mergeCustomCategories } from './categories.js';

const KEYS = {
  ENTRIES: 'sparscan_entries_v1',
  PRODUCTS: 'sparscan_products_v1',
  SETTINGS: 'sparscan_settings_v1',
  CUSTOM_STORES: 'sparscan_custom_stores_v1'
};

export const DEFAULT_STORES = [
  { id: 'rewe', name: 'REWE', custom: false },
  { id: 'edeka', name: 'EDEKA', custom: false },
  { id: 'lidl', name: 'Lidl', custom: false },
  { id: 'aldi-sued', name: 'ALDI Süd', custom: false },
  { id: 'aldi-nord', name: 'ALDI Nord', custom: false },
  { id: 'kaufland', name: 'Kaufland', custom: false },
  { id: 'netto', name: 'Netto', custom: false },
  { id: 'penny', name: 'Penny', custom: false },
  { id: 'dm', name: 'dm', custom: false },
  { id: 'rossmann', name: 'Rossmann', custom: false },
  { id: 'norma', name: 'Norma', custom: false },
  { id: 'globus', name: 'Globus', custom: false },
  { id: 'tegut', name: 'tegut…', custom: false }
];

const DEFAULT_SETTINGS = {
  monthlyBudget: 350,
  appearance: 'system',     // 'system' | 'light' | 'dark'
  accent: 'midnight',       // 'midnight' | 'slate' | 'plum' | 'terracotta' | 'fjord'
  motion: 'normal',         // 'off' | 'normal'
  showLaunchScreen: true,
  favoriteStoreIds: [],
  lastCoffeePromptAt: 0,
  lastFeedbackPromptAt: 0,
  savesSinceFeedbackPrompt: 0
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

// --- Settings ---

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readJSON(KEYS.SETTINGS, {}) };
}

export function saveSettings(partial) {
  const updated = { ...getSettings(), ...partial };
  writeJSON(KEYS.SETTINGS, updated);
  return updated;
}

// --- Stores (Standardliste + dauerhaft gespeicherte eigene Geschäfte + ★ Lieblings-Geschäfte) ---

export function getFavoriteStoreIds() {
  const raw = getSettings().favoriteStoreIds;
  return Array.isArray(raw) ? raw : [];
}

export function isFavoriteStore(storeId) {
  if (!storeId) return false;
  return getFavoriteStoreIds().includes(storeId);
}

export function toggleFavoriteStore(storeId) {
  if (!storeId) return false;
  const current = getFavoriteStoreIds();
  const exists = current.includes(storeId);
  const next = exists
    ? current.filter((id) => id !== storeId)
    : [storeId, ...current];
  saveSettings({ favoriteStoreIds: next });
  return !exists;
}

export function getCustomStores() {
  return readJSON(KEYS.CUSTOM_STORES, []);
}

export function getAllStores() {
  const favIds = getFavoriteStoreIds();
  const favRank = new Map(favIds.map((id, idx) => [id, idx]));
  const custom = getCustomStores().map((s) => ({ ...s, custom: true }));
  const combined = [...custom, ...DEFAULT_STORES].map((s) => ({
    ...s,
    isFavorite: favRank.has(s.id)
  }));
  return combined.sort((a, b) => {
    const ra = favRank.has(a.id) ? favRank.get(a.id) : 9999;
    const rb = favRank.has(b.id) ? favRank.get(b.id) : 9999;
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

export function getStoreById(id) {
  if (!id) return null;
  return getAllStores().find((s) => s.id === id) || null;
}

export function addCustomStore(rawName) {
  const name = String(rawName || '').trim();
  if (!name) return null;

  // Prüfen, ob das Geschäft schon existiert (case-insensitive)
  const existing = getAllStores().find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const store = {
    id: `custom-${slug || 'shop'}-${Date.now().toString(36)}`,
    name,
    custom: true
  };

  const list = getCustomStores();
  list.unshift(store);
  writeJSON(KEYS.CUSTOM_STORES, list);
  return store;
}

export function deleteCustomStore(id) {
  const list = getCustomStores().filter((s) => s.id !== id);
  writeJSON(KEYS.CUSTOM_STORES, list);
}

// --- Saved Product Catalog (Barcode -> Foto, Kategorie, ★ Favorit-Geschäft & Preise pro Geschäft) ---

export function getProductsMap() {
  return readJSON(KEYS.PRODUCTS, {});
}

export function getProductsList() {
  return Object.values(getProductsMap()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getProductByBarcode(barcode) {
  if (!barcode) return null;
  const map = getProductsMap();
  return map[barcode] || null;
}

/**
 * Liefert das voreingestellte (★ Favorit-)Geschäft und dessen gespeicherten Preis für ein Produkt.
 */
export function getProductPreferredDefaults(product) {
  if (!product) return { storeId: '', normalPrice: null };
  const favStore = product.favoriteStoreId || '';
  const favPrice = favStore && product.pricesByStore?.[favStore] != null
    ? product.pricesByStore[favStore]
    : (product.normalPrice ?? null);
  return { storeId: favStore, normalPrice: favPrice };
}

export function upsertProduct({
  barcode,
  name,
  categoryId,
  normalPrice,
  storeId = '',
  setAsFavorite = false,
  imageUrl
}) {
  if (!barcode) return null;
  const map = getProductsMap();
  const existing = map[barcode] || null;
  const pricesByStore = { ...(existing?.pricesByStore || {}) };
  const validPrice = typeof normalPrice === 'number' && !Number.isNaN(normalPrice);

  if (validPrice && storeId) {
    pricesByStore[storeId] = normalPrice;
  }

  // Favoriten-Regel:
  // 1. Wenn explizit als Favorit markiert -> neues Geschäft übernehmen
  // 2. Beim allerersten Speichern (noch kein Favorit gesetzt) -> gewähltes Geschäft automatisch als Favorit
  // 3. Sonst bisherigen Favoriten unverändert behalten!
  let favoriteStoreId = existing?.favoriteStoreId || '';
  if (setAsFavorite) {
    favoriteStoreId = storeId || '';
  } else if (!favoriteStoreId && storeId) {
    favoriteStoreId = storeId;
  }

  // Allgemeiner Normalpreis spiegelt bevorzugt den Preis des Favoriten-Geschäfts wider
  let resolvedNormalPrice = existing?.normalPrice ?? null;
  if (validPrice) {
    if (!favoriteStoreId || storeId === favoriteStoreId || setAsFavorite || resolvedNormalPrice === null) {
      resolvedNormalPrice = normalPrice;
    }
  }

  const nextImage = imageUrl !== undefined ? imageUrl : (existing?.imageUrl || '');

  map[barcode] = {
    barcode,
    name: name || existing?.name || barcode,
    categoryId: categoryId || existing?.categoryId || 'sonstiges',
    normalPrice: resolvedNormalPrice,
    favoriteStoreId,
    pricesByStore,
    imageUrl: nextImage,
    updatedAt: Date.now()
  };

  writeJSON(KEYS.PRODUCTS, map);
  return map[barcode];
}

export function deleteProduct(barcode) {
  const map = getProductsMap();
  const removed = map[barcode] || null;
  delete map[barcode];
  writeJSON(KEYS.PRODUCTS, map);
  return removed;
}

export function restoreProduct(product) {
  if (!product?.barcode) return null;
  const map = getProductsMap();
  map[product.barcode] = product;
  writeJSON(KEYS.PRODUCTS, map);
  return product;
}

// --- Purchase Entries ---

export function getEntries() {
  return readJSON(KEYS.ENTRIES, []).sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function getEntryById(id) {
  return getEntries().find((e) => e.id === id) || null;
}

export function saveEntry(entry, { setAsFavorite = false } = {}) {
  const entries = getEntries();
  const idx = entries.findIndex((e) => e.id === entry.id);
  const record = {
    ...entry,
    id: entry.id || generateId(),
    createdAt: entry.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  if (idx >= 0) {
    entries[idx] = record;
  } else {
    entries.unshift(record);
  }
  writeJSON(KEYS.ENTRIES, entries);

  // Bei vorhandenem Barcode Produkt lokal speichern (inkl. Foto, Preis pro Geschäft & ★ Favorit)
  if (record.barcode) {
    upsertProduct({
      barcode: record.barcode,
      name: record.name,
      categoryId: record.categoryId,
      normalPrice: record.unitNormalPrice,
      storeId: record.storeId || '',
      setAsFavorite,
      imageUrl: record.imageUrl
    });
  }

  return record;
}

export function deleteEntry(id) {
  const entries = getEntries().filter((e) => e.id !== id);
  writeJSON(KEYS.ENTRIES, entries);
}

export function clearAllEntries() {
  writeJSON(KEYS.ENTRIES, []);
}

// --- Komprimierung eigener Produktfotos (bleibt winzig für localStorage & Backup) ---

export async function compressProductPhoto(file, maxSize = 240, quality = 0.78) {
  if (!file) throw new Error('Kein Bild ausgewählt');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    bitmap.close?.();
  }
}

// --- Smart Backup Export & Import (Handywechsel mit automatischer Zuordnung) ---

export function exportBackupJSON() {
  return JSON.stringify({
    app: 'Skontio',
    version: 3,
    exportedAt: new Date().toISOString(),
    settings: getSettings(),
    customStores: getCustomStores(),
    customCategories: getCustomCategories(),
    products: getProductsMap(),
    entries: getEntries()
  }, null, 2);
}

/**
 * Importiert eine Skontio-Backup-Datei und ordnet alles automatisch zu
 * (Geschäfte, Produkte inkl. Fotos & Favoriten, Budget, Ausgaben – ohne Duplikate).
 */
export function importBackupJSON(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Die Datei ist kein gültiges Skontio-Backup.');
  }

  if (!data || typeof data !== 'object' || (!data.entries && !data.products)) {
    throw new Error('Unbekanntes Backup-Format.');
  }

  // 1. Einstellungen & eigene Kategorien übernehmen
  if (data.settings && typeof data.settings === 'object') {
    saveSettings(data.settings);
  }
  if (Array.isArray(data.customCategories)) {
    mergeCustomCategories(data.customCategories);
  }

  // 2. Eigene Geschäfte zusammenführen (nach ID oder Name dedupliziert)
  let importedStores = 0;
  if (Array.isArray(data.customStores)) {
    const current = getCustomStores();
    const byId = new Set(current.map((s) => s.id));
    const byName = new Set(getAllStores().map((s) => s.name.toLowerCase()));
    for (const s of data.customStores) {
      if (!s?.id || !s?.name) continue;
      if (!byId.has(s.id) && !byName.has(s.name.toLowerCase())) {
        current.push({ id: s.id, name: s.name, custom: true });
        byId.add(s.id);
        byName.add(s.name.toLowerCase());
        importedStores += 1;
      }
    }
    writeJSON(KEYS.CUSTOM_STORES, current);
  }

  // 3. Produkte zusammenführen (neuere Version gewinnt, Preise pro Geschäft werden gemergt)
  let importedProducts = 0;
  if (data.products && typeof data.products === 'object') {
    const map = getProductsMap();
    for (const [code, incoming] of Object.entries(data.products)) {
      if (!code || !incoming) continue;
      const existing = map[code];
      if (!existing) {
        map[code] = incoming;
        importedProducts += 1;
      } else {
        const mergedPrices = { ...(existing.pricesByStore || {}), ...(incoming.pricesByStore || {}) };
        const incomingNewer = (incoming.updatedAt || 0) >= (existing.updatedAt || 0);
        map[code] = {
          ...(incomingNewer ? existing : incoming),
          ...(incomingNewer ? incoming : existing),
          pricesByStore: mergedPrices
        };
      }
    }
    writeJSON(KEYS.PRODUCTS, map);
  }

  // 4. Ausgaben zusammenführen (nach ID dedupliziert)
  let importedEntries = 0;
  if (Array.isArray(data.entries)) {
    const currentEntries = getEntries();
    const seenIds = new Set(currentEntries.map((e) => e.id));
    for (const entry of data.entries) {
      if (!entry?.id || seenIds.has(entry.id)) continue;
      currentEntries.push(entry);
      seenIds.add(entry.id);
      importedEntries += 1;
    }
    writeJSON(KEYS.ENTRIES, currentEntries);
  }

  return { importedEntries, importedProducts, importedStores };
}

// --- Produktlisten teilen (.skontio-pack.json): frei benennbar, dedupliziert & inkl. Bilder ---

export const STORE_PACK_FORMAT = 'skontio-store-pack';
export const STORE_PACK_SCHEMA_VERSION = 2;

function isSafePackImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) return true;
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return true;
  return false;
}

export function getStoresWithProductCounts() {
  const products = getProductsList();
  const stores = getAllStores();
  const counts = new Map();

  for (const p of products) {
    if (!p?.barcode) continue;
    const storeIds = new Set();
    if (p.favoriteStoreId) storeIds.add(p.favoriteStoreId);
    if (p.pricesByStore && typeof p.pricesByStore === 'object') {
      Object.keys(p.pricesByStore).forEach((id) => {
        if (id && p.pricesByStore[id] != null) storeIds.add(id);
      });
    }
    for (const sid of storeIds) {
      const entry = counts.get(sid) || { count: 0, imageCount: 0 };
      entry.count += 1;
      if (isSafePackImageUrl(p.imageUrl)) entry.imageCount += 1;
      counts.set(sid, entry);
    }
  }

  return stores
    .filter((s) => counts.has(s.id))
    .map((s) => ({
      ...s,
      productCount: counts.get(s.id).count,
      imageCount: counts.get(s.id).imageCount
    }))
    .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name, 'de'));
}

/**
 * Erstellt eine frei benennbare Skontio-Produktliste (.skontio-pack.json)
 * mit ausgewählten Barcodes (keine Duplikate), Preisen, Geschäften & Bildern.
 */
export function exportProductListJSON({ name = '', barcodes = [] } = {}) {
  const listName = String(name || '').trim() || 'Mein Produktpaket';
  const uniqueCodes = Array.from(new Set(barcodes.map((c) => String(c || '').trim()).filter(Boolean)));
  if (!uniqueCodes.length) {
    throw new Error('Bitte wähle mindestens ein Produkt aus.');
  }

  const map = getProductsMap();
  const referencedStores = new Map();
  const referencedCustomCats = new Map();
  const items = [];

  for (const code of uniqueCodes) {
    const p = map[code];
    if (!p) continue;

    const catObj = getCategory(p.categoryId);
    if (catObj?.custom) {
      referencedCustomCats.set(catObj.id, { id: catObj.id, label: catObj.label, color: catObj.color });
    }

    const cleanPrices = {};
    if (p.pricesByStore && typeof p.pricesByStore === 'object') {
      for (const [sid, val] of Object.entries(p.pricesByStore)) {
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          cleanPrices[sid] = Math.round(val * 100) / 100;
          const st = getStoreById(sid);
          if (st) referencedStores.set(st.id, { id: st.id, name: st.name, custom: Boolean(st.custom) });
        }
      }
    }

    if (p.favoriteStoreId) {
      const st = getStoreById(p.favoriteStoreId);
      if (st) referencedStores.set(st.id, { id: st.id, name: st.name, custom: Boolean(st.custom) });
    }

    const normalPrice = typeof p.normalPrice === 'number' && Number.isFinite(p.normalPrice) && p.normalPrice >= 0
      ? Math.round(p.normalPrice * 100) / 100
      : null;

    items.push({
      barcode: String(p.barcode).trim(),
      name: String(p.name || 'Produkt').trim(),
      categoryId: String(p.categoryId || 'sonstiges'),
      normalPrice,
      favoriteStoreId: p.favoriteStoreId || '',
      pricesByStore: cleanPrices,
      imageUrl: isSafePackImageUrl(p.imageUrl) ? p.imageUrl : ''
    });
  }

  if (!items.length) {
    throw new Error('Keine gültigen Produkte zum Exportieren gefunden.');
  }

  const pack = {
    format: STORE_PACK_FORMAT,
    schemaVersion: STORE_PACK_SCHEMA_VERSION,
    app: 'Skontio',
    listName,
    createdAt: new Date().toISOString(),
    stores: Array.from(referencedStores.values()),
    customCategories: Array.from(referencedCustomCats.values()),
    items
  };

  const slug = listName
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'produktpaket';

  return {
    json: JSON.stringify(pack, null, 2),
    filename: `${slug}.skontio-pack.json`,
    listName,
    itemCount: items.length,
    imageCount: items.filter((i) => Boolean(i.imageUrl)).length
  };
}

// Abwärtskompatibler Alias für Einzelladen-Export
export function exportStorePackJSON(storeId) {
  const store = getStoreById(storeId);
  if (!store) throw new Error('Bitte wähle zuerst ein Geschäft aus.');
  const codes = getProductsList()
    .filter((p) => p?.barcode && (p.favoriteStoreId === store.id || p.pricesByStore?.[store.id] != null))
    .map((p) => p.barcode);
  const res = exportProductListJSON({ name: store.name, barcodes: codes });
  return { ...res, storeName: store.name };
}

/**
 * Importiert ausschließlich gültige Skontio-Produktlisten (.skontio-pack.json, v1 & v2),
 * legt fehlende Geschäfte an und übernimmt Barcodes (ohne Duplikate), Preise & Bilder.
 */
export function importStorePackJSON(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Ungültige Datei. Bitte wähle ein echtes Skontio-Produktpaket (.skontio-pack.json).');
  }

  if (
    !data ||
    typeof data !== 'object' ||
    data.format !== STORE_PACK_FORMAT ||
    (data.schemaVersion !== 1 && data.schemaVersion !== 2)
  ) {
    throw new Error('Falsches Format. Es werden nur offizielle Skontio-Produktpakete akzeptiert.');
  }

  if (!Array.isArray(data.items) || data.items.length === 0) {
    throw new Error('Das Produktpaket enthält keine Produkte.');
  }

  // Geschäfte-Mapping aufbauen (v1 einzelnes store-Objekt oder v2 stores-Array)
  const storeIdMap = new Map();
  const resolveOrCreateStore = (rawStore) => {
    const name = typeof rawStore?.name === 'string' ? rawStore.name.trim() : '';
    if (!name || name.length > 80) return null;
    const allStores = getAllStores();
    let target =
      (rawStore.id ? allStores.find((s) => s.id === rawStore.id) : null) ||
      allStores.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (!target) {
      target = addCustomStore(name);
    }
    if (rawStore.id && target) storeIdMap.set(rawStore.id, target.id);
    return target;
  };

  let v1Store = null;
  if (data.schemaVersion === 1) {
    v1Store = resolveOrCreateStore(data.store);
    if (!v1Store) throw new Error('In der Liste fehlt ein gültiger Geschäftsname.');
  } else if (Array.isArray(data.stores)) {
    data.stores.forEach((s) => resolveOrCreateStore(s));
  }
  if (Array.isArray(data.customCategories)) {
    mergeCustomCategories(data.customCategories);
  }

  const map = getProductsMap();
  const seenInFile = new Set();
  let addedProducts = 0;
  let updatedProducts = 0;
  let withImagesCount = 0;

  for (const item of data.items) {
    const barcode = typeof item?.barcode === 'string' ? item.barcode.trim() : '';
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!barcode || barcode.length < 3 || barcode.length > 32 || !name) continue;
    if (seenInFile.has(barcode)) continue;
    seenInFile.add(barcode);

    const categoryId = typeof item.categoryId === 'string' && item.categoryId.trim()
      ? item.categoryId.trim()
      : 'sonstiges';
    const normalPrice =
      typeof item.normalPrice === 'number' && Number.isFinite(item.normalPrice) && item.normalPrice >= 0
        ? Math.round(item.normalPrice * 100) / 100
        : null;
    const imageUrl = isSafePackImageUrl(item.imageUrl) ? item.imageUrl.trim() : '';
    if (imageUrl) withImagesCount += 1;

    const incomingPrices = {};
    if (v1Store && normalPrice != null) {
      incomingPrices[v1Store.id] = normalPrice;
    } else if (item.pricesByStore && typeof item.pricesByStore === 'object') {
      for (const [sid, val] of Object.entries(item.pricesByStore)) {
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          const mappedId = storeIdMap.get(sid) || (getStoreById(sid) ? sid : '');
          if (mappedId) incomingPrices[mappedId] = Math.round(val * 100) / 100;
        }
      }
    }

    const incomingFav = v1Store
      ? v1Store.id
      : (item.favoriteStoreId ? (storeIdMap.get(item.favoriteStoreId) || (getStoreById(item.favoriteStoreId) ? item.favoriteStoreId : '')) : '');

    const existing = map[barcode];
    if (!existing) {
      map[barcode] = {
        barcode,
        name,
        categoryId,
        normalPrice,
        favoriteStoreId: incomingFav,
        pricesByStore: incomingPrices,
        imageUrl,
        updatedAt: Date.now()
      };
      addedProducts += 1;
    } else {
      map[barcode] = {
        ...existing,
        name: existing.name || name,
        categoryId: existing.categoryId || categoryId,
        imageUrl: existing.imageUrl || imageUrl,
        favoriteStoreId: existing.favoriteStoreId || incomingFav,
        normalPrice: existing.normalPrice ?? normalPrice,
        pricesByStore: { ...(existing.pricesByStore || {}), ...incomingPrices },
        updatedAt: Date.now()
      };
      updatedProducts += 1;
    }
  }

  if (addedProducts === 0 && updatedProducts === 0) {
    throw new Error('In der Liste wurden keine gültigen Barcode-Einträge gefunden.');
  }

  writeJSON(KEYS.PRODUCTS, map);
  const label = (typeof data.listName === 'string' && data.listName.trim()) || v1Store?.name || 'Produktpaket';
  return {
    listName: label,
    storeName: label,
    addedProducts,
    updatedProducts,
    withImagesCount
  };
}

// --- Demo Data zum schnellen Testen ---

function formatOffsetDate(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadDemoData() {
  const demoItems = [
    {
      barcode: '4008400404127',
      name: 'Kerrygold Irische Butter 250g',
      categoryId: 'milch-kaese',
      storeId: 'rewe',
      quantity: 2,
      unitNormalPrice: 3.49,
      unitFinalPrice: 2.39,
      daysAgo: 0
    },
    {
      barcode: '',
      name: 'Bio-Bananen (Bund)',
      categoryId: 'obst-gemuese',
      storeId: 'lidl',
      quantity: 1,
      unitNormalPrice: 2.19,
      unitFinalPrice: 1.75,
      daysAgo: 0
    },
    {
      barcode: '5411188119098',
      name: 'Alpro Haferdrink Barista 1l',
      categoryId: 'getraenke',
      storeId: 'dm',
      quantity: 3,
      unitNormalPrice: 2.49,
      unitFinalPrice: 1.79,
      daysAgo: 1
    },
    {
      barcode: '8076800195057',
      name: 'Barilla Spaghetti n.5 500g',
      categoryId: 'vorrat',
      storeId: 'edeka',
      quantity: 2,
      unitNormalPrice: 1.99,
      unitFinalPrice: 1.19,
      daysAgo: 2
    },
    {
      barcode: '',
      name: 'Dinkel-Vollkornbrot',
      categoryId: 'brot-backwaren',
      storeId: 'edeka',
      quantity: 1,
      unitNormalPrice: 3.80,
      unitFinalPrice: 3.80,
      daysAgo: 2
    },
    {
      barcode: '3017620422003',
      name: 'Nutella 450g',
      categoryId: 'snacks',
      storeId: 'kaufland',
      quantity: 1,
      unitNormalPrice: 3.79,
      unitFinalPrice: 2.49,
      daysAgo: 4
    }
  ];

  const entries = demoItems.map((item) => {
    const totalNormal = Math.round(item.unitNormalPrice * item.quantity * 100) / 100;
    const totalFinal = Math.round(item.unitFinalPrice * item.quantity * 100) / 100;
    const totalSaved = Math.max(0, Math.round((totalNormal - totalFinal) * 100) / 100);
    const discountPercent = totalNormal > 0 ? Math.round((totalSaved / totalNormal) * 1000) / 10 : 0;

    if (item.barcode) {
      upsertProduct({
        barcode: item.barcode,
        name: item.name,
        categoryId: item.categoryId,
        normalPrice: item.unitNormalPrice,
        storeId: item.storeId,
        setAsFavorite: true
      });
    }

    return {
      id: generateId(),
      barcode: item.barcode,
      name: item.name,
      categoryId: item.categoryId,
      storeId: item.storeId,
      imageUrl: '',
      quantity: item.quantity,
      unitNormalPrice: item.unitNormalPrice,
      unitFinalPrice: item.unitFinalPrice,
      discountPercent,
      totalNormalPrice: totalNormal,
      totalFinalPrice: totalFinal,
      totalSavings: totalSaved,
      date: formatOffsetDate(item.daysAgo),
      createdAt: Date.now() - item.daysAgo * 86400000
    };
  });

  writeJSON(KEYS.ENTRIES, entries);
  return entries;
}
