/**
 * Hausmarken: Welche Produkte gibt es nur bei einer Kette?
 * Abgeglichen mit Open Food Facts (Marke gegen gemeldete Läden) und den Angaben der Händler.
 * Lieber eine Marke zu wenig als eine falsche: Was hier fehlt, gilt als überall erhältlich
 * und lässt sich beim Produkt unter „Gibt es bei“ von Hand festlegen.
 */

const ALDI = ['aldi-sued', 'aldi-nord'];

/** `anywhere` darf irgendwo im Namen stehen, `start` nur am Anfang oder als Marke (sonst Verwechslungsgefahr). */
const BRANDS = [
  { stores: ['rewe'], anywhere: ['REWE Beste Wahl', 'REWE Bio', 'REWE Feine Welt', 'REWE Regional', 'REWE frei von', 'REWE to go', 'Wilhelm Brandenburg'], start: ['REWE'] },
  { stores: ['edeka'], anywhere: ['Gut & Günstig', 'EDEKA Bio', 'EDEKA Herzstücke', 'EDEKA Genussmomente', 'Elkos'], start: ['EDEKA', 'Gutfleisch'] },
  { stores: ['edeka', 'netto'], anywhere: ['Vehappy', 'Naturkind'] },
  { stores: ['netto'], anywhere: ['BioBio', 'Gutes Land', 'Gut Ponholz', 'Viva Vital'] },
  { stores: ['penny'], anywhere: ['Naturgut', 'Food for Future', 'Penny Ready', 'San Fabio'], start: ['Penny', 'Butchers', "Butcher's"] },
  { stores: ['lidl'],
    anywhere: ['Milbona', 'Solevita', 'Crownfield', 'Vemondo', 'Dulano', 'Alesto', 'Chef Select', 'Bellarom', 'Fin Carré', 'Kania', 'Freshona', 'Belbake', 'Maribel', 'Grafschafter', 'Landjunker', 'Metzgerfrisch', 'Oldenländer', 'Perlenbacher', 'Snack Day', 'Italiamo', 'Biotrend', 'Fairglobe', 'Coshida', 'J.D. Gross', 'Harvest Basket', 'Trattoria Alfredo', 'Kong Strong', 'Mister Choc', 'Mr Choc', 'Baresa', 'Sondey', 'Formil', 'Maxitrat', 'Lupilu', 'Cien'],
    start: ['Lidl', 'Combino', 'Freeway', 'Saskia', 'Nixe', 'W5', 'Lord Nelson', 'Orlando', 'Grillmeister', 'Sweet Corner', 'Pilos'] },
  { stores: ALDI,
    anywhere: ['Milsani', 'GUT Bio', 'Moser Roth', 'Choceur', 'Tandil', 'Mamia', 'Lacura', "Rio d'Oro", 'Barissimo', 'Mein Veggie Tag', 'Meine Metzgerei', 'Meine Käsetheke', 'Meine Kuchenwelt', 'Back Family', 'Golden Seafood', 'All Seasons', 'Le Gusto', 'Quellbrunn', 'Wiesgart', 'Wonnemeyer', 'Güldenhof', 'Gut Drei Eichen', 'Goldähren', 'Nusskati', "Karl's Krone", 'Sun Snacks', 'Nur Nur Natur'],
    start: ['ALDI', 'River', 'Biscotto', 'Westminster', 'Almare', 'All Mare', 'Kokett'] },
  { stores: ['kaufland'], anywhere: ['K-Classic', 'K-Bio', 'K-Favourites', 'K-Purland', 'K-Free', 'K-take it veggie', 'K-to go', 'K-Wertschätze', 'Bevola', 'Kuniboo'], start: ['Kaufland'] },
  { stores: ['dm'], anywhere: ['dmBio', 'Balea', 'alverde', 'Denkmit', 'babylove', 'Mivolis', 'Profissimo', 'Dontodent', 'ebelin', 'Visiomax', 'Dein Bestes', 'trend it up', 'Saugstark & Sicher', 'Soft & Sicher', 'Sanft & Sicher', 'Langhaarmädchen', 'Pusblu'], start: ['dm', 'Jessa', 'Sundance', 'Seinz', 'Sportness', 'Ivorell'] },
  { stores: ['rossmann'], anywhere: ['enerBiO', 'ISANA', 'Babydream', 'Alterra', 'domol', 'altapharma', 'alouette', 'facelle', 'Sunozon', 'Prokudent', 'Rival de Loop'], start: ['Rossmann'] },
  { stores: ['norma'], anywhere: ['Bio Sonne', 'Landfein'], start: ['Norma'] },
  { stores: ['globus'], start: ['Globus'] },
  { stores: ['tegut'], start: ['tegut'] }
];

/** So heißen die Ketten auch bei selbst angelegten Geschäften, etwa „REWE Müller“. */
const CHAIN_NAMES = {
  rewe: ['rewe', 'nahkauf'], edeka: ['edeka', 'marktkauf'], lidl: ['lidl'],
  'aldi-sued': ['aldi'], 'aldi-nord': ['aldi'], kaufland: ['kaufland'], netto: ['netto'], penny: ['penny'],
  dm: ['dm'], rossmann: ['rossmann'], norma: ['norma'], globus: ['globus'], tegut: ['tegut']
};

const tokens = (text) => String(text || '')
  .replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[\u0300-\u036f'’´`.]/g, '')
  .toLowerCase()
  .split(/[^a-z0-9]+/)
  .filter(Boolean);

const compact = (text) => tokens(text).join('');

const RULES = BRANDS.flatMap(({ stores, anywhere = [], start = [] }) => [
  ...anywhere.map((brand) => ({ stores, key: compact(brand), anywhere: true })),
  ...start.map((brand) => ({ stores, key: compact(brand), anywhere: false }))
]);

/** Steht die Marke ab Wort `from`? „Gut Bio“ und „GUTBio“ sind dasselbe. */
function brandAt(words, from, key) {
  let joined = '';
  for (let i = from; i < words.length && joined.length < key.length; i += 1) {
    joined += words[i];
    if (joined === key) return true;
  }
  return false;
}

function findRule(text) {
  // „ja!“ nur mit Ausrufezeichen, sonst wäre jedes „ja“ gemeint
  if (/(^|[\s,])ja!/i.test(String(text || ''))) return { stores: ['rewe'], brand: 'ja!' };
  const words = tokens(text);
  let hit = null;
  for (const rule of RULES) {
    const last = rule.anywhere ? words.length : 1;
    for (let i = 0; i < last; i += 1) {
      if (brandAt(words, i, rule.key) && (!hit || i < hit.at)) {
        hit = { stores: rule.stores, at: i };
      }
    }
  }
  return hit;
}

/** Ketten, bei denen es das Produkt ausschließlich gibt, oder null. */
export function houseBrandChains({ name = '', brand = '' } = {}) {
  for (const part of String(brand || '').split(',')) {
    const rule = findRule(part);
    if (rule) return rule.stores;
  }
  return findRule(name)?.stores || null;
}

/** Nummern, die ein Händler selbst vergibt: Kurzcodes mit 2 am Anfang und Waagen-Etiketten. */
export function isStoreOwnBarcode(barcode) {
  const code = String(barcode || '');
  return /^2\d{7}$/.test(code) || /^2\d{12}$/.test(code);
}

function belongsTo(store, chain) {
  if (store.id === chain) return true;
  if (!store.custom) return false;
  const first = tokens(store.name)[0];
  return (CHAIN_NAMES[chain] || []).includes(first);
}

/**
 * Welche Geschäfte kommen für ein Produkt infrage?
 * `only`: Ketten-IDs oder null für alle. `source`: 'manual' | 'brand' | 'barcode' | ''.
 */
export function storesForProduct(product, allStores) {
  const { name, brand, barcode, onlyStores, favoriteStoreId, pricesByStore } = product || {};
  let only = null;
  let source = '';
  if (Array.isArray(onlyStores)) {
    only = onlyStores.length ? onlyStores : null;
    source = 'manual';
  } else {
    only = houseBrandChains({ name, brand });
    if (only) source = 'brand';
    else if (isStoreOwnBarcode(barcode)) {
      // Der Code gehört einem Händler. Welchem, wissen wir, sobald es dort einmal gekauft wurde.
      const known = [...new Set([favoriteStoreId, ...Object.keys(pricesByStore || {})].filter(Boolean))];
      if (known.length) {
        only = known.some((id) => ALDI.includes(id)) ? [...new Set([...known, ...ALDI])] : known;
        source = 'barcode';
      }
    }
  }
  const stores = only ? allStores.filter((s) => only.some((chain) => belongsTo(s, chain))) : allStores;
  // Gelöschtes eigenes Geschäft: lieber alle zeigen als keins
  return stores.length ? { only, source, stores } : { only: null, source: '', stores: allStores };
}

/** „REWE“ oder „ALDI Süd und ALDI Nord“ */
export function chainLabel(only, allStores) {
  return (only || []).map((id) => allStores.find((s) => s.id === id)?.name).filter(Boolean).join(' und ');
}
