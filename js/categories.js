/**
 * Automatische Kategorisierung für Lebensmittel & Einkäufe.
 * Nutzt Vektor-Icons aus icons.js und harmonische Markt-Farbtöne für Light & Dark Mode.
 */

export const CATEGORIES = [
  { id: 'obst-gemuese', label: 'Obst & Gemüse', icon: 'obst-gemuese', color: '#1F8A52', custom: false },
  { id: 'milch-kaese', label: 'Milch, Käse & Eier', icon: 'milch-kaese', color: '#C47D12', custom: false },
  { id: 'brot-backwaren', label: 'Brot & Backwaren', icon: 'brot-backwaren', color: '#A85F2C', custom: false },
  { id: 'fleisch-fisch', label: 'Fleisch, Wurst & Fisch', icon: 'fleisch-fisch', color: '#C03C3E', custom: false },
  { id: 'getraenke', label: 'Getränke', icon: 'getraenke', color: '#1E72A8', custom: false },
  { id: 'vorrat', label: 'Vorrat & Nudeln', icon: 'vorrat', color: '#6855A8', custom: false },
  { id: 'tiefkuehl', label: 'Tiefkühl & Fertig', icon: 'tiefkuehl', color: '#158396', custom: false },
  { id: 'snacks', label: 'Snacks & Süßes', icon: 'snacks', color: '#B0467A', custom: false },
  { id: 'drogerie', label: 'Drogerie & Haushalt', icon: 'drogerie', color: '#4A6E75', custom: false },
  { id: 'sonstiges', label: 'Sonstiges', icon: 'sonstiges', color: '#586B64', custom: false }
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
const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export function getCustomCategories() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_CATS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((c) => c && typeof c.id === 'string' && typeof c.label === 'string' && c.label.trim())
      .map((c) => ({
        id: c.id,
        label: c.label.trim(),
        icon: 'tag',
        color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : CUSTOM_CATEGORY_COLORS[0],
        custom: true
      }));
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

  // Prüfen, ob Name schon existiert (eigene oder automatische)
  const existing = getAllCategories().find((c) => c.label.toLowerCase() === label.toLowerCase());
  if (existing) return existing;

  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const safeColor = /^#[0-9a-f]{6}$/i.test(color || '') ? color : CUSTOM_CATEGORY_COLORS[0];

  const created = {
    id: `custom-cat-${slug || 'kat'}-${Date.now().toString(36)}`,
    label,
    icon: 'tag',
    color: safeColor,
    custom: true
  };

  const list = getCustomCategories();
  list.unshift(created);
  saveCustomCategories(list);
  return created;
}

export function deleteCustomCategory(id) {
  const list = getCustomCategories().filter((c) => c.id !== id);
  saveCustomCategories(list);
}

export function mergeCustomCategories(incoming = []) {
  if (!Array.isArray(incoming) || !incoming.length) return 0;
  const current = getCustomCategories();
  const byId = new Set(current.map((c) => c.id));
  const byLabel = new Set(getAllCategories().map((c) => c.label.toLowerCase()));
  let added = 0;

  for (const c of incoming) {
    const label = typeof c?.label === 'string' ? c.label.trim().slice(0, 40) : '';
    const id = typeof c?.id === 'string' ? c.id.trim() : '';
    if (!label || !id || byId.has(id) || byLabel.has(label.toLowerCase())) continue;
    current.push({
      id,
      label,
      icon: 'tag',
      color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : CUSTOM_CATEGORY_COLORS[0],
      custom: true
    });
    byId.add(id);
    byLabel.add(label.toLowerCase());
    added += 1;
  }

  if (added > 0) saveCustomCategories(current);
  return added;
}

export function getCategory(id) {
  if (id) {
    const custom = getCustomCategories().find((c) => c.id === id);
    if (custom) return custom;
  }
  return CATEGORY_MAP[id] || CATEGORY_MAP.sonstiges;
}

const OFF_TAG_RULES = [
  {
    id: 'snacks',
    tags: [
      'snacks', 'sweet-snacks', 'chocolates', 'candies', 'biscuits', 'chips',
      'confectioneries', 'gummy', 'hazelnut-spreads', 'chocolate-spreads',
      'suesswaren', 'schokolade', 'knabberartikel', 'kekse', 'gummibaerchen', 'aufstriche'
    ]
  },
  {
    id: 'getraenke',
    tags: [
      'beverages', 'waters', 'sodas', 'juices', 'beers', 'wines', 'coffees', 'teas',
      'energy-drinks', 'plant-based-beverages', 'oat-milks', 'getraenke', 'limonaden',
      'saefte', 'wasser', 'bier', 'kaffee', 'tee', 'haferdrinks'
    ]
  },
  {
    id: 'tiefkuehl',
    tags: [
      'frozen-foods', 'ice-creams', 'frozen-pizzas', 'frozen-vegetables',
      'tiefkuehlkost', 'speiseeis', 'pizza', 'fertiggerichte', 'meals'
    ]
  },
  {
    id: 'milch-kaese',
    tags: [
      'dairies', 'milks', 'cheeses', 'yogurts', 'butters', 'creams', 'eggs',
      'milchprodukte', 'kaese', 'joghurt', 'butter', 'quark', 'sahne', 'eier'
    ]
  },
  {
    id: 'fleisch-fisch',
    tags: [
      'meats', 'poultry', 'seafood', 'fishes', 'sausages', 'hams', 'cold-cuts',
      'fleisch', 'wurst', 'fisch', 'gefluegel', 'schinken', 'salami'
    ]
  },
  {
    id: 'brot-backwaren',
    tags: [
      'breads', 'bakery', 'pastries', 'rolls', 'croissants', 'cakes', 'toasts',
      'brot', 'backwaren', 'broetchen', 'kuchen', 'gebaeck'
    ]
  },
  {
    id: 'obst-gemuese',
    tags: [
      'fruits', 'vegetables', 'fresh-fruits', 'fresh-vegetables', 'salads',
      'obst', 'gemuese', 'fruechte', 'salate'
    ]
  },
  {
    id: 'vorrat',
    tags: [
      'pastas', 'rices', 'cereals', 'flours', 'sauces', 'canned-foods', 'oils',
      'spices', 'jams', 'honeys', 'mueslis', 'breakfast-cereals', 'spreads',
      'nudeln', 'reis', 'mehl', 'konserven', 'sossen', 'muesli', 'oel', 'gewuerze'
    ]
  },
  {
    id: 'drogerie',
    tags: [
      'cleaning', 'personal-care', 'hygiene', 'soaps', 'shampoos', 'detergents',
      'haushalt', 'drogerie', 'waschmittel', 'spuelmittel', 'toilettenpapier'
    ]
  }
];

const KEYWORD_RULES = [
  {
    id: 'obst-gemuese',
    words: [
      'apfel', 'äpfel', 'banane', 'birne', 'orange', 'mandarine', 'zitrone', 'traube',
      'erdbeere', 'himbeere', 'blaubeere', 'heidelbeere', 'kiwi', 'mango', 'avocado',
      'melone', 'kirsche', 'pfirsich', 'tomate', 'gurke', 'paprika', 'karotte', 'möhre',
      'kartoffel', 'zwiebel', 'knoblauch', 'salat', 'spinat', 'brokkoli', 'blumenkohl',
      'zucchini', 'aubergine', 'champignon', 'pilz', 'lauch', 'sellerie', 'kohl', 'obst', 'gemüse'
    ]
  },
  {
    id: 'milch-kaese',
    words: [
      'milch', 'käse', 'gouda', 'emmentaler', 'mozzarella', 'parmesan', 'feta', 'frischkäse',
      'butter', 'kerrygold', 'margarine', 'joghurt', 'skyr', 'quark', 'sahne', 'schmand',
      'creme fraiche', 'kefir', 'buttermilch', 'eier', 'ei ', 'pudding', 'weihenstephan'
    ]
  },
  {
    id: 'brot-backwaren',
    words: [
      'brot', 'brötchen', 'semmel', 'brezel', 'croissant', 'toast', 'baguette', 'ciabatta',
      'laugen', 'kuchen', 'torte', 'muffin', 'donut', 'berliner', 'hefezopf', 'knäckebrot', 'wrap'
    ]
  },
  {
    id: 'fleisch-fisch',
    words: [
      'fleisch', 'hackfleisch', 'hähnchen', 'hühnchen', 'pute', 'rind', 'schwein', 'steak',
      'schnitzel', 'wurst', 'würstchen', 'bratwurst', 'salami', 'schinken', 'speck', 'bacon',
      'leberwurst', 'lyoner', 'fisch', 'lachs', 'thunfisch', 'forelle', 'garnele', 'hering', 'matjes'
    ]
  },
  {
    id: 'getraenke',
    words: [
      'wasser', 'mineralwasser', 'sprudel', 'cola', 'fanta', 'sprite', 'mezzo', 'spezi', 'limo',
      'saft', 'apfelsaft', 'orangensaft', 'schorle', 'eistee', 'bier', 'pils', 'weizen', 'wein',
      'sekt', 'prosecco', 'energy', 'red bull', 'monster', 'kaffee', 'espresso', 'cappuccino',
      'tee', 'haferdrink', 'hafermilch', 'mandeldrink', 'sojadrink', 'alpro', 'oatly', 'smoothie'
    ]
  },
  {
    id: 'tiefkuehl',
    words: [
      'tiefkühl', 'tk ', 'tk-', 'pizza', 'pommes', 'fischstäbchen', 'speiseeis', 'eiscreme',
      'magnum', 'ben & jerry', 'lasagne', 'rahmspinat', 'tk-gemüse', 'fertiggericht'
    ]
  },
  {
    id: 'snacks',
    words: [
      'schokolade', 'ritter sport', 'milka', 'lindt', 'kinder', 'hanuta', 'duplo', 'knoppers',
      'nutella', 'haribo', 'gummibär', 'lakritz', 'bonbon', 'keks', 'oreo', 'leibniz',
      'chips', 'flips', 'salzstangen', 'nüsse', 'erdnüsse', 'cashew', 'pistazie', 'popcorn', 'riegel', 'süß'
    ]
  },
  {
    id: 'vorrat',
    words: [
      'nudel', 'spaghetti', 'penne', 'fusilli', 'barilla', 'reis', 'mehl', 'zucker', 'salz',
      'pfeffer', 'gewürz', 'öl', 'olivenöl', 'rapsöl', 'essig', 'tomatenmark', 'passierte',
      'pesto', 'soße', 'sauce', 'ketchup', 'senf', 'mayo', 'müsli', 'haferflocken', 'cornflakes',
      'marmelade', 'konfitüre', 'honig', 'linsen', 'bohnen', 'kichererbsen', 'mais', 'dose', 'brühe'
    ]
  },
  {
    id: 'drogerie',
    words: [
      'toilettenpapier', 'klopapier', 'küchenrolle', 'taschentuch', 'spülmittel', 'waschmittel',
      'weichspüler', 'reiniger', 'seife', 'duschgel', 'shampoo', 'zahnpasta', 'zahnbürste',
      'deo', 'creme', 'müllbeutel', 'alufolie', 'backpapier', 'schwamm', 'windel'
    ]
  }
];

export function detectCategory({ name = '', categoriesTags = [], categoriesText = '' } = {}) {
  const lowerName = name.toLowerCase();

  for (const rule of KEYWORD_RULES) {
    if (rule.words.some((w) => lowerName.includes(w))) {
      return { categoryId: rule.id, matched: true };
    }
  }

  const tagHaystack = [
    ...categoriesTags.map((t) => t.toLowerCase()),
    categoriesText.toLowerCase()
  ].join(' ');

  if (tagHaystack.trim()) {
    for (const rule of OFF_TAG_RULES) {
      if (rule.tags.some((tag) => tagHaystack.includes(tag))) {
        return { categoryId: rule.id, matched: true };
      }
    }
  }

  return { categoryId: 'sonstiges', matched: false };
}
