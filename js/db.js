/**
 * Lokale Datenhaltung (100 % offline & kostenlos – kein Server nötig).
 * Speichert Ausgaben, Produkt-Datenbank (inkl. eigenem Foto, Unterkategorie & ★ Favoriten-Geschäft),
 * eigene Geschäfte, Kassenbon-Abkürzungsgedächtnis und Monatsbudget.
 *
 * Für späteren Play Store / App Store (Capacitor):
 * Alle Daten liegen gekapselt in diesem Modul und lassen sich beim Wechsel
 * auf Android Auto Backup / iCloud Backup (Preferences / SQLite) an genau
 * dieser einen Stelle anbinden.
 */

import {
  getCategory,
  getCustomCategories,
  getCustomSubcategories,
  mergeCustomCategories,
  mergeCustomSubcategories,
  resolveCategoryHierarchy
} from './categories.js?v=74';
import { DEFAULT_STORES } from './stores.js?v=74';

const KEYS = {
  ENTRIES: 'sparscan_entries_v1',
  PRODUCTS: 'sparscan_products_v1',
  SETTINGS: 'sparscan_settings_v1',
  CUSTOM_STORES: 'sparscan_custom_stores_v1',
  RECEIPT_ALIASES: 'skontio_receipt_aliases_v1',
  SHOPPING: 'skontio_shopping_v1',
  SHOPPING_LISTS: 'skontio_shopping_lists_v1',
  SEARCH_WORDS: 'skontio_suchworte_v1'
};

const MAX_RECEIPT_ALIASES = 500;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_APPEARANCES = new Set(['system', 'light', 'dark']);
const VALID_MOTIONS = new Set(['off', 'normal']);

const DEFAULT_SETTINGS = {
  monthlyBudget: 0,
  appearance: 'system',     // 'system' | 'light' | 'dark'
  motion: 'normal',         // 'off' | 'normal'
  showLaunchScreen: true,
  favoriteStoreIds: [],
  lastCoffeePromptAt: 0,
  lastFeedbackPromptAt: 0,
  savesSinceFeedbackPrompt: 0
};

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function readJSON(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    if (isPlainObject(fallback) && !isPlainObject(parsed)) return fallback;
    return parsed ?? fallback;
  } catch {
    try {
      const raw = localStorage.getItem(key);
      if (raw && !localStorage.getItem(`${key}_corrupt_backup`)) {
        localStorage.setItem(`${key}_corrupt_backup`, raw);
      }
    } catch { /* noop */ }
    return fallback;
  }
}

function writeJSON(key, value) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (err?.name === 'QuotaExceededError' || err?.code === 22) {
      throw new Error('Gerätespeicher voll – sichere deine Daten und entferne alte Produktfotos.');
    }
    throw err;
  }
}

function createUniqueSuffix() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().slice(0, 8);
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isSafePackImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) return true;
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return true;
  return false;
}

function toFiniteNonNeg(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value * 100) / 100
    : fallback;
}

function resolveCatPair(categoryId, subcategoryId) {
  const { main, sub } = resolveCategoryHierarchy(categoryId, subcategoryId);
  return {
    categoryId: main.id,
    subcategoryId: sub ? sub.id : ''
  };
}

// --- Settings ---

export function getSettings() {
  const stored = readJSON(KEYS.SETTINGS, {});
  return { ...DEFAULT_SETTINGS, ...(isPlainObject(stored) ? stored : {}) };
}

export function saveSettings(partial) {
  const updated = { ...getSettings(), ...(isPlainObject(partial) ? partial : {}) };
  writeJSON(KEYS.SETTINGS, updated);
  return updated;
}

// --- Stores (Standardliste + dauerhaft gespeicherte eigene Geschäfte + ★ Lieblings-Geschäfte) ---

export function getFavoriteStoreIds() {
  const raw = getSettings().favoriteStoreIds;
  return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.trim()) : [];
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
  const list = readJSON(KEYS.CUSTOM_STORES, []);
  if (!Array.isArray(list)) return [];
  return list.filter((s) => s && typeof s.id === 'string' && s.id.trim() && typeof s.name === 'string' && s.name.trim());
}

export function getAllStores() {
  const favIds = getFavoriteStoreIds();
  const favRank = new Map(favIds.map((id, idx) => [id, idx]));
  const custom = getCustomStores().map((s) => ({ ...s, custom: true }));
  // Selbst angelegt, bevor es das Geschäft hier gab: nicht doppelt zeigen
  const ownNames = new Set(custom.map((s) => s.name.toLowerCase()));
  const builtIn = DEFAULT_STORES.filter((s) => !ownNames.has(s.name.toLowerCase()));
  const combined = [...custom, ...builtIn].map((s) => ({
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
  return getAllStores().find((s) => s.id === id) || DEFAULT_STORES.find((s) => s.id === id) || null;
}

export function addCustomStore(rawName) {
  const name = String(rawName || '').trim().slice(0, 80);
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
    id: `custom-${slug || 'shop'}-${createUniqueSuffix()}`,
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

export function restoreCustomStore(store) {
  if (getStoreById(store.id)) return;
  writeJSON(KEYS.CUSTOM_STORES, [store, ...getCustomStores()]);
}

// --- Saved Product Catalog (Barcode -> Foto, Kategorie, Unterkategorie, ★ Favorit-Geschäft & Preise pro Geschäft) ---

export function getProductsMap() {
  const map = readJSON(KEYS.PRODUCTS, {});
  return isPlainObject(map) ? map : {};
}

export function getProductsList() {
  return Object.values(getProductsMap())
    .filter((p) => p && typeof p.barcode === 'string' && p.barcode.trim())
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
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
  subcategoryId,
  normalPrice,
  storeId = '',
  setAsFavorite = false,
  allowClearPrice = false,
  brand = '',
  imageUrl
}) {
  if (!barcode) return null;
  const map = getProductsMap();
  const existing = map[barcode] || null;
  const pricesByStore = { ...(existing?.pricesByStore || {}) };
  const validPrice = typeof normalPrice === 'number' && Number.isFinite(normalPrice) && normalPrice >= 0;

  if (validPrice && storeId) {
    pricesByStore[storeId] = Math.round(normalPrice * 100) / 100;
  } else if (allowClearPrice && normalPrice === null && storeId) {
    delete pricesByStore[storeId];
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
    const cleanPrice = Math.round(normalPrice * 100) / 100;
    if (!favoriteStoreId || storeId === favoriteStoreId || setAsFavorite || resolvedNormalPrice === null) {
      resolvedNormalPrice = cleanPrice;
    }
  } else if (allowClearPrice && normalPrice === null) {
    if (!favoriteStoreId || !storeId || storeId === favoriteStoreId || setAsFavorite) {
      resolvedNormalPrice = null;
    }
  }

  // Kategorie + optionale Unterkategorie abwärtskompatibel auflösen
  const existingCat = resolveCatPair(existing?.categoryId || 'sonstiges', existing?.subcategoryId || '');
  let resolvedCatId = existingCat.categoryId;
  let resolvedSubId = existingCat.subcategoryId;

  if (categoryId !== undefined || subcategoryId !== undefined) {
    const incomingCat = categoryId !== undefined ? categoryId : existingCat.categoryId;
    if (subcategoryId !== undefined) {
      const next = resolveCatPair(incomingCat, subcategoryId);
      resolvedCatId = next.categoryId;
      resolvedSubId = next.subcategoryId;
    } else {
      const next = resolveCatPair(incomingCat, '');
      resolvedCatId = next.categoryId;
      // Wenn alte Sub-ID als categoryId kam, übernehmen; sonst bei gleicher Hauptkategorie bisherige behalten
      resolvedSubId = next.subcategoryId
        || (next.categoryId === existingCat.categoryId ? existingCat.subcategoryId : '');
    }
  }

  const nextImage = imageUrl !== undefined ? imageUrl : (existing?.imageUrl || '');

  map[barcode] = {
    ...(existing || {}),
    barcode,
    name: name || existing?.name || barcode,
    brand: brand || existing?.brand || '',
    categoryId: resolvedCatId,
    subcategoryId: resolvedSubId,
    normalPrice: resolvedNormalPrice,
    favoriteStoreId,
    pricesByStore,
    imageUrl: nextImage,
    updatedAt: Date.now()
  };

  writeJSON(KEYS.PRODUCTS, map);
  return map[barcode];
}

/**
 * Setzt alle Preise eines Produkts auf einmal. `prices[storeId] = null` heißt: noch kein Preis.
 * `onlyStores`: undefined = automatisch erkennen, [] = überall, sonst die Ketten-IDs.
 */
export function setProductPrices(barcode, { prices, favoriteStoreId = '', loosePrice = null, onlyStores }) {
  const map = getProductsMap();
  const product = map[barcode];
  if (!product) return null;
  const pricesByStore = {};
  for (const [storeId, price] of Object.entries(prices)) {
    if (typeof price === 'number' && price > 0) pricesByStore[storeId] = Math.round(price * 100) / 100;
  }
  const priced = Object.keys(pricesByStore);
  const cheapest = priced.reduce((best, id) => (best && pricesByStore[best] <= pricesByStore[id] ? best : id), '');
  const favorite = pricesByStore[favoriteStoreId] != null ? favoriteStoreId : (cheapest || favoriteStoreId);
  const next = {
    ...product,
    pricesByStore,
    favoriteStoreId: favorite,
    normalPrice: pricesByStore[favorite] ?? loosePrice ?? null,
    updatedAt: Date.now()
  };
  if (Array.isArray(onlyStores)) next.onlyStores = onlyStores;
  else delete next.onlyStores;
  map[barcode] = next;
  writeJSON(KEYS.PRODUCTS, map);
  return next;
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
  const raw = readJSON(KEYS.ENTRIES, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.date === 'string')
    .sort((a, b) => {
      const dateA = String(a.date || '');
      const dateB = String(b.date || '');
      if (dateB !== dateA) return dateB.localeCompare(dateA);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
}

export function getEntryById(id) {
  return getEntries().find((e) => e.id === id) || null;
}

/** Ersetzt alle Einkäufe auf einmal, ohne die Produkte anzufassen. */
export function replaceEntries(entries) {
  writeJSON(KEYS.ENTRIES, entries);
}

export function saveEntry(entry, { setAsFavorite = false } = {}) {
  const entries = getEntries();
  const idx = entries.findIndex((e) => e.id === entry.id);
  const { categoryId, subcategoryId } = resolveCatPair(entry.categoryId, entry.subcategoryId);

  const record = {
    ...entry,
    id: entry.id || generateId(),
    categoryId,
    subcategoryId,
    createdAt: entry.createdAt || entries[idx]?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  // Das Bild eines Barcode-Produkts liegt einmal beim Produkt, nicht in jedem Kauf (spart Speicher)
  const entryToStore = record.barcode
    ? { ...record, imageUrl: '' }
    : record;

  if (idx >= 0) {
    entries[idx] = entryToStore;
  } else {
    entries.unshift(entryToStore);
  }
  writeJSON(KEYS.ENTRIES, entries);

  // Bei vorhandenem Barcode Produkt lokal speichern (inkl. Foto, Unterkategorie, Preis pro Geschäft & ★ Favorit)
  if (record.barcode) {
    upsertProduct({
      barcode: record.barcode,
      name: record.name,
      categoryId: record.categoryId,
      subcategoryId: record.subcategoryId,
      normalPrice: record.unitNormalPrice,
      storeId: record.storeId || '',
      setAsFavorite,
      brand: record.brand,
      imageUrl: record.imageUrl
    });
  }

  return record;
}

/**
 * Stellt einen gelöschten Eintrag unverändert wieder her (ohne Produkt-Nebeneffekte oder Zeitstempel-Änderung).
 */
export function restoreEntry(entry) {
  if (!entry || typeof entry.id !== 'string' || typeof entry.date !== 'string') return null;
  const entries = getEntries();
  if (!entries.some((e) => e.id === entry.id)) {
    entries.unshift(entry);
    writeJSON(KEYS.ENTRIES, entries);
  }
  return entry;
}

export function deleteEntry(id) {
  const entries = getEntries().filter((e) => e.id !== id);
  writeJSON(KEYS.ENTRIES, entries);
}

// --- Einkaufszettel ---

/** Andere Namen eines Produkts: unter dem Barcode die aus der Datenbank, unter „name:…“ die selbst gemerkten. */
export function getSearchWords() {
  return readJSON(KEYS.SEARCH_WORDS, {});
}

export function saveSearchWords(map) {
  writeJSON(KEYS.SEARCH_WORDS, map);
}

export function getShoppingList() {
  return readJSON(KEYS.SHOPPING, []).filter((it) => it && typeof it.id === 'string' && typeof it.text === 'string');
}

export function saveShoppingList(list) {
  writeJSON(KEYS.SHOPPING, list);
}

/** Alle Einkaufszettel. Der erste ist immer da, die anderen gehören zu einem Geschäft oder haben einen freien Namen. */
export function getShoppingLists() {
  const own = readJSON(KEYS.SHOPPING_LISTS, []);
  return [
    { id: '', name: 'Allgemein', storeId: '' },
    ...(Array.isArray(own) ? own : []).filter((l) => l && typeof l.id === 'string' && l.id && typeof l.name === 'string')
  ];
}

export function saveShoppingLists(lists) {
  writeJSON(KEYS.SHOPPING_LISTS, lists.filter((l) => l.id));
}

/** Legt einen Zettel an oder liefert den, der schon so heißt. */
export function addShoppingList(name, storeId = '') {
  const clean = String(name || '').trim().slice(0, 40);
  if (!clean) return null;
  const lists = getShoppingLists();
  const known = lists.find((l) => l.name.toLowerCase() === clean.toLowerCase());
  if (known) return known;
  const list = { id: generateId(), name: clean, storeId };
  saveShoppingLists([...lists, list]);
  return list;
}

export function clearAllEntries() {
  writeJSON(KEYS.ENTRIES, []);
}

// --- Kassenbon-Abkürzungsgedächtnis (100 % lokal: z. B. "G&G H-MLC 1,5%" -> "Gut & Günstig H-Milch 1,5%") ---

function normalizeReceiptKey(rawLine) {
  return String(rawLine || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/gi, 'ss')
    .toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/(^|\s)\.+|\.+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractNumericTokens(normKey) {
  const matches = normKey.match(/\d+(?:\.\d+)?/g);
  return matches ? matches : [];
}

function levenshteinDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;

  const row = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j += 1) row[j] = j;

  for (let i = 1; i <= m; i += 1) {
    let prev = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const cur = Math.min(
        row[j] + 1,
        prev + 1,
        row[j - 1] + cost
      );
      row[j - 1] = prev;
      prev = cur;
    }
    row[n] = prev;
  }
  return row[n];
}

function stringSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);
}

function isOrderedAbbrev(shortTok, longTok) {
  if (shortTok.length < 2 || shortTok.length >= longTok.length) return false;
  let si = 0;
  for (let li = 0; li < longTok.length && si < shortTok.length; li += 1) {
    if (shortTok[si] === longTok[li]) si += 1;
  }
  return si === shortTok.length;
}

function tokenPairSimilarity(a, b) {
  if (a === b) return 1;
  let sim = stringSimilarity(a, b);
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (shorter.length >= 2 && longer.startsWith(shorter)) {
    sim = Math.max(sim, 0.8 + 0.2 * (shorter.length / longer.length));
  } else if (shorter.length >= 3 && isOrderedAbbrev(shorter, longer)) {
    sim = Math.max(sim, 0.72 + 0.2 * (shorter.length / longer.length));
  }
  return sim;
}

function computeTokenSimilarity(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  let sumA = 0;
  for (const ta of tokensA) {
    let best = 0;
    for (const tb of tokensB) {
      const s = tokenPairSimilarity(ta, tb);
      if (s > best) best = s;
    }
    sumA += best;
  }
  let sumB = 0;
  for (const tb of tokensB) {
    let best = 0;
    for (const ta of tokensA) {
      const s = tokenPairSimilarity(tb, ta);
      if (s > best) best = s;
    }
    sumB += best;
  }
  return (sumA / tokensA.length + sumB / tokensB.length) / 2;
}

function pruneReceiptAliases(map) {
  const keys = Object.keys(map);
  if (keys.length <= MAX_RECEIPT_ALIASES) return map;
  const ranked = keys
    .map((k) => ({ key: k, hits: map[k]?.hits || 1, updatedAt: map[k]?.updatedAt || 0 }))
    .sort((a, b) => b.hits - a.hits || b.updatedAt - a.updatedAt);
  const keep = {};
  for (let i = 0; i < MAX_RECEIPT_ALIASES; i += 1) {
    const k = ranked[i].key;
    keep[k] = map[k];
  }
  return keep;
}

export function getReceiptAliases() {
  const raw = readJSON(KEYS.RECEIPT_ALIASES, {});
  if (!isPlainObject(raw)) return {};
  const clean = {};
  for (const [key, item] of Object.entries(raw)) {
    const normKey = normalizeReceiptKey(item?.normKey || key);
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!normKey || !name) continue;
    clean[normKey] = {
      normKey,
      rawSample: typeof item.rawSample === 'string' ? item.rawSample.trim() : normKey,
      name,
      categoryId: typeof item.categoryId === 'string' ? item.categoryId : '',
      subcategoryId: typeof item.subcategoryId === 'string' ? item.subcategoryId : '',
      barcode: typeof item.barcode === 'string' ? item.barcode.trim() : '',
      hits: Number.isFinite(item.hits) && item.hits > 0 ? Math.floor(item.hits) : 1,
      updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now()
    };
  }
  return clean;
}

export function learnReceiptAlias(rawLine, { name, categoryId = '', subcategoryId = '', barcode = '' } = {}) {
  const normKey = normalizeReceiptKey(rawLine);
  const cleanName = String(name || '').trim().slice(0, 100);
  if (!normKey || normKey.length < 2 || !cleanName) return null;

  const aliases = getReceiptAliases();
  const existing = aliases[normKey] || null;

  let resolvedCatId = existing?.categoryId || '';
  let resolvedSubId = existing?.subcategoryId || '';
  if (categoryId || subcategoryId) {
    const resolved = resolveCatPair(categoryId || existing?.categoryId || 'sonstiges', subcategoryId || '');
    resolvedCatId = resolved.categoryId;
    resolvedSubId = resolved.subcategoryId;
  }

  const record = {
    normKey,
    rawSample: String(rawLine || '').trim().slice(0, 120) || normKey,
    name: cleanName,
    categoryId: resolvedCatId,
    subcategoryId: resolvedSubId,
    barcode: String(barcode || existing?.barcode || '').trim(),
    hits: (existing?.hits || 0) + 1,
    updatedAt: Date.now()
  };

  aliases[normKey] = record;
  writeJSON(KEYS.RECEIPT_ALIASES, pruneReceiptAliases(aliases));
  return record;
}

export function findReceiptAlias(rawLine, { minScore = 0.72 } = {}) {
  const normKey = normalizeReceiptKey(rawLine);
  if (!normKey || normKey.length < 2) return null;

  const aliases = getReceiptAliases();

  // Tier 1: O(1) exakter Treffer auf normalisiertem Schlüssel
  if (aliases[normKey]) {
    return { ...aliases[normKey], matchType: 'exact', score: 1 };
  }

  // Tier 2: Fuzzy Token-Ähnlichkeit + Levenshtein
  const queryTokens = normKey.split(' ').filter(Boolean);
  if (!queryTokens.length) return null;
  const queryNums = extractNumericTokens(normKey);
  const queryPrefixes = new Set(queryTokens.map((t) => t.slice(0, 2)).filter((p) => p.length === 2));

  let bestMatch = null;
  let bestScore = 0;

  for (const alias of Object.values(aliases)) {
    const candKey = alias.normKey;
    if (!candKey) continue;

    const lenDelta = Math.abs(candKey.length - normKey.length);
    const candTokens = candKey.split(' ').filter(Boolean);
    const hasSharedPrefix = candTokens.some((t) => t.length >= 2 && queryPrefixes.has(t.slice(0, 2)));
    if (lenDelta > Math.max(8, Math.floor(normKey.length * 0.6)) && !hasSharedPrefix) {
      continue;
    }

    const tokenSim = computeTokenSimilarity(queryTokens, candTokens);
    const fullSim = stringSimilarity(normKey, candKey);
    let score = 0.65 * tokenSim + 0.35 * fullSim;

    // Schutz vor Verwechslungen bei Zahlenwerten (z. B. 1,5% vs. 3,5% oder 250g vs. 500g)
    const candNums = extractNumericTokens(candKey);
    if (queryNums.length && candNums.length) {
      const sameNums = queryNums.every((n) => candNums.includes(n)) && candNums.every((n) => queryNums.includes(n));
      if (!sameNums) {
        score -= 0.22;
      }
    }

    if (score >= minScore && score > bestScore) {
      bestScore = score;
      bestMatch = alias;
    }
  }

  if (!bestMatch) return null;
  return {
    ...bestMatch,
    matchType: 'fuzzy',
    score: Math.round(bestScore * 1000) / 1000
  };
}

export function deleteReceiptAlias(rawOrKey) {
  const normKey = normalizeReceiptKey(rawOrKey);
  if (!normKey) return;
  const aliases = getReceiptAliases();
  if (aliases[normKey]) {
    delete aliases[normKey];
    writeJSON(KEYS.RECEIPT_ALIASES, aliases);
  }
}

export function mergeReceiptAliases(incoming, { categoryIdMap, subcategoryIdMap } = {}) {
  const items = Array.isArray(incoming)
    ? incoming
    : (isPlainObject(incoming) ? Object.values(incoming) : []);
  if (!items.length) return 0;

  const aliases = getReceiptAliases();
  let addedOrUpdated = 0;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const normKey = normalizeReceiptKey(item.normKey || item.rawSample);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 100) : '';
    if (!normKey || normKey.length < 2 || !name) continue;

    const rawCat = typeof item.categoryId === 'string' ? item.categoryId.trim() : '';
    const rawSub = typeof item.subcategoryId === 'string' ? item.subcategoryId.trim() : '';
    const mappedCat = (categoryIdMap instanceof Map && categoryIdMap.get(rawCat)) || rawCat;
    const mappedSub = (subcategoryIdMap instanceof Map && subcategoryIdMap.get(rawSub)) || rawSub;
    const catPair = (mappedCat || mappedSub) ? resolveCatPair(mappedCat || 'sonstiges', mappedSub) : { categoryId: '', subcategoryId: '' };

    const existing = aliases[normKey];
    const incomingUpdated = Number.isFinite(item.updatedAt) ? item.updatedAt : 0;
    const incomingHits = Number.isFinite(item.hits) && item.hits > 0 ? Math.floor(item.hits) : 1;

    if (!existing) {
      aliases[normKey] = {
        normKey,
        rawSample: typeof item.rawSample === 'string' ? item.rawSample.trim().slice(0, 120) : normKey,
        name,
        categoryId: catPair.categoryId,
        subcategoryId: catPair.subcategoryId,
        barcode: typeof item.barcode === 'string' ? item.barcode.trim() : '',
        hits: incomingHits,
        updatedAt: incomingUpdated || Date.now()
      };
      addedOrUpdated += 1;
    } else if (incomingUpdated > (existing.updatedAt || 0)) {
      aliases[normKey] = {
        ...existing,
        name,
        rawSample: typeof item.rawSample === 'string' && item.rawSample.trim()
          ? item.rawSample.trim().slice(0, 120)
          : existing.rawSample,
        categoryId: catPair.categoryId || existing.categoryId,
        subcategoryId: catPair.subcategoryId || existing.subcategoryId,
        barcode: (typeof item.barcode === 'string' && item.barcode.trim()) || existing.barcode,
        hits: Math.max(existing.hits || 1, incomingHits),
        updatedAt: incomingUpdated
      };
      addedOrUpdated += 1;
    }
  }

  if (addedOrUpdated > 0) {
    writeJSON(KEYS.RECEIPT_ALIASES, pruneReceiptAliases(aliases));
  }
  return addedOrUpdated;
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

const isRemoteImage = (url) => typeof url === 'string' && url.startsWith('https://');
let cachingImages = false;

/**
 * Lädt Produktbilder aus dem Internet einmal herunter und speichert sie auf dem Gerät. Danach braucht das Bild
 * kein Internet mehr. Ohne Netz oder bei vollem Speicher bleibt der Link stehen. Liefert die Zahl der neuen Bilder.
 */
export async function storeProductImagesLocally() {
  if (cachingImages || navigator.onLine === false) return 0;
  cachingImages = true;
  let stored = 0;
  try {
    for (const { barcode, imageUrl } of Object.values(getProductsMap())) {
      if (!isRemoteImage(imageUrl)) continue;
      try {
        const res = await fetch(imageUrl);
        if (!res.ok) continue;
        const local = await compressProductPhoto(await res.blob(), 160, 0.72);
        // Frisch lesen: Während des Ladens kann das Produkt geändert oder gelöscht worden sein
        const map = getProductsMap();
        if (map[barcode]?.imageUrl !== imageUrl) continue;
        map[barcode].imageUrl = local;
        writeJSON(KEYS.PRODUCTS, map);
        stored += 1;
      } catch (err) {
        if (err?.message?.startsWith('Gerätespeicher voll')) break;
      }
    }
    // Ältere Käufe hatten den Link zusätzlich gespeichert
    const map = getProductsMap();
    const entries = getEntries();
    const isDuplicate = (e) => e.barcode && isRemoteImage(e.imageUrl) && map[e.barcode];
    if (entries.some(isDuplicate)) writeJSON(KEYS.ENTRIES, entries.map((e) => (isDuplicate(e) ? { ...e, imageUrl: '' } : e)));
  } finally {
    cachingImages = false;
  }
  return stored;
}

// --- Smart Backup Export & Import (Handywechsel mit automatischer Zuordnung) ---

export function exportBackupJSON() {
  return JSON.stringify({
    app: 'Skontio',
    version: 4,
    exportedAt: new Date().toISOString(),
    settings: getSettings(),
    customStores: getCustomStores(),
    customCategories: getCustomCategories(),
    customSubcategories: getCustomSubcategories(),
    receiptAliases: getReceiptAliases(),
    shoppingList: getShoppingList(),
    shoppingLists: getShoppingLists().filter((l) => l.id),
    searchWords: getSearchWords(),
    products: getProductsMap(),
    entries: getEntries()
  }, null, 2);
}

/**
 * Importiert eine Skontio-Backup-Datei (v1–v4) und ordnet alles automatisch zu
 * (Geschäfte, Kategorien, Unterkategorien, Kassenbon-Abkürzungen, Produkte inkl. Fotos & Favoriten,
 * Budget, Ausgaben – validiert & ohne Duplikate oder verwaiste IDs).
 */
export function importBackupJSON(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Die Datei ist kein gültiges Skontio-Backup.');
  }

  if (!isPlainObject(data) || (!data.entries && !data.products)) {
    throw new Error('Unbekanntes Backup-Format.');
  }

  // 1. Eigene Kategorien & Unterkategorien zusammenführen (inkl. ID-Remapping bei Namensgleichheit)
  const categoryIdMap = new Map();
  const subcategoryIdMap = new Map();
  if (Array.isArray(data.customCategories)) {
    mergeCustomCategories(data.customCategories, { idMap: categoryIdMap });
  }
  if (Array.isArray(data.customSubcategories)) {
    mergeCustomSubcategories(data.customSubcategories, {
      idMap: subcategoryIdMap,
      parentIdMap: categoryIdMap
    });
  }

  // 2. Eigene Geschäfte zusammenführen (nach ID oder Name dedupliziert + ID-Remapping!)
  const storeIdMap = new Map();
  let importedStores = 0;
  if (Array.isArray(data.customStores)) {
    const current = getCustomStores();
    const allStores = getAllStores();
    const byId = new Map(allStores.map((s) => [s.id, s]));
    const byName = new Map(allStores.map((s) => [s.name.toLowerCase(), s]));

    for (const s of data.customStores) {
      const id = typeof s?.id === 'string' ? s.id.trim() : '';
      const name = typeof s?.name === 'string' ? s.name.trim().slice(0, 80) : '';
      if (!id || !name) continue;

      if (byId.has(id)) {
        storeIdMap.set(id, id);
        continue;
      }

      const nameMatch = byName.get(name.toLowerCase());
      if (nameMatch) {
        storeIdMap.set(id, nameMatch.id);
        continue;
      }

      const created = { id, name, custom: true };
      current.push(created);
      byId.set(id, created);
      byName.set(name.toLowerCase(), created);
      storeIdMap.set(id, id);
      importedStores += 1;
    }
    writeJSON(KEYS.CUSTOM_STORES, current);
  }

  const remapStoreId = (sid) => {
    if (typeof sid !== 'string' || !sid.trim()) return '';
    const trimmed = sid.trim();
    return storeIdMap.get(trimmed) || trimmed;
  };

  const remapCatFields = (rawCatId, rawSubId) => {
    const c = typeof rawCatId === 'string' ? rawCatId.trim() : '';
    const s = typeof rawSubId === 'string' ? rawSubId.trim() : '';
    const mappedCat = categoryIdMap.get(c) || c;
    const mappedSub = subcategoryIdMap.get(s) || s;
    return resolveCatPair(mappedCat || 'sonstiges', mappedSub);
  };

  // 3. Einstellungen sicher & validiert übernehmen (ohne lokale Popup-Zeitstempel zu überschreiben)
  if (isPlainObject(data.settings)) {
    const currentSettings = getSettings();
    const incoming = data.settings;
    const safePatch = {};

    if (typeof incoming.monthlyBudget === 'number' && Number.isFinite(incoming.monthlyBudget) && incoming.monthlyBudget >= 0) {
      safePatch.monthlyBudget = Math.round(incoming.monthlyBudget * 100) / 100;
    }
    if (VALID_APPEARANCES.has(incoming.appearance)) {
      safePatch.appearance = incoming.appearance;
    }
    if (VALID_MOTIONS.has(incoming.motion)) {
      safePatch.motion = incoming.motion;
    }
    if (typeof incoming.showLaunchScreen === 'boolean') {
      safePatch.showLaunchScreen = incoming.showLaunchScreen;
    }
    if (Array.isArray(incoming.favoriteStoreIds)) {
      const mergedFavs = Array.from(new Set([
        ...getFavoriteStoreIds(),
        ...incoming.favoriteStoreIds
          .filter((id) => typeof id === 'string' && id.trim())
          .map((id) => remapStoreId(id))
      ]));
      safePatch.favoriteStoreIds = mergedFavs;
    }
    // Lokale Popup-Zeitstempel nie zurückdrehen
    if (Number.isFinite(incoming.lastCoffeePromptAt)) {
      safePatch.lastCoffeePromptAt = Math.max(currentSettings.lastCoffeePromptAt || 0, incoming.lastCoffeePromptAt);
    }
    if (Number.isFinite(incoming.lastFeedbackPromptAt)) {
      safePatch.lastFeedbackPromptAt = Math.max(currentSettings.lastFeedbackPromptAt || 0, incoming.lastFeedbackPromptAt);
    }

    if (Object.keys(safePatch).length) {
      saveSettings(safePatch);
    }
  }

  // 4. Kassenbon-Abkürzungsgedächtnis zusammenführen
  let importedAliases = 0;
  if (data.receiptAliases) {
    importedAliases = mergeReceiptAliases(data.receiptAliases, { categoryIdMap, subcategoryIdMap });
  }

  // 5. Produkte zusammenführen (validiert, neuere Version gewinnt, Preise pro Geschäft korrekt nach Alter gemergt)
  let importedProducts = 0;
  if (isPlainObject(data.products)) {
    const map = getProductsMap();
    for (const [rawCode, incoming] of Object.entries(data.products)) {
      const code = String(rawCode || '').trim();
      if (!code || !isPlainObject(incoming)) continue;

      const name = typeof incoming.name === 'string' && incoming.name.trim()
        ? incoming.name.trim().slice(0, 140)
        : code;
      const { categoryId, subcategoryId } = remapCatFields(incoming.categoryId, incoming.subcategoryId);
      const normalPrice = typeof incoming.normalPrice === 'number' && Number.isFinite(incoming.normalPrice) && incoming.normalPrice >= 0
        ? Math.round(incoming.normalPrice * 100) / 100
        : null;
      const favoriteStoreId = remapStoreId(incoming.favoriteStoreId);
      const imageUrl = isSafePackImageUrl(incoming.imageUrl) ? incoming.imageUrl.trim() : '';
      const updatedAt = Number.isFinite(incoming.updatedAt) ? incoming.updatedAt : Date.now();

      const cleanPrices = {};
      if (isPlainObject(incoming.pricesByStore)) {
        for (const [sid, val] of Object.entries(incoming.pricesByStore)) {
          if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
            const mappedSid = remapStoreId(sid);
            if (mappedSid) cleanPrices[mappedSid] = Math.round(val * 100) / 100;
          }
        }
      }

      const sanitizedIncoming = {
        barcode: code,
        name,
        categoryId,
        subcategoryId,
        normalPrice,
        favoriteStoreId,
        pricesByStore: cleanPrices,
        imageUrl,
        updatedAt
      };
      if (typeof incoming.brand === 'string' && incoming.brand.trim()) sanitizedIncoming.brand = incoming.brand.trim().slice(0, 120);
      if (Array.isArray(incoming.onlyStores)) {
        const only = incoming.onlyStores.filter((id) => typeof id === 'string').map(remapStoreId).filter(Boolean);
        if (only.length || !incoming.onlyStores.length) sanitizedIncoming.onlyStores = only;
      }

      const existing = map[code];
      if (!existing) {
        map[code] = sanitizedIncoming;
        importedProducts += 1;
      } else {
        const incomingNewer = updatedAt >= (existing.updatedAt || 0);
        const mergedPrices = incomingNewer
          ? { ...(existing.pricesByStore || {}), ...cleanPrices }
          : { ...cleanPrices, ...(existing.pricesByStore || {}) };
        map[code] = {
          ...(incomingNewer ? existing : sanitizedIncoming),
          ...(incomingNewer ? sanitizedIncoming : existing),
          imageUrl: (incomingNewer ? (imageUrl || existing.imageUrl) : (existing.imageUrl || imageUrl)) || '',
          pricesByStore: mergedPrices
        };
      }
    }
    writeJSON(KEYS.PRODUCTS, map);
  }

  // 6. Ausgaben validiert zusammenführen (nach ID dedupliziert, nur gültiges YYYY-MM-DD Datum)
  let importedEntries = 0;
  if (Array.isArray(data.entries)) {
    const currentEntries = getEntries();
    const seenIds = new Set(currentEntries.map((e) => e.id));
    for (const rawEntry of data.entries) {
      if (!isPlainObject(rawEntry)) continue;
      const id = typeof rawEntry.id === 'string' ? rawEntry.id.trim() : '';
      const date = typeof rawEntry.date === 'string' ? rawEntry.date.trim() : '';
      if (!id || seenIds.has(id) || !ISO_DATE_RE.test(date)) continue;

      const quantity = typeof rawEntry.quantity === 'number' && Number.isFinite(rawEntry.quantity) && rawEntry.quantity > 0
        ? Math.min(999, Math.round(rawEntry.quantity * 1000) / 1000)
        : 1;
      const unitFinalPrice = toFiniteNonNeg(rawEntry.unitFinalPrice, 0);
      const unitNormalPrice = toFiniteNonNeg(rawEntry.unitNormalPrice, unitFinalPrice);
      const totalFinalPrice = toFiniteNonNeg(rawEntry.totalFinalPrice, Math.round(unitFinalPrice * quantity * 100) / 100);
      const totalNormalPrice = toFiniteNonNeg(rawEntry.totalNormalPrice, Math.round(unitNormalPrice * quantity * 100) / 100);
      const totalSavings = toFiniteNonNeg(rawEntry.totalSavings, Math.max(0, Math.round((totalNormalPrice - totalFinalPrice) * 100) / 100));
      const discountPercent = typeof rawEntry.discountPercent === 'number' && Number.isFinite(rawEntry.discountPercent) && rawEntry.discountPercent >= 0
        ? Math.min(100, Math.round(rawEntry.discountPercent * 10) / 10)
        : 0;

      const { categoryId, subcategoryId } = remapCatFields(rawEntry.categoryId, rawEntry.subcategoryId);

      const cleanEntry = {
        ...rawEntry,
        id,
        barcode: typeof rawEntry.barcode === 'string' ? rawEntry.barcode.trim() : '',
        name: typeof rawEntry.name === 'string' && rawEntry.name.trim() ? rawEntry.name.trim().slice(0, 140) : 'Artikel',
        categoryId,
        subcategoryId,
        storeId: remapStoreId(rawEntry.storeId),
        imageUrl: isSafePackImageUrl(rawEntry.imageUrl) ? rawEntry.imageUrl.trim() : '',
        quantity,
        unitNormalPrice,
        unitFinalPrice,
        discountPercent,
        totalNormalPrice,
        totalFinalPrice,
        totalSavings,
        date,
        createdAt: Number.isFinite(rawEntry.createdAt) ? rawEntry.createdAt : Date.now(),
        updatedAt: Number.isFinite(rawEntry.updatedAt) ? rawEntry.updatedAt : Date.now()
      };

      currentEntries.push(cleanEntry);
      seenIds.add(id);
      importedEntries += 1;
    }
    writeJSON(KEYS.ENTRIES, currentEntries);
  }

  // 7. Einkaufszettel ergänzen (nach Text dedupliziert)
  if (Array.isArray(data.shoppingList)) {
    const list = getShoppingList();
    const listIds = new Map();
    for (const l of Array.isArray(data.shoppingLists) ? data.shoppingLists : []) {
      if (typeof l?.id !== 'string' || typeof l.name !== 'string') continue;
      const own = addShoppingList(l.name, typeof l.storeId === 'string' ? l.storeId : '');
      if (own) listIds.set(l.id, own.id);
    }
    const keyOf = (listId, text) => `${listId}|${text.toLowerCase()}`;
    const known = new Set(list.map((it) => keyOf(it.listId || '', it.text)));
    for (const item of data.shoppingList) {
      const text = typeof item?.text === 'string' ? item.text.trim().slice(0, 80) : '';
      const listId = listIds.get(item?.listId) || '';
      if (!text || known.has(keyOf(listId, text))) continue;
      known.add(keyOf(listId, text));
      list.push({ id: generateId(), text, done: item.done === true, listId });
    }
    saveShoppingList(list);
  }

  // 8. Andere Namen für die Suche ergänzen
  if (isPlainObject(data.searchWords)) {
    const texts = (list) => (Array.isArray(list) ? list.filter((w) => typeof w === 'string').map((w) => w.slice(0, 120)).slice(0, 12) : []);
    const words = getSearchWords();
    for (const [key, value] of Object.entries(data.searchWords)) {
      if (!isPlainObject(value) || key.length > 200) continue;
      if (key.startsWith('name:')) words[key] = { own: [...new Set([...texts(words[key]?.own), ...texts(value.own)])].slice(-12) };
      else if (/^\d{8,14}$/.test(key) && !words[key]) words[key] = { names: texts(value.names), cats: texts(value.cats) };
    }
    saveSearchWords(words);
  }

  return { importedEntries, importedProducts, importedStores, importedAliases };
}

// --- Produktlisten teilen (.skontio-pack.json): frei benennbar, dedupliziert & inkl. Bilder & Unterkategorien ---

export const STORE_PACK_FORMAT = 'skontio-store-pack';
export const STORE_PACK_SCHEMA_VERSION = 2;

export function getStoresWithProductCounts() {
  const products = getProductsList();
  const stores = getAllStores();
  const counts = new Map();

  for (const p of products) {
    if (!p?.barcode) continue;
    const storeIds = new Set();
    if (p.favoriteStoreId) storeIds.add(p.favoriteStoreId);
    if (isPlainObject(p.pricesByStore)) {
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
 * mit ausgewählten Barcodes (keine Duplikate), Preisen, Geschäften, Unterkategorien & Bildern.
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
  const referencedCustomSubs = new Map();
  const items = [];

  for (const code of uniqueCodes) {
    const p = map[code];
    if (!p) continue;

    const { main, sub } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
    if (main?.custom) {
      referencedCustomCats.set(main.id, { id: main.id, label: main.label, color: main.color });
    }
    if (sub?.custom) {
      referencedCustomSubs.set(sub.id, {
        id: sub.id,
        parentId: sub.parentId,
        label: sub.label,
        color: sub.color
      });
    }

    const cleanPrices = {};
    if (isPlainObject(p.pricesByStore)) {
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
      categoryId: main.id,
      subcategoryId: sub ? sub.id : '',
      normalPrice,
      favoriteStoreId: p.favoriteStoreId || '',
      pricesByStore: cleanPrices,
      brand: p.brand || '',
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
    customSubcategories: Array.from(referencedCustomSubs.values()),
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
 * Importiert ausschließlich gültige Skontio-Produktlisten (.skontio-pack.json, v1–v3),
 * legt fehlende Geschäfte/Kategorien/Unterkategorien an und übernimmt Barcodes (ohne Duplikate), Preise & Bilder.
 */
export function importStorePackJSON(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Ungültige Datei. Bitte wähle ein echtes Skontio-Produktpaket (.skontio-pack.json).');
  }

  if (
    !isPlainObject(data) ||
    data.format !== STORE_PACK_FORMAT ||
    (data.schemaVersion !== 1 && data.schemaVersion !== 2 && data.schemaVersion !== 3)
  ) {
    throw new Error('Falsches Format. Es werden nur offizielle Skontio-Produktpakete akzeptiert.');
  }

  if (!Array.isArray(data.items) || data.items.length === 0) {
    throw new Error('Das Produktpaket enthält keine Produkte.');
  }

  // Geschäfte-Mapping aufbauen (v1 einzelnes store-Objekt oder v2/v3 stores-Array)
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

  const categoryIdMap = new Map();
  const subcategoryIdMap = new Map();
  if (Array.isArray(data.customCategories)) {
    mergeCustomCategories(data.customCategories, { idMap: categoryIdMap });
  }
  if (Array.isArray(data.customSubcategories)) {
    mergeCustomSubcategories(data.customSubcategories, {
      idMap: subcategoryIdMap,
      parentIdMap: categoryIdMap
    });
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

    const rawCat = typeof item.categoryId === 'string' && item.categoryId.trim()
      ? item.categoryId.trim()
      : 'sonstiges';
    const rawSub = typeof item.subcategoryId === 'string' ? item.subcategoryId.trim() : '';
    const mappedCat = categoryIdMap.get(rawCat) || rawCat;
    const mappedSub = subcategoryIdMap.get(rawSub) || rawSub;
    const { categoryId, subcategoryId } = resolveCatPair(mappedCat, mappedSub);

    const normalPrice =
      typeof item.normalPrice === 'number' && Number.isFinite(item.normalPrice) && item.normalPrice >= 0
        ? Math.round(item.normalPrice * 100) / 100
        : null;
    const imageUrl = isSafePackImageUrl(item.imageUrl) ? item.imageUrl.trim() : '';
    if (imageUrl) withImagesCount += 1;

    const brand = typeof item.brand === 'string' ? item.brand.trim().slice(0, 120) : '';

    const incomingPrices = {};
    if (v1Store && normalPrice != null) {
      incomingPrices[v1Store.id] = normalPrice;
    } else if (isPlainObject(item.pricesByStore)) {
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
        subcategoryId,
        normalPrice,
        favoriteStoreId: incomingFav,
        pricesByStore: incomingPrices,
        brand,
        imageUrl,
        updatedAt: Date.now()
      };
      addedProducts += 1;
    } else {
      const existingCat = resolveCatPair(existing.categoryId, existing.subcategoryId);
      map[barcode] = {
        ...existing,
        name: existing.name || name,
        categoryId: existingCat.categoryId || categoryId,
        subcategoryId: existingCat.subcategoryId
          || (existingCat.categoryId === categoryId ? subcategoryId : ''),
        brand: existing.brand || brand,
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

export function loadDemoData({ replace = false } = {}) {
  const demoItems = [
    {
      barcode: '4008400404127',
      name: 'Kerrygold Irische Butter 250g',
      categoryId: 'lebensmittel',
      subcategoryId: 'milch-kaese',
      storeId: 'rewe',
      quantity: 2,
      unitNormalPrice: 3.49,
      unitFinalPrice: 2.39,
      daysAgo: 0
    },
    {
      barcode: '',
      name: 'Bio-Bananen (Bund)',
      categoryId: 'lebensmittel',
      subcategoryId: 'obst-gemuese',
      storeId: 'lidl',
      quantity: 1,
      unitNormalPrice: 2.19,
      unitFinalPrice: 1.75,
      daysAgo: 0
    },
    {
      barcode: '5411188119098',
      name: 'Alpro Haferdrink Barista 1l',
      categoryId: 'lebensmittel',
      subcategoryId: 'getraenke',
      storeId: 'dm',
      quantity: 3,
      unitNormalPrice: 2.49,
      unitFinalPrice: 1.79,
      daysAgo: 1
    },
    {
      barcode: '8076800195057',
      name: 'Barilla Spaghetti n.5 500g',
      categoryId: 'lebensmittel',
      subcategoryId: 'vorrat',
      storeId: 'edeka',
      quantity: 2,
      unitNormalPrice: 1.99,
      unitFinalPrice: 1.19,
      daysAgo: 2
    },
    {
      barcode: '',
      name: 'Dinkel-Vollkornbrot',
      categoryId: 'lebensmittel',
      subcategoryId: 'brot-backwaren',
      storeId: 'edeka',
      quantity: 1,
      unitNormalPrice: 3.80,
      unitFinalPrice: 3.80,
      daysAgo: 2
    },
    {
      barcode: '3017620422003',
      name: 'Nutella 450g',
      categoryId: 'lebensmittel',
      subcategoryId: 'snacks',
      storeId: 'kaufland',
      quantity: 1,
      unitNormalPrice: 3.79,
      unitFinalPrice: 2.49,
      daysAgo: 4
    }
  ];

  const existingEntries = replace ? [] : getEntries();
  const existingProducts = getProductsMap();

  const createdEntries = demoItems.map((item) => {
    const totalNormal = Math.round(item.unitNormalPrice * item.quantity * 100) / 100;
    const totalFinal = Math.round(item.unitFinalPrice * item.quantity * 100) / 100;
    const totalSaved = Math.max(0, Math.round((totalNormal - totalFinal) * 100) / 100);
    const discountPercent = totalNormal > 0 ? Math.round((totalSaved / totalNormal) * 1000) / 10 : 0;

    if (item.barcode) {
      const alreadyExists = Boolean(existingProducts[item.barcode]);
      upsertProduct({
        barcode: item.barcode,
        name: item.name,
        categoryId: item.categoryId,
        subcategoryId: item.subcategoryId,
        normalPrice: item.unitNormalPrice,
        storeId: item.storeId,
        setAsFavorite: !alreadyExists
      });
    }

    return {
      id: generateId(),
      barcode: item.barcode,
      name: item.name,
      categoryId: item.categoryId,
      subcategoryId: item.subcategoryId,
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

  const mergedEntries = [...createdEntries, ...existingEntries];
  writeJSON(KEYS.ENTRIES, mergedEntries);
  return createdEntries;
}
