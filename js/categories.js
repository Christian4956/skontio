/**
 * Universelle Ausgaben-Kategorisierung (Haupt- & Unterkategorien) für Lebensmittel & Non-Food.
 * 100 % abwärtskompatibel zu bestehenden Lebensmittel-Kategorie-IDs (obst-gemuese, milch-kaese, ...).
 * Nutzt Vektor-Icons aus icons.js und ruhige, kontraststarke Farbtöne für Light & Dark Mode.
 */

export const CATEGORIES = [
  {
    id: 'lebensmittel',
    label: 'Lebensmittel',
    icon: 'lebensmittel',
    color: '#288345',
    custom: false,
    subcategories: [
      'obst-gemuese',
      'milch-kaese',
      'brot-backwaren',
      'fleisch-fisch',
      'getraenke',
      'vorrat',
      'tiefkuehl',
      'snacks'
    ]
  },
  {
    id: 'drogerie',
    label: 'Drogerie & Haushalt',
    icon: 'drogerie',
    color: '#14818F',
    custom: false,
    subcategories: ['drogerie-pflege', 'haushalt-reinigung']
  },
  {
    id: 'elektronik',
    label: 'Elektronik & Technik',
    icon: 'elektronik',
    color: '#2B69C4',
    custom: false,
    subcategories: ['elektronik-zubehoer', 'elektronik-geraete']
  },
  {
    id: 'kleidung',
    label: 'Kleidung & Schuhe',
    icon: 'kleidung',
    color: '#BE3F7B',
    custom: false,
    subcategories: ['kleidung-alltag', 'kleidung-schuhe']
  },
  {
    id: 'wohnen',
    label: 'Wohnen & Baumarkt',
    icon: 'wohnen',
    color: '#B4602A',
    custom: false,
    subcategories: ['wohnen-einrichtung', 'wohnen-werkzeug', 'wohnen-garten']
  },
  {
    id: 'mobilitaet',
    label: 'Auto & Mobilität',
    icon: 'mobilitaet',
    color: '#55617F',
    custom: false,
    subcategories: ['mobilitaet-tanken', 'mobilitaet-zubehoer']
  },
  {
    id: 'freizeit',
    label: 'Freizeit & Hobby',
    icon: 'freizeit',
    color: '#CC4636',
    custom: false,
    subcategories: ['freizeit-hobby', 'freizeit-gastro']
  },
  {
    id: 'medien',
    label: 'Bücher, Musik & Filme',
    icon: 'medien',
    color: '#6A54B8',
    custom: false,
    subcategories: ['medien-buecher', 'medien-musik']
  },
  {
    id: 'kinder',
    label: 'Baby & Spielzeug',
    icon: 'kinder',
    color: '#A96500',
    custom: false,
    subcategories: ['kinder-baby', 'kinder-spielzeug']
  },
  {
    id: 'tier',
    label: 'Haustier',
    icon: 'tier',
    color: '#74721C',
    custom: false,
    subcategories: ['tier-futter', 'tier-zubehoer']
  },
  {
    id: 'gesundheit',
    label: 'Gesundheit & Apotheke',
    icon: 'gesundheit',
    color: '#0E8068',
    custom: false,
    subcategories: ['gesundheit-medikamente', 'gesundheit-vitamine']
  },
  {
    id: 'buero',
    label: 'Büro, Schule & Geschenke',
    icon: 'buero',
    color: '#4675A3',
    custom: false,
    subcategories: ['buero-schreibwaren', 'buero-geschenke']
  },
  {
    id: 'sonstiges',
    label: 'Sonstiges',
    icon: 'sonstiges',
    color: '#636366',
    custom: false,
    subcategories: []
  }
];

export const SUBCATEGORIES = [
  // Lebensmittel (alle bisherigen Kategorie-IDs bleiben erhalten)
  { id: 'obst-gemuese', parentId: 'lebensmittel', label: 'Obst & Gemüse', icon: 'obst-gemuese', color: '#1F8A52', custom: false },
  { id: 'milch-kaese', parentId: 'lebensmittel', label: 'Milch, Käse & Eier', icon: 'milch-kaese', color: '#C47D12', custom: false },
  { id: 'brot-backwaren', parentId: 'lebensmittel', label: 'Brot & Backwaren', icon: 'brot-backwaren', color: '#A85F2C', custom: false },
  { id: 'fleisch-fisch', parentId: 'lebensmittel', label: 'Fleisch, Wurst & Fisch', icon: 'fleisch-fisch', color: '#C03C3E', custom: false },
  { id: 'getraenke', parentId: 'lebensmittel', label: 'Getränke', icon: 'getraenke', color: '#1E72A8', custom: false },
  { id: 'vorrat', parentId: 'lebensmittel', label: 'Vorrat & Nudeln', icon: 'vorrat', color: '#6855A8', custom: false },
  { id: 'tiefkuehl', parentId: 'lebensmittel', label: 'Tiefkühl & Fertig', icon: 'tiefkuehl', color: '#158396', custom: false },
  { id: 'snacks', parentId: 'lebensmittel', label: 'Snacks & Süßes', icon: 'snacks', color: '#B0467A', custom: false },

  // Drogerie & Haushalt
  { id: 'drogerie-pflege', parentId: 'drogerie', label: 'Körperpflege & Hygiene', icon: 'drogerie', color: '#14818F', custom: false },
  { id: 'haushalt-reinigung', parentId: 'drogerie', label: 'Haushalt & Reinigung', icon: 'drogerie', color: '#14818F', custom: false },

  // Elektronik & Technik
  { id: 'elektronik-zubehoer', parentId: 'elektronik', label: 'Kabel & Zubehör', icon: 'elektronik', color: '#2B69C4', custom: false },
  { id: 'elektronik-geraete', parentId: 'elektronik', label: 'Geräte & Technik', icon: 'elektronik', color: '#2B69C4', custom: false },

  // Kleidung & Schuhe
  { id: 'kleidung-alltag', parentId: 'kleidung', label: 'Bekleidung & Alltag', icon: 'kleidung', color: '#BE3F7B', custom: false },
  { id: 'kleidung-schuhe', parentId: 'kleidung', label: 'Schuhe', icon: 'kleidung', color: '#BE3F7B', custom: false },

  // Wohnen & Baumarkt
  { id: 'wohnen-einrichtung', parentId: 'wohnen', label: 'Einrichtung & Deko', icon: 'wohnen', color: '#B4602A', custom: false },
  { id: 'wohnen-werkzeug', parentId: 'wohnen', label: 'Baumarkt & Werkzeug', icon: 'wohnen', color: '#B4602A', custom: false },
  { id: 'wohnen-garten', parentId: 'wohnen', label: 'Garten & Pflanzen', icon: 'wohnen', color: '#B4602A', custom: false },

  // Auto & Mobilität
  { id: 'mobilitaet-tanken', parentId: 'mobilitaet', label: 'Tanken & Laden', icon: 'mobilitaet', color: '#55617F', custom: false },
  { id: 'mobilitaet-zubehoer', parentId: 'mobilitaet', label: 'Auto, ÖPNV & Zubehör', icon: 'mobilitaet', color: '#55617F', custom: false },

  // Freizeit & Hobby
  { id: 'freizeit-hobby', parentId: 'freizeit', label: 'Hobby, Sport & Kultur', icon: 'freizeit', color: '#CC4636', custom: false },
  { id: 'freizeit-gastro', parentId: 'freizeit', label: 'Café & Gastronomie', icon: 'freizeit', color: '#CC4636', custom: false },

  { id: 'medien-buecher', parentId: 'medien', label: 'Bücher & Zeitschriften', icon: 'medien', color: '#6A54B8', custom: false },
  { id: 'medien-musik', parentId: 'medien', label: 'Musik, Filme & Games', icon: 'medien', color: '#6A54B8', custom: false },
  { id: 'kinder-baby', parentId: 'kinder', label: 'Baby', icon: 'kinder', color: '#A96500', custom: false },
  { id: 'kinder-spielzeug', parentId: 'kinder', label: 'Spielzeug', icon: 'kinder', color: '#A96500', custom: false },
  { id: 'tier-futter', parentId: 'tier', label: 'Futter', icon: 'tier', color: '#74721C', custom: false },
  { id: 'tier-zubehoer', parentId: 'tier', label: 'Streu & Zubehör', icon: 'tier', color: '#74721C', custom: false },
  { id: 'gesundheit-medikamente', parentId: 'gesundheit', label: 'Medikamente', icon: 'gesundheit', color: '#0E8068', custom: false },
  { id: 'gesundheit-vitamine', parentId: 'gesundheit', label: 'Vitamine & Verbandszeug', icon: 'gesundheit', color: '#0E8068', custom: false },
  { id: 'buero-schreibwaren', parentId: 'buero', label: 'Schreibwaren', icon: 'buero', color: '#4675A3', custom: false },
  { id: 'buero-geschenke', parentId: 'buero', label: 'Karten & Geschenke', icon: 'buero', color: '#4675A3', custom: false }
];

export const CUSTOM_CATEGORY_COLORS = [
  '#274C77',
  '#6B3F69',
  '#9E4431',
  '#255D6B',
  '#8C6239',
  '#475569'
];

const CUSTOM_CATS_KEY = 'skontio_custom_categories_v1';
const CUSTOM_SUBCATS_KEY = 'skontio_custom_subcategories_v1';

const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const SUBCATEGORY_MAP = Object.fromEntries(SUBCATEGORIES.map((s) => [s.id, s]));

function createUniqueSuffix() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().slice(0, 8);
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function isBuiltInId(id) {
  return Boolean(id && (CATEGORY_MAP[id] || SUBCATEGORY_MAP[id]));
}

function sanitizeColor(color, fallback = CUSTOM_CATEGORY_COLORS[0]) {
  return /^#[0-9a-f]{6}$/i.test(color || '') ? color : fallback;
}

// --- Eigene Hauptkategorien ---

export function getCustomCategories() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_CATS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const clean = [];
    for (const c of list) {
      const id = typeof c?.id === 'string' ? c.id.trim() : '';
      const label = typeof c?.label === 'string' ? c.label.trim().slice(0, 40) : '';
      if (!id || !label || isBuiltInId(id) || seen.has(id)) continue;
      seen.add(id);
      clean.push({
        id,
        label,
        icon: 'tag',
        color: sanitizeColor(c.color),
        custom: true,
        subcategories: []
      });
    }
    return clean;
  } catch {
    return [];
  }
}

function saveCustomCategories(list) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(CUSTOM_CATS_KEY, JSON.stringify(list));
}

export function getAllCategories() {
  return [...getCustomCategories(), ...CATEGORIES];
}

export function addCustomCategory(rawLabel, color = CUSTOM_CATEGORY_COLORS[0]) {
  const label = String(rawLabel || '').trim().slice(0, 40);
  if (!label) return null;

  // Prüfen, ob Name schon existiert (eigene oder eingebaute Hauptkategorie)
  const existing = getAllCategories().find((c) => c.label.toLowerCase() === label.toLowerCase());
  if (existing) return existing;

  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const safeColor = sanitizeColor(color);

  const created = {
    id: `custom-cat-${slug || 'kat'}-${createUniqueSuffix()}`,
    label,
    icon: 'tag',
    color: safeColor,
    custom: true,
    subcategories: []
  };

  const list = getCustomCategories();
  list.unshift(created);
  saveCustomCategories(list);
  return created;
}

export function deleteCustomCategory(id) {
  if (!id || isBuiltInId(id)) return;
  const list = getCustomCategories().filter((c) => c.id !== id);
  saveCustomCategories(list);
}

/**
 * Stellt eine zuvor gelöschte eigene Hauptkategorie mit ihrer exakten ID wieder her (für Rückgängig).
 */
export function restoreCustomCategory(cat) {
  const id = typeof cat?.id === 'string' ? cat.id.trim() : '';
  const label = typeof cat?.label === 'string' ? cat.label.trim().slice(0, 40) : '';
  if (!id || !label || isBuiltInId(id)) return null;

  const list = getCustomCategories();
  const existing = list.find((c) => c.id === id);
  if (existing) return existing;

  const restored = {
    id,
    label,
    icon: 'tag',
    color: sanitizeColor(cat.color),
    custom: true,
    subcategories: []
  };
  list.unshift(restored);
  saveCustomCategories(list);
  return restored;
}

/**
 * Führt importierte eigene Hauptkategorien ohne Duplikate zusammen.
 * Optionales `idMap` (Map) zeichnet Umbenennungen auf (eingehende ID -> lokale ID),
 * damit importierte Einträge & Produkte nicht verwaist landen.
 */
export function mergeCustomCategories(incoming = [], { idMap } = {}) {
  if (!Array.isArray(incoming) || !incoming.length) return 0;
  const current = getCustomCategories();
  const allCurrent = [...current, ...CATEGORIES];
  const byId = new Map(allCurrent.map((c) => [c.id, c]));
  const byLabel = new Map(allCurrent.map((c) => [c.label.toLowerCase(), c]));
  let added = 0;

  for (const c of incoming) {
    const label = typeof c?.label === 'string' ? c.label.trim().slice(0, 40) : '';
    const id = typeof c?.id === 'string' ? c.id.trim() : '';
    if (!label || !id) continue;

    // Eingebaute IDs niemals mit eigenen überschreiben
    if (isBuiltInId(id)) continue;

    if (byId.has(id)) {
      if (idMap instanceof Map) idMap.set(id, id);
      continue;
    }

    const labelMatch = byLabel.get(label.toLowerCase());
    if (labelMatch) {
      if (idMap instanceof Map) idMap.set(id, labelMatch.id);
      continue;
    }

    const created = {
      id,
      label,
      icon: 'tag',
      color: sanitizeColor(c.color),
      custom: true,
      subcategories: []
    };
    current.push(created);
    byId.set(id, created);
    byLabel.set(label.toLowerCase(), created);
    if (idMap instanceof Map) idMap.set(id, id);
    added += 1;
  }

  if (added > 0) saveCustomCategories(current);
  return added;
}

// --- Eigene Unterkategorien ---

export function getCustomSubcategories() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_SUBCATS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];

    const mainMap = new Map(getAllCategories().map((c) => [c.id, c]));
    const seen = new Set();
    const clean = [];

    for (const s of list) {
      const id = typeof s?.id === 'string' ? s.id.trim() : '';
      const parentId = typeof s?.parentId === 'string' ? s.parentId.trim() : '';
      const label = typeof s?.label === 'string' ? s.label.trim().slice(0, 40) : '';
      if (!id || !parentId || !label || isBuiltInId(id) || seen.has(id)) continue;
      seen.add(id);
      const parent = mainMap.get(parentId);
      clean.push({
        id,
        parentId,
        label,
        icon: 'tag',
        color: sanitizeColor(s.color, parent?.color || CUSTOM_CATEGORY_COLORS[0]),
        custom: true
      });
    }
    return clean;
  } catch {
    return [];
  }
}

function saveCustomSubcategories(list) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(CUSTOM_SUBCATS_KEY, JSON.stringify(list));
}

export function getAllSubcategories() {
  return [...getCustomSubcategories(), ...SUBCATEGORIES];
}

export function getSubcategory(subId) {
  if (!subId) return null;
  if (SUBCATEGORY_MAP[subId]) return SUBCATEGORY_MAP[subId];
  return getCustomSubcategories().find((s) => s.id === subId) || null;
}

export function getSubcategoriesFor(parentId) {
  if (!parentId) return [];
  const main = getCategory(parentId);
  const targetId = main?.id || parentId;
  const customSubs = getCustomSubcategories().filter((s) => s.parentId === targetId);
  const builtInSubs = SUBCATEGORIES.filter((s) => s.parentId === targetId);
  return [...customSubs, ...builtInSubs];
}

export function addCustomSubcategory(parentId, rawLabel) {
  const label = String(rawLabel || '').trim().slice(0, 40);
  if (!label || !parentId) return null;

  const parent = getCategory(parentId);
  if (!parent) return null;

  // Prüfen, ob Unterkategorie mit gleichem Namen unter dieser Hauptkategorie schon existiert
  const existing = getSubcategoriesFor(parent.id).find(
    (s) => s.label.toLowerCase() === label.toLowerCase()
  );
  if (existing) return existing;

  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);

  const created = {
    id: `custom-sub-${slug || 'unter'}-${createUniqueSuffix()}`,
    parentId: parent.id,
    label,
    icon: 'tag',
    color: parent.color || CUSTOM_CATEGORY_COLORS[0],
    custom: true
  };

  const list = getCustomSubcategories();
  list.unshift(created);
  saveCustomSubcategories(list);
  return created;
}

export function deleteCustomSubcategory(subId) {
  if (!subId || isBuiltInId(subId)) return;
  const list = getCustomSubcategories().filter((s) => s.id !== subId);
  saveCustomSubcategories(list);
}

export function restoreCustomSubcategory(sub) {
  const id = typeof sub?.id === 'string' ? sub.id.trim() : '';
  const parentId = typeof sub?.parentId === 'string' ? sub.parentId.trim() : '';
  const label = typeof sub?.label === 'string' ? sub.label.trim().slice(0, 40) : '';
  if (!id || !parentId || !label || isBuiltInId(id)) return null;

  const list = getCustomSubcategories();
  const existing = list.find((s) => s.id === id);
  if (existing) return existing;

  const parent = getCategory(parentId);
  const restored = {
    id,
    parentId: parent?.id || parentId,
    label,
    icon: 'tag',
    color: sanitizeColor(sub.color, parent?.color || CUSTOM_CATEGORY_COLORS[0]),
    custom: true
  };
  list.unshift(restored);
  saveCustomSubcategories(list);
  return restored;
}

/**
 * Führt importierte eigene Unterkategorien ohne Duplikate zusammen.
 * Remappt parentId über optionales `parentIdMap` und speichert ID-Mappings in `idMap`.
 */
export function mergeCustomSubcategories(list = [], { idMap, parentIdMap } = {}) {
  if (!Array.isArray(list) || !list.length) return 0;
  const current = getCustomSubcategories();
  const allMainIds = new Set(getAllCategories().map((c) => c.id));
  const allCurrentSubs = [...current, ...SUBCATEGORIES];

  const byId = new Map(allCurrentSubs.map((s) => [s.id, s]));
  const byParentAndLabel = new Map(
    allCurrentSubs.map((s) => [`${s.parentId}::${s.label.toLowerCase()}`, s])
  );
  let added = 0;

  for (const s of list) {
    const id = typeof s?.id === 'string' ? s.id.trim() : '';
    const rawParent = typeof s?.parentId === 'string' ? s.parentId.trim() : '';
    const label = typeof s?.label === 'string' ? s.label.trim().slice(0, 40) : '';
    if (!id || !rawParent || !label) continue;
    if (isBuiltInId(id)) continue;

    const remappedParent = (parentIdMap instanceof Map && parentIdMap.get(rawParent)) || rawParent;
    const parentId = allMainIds.has(remappedParent)
      ? remappedParent
      : getCategory(remappedParent).id;

    if (byId.has(id)) {
      if (idMap instanceof Map) idMap.set(id, id);
      continue;
    }

    const labelKey = `${parentId}::${label.toLowerCase()}`;
    const existingMatch = byParentAndLabel.get(labelKey);
    if (existingMatch) {
      if (idMap instanceof Map) idMap.set(id, existingMatch.id);
      continue;
    }

    const parent = getCategory(parentId);
    const created = {
      id,
      parentId,
      label,
      icon: 'tag',
      color: sanitizeColor(s.color, parent?.color || CUSTOM_CATEGORY_COLORS[0]),
      custom: true
    };
    current.push(created);
    byId.set(id, created);
    byParentAndLabel.set(labelKey, created);
    if (idMap instanceof Map) idMap.set(id, id);
    added += 1;
  }

  if (added > 0) saveCustomSubcategories(current);
  return added;
}

// --- Hierarchie-Auflösung & Abwärtskompatibilität ---

/**
 * Löst Haupt- und Unterkategorie zuverlässig auf – inklusive aller alten Lebensmittel-IDs.
 * Beispiel: resolveCategoryHierarchy('milch-kaese') -> { main: lebensmittel, sub: milch-kaese }.
 */
export function resolveCategoryHierarchy(categoryId, subcategoryId = '') {
  const customMains = getCustomCategories();
  const findMain = (id) => {
    if (!id) return null;
    if (CATEGORY_MAP[id]) return CATEGORY_MAP[id];
    return customMains.find((c) => c.id === id) || null;
  };

  const rawCatId = typeof categoryId === 'string' ? categoryId.trim() : '';
  const rawSubId = typeof subcategoryId === 'string' ? subcategoryId.trim() : '';

  // 1. Direkter Treffer auf eine Hauptkategorie (eingebaut oder eigen)
  const directMain = findMain(rawCatId);
  if (directMain) {
    const explicitSub = rawSubId ? getSubcategory(rawSubId) : null;
    const validSub = explicitSub && explicitSub.parentId === directMain.id ? explicitSub : null;
    return { main: directMain, sub: validSub };
  }

  // 2. Alte Kategorie-ID oder Unterkategorie-ID als categoryId (z. B. 'milch-kaese')
  if (rawCatId) {
    const legacySub = getSubcategory(rawCatId);
    if (legacySub) {
      const parentMain = findMain(legacySub.parentId) || CATEGORY_MAP.sonstiges;
      const explicitSub = rawSubId ? getSubcategory(rawSubId) : null;
      const resolvedSub =
        explicitSub && explicitSub.parentId === parentMain.id
          ? explicitSub
          : (legacySub.parentId === parentMain.id ? legacySub : null);
      return { main: parentMain, sub: resolvedSub };
    }
  }

  // 3. Fallback: Nur subcategoryId vorhanden
  if (rawSubId) {
    const fallbackSub = getSubcategory(rawSubId);
    if (fallbackSub) {
      const parentMain = findMain(fallbackSub.parentId) || CATEGORY_MAP.sonstiges;
      return {
        main: parentMain,
        sub: fallbackSub.parentId === parentMain.id ? fallbackSub : null
      };
    }
  }

  return { main: CATEGORY_MAP.sonstiges, sub: null };
}

/**
 * Löst eine Kategorie-ID auf die zugehörige Hauptkategorie auf.
 * Alte Lebensmittel-IDs (z. B. 'obst-gemuese', 'milch-kaese') werden sauber auf 'lebensmittel' abgebildet.
 */
export function getCategory(id) {
  if (!id) return CATEGORY_MAP.sonstiges;
  if (CATEGORY_MAP[id]) return CATEGORY_MAP[id];

  const custom = getCustomCategories().find((c) => c.id === id);
  if (custom) return custom;

  const sub = getSubcategory(id);
  if (sub) {
    return CATEGORY_MAP[sub.parentId]
      || getCustomCategories().find((c) => c.id === sub.parentId)
      || CATEGORY_MAP.sonstiges;
  }

  return CATEGORY_MAP.sonstiges;
}

// --- Automatische Kategorisierung (Lebensmittel + Non-Food) ---

const OFF_TAG_RULES = [
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'snacks',
    tags: [
      'snacks', 'sweet-snacks', 'chocolates', 'candies', 'biscuits', 'chips',
      'confectioneries', 'gummy', 'hazelnut-spreads', 'chocolate-spreads',
      'suesswaren', 'schokolade', 'knabberartikel', 'kekse', 'gummibaerchen', 'aufstriche'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'getraenke',
    tags: [
      'beverages', 'waters', 'sodas', 'juices', 'beers', 'wines', 'coffees', 'teas',
      'energy-drinks', 'plant-based-beverages', 'oat-milks', 'getraenke', 'limonaden',
      'saefte', 'wasser', 'bier', 'kaffee', 'tee', 'haferdrinks'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'tiefkuehl',
    tags: [
      'frozen-foods', 'ice-creams', 'frozen-pizzas', 'frozen-vegetables',
      'tiefkuehlkost', 'speiseeis', 'pizza', 'fertiggerichte', 'meals'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'milch-kaese',
    tags: [
      'dairies', 'milks', 'cheeses', 'yogurts', 'butters', 'creams', 'eggs',
      'milchprodukte', 'kaese', 'joghurt', 'butter', 'quark', 'sahne', 'eier'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'fleisch-fisch',
    tags: [
      'meats', 'poultry', 'seafood', 'fishes', 'sausages', 'hams', 'cold-cuts',
      'fleisch', 'wurst', 'fisch', 'gefluegel', 'schinken', 'salami'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'brot-backwaren',
    tags: [
      'breads', 'bakery', 'pastries', 'rolls', 'croissants', 'cakes', 'toasts',
      'brot', 'backwaren', 'broetchen', 'kuchen', 'gebaeck'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'obst-gemuese',
    tags: [
      'fruits', 'vegetables', 'fresh-fruits', 'fresh-vegetables', 'salads',
      'obst', 'gemuese', 'fruechte', 'salate'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'vorrat',
    tags: [
      'pastas', 'rices', 'cereals', 'flours', 'sauces', 'canned-foods', 'oils',
      'spices', 'jams', 'honeys', 'mueslis', 'breakfast-cereals', 'spreads',
      'nudeln', 'reis', 'mehl', 'konserven', 'sossen', 'muesli', 'oel', 'gewuerze'
    ]
  },
  {
    categoryId: 'drogerie',
    subcategoryId: 'drogerie-pflege',
    tags: ['personal-care', 'hygiene', 'soaps', 'shampoos', 'cosmetics', 'drogerie']
  },
  {
    categoryId: 'drogerie',
    subcategoryId: 'haushalt-reinigung',
    tags: ['cleaning', 'detergents', 'household', 'haushalt', 'waschmittel', 'spuelmittel', 'toilettenpapier']
  }
];

// Spezifischere Non-Food-Regeln stehen bewusst vor breiteren Lebensmittel-Stämmen (z. B. Motoröl vor Öl, Kaffeemaschine vor Kaffee).
const KEYWORD_RULES = [
  // Kein Geschirr, obwohl „Tasse“ drinsteckt
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'brot-backwaren',
    words: ['tassenkuchen', 'mug cake', 'backmischung']
  },
  // Haustier zuerst: „Katzenfutter Lachs“ ist kein Fisch
  {
    categoryId: 'tier',
    subcategoryId: 'tier-futter',
    words: ['hundefutter', 'katzenfutter', 'nassfutter', 'trockenfutter', 'tierfutter', 'vogelfutter', 'fischfutter', 'kaninchenfutter', 'hundesnack', 'katzensnack', 'kauknochen', 'leckerli', 'whiskas', 'pedigree', 'sheba', 'felix katze', 'royal canin']
  },
  {
    categoryId: 'tier',
    subcategoryId: 'tier-zubehoer',
    words: ['katzenstreu', 'tierstreu', 'hundeleine', 'hundebett', 'halsband', 'kratzbaum', 'hundekotbeutel', 'aquarium', 'katzenklo', 'haustier']
  },
  {
    categoryId: 'kinder',
    subcategoryId: 'kinder-baby',
    words: ['windel', 'pampers', 'feuchttücher', 'babybrei', 'babynahrung', 'babymilch', 'folgemilch', 'schnuller', 'babyflasche', 'kinderwagen', 'strampler', 'baby']
  },
  {
    categoryId: 'kinder',
    subcategoryId: 'kinder-spielzeug',
    words: ['lego', 'playmobil', 'spielzeug', 'kuscheltier', 'puppe', 'puppenhaus', 'puzzle', 'brettspiel', 'kartenspiel', 'tonie', 'hot wheels', 'barbie', 'ravensburger']
  },
  {
    categoryId: 'gesundheit',
    subcategoryId: 'gesundheit-medikamente',
    words: ['ibuprofen', 'paracetamol', 'aspirin', 'nasenspray', 'hustensaft', 'halstabletten', 'schmerztabletten', 'medikament', 'rezeptgebühr', 'apotheke']
  },
  {
    categoryId: 'gesundheit',
    subcategoryId: 'gesundheit-vitamine',
    words: ['vitamin d', 'vitamin c', 'vitamin b', 'multivitamin tabletten', 'brausetabletten', 'magnesium', 'omega-3', 'pflaster', 'verband', 'fieberthermometer', 'nahrungsergänzung']
  },
  {
    categoryId: 'medien',
    subcategoryId: 'medien-buecher',
    words: ['taschenbuch', 'kochbuch', 'kinderbuch', 'hörbuch', 'buch', 'roman', 'zeitschrift', 'zeitung', 'comic', 'manga']
  },
  {
    categoryId: 'medien',
    subcategoryId: 'medien-musik',
    words: ['schallplatte', 'vinyl', 'blu-ray', 'dvd', 'cd', 'videospiel', 'ps5 spiel', 'switch spiel']
  },
  {
    categoryId: 'buero',
    subcategoryId: 'buero-schreibwaren',
    words: ['kugelschreiber', 'bleistift', 'buntstift', 'filzstift', 'fineliner', 'textmarker', 'füller', 'tintenpatrone', 'radiergummi', 'collegeblock', 'schulheft', 'notizbuch', 'druckerpapier', 'kopierpapier', 'briefumschlag', 'aktenordner', 'klebestift', 'geodreieck', 'schreibwaren']
  },
  {
    categoryId: 'buero',
    subcategoryId: 'buero-geschenke',
    words: ['geschenkpapier', 'geburtstagskarte', 'grußkarte', 'glückwunschkarte', 'geschenkkarte', 'gutschein', 'briefmarke']
  },
  {
    categoryId: 'wohnen',
    subcategoryId: 'wohnen-garten',
    words: ['blumenerde', 'pflanzenerde', 'dünger', 'gartenschlauch', 'gießkanne', 'rasenmäher', 'rasensamen', 'blumensamen', 'heckenschere', 'grillkohle', 'zimmerpflanze', 'blumenstrauß']
  },
  // Auto & Mobilität
  {
    categoryId: 'mobilitaet',
    subcategoryId: 'mobilitaet-tanken',
    words: [
      'super e10', 'super e5', 'super plus', 'diesel', 'benzin', 'kraftstoff', 'tanken',
      'tankstelle', 'autogas', 'adblue', 'ladestation', 'schnellladen', 'ladestrom',
      'e10', 'e5', 'lpg'
    ]
  },
  {
    categoryId: 'mobilitaet',
    subcategoryId: 'mobilitaet-zubehoer',
    words: [
      'scheibenwischer', 'scheibenfrostschutz', 'frostschutz', 'motoröl', 'motoroel', 'kühlmittel',
      'waschanlage', 'autowäsche', 'parkschein', 'parkhaus', 'parkgebühr', 'maut', 'vignette',
      'autoreifen', 'winterreifen', 'sommerreifen', 'fahrradschlauch', 'fahrradschloss', 'fahrrad',
      'bahnticket', 'fahrkarte', 'deutschlandticket', 'monatskarte', 'db ticket', 'öpnv',
      'straßenbahn', 'busfahrkarte', 'taxi', 'werkstatt', 'tüv', 'kfz'
    ]
  },

  // Elektronik & Technik
  {
    categoryId: 'elektronik',
    subcategoryId: 'elektronik-zubehoer',
    words: [
      'usb-c', 'usb', 'ladekabel', 'datenkabel', 'hdmi', 'adapter', 'netzteil', 'ladegerät',
      'powerbank', 'batterie', 'batterien', 'knopfzelle', 'akku', 'speicherkarte', 'sd-karte',
      'microsd', 'steckerleiste', 'verlängerungskabel', 'handyhülle', 'schutzhülle', 'panzerglas',
      'mauspad', 'druckerpatrone', 'toner', 'patrone'
    ]
  },
  {
    categoryId: 'elektronik',
    subcategoryId: 'elektronik-geraete',
    words: [
      'kopfhörer', 'airpods', 'headset', 'lautsprecher', 'bluetooth', 'smartphone', 'iphone',
      'tablet', 'ipad', 'laptop', 'macbook', 'notebook', 'monitor', 'bildschirm', 'tastatur',
      'computermaus', 'drucker', 'fernseher', 'smart-tv', 'konsole', 'playstation', 'nintendo',
      'kamera', 'smartwatch', 'router', 'festplatte', 'ssd', 'kaffeemaschine', 'staubsauger',
      'haartrockner', 'föhn', 'rasierapparat', 'mikrowelle', 'wasserkocher', 'toaster', 'elektronik'
    ]
  },

  // Kleidung & Schuhe
  {
    categoryId: 'kleidung',
    subcategoryId: 'kleidung-schuhe',
    words: [
      'sneaker', 'turnschuh', 'laufschuh', 'schuhe', 'schuh', 'stiefel', 'stiefelette',
      'sandale', 'sandalen', 'hausschuh', 'pantoffel', 'loafer', 'pumps', 'einlegesohle', 'schnürsenkel'
    ]
  },
  {
    categoryId: 'kleidung',
    subcategoryId: 'kleidung-alltag',
    words: [
      't-shirt', 'shirt', 'pullover', 'hoodie', 'sweatshirt', 'jacke', 'mantel', 'parka',
      'jeans', 'hose', 'jogginghose', 'shorts', 'kleid', 'rock', 'bluse', 'hemd', 'socken',
      'strümpfe', 'strumpfhose', 'unterhose', 'boxershorts', 'unterwäsche', 'bh', 'pyjama',
      'schlafanzug', 'mütze', 'schal', 'handschuhe', 'gürtel', 'cap', 'kappe', 'rucksack',
      'handtasche', 'bekleidung', 'kleidung'
    ]
  },

  // Wohnen & Baumarkt
  {
    categoryId: 'wohnen',
    subcategoryId: 'wohnen-werkzeug',
    words: [
      'schraube', 'schrauben', 'dübel', 'bohrer', 'akkuschrauber', 'bohrmaschine', 'hammer',
      'zange', 'schraubendreher', 'schraubenzieher', 'säge', 'wasserwaage', 'zollstock',
      'maßband', 'wandfarbe', 'holzfarbe', 'lackfarbe', 'pinsel', 'farbrolle', 'malerkrepp',
      'klebeband', 'silikon', 'spachtel', 'schleifpapier', 'holzleim', 'sekundenkleber',
      'glühbirne', 'leuchtmittel', 'led', 'blumenerde', 'pflanzenerde', 'dünger',
      'gartenschlauch', 'baumarkt', 'werkzeug'
    ]
  },
  {
    categoryId: 'wohnen',
    subcategoryId: 'wohnen-einrichtung',
    words: [
      'kissen', 'wolldecke', 'bettwäsche', 'spannbettlaken', 'handtuch', 'duschtuch',
      'vorhang', 'gardine', 'teppich', 'lampe', 'leuchte', 'duftkerze', 'teelicht', 'kerze',
      'vase', 'blumentopf', 'übertopf', 'bilderrahmen', 'spiegel', 'regal', 'stuhl',
      'schrank', 'kommode', 'matratze', 'bratpfanne', 'pfanne', 'kochtopf', 'küchenmesser',
      'geschirr', 'teller', 'tasse', 'trinkglas', 'aufbewahrungsbox', 'kleiderbügel',
      'wäschekorb', 'deko', 'einrichtung'
    ]
  },

  // Drogerie & Haushalt
  {
    categoryId: 'drogerie',
    subcategoryId: 'drogerie-pflege',
    words: [
      'duschgel', 'shampoo', 'haarspülung', 'haarfarbe', 'seife', 'handseife', 'zahnpasta',
      'zahnbürste', 'mundspülung', 'deo', 'deodorant', 'sonnencreme', 'handcreme', 'gesichtscreme',
      'bodylotion', 'lotion', 'creme', 'rasierer', 'rasierklinge', 'windel', 'windeln',
      'tampon', 'slipeinlage', 'taschentuch', 'taschentücher', 'kosmetik', 'parfüm', 'parfum',
      'lippenbalsam', 'pflaster', 'ibuprofen', 'nasenspray', 'apotheke', 'hygiene', 'körperpflege'
    ]
  },
  {
    categoryId: 'drogerie',
    subcategoryId: 'haushalt-reinigung',
    words: [
      'toilettenpapier', 'klopapier', 'küchenrolle', 'zewa', 'spülmittel', 'spültabs',
      'geschirrspül', 'waschmittel', 'weichspüler', 'reiniger', 'allzweckreiniger',
      'glasreiniger', 'wc-reiniger', 'badreiniger', 'müllbeutel', 'alufolie', 'backpapier',
      'frischhaltefolie', 'schwamm', 'putzlappen', 'entkalker', 'haushalt'
    ]
  },

  // Freizeit & Hobby
  {
    categoryId: 'freizeit',
    subcategoryId: 'freizeit-gastro',
    words: [
      'restaurant', 'bistro', 'café', 'cafe', 'imbiss', 'döner', 'kebap', 'currywurst',
      'sushi', 'pizzeria', 'trattoria', 'eisdiele', 'coffee to go', 'latte macchiato',
      'flat white', 'trinkgeld', 'mittagstisch', 'lieferando', 'gastronomie'
    ]
  },
  {
    categoryId: 'freizeit',
    subcategoryId: 'freizeit-hobby',
    words: [
      'kino', 'kinoticket', 'konzert', 'theater', 'museum', 'eintrittskarte', 'eintritt',
      'schwimmbad', 'therme', 'sauna', 'fitnessstudio', 'fitness', 'gym', 'yoga', 'hantel',
      'fußball', 'tennis', 'camping', 'zelt', 'schlafsack', 'ski', 'gitarre', 'basteln', 'hobby', 'freizeit'
    ]
  },

  // Lebensmittel (alle 8 Unterkategorien)
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'obst-gemuese',
    words: [
      'apfel', 'äpfel', 'banane', 'birne', 'orange', 'mandarine', 'zitrone', 'traube',
      'erdbeere', 'himbeere', 'blaubeere', 'heidelbeere', 'kiwi', 'mango', 'avocado',
      'melone', 'kirsche', 'pfirsich', 'tomate', 'gurke', 'paprika', 'karotte', 'möhre',
      'kartoffel', 'zwiebel', 'knoblauch', 'salat', 'spinat', 'brokkoli', 'blumenkohl',
      'zucchini', 'aubergine', 'champignon', 'pilz', 'lauch', 'sellerie', 'kohl', 'obst', 'gemüse'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'milch-kaese',
    words: [
      'h-milch', 'h-mlc', 'vollmilch', 'milch', 'käse', 'kaese', 'gouda', 'emmentaler',
      'mozzarella', 'parmesan', 'feta', 'frischkäse', 'butter', 'kerrygold', 'margarine',
      'joghurt', 'skyr', 'quark', 'sahne', 'schmand', 'creme fraiche', 'kefir', 'buttermilch',
      'eier', 'ei', 'pudding', 'weihenstephan'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'brot-backwaren',
    words: [
      'brot', 'brötchen', 'semmel', 'brezel', 'croissant', 'toast', 'baguette', 'ciabatta',
      'laugen', 'kuchen', 'torte', 'muffin', 'donut', 'berliner', 'hefezopf', 'knäckebrot', 'wrap'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'fleisch-fisch',
    words: [
      'fleisch', 'hackfleisch', 'hähnchen', 'hühnchen', 'pute', 'rind', 'schwein', 'steak',
      'schnitzel', 'wurst', 'würstchen', 'bratwurst', 'salami', 'schinken', 'speck', 'bacon',
      'leberwurst', 'lyoner', 'fisch', 'lachs', 'thunfisch', 'forelle', 'garnele', 'hering', 'matjes'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'getraenke',
    words: [
      'wasser', 'mineralwasser', 'sprudel', 'cola', 'fanta', 'sprite', 'mezzo', 'spezi', 'limo',
      'saft', 'apfelsaft', 'orangensaft', 'schorle', 'eistee', 'bier', 'pils', 'weizen', 'wein',
      'sekt', 'prosecco', 'energy', 'red bull', 'monster', 'kaffee', 'espresso', 'cappuccino',
      'tee', 'haferdrink', 'hafermilch', 'mandeldrink', 'sojadrink', 'alpro', 'oatly', 'smoothie'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'tiefkuehl',
    words: [
      'tiefkühl', 'tk', 'pizza', 'pommes', 'fischstäbchen', 'speiseeis', 'eiscreme',
      'magnum', 'ben & jerry', 'lasagne', 'rahmspinat', 'tk-gemüse', 'fertiggericht'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'snacks',
    words: [
      'schokolade', 'ritter sport', 'milka', 'lindt', 'kinder', 'hanuta', 'duplo', 'knoppers',
      'nutella', 'haribo', 'gummibär', 'lakritz', 'bonbon', 'keks', 'oreo', 'leibniz',
      'chips', 'flips', 'salzstangen', 'nüsse', 'erdnüsse', 'cashew', 'pistazie', 'popcorn', 'riegel', 'süß'
    ]
  },
  {
    categoryId: 'lebensmittel',
    subcategoryId: 'vorrat',
    words: [
      'nudel', 'spaghetti', 'penne', 'fusilli', 'barilla', 'reis', 'mehl', 'zucker', 'salz',
      'pfeffer', 'gewürz', 'olivenöl', 'rapsöl', 'sonnenblumenöl', 'öl', 'essig', 'tomatenmark',
      'passierte', 'pesto', 'soße', 'sauce', 'ketchup', 'senf', 'mayo', 'müsli', 'haferflocken',
      'cornflakes', 'marmelade', 'konfitüre', 'honig', 'linsen', 'bohnen', 'kichererbsen', 'mais',
      'dose', 'brühe'
    ]
  }
];

const SHORT_BOUNDARY_WORDS = new Set([
  'ei', 'öl', 'tee', 'tk', 'e5', 'e10', 'lpg', 'usb', 'ssd', 'led', 'bh', 'cap', 'ski', 'gym', 'weizen', 'buch', 'roman', 'füller', 'verband', 'puppe', 'baby', 'manga', 'tüv', 'kfz', 'deo', 'bar'
]);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(haystack, word) {
  if (!word) return false;
  if (SHORT_BOUNDARY_WORDS.has(word) || word.length <= 3) {
    const re = new RegExp(`(?:^|[^a-z0-9äöüß])${escapeRegex(word)}(?:$|[^a-z0-9äöüß])`, 'i');
    return re.test(haystack);
  }
  return haystack.includes(word);
}

export function detectCategory({ name = '', categoriesTags = [], categoriesText = '' } = {}) {
  const lowerName = String(name || '').toLowerCase().trim();

  if (lowerName) {
    for (const rule of KEYWORD_RULES) {
      if (rule.words.some((w) => matchesKeyword(lowerName, w))) {
        return {
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
          matched: true
        };
      }
    }
  }

  const tagHaystack = [
    ...(Array.isArray(categoriesTags) ? categoriesTags.map((t) => String(t || '').toLowerCase()) : []),
    String(categoriesText || '').toLowerCase()
  ].join(' ');

  if (tagHaystack.trim()) {
    for (const rule of OFF_TAG_RULES) {
      if (rule.tags.some((tag) => tagHaystack.includes(tag))) {
        return {
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
          matched: true
        };
      }
    }
  }

  return { categoryId: 'sonstiges', subcategoryId: '', matched: false };
}
