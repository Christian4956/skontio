/** Preisverlauf, Grundpreis, Vergleich mit dem Zeitraum davor und Tabelle zum Mitnehmen. */

import { formatEuro, roundMoney } from './calculator.js?v=49';
import { resolveCategoryHierarchy } from './categories.js?v=49';
import { escapeHtml } from './ui.js?v=49';

const UNITS = {
  kg: ['kg', 1], g: ['kg', 0.001], gr: ['kg', 0.001],
  l: ['l', 1], liter: ['l', 1], ml: ['l', 0.001], cl: ['l', 0.01]
};

/** Liest „250g“, „1,5 l“ oder „6 x 0,5 l“ aus dem Namen und rechnet auf kg oder Liter um. */
export function unitPrice(name, price) {
  if (!(price > 0)) return '';
  const m = String(name || '').match(/(?:(\d{1,2})\s*[x×]\s*)?(\d{1,4}(?:[.,]\d{1,3})?)\s*(kg|gr|g|ml|cl|liter|l)(?![\p{L}\d])/iu);
  if (!m) return '';
  const [unit, factor] = UNITS[m[3].toLowerCase()];
  const amount = Number(m[2].replace(',', '.')) * factor * (Number(m[1]) || 1);
  if (!(amount > 0) || amount === 1) return '';
  return `${formatEuro(roundMoney(price / amount))} pro ${unit}`;
}

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Frühere Käufe desselben Artikels, neueste zuerst. */
export function pastPurchases(entries, { barcode = '', name = '', exceptId = '' }) {
  return entries.filter((e) => e.id !== exceptId && e.unitFinalPrice > 0
    && ((barcode && e.barcode === barcode) || (name.trim() && sameName(e.name || '', name))));
}

const shortDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  const sameYear = y === new Date().getFullYear();
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: '2-digit' }) })
    .format(new Date(y, m - 1, d));
};

export function priceHistoryHtml(purchases, storeName) {
  if (!purchases.length) return '';
  const cheapest = Math.min(...purchases.map((e) => e.unitFinalPrice));
  const differs = purchases.some((e) => e.unitFinalPrice !== cheapest);
  const shown = purchases.slice(0, 4);
  const best = purchases.find((e) => e.unitFinalPrice === cheapest);
  if (!shown.includes(best)) shown[3] = best;
  return `<h3 class="field-label">Schon mal gekauft</h3>${shown.map((e) => `
    <div class="verlauf-zeile">
      <span>${shortDate(e.date)}</span>
      <span class="verlauf-laden">${escapeHtml(storeName(e.storeId) || '')}</span>
      <b${differs && e.unitFinalPrice === cheapest ? ' class="marker"' : ''}>${formatEuro(e.unitFinalPrice)}</b>
    </div>`).join('')}${differs ? '<p class="verlauf-hinweis">Gelb ist der günstigste Preis.</p>' : ''}`;
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** „12,30 € weniger als im November“. Läuft der Monat noch, zählt der Vormonat nur bis zum selben Tag. */
export function compareWithLastMonth(entries, anchor, today = new Date()) {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const running = y === today.getFullYear() && m === today.getMonth();
  const lastDayBefore = new Date(y, m, 0).getDate();
  const day = running ? Math.min(today.getDate(), lastDayBefore) : lastDayBefore;
  const sum = (from, to) => roundMoney(entries
    .filter((e) => e.date >= from && e.date <= to)
    .reduce((acc, e) => acc + (Number(e.totalFinalPrice ?? e.finalPrice) || 0), 0));
  const before = sum(iso(new Date(y, m - 1, 1)), iso(new Date(y, m - 1, day)));
  const now = sum(iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0)));
  if (!before || !now) return '';
  const diff = roundMoney(now - before);
  const month = new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(new Date(y, m - 1, 1));
  const when = running && day < lastDayBefore ? `im ${month} bis zum ${day}.` : `im ${month}`;
  if (!diff) return `Genauso viel wie ${when}`;
  return `${formatEuro(Math.abs(diff))} ${diff < 0 ? 'weniger' : 'mehr'} als ${when}`;
}

/** Tabelle für Excel oder Numbers: Semikolon, Komma und Zeichen am Anfang, damit Umlaute stimmen. */
export function entriesToCSV(entries, storeName) {
  const money = (n) => (Number(n) || 0).toFixed(2).replace('.', ',');
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = entries.map((e) => {
    const { main, sub } = resolveCategoryHierarchy(e.categoryId, e.subcategoryId);
    const total = Number(e.totalFinalPrice ?? e.finalPrice) || 0;
    const normal = Number(e.totalNormalPrice ?? e.normalPrice) || total;
    return [
      e.date.split('-').reverse().join('.'), cell(e.name), e.quantity || 1, money(normal), money(normal - total), money(total),
      cell(storeName(e.storeId) || ''), cell(main.label), cell(sub ? sub.label : ''), cell(e.barcode)
    ].join(';');
  });
  return `\uFEFF${['Datum;Artikel;Menge;Normalpreis;Gespart;Bezahlt;Geschäft;Kategorie;Unterkategorie;Barcode', ...rows].join('\r\n')}\r\n`;
}
