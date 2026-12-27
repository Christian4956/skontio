/**
 * Preise und Angebote aus Open Prices (prices.openfoodfacts.org): Andere Leute tragen dort ein, was sie im Laden gesehen haben.
 * Eine vollständige offene Quelle für alle Angebote in Deutschland gibt es nicht. Darum steht immer dabei, wo und wann.
 */
const KEY = 'skontio_preise_v1';
const DAY = 24 * 60 * 60 * 1000;
const PRICE_MAX_AGE = 550 * DAY;
const DEAL_MAX_AGE = 7 * DAY; // Angebote gelten meist eine Woche
const PER_REQUEST = 40;

const canHavePrice = (barcode) => /^\d{8,14}$/.test(barcode) && !/^97[89]\d{10}$/.test(barcode);
const age = (date) => Date.now() - Date.parse(date);

function read() {
  try {
    const map = JSON.parse(localStorage.getItem(KEY) || '{}');
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch {
    return {};
  }
}

/** Zuletzt Gesehenes zu einem Barcode: { price, store, date, deal: { price, before, store, date } }, sonst null. */
export function seenPrice(barcode, map = read()) {
  const seen = map[barcode];
  if (!seen) return null;
  const deal = seen.deal && age(seen.deal.date) < DEAL_MAX_AGE ? seen.deal : null;
  return seen.price || deal ? { price: seen.price || null, store: seen.store, date: seen.date, deal } : null;
}

export const allSeenPrices = () => read();

/** Neuester Normalpreis und neuestes Angebot. `items` sind nach Datum sortiert, das neueste zuerst. */
function pick(items) {
  const found = {};
  for (const p of items) {
    if (p.price_per || p.location?.osm_address_country_code !== 'DE' || !(age(p.date) < PRICE_MAX_AGE)) continue;
    const ok = (value) => value > 0 && value < 1000;
    const now = Number(p.price);
    const before = Number(p.price_without_discount);
    const place = { store: String(p.location.osm_name || '').trim().slice(0, 40), date: p.date };
    if (!found.deal && p.price_is_discounted && ok(now) && age(p.date) < DEAL_MAX_AGE) {
      found.deal = { price: now, before: before > now ? before : null, ...place };
    }
    const normal = p.price_is_discounted ? before : now;
    if (!found.price && ok(normal)) Object.assign(found, { price: normal, ...place });
  }
  return found;
}

async function load(barcodes, timeoutMs) {
  const items = [];
  for (let page = 1; page <= 3; page += 1) {
    const query = new URLSearchParams({
      product_code__in: barcodes.join(','), currency: 'EUR', location__osm_address_country_code: 'DE',
      date__gte: new Date(Date.now() - PRICE_MAX_AGE).toISOString().slice(0, 10), order_by: '-date', size: '100', page: String(page)
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`https://prices.openfoodfacts.org/api/v1/prices?${query}`, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      items.push(...(Array.isArray(data.items) ? data.items : []));
      if (page >= (data.pages || 1)) break;
    } finally {
      clearTimeout(timer);
    }
  }
  const map = Object.fromEntries(Object.entries(read()).filter(([, seen]) => Date.now() - seen.at < 30 * DAY));
  for (const code of barcodes) map[code] = { ...pick(items.filter((p) => p.product_code === code)), at: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(map)); } catch { /* Speicher voll: dann eben ohne Vorschläge */ }
  return map;
}

/** Beim Scannen: fragt gleich nach. Ohne Internet gilt, was zuletzt gesehen wurde. */
export async function lookupPrice(barcode) {
  if (!canHavePrice(barcode)) return null;
  try {
    return seenPrice(barcode, await load([barcode], 3500));
  } catch {
    return seenPrice(barcode);
  }
}

let running = false;

/** Fragt für alle gespeicherten Produkte höchstens einmal am Tag nach. true, wenn etwas Neues da ist. */
export async function refreshPrices(barcodes) {
  if (running) return false;
  const known = read();
  const due = barcodes.filter((code) => canHavePrice(code) && !(Date.now() - known[code]?.at < DAY));
  if (!due.length) return false;
  running = true;
  try {
    for (let i = 0; i < due.length; i += PER_REQUEST) await load(due.slice(i, i + PER_REQUEST), 9000);
    return true;
  } catch {
    return false; // Kein Internet: beim nächsten Öffnen wieder versuchen
  } finally {
    running = false;
  }
}
