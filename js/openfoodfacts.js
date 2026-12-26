import { detectCategory, resolveCategoryHierarchy } from './categories.js?v=74';
import { getProductPreferredDefaults, getSearchWords, saveSearchWords } from './db.js?v=74';

/**
 * Echte Beispiel-Barcodes zum schnellen Ausprobieren im Scanner.
 * Preise werden ausschließlich vom Nutzer lokal erfasst & gemerkt.
 */
export const DEMO_BARCODE_LIST = [
  { barcode: '4008400404127', name: 'Kerrygold Butter 250g', categoryId: 'lebensmittel', subcategoryId: 'milch-kaese' },
  { barcode: '3017620422003', name: 'Nutella 450g', categoryId: 'lebensmittel', subcategoryId: 'snacks' },
  { barcode: '8076800195057', name: 'Barilla Spaghetti 500g', categoryId: 'lebensmittel', subcategoryId: 'vorrat' },
  { barcode: '5411188119098', name: 'Alpro Haferdrink 1l', categoryId: 'lebensmittel', subcategoryId: 'getraenke' },
  { barcode: '5449000000996', name: 'Coca-Cola 0,33l', categoryId: 'lebensmittel', subcategoryId: 'getraenke' },
  { barcode: '4000417025005', name: 'Ritter Sport Alpenmilch', categoryId: 'lebensmittel', subcategoryId: 'snacks' }
];

const DEMO_MAP = Object.fromEntries(DEMO_BARCODE_LIST.map((p) => [p.barcode, p]));

function sanitizeRemoteImageUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  return /^https:\/\/[^\s]+$/i.test(trimmed) ? trimmed : '';
}

/** `unreachable` heißt: kein Internet oder Server überlastet, also später noch einmal versuchen. */
async function request(url, timeoutMs, read) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.status === 429 || res.status >= 500) return { unreachable: true };
    if (!res.ok) return {};
    return { data: await read(res) };
  } catch {
    return { unreachable: true };
  } finally {
    clearTimeout(timer);
  }
}

const asJson = (res) => res.json();
const asXml = async (res) => new DOMParser().parseFromString(await res.text(), 'application/xml');
const isBook = (barcode) => /^97[89]\d{10}$/.test(barcode);

// product_type=all: eine Anfrage durchsucht Lebensmittel, Drogerie, Tierfutter und alle übrigen Produkte
const factsUrl = (barcode) => `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?product_type=all&lc=de&fields=product_name,product_name_de,product_name_en,generic_name,generic_name_de,brands,categories_tags,categories_tags_de,categories,image_front_small_url,quantity,product_type`;
const dnbUrl = (isbn) => `https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=isbn%3D${isbn}&recordSchema=oai_dc&maximumRecords=1`;
const openLibraryUrl = (isbn) => `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`;
const musicUrl = (barcode) => `https://musicbrainz.org/ws/2/release/?query=barcode:${encodeURIComponent(barcode)}&fmt=json&limit=1`;

/** Hebt die anderen Namen für die Suche auf, z. B. „Tassenkuchen Schokolade“ zu „Glücklich Macher Schokolade“. */
function keepSearchWords(barcode, p = {}) {
  const clean = (list) => [...new Set(list.map((t) => String(t || '').trim().slice(0, 120)).filter(Boolean))];
  const cats = (p.categories_tags_de || []).map((t) => t.replace(/^[a-z]{2}:/, '')).slice(-3);
  saveSearchWords({
    ...getSearchWords(),
    [barcode]: { names: clean([p.product_name_de, p.product_name, p.product_name_en, p.generic_name_de, p.generic_name]), cats: clean(cats) }
  });
}

/** Holt nur die anderen Namen. false heißt: gerade kein Internet, später weitermachen. */
export async function lookupSearchWords(barcode) {
  const { data, unreachable } = await request(factsUrl(barcode), 6000, asJson);
  if (unreachable) return false;
  keepSearchWords(barcode, data?.product);
  return true;
}

/** Adressen, die sw.js im Hintergrund schon einmal abholen kann. */
export function lookupUrls(barcode) {
  return isBook(barcode) ? [dnbUrl(barcode), openLibraryUrl(barcode)] : [factsUrl(barcode), musicUrl(barcode)];
}

const pricesUrl = (barcode) => `https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(barcode)}&currency=EUR&order_by=-date&size=50`;
const PRICE_MAX_AGE = 550 * 24 * 60 * 60 * 1000;

/** Neuester Normalpreis aus einem deutschen Geschäft, den andere bei Open Prices eingetragen haben. null, wenn es keinen gibt. */
async function lookupPrice(barcode) {
  if (isBook(barcode)) return null;
  const { data } = await request(pricesUrl(barcode), 3500, asJson);
  for (const p of Array.isArray(data?.items) ? data.items : []) {
    const price = Number(p.price_is_discounted ? p.price_without_discount : p.price);
    if (!(price > 0 && price < 1000) || p.price_per || p.location?.osm_address_country_code !== 'DE') continue;
    if (!(Date.now() - Date.parse(p.date) < PRICE_MAX_AGE)) continue;
    return { price, store: String(p.location.osm_name || '').trim().slice(0, 40), date: p.date };
  }
  return null;
}

const TYPE_CATEGORY = {
  beauty: ['drogerie', 'drogerie-pflege'],
  petfood: ['tier', 'tier-futter'],
  food: ['lebensmittel', '']
};

const media = (barcode, name, subcategoryId) => ({
  found: true, source: 'online', barcode, name: name.slice(0, 120), brand: '', categoryId: 'medien', subcategoryId,
  storeId: '', favoriteStoreId: '', normalPrice: null, imageUrl: '', autoCategorized: true
});

async function lookupBook(isbn) {
  const dnb = await request(dnbUrl(isbn), 4500, asXml);
  // „Titel / Verfasser. Weitere Angaben“
  const title = dnb.data?.getElementsByTagNameNS('*', 'title')[0]?.textContent.split(' / ')[0].trim();
  if (title) return media(isbn, title, 'medien-buecher');
  const library = await request(openLibraryUrl(isbn), 4500, asJson);
  const other = library.data?.[`ISBN:${isbn}`]?.title?.trim();
  if (other) return media(isbn, other, 'medien-buecher');
  return { unreachable: Boolean(dnb.unreachable && library.unreachable) };
}

async function lookupMusic(barcode) {
  const { data } = await request(musicUrl(barcode), 3500, asJson);
  const release = data?.releases?.[0];
  if (!release?.title || release.barcode?.replace(/^0+/, '') !== barcode.replace(/^0+/, '')) return null;
  const artist = release['artist-credit']?.[0]?.name;
  return media(barcode, artist ? `${artist}, ${release.title}` : release.title, 'medien-musik');
}

/**
 * Sucht einen Barcode:
 * 1. Lokal in deiner Produktdatenbank (sofort inkl. Foto, ★ Favoriten-Geschäft, Unterkategorie & eigenem Preis)
 * 2. Bücher: Deutsche Nationalbibliothek, dann Open Library
 * 3. Sonst: Open Food Facts samt Schwester-Datenbanken, dann MusicBrainz (CDs, Schallplatten)
 */
export async function lookupBarcode(rawBarcode, getLocalProduct) {
  const barcode = String(rawBarcode || '').replace(/\s+/g, '');
  const own = getLocalProduct?.(barcode);
  if (own && getProductPreferredDefaults(own).normalPrice != null) return findProduct(barcode, getLocalProduct);
  const [result, seen] = await Promise.all([findProduct(barcode, getLocalProduct), lookupPrice(barcode)]);
  return seen ? { ...result, normalPrice: seen.price, priceSeen: seen } : result;
}

async function findProduct(rawBarcode, getLocalProduct) {
  const barcode = String(rawBarcode || '').replace(/\s+/g, '');
  const local = getLocalProduct ? getLocalProduct(barcode) : null;

  if (local) {
    const preferred = getProductPreferredDefaults(local);
    const { main, sub } = resolveCategoryHierarchy(local.categoryId, local.subcategoryId);
    return {
      found: true,
      source: 'local',
      barcode,
      name: local.name,
      brand: local.brand || '',
      categoryId: main.id,
      subcategoryId: sub ? sub.id : '',
      storeId: preferred.storeId,
      favoriteStoreId: local.favoriteStoreId || '',
      normalPrice: preferred.normalPrice,
      imageUrl: local.imageUrl || '',
      autoCategorized: false
    };
  }

  if (isBook(barcode)) {
    const book = await lookupBook(barcode);
    if (book.found) return book;
    return unknownResult(barcode, book.unreachable);
  }

  const facts = await request(factsUrl(barcode), 4500, asJson);
  const offData = facts.data;
  const demo = DEMO_MAP[barcode] || null;

  if (offData && offData.status === 1 && offData.product) {
    const p = offData.product;
    keepSearchWords(barcode, p);
    const baseName = (p.product_name_de || p.product_name || '').trim();
    const brand = (p.brands || '').split(',')[0].trim();
    const qty = (p.quantity || '').trim();

    let fullName = baseName;
    if (brand && fullName && !fullName.toLowerCase().includes(brand.toLowerCase())) {
      fullName = `${brand} ${fullName}`;
    }
    if (qty && fullName && !fullName.toLowerCase().includes(qty.toLowerCase())) {
      fullName = `${fullName} ${qty}`;
    }
    if (!fullName && demo) {
      fullName = demo.name;
    }

    const cat = detectCategory({
      name: fullName,
      categoriesTags: p.categories_tags || [],
      categoriesText: p.categories || ''
    });

    const [typeMain, typeSub] = TYPE_CATEGORY[p.product_type] || [];
    // Drogerie und Tierfutter stehen durch die Datenbank fest, der Name allein führt dort in die Irre
    const fixed = p.product_type === 'petfood' || (p.product_type === 'beauty' && cat.categoryId !== 'gesundheit' && cat.categoryId !== 'drogerie');
    if (fixed) cat.matched = false;
    const fallbackCat = demo
      ? resolveCategoryHierarchy(demo.categoryId, demo.subcategoryId)
      : resolveCategoryHierarchy(typeMain || 'sonstiges', typeSub || '');

    return {
      found: true,
      source: 'online',
      barcode,
      name: fullName || `Produkt ${barcode}`,
      brand: (p.brands || '').trim().slice(0, 120),
      categoryId: cat.matched ? cat.categoryId : fallbackCat.main.id,
      subcategoryId: cat.matched ? (cat.subcategoryId || '') : (fallbackCat.sub ? fallbackCat.sub.id : ''),
      storeId: '',
      favoriteStoreId: '',
      normalPrice: null,
      imageUrl: sanitizeRemoteImageUrl(p.image_front_small_url),
      autoCategorized: cat.matched
    };
  }

  if (demo) {
    const { main, sub } = resolveCategoryHierarchy(demo.categoryId, demo.subcategoryId);
    return {
      found: true,
      source: 'catalog',
      barcode,
      name: demo.name,
      categoryId: main.id,
      subcategoryId: sub ? sub.id : '',
      storeId: '',
      favoriteStoreId: '',
      normalPrice: null,
      imageUrl: '',
      autoCategorized: true
    };
  }

  // Nicht erreichbar ist nicht dasselbe wie unbekannt
  if (facts.unreachable) return unknownResult(barcode, true);
  return (await lookupMusic(barcode)) || unknownResult(barcode);
}

function unknownResult(barcode, offline = false) {
  return {
    found: false,
    source: offline ? 'offline' : 'unknown',
    barcode,
    name: '',
    categoryId: 'sonstiges',
    subcategoryId: '',
    storeId: '',
    favoriteStoreId: '',
    normalPrice: null,
    imageUrl: '',
    autoCategorized: false
  };
}
