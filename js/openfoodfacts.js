import { detectCategory, resolveCategoryHierarchy } from './categories.js?v=56';
import { getProductPreferredDefaults } from './db.js?v=56';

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

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sucht einen Barcode:
 * 1. Lokal in deiner Produktdatenbank (sofort inkl. Foto, ★ Favoriten-Geschäft, Unterkategorie & eigenem Preis)
 * 2. Bei neuem Barcode: Open Food Facts für Produktname, Produktbild & automatische Haupt-/Unterkategorie
 */
export async function lookupBarcode(rawBarcode, getLocalProduct) {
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

  const offUrl = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_de,brands,categories_tags,categories,image_front_small_url,quantity`;
  const offData = await fetchJsonWithTimeout(offUrl, 4500);
  const demo = DEMO_MAP[barcode] || null;

  if (offData && offData.status === 1 && offData.product) {
    const p = offData.product;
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

    const fallbackCat = demo
      ? resolveCategoryHierarchy(demo.categoryId, demo.subcategoryId)
      : { main: { id: 'sonstiges' }, sub: null };

    return {
      found: true,
      source: 'openfoodfacts',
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

  return {
    found: false,
    source: 'unknown',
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
