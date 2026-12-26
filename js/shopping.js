/** Einkaufszettel: aufschreiben, abhaken, beim Scannen von selbst abhaken. */

import { formatEuro, roundMoney } from './calculator.js?v=58';
import { SUBCATEGORIES, detectCategory } from './categories.js?v=58';
import { generateId, getEntries, getProductsList, getShoppingList, saveShoppingList } from './db.js?v=58';
import { escapeHtml } from './ui.js?v=58';

const MAX_SUGGESTIONS = 5;
const MAX_RESULTS = 20;

/** „2 Milch“ oder „3x Joghurt“ sind Stückzahlen, „500 g Mehl“ nicht. */
function pieces(text) {
  const m = text.match(/^(\d{1,2})\s*(?:[x×]\s*|\s)(?!(?:kg|g|gr|ml|cl|l|liter)\b)\p{L}/iu);
  return m ? Math.max(1, Number(m[1])) : 1;
}

/** Reihenfolge wie im Laden: Obst, Kühlregal, Brot und so weiter. Unbekanntes ans Ende. */
function shelf(text) {
  const found = detectCategory({ name: text });
  if (!found.matched) return 999;
  const index = SUBCATEGORIES.findIndex((s) => s.id === found.subcategoryId);
  return index < 0 ? 998 : index;
}

/** Wörter ohne Mengen und Endungen, damit „Bananen“ auch „Banane Bio 1 kg“ findet. */
function wordStems(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c])
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= 3)
    .map((word) => (word.length > 4 ? word.replace(/(en|n|e|s)$/, '') : word));
}

export function matchesItem(itemText, productName) {
  const wanted = wordStems(itemText);
  if (!wanted.length) return false;
  const available = new Set(wordStems(productName));
  return wanted.every((word) => available.has(word));
}

/** Findet auch „Vollmilch“ für „Milch“, aber nicht „Schwein“ für „Wein“. */
function matchesCompound(itemText, productName) {
  const wanted = wordStems(itemText);
  const available = wordStems(productName);
  return wanted.length > 0 && wanted.every((word) => available.some((name) => name === word
    || (word.length >= 4 && name.endsWith(word) && name.length - word.length >= 3 && name.slice(0, -word.length) !== 'sch')));
}

/** Hakt alles ab, was gerade gekauft wurde. */
export function tickOffPurchased(names) {
  const list = getShoppingList();
  let changed = false;
  for (const name of names) {
    const item = list.find((it) => !it.done && matchesItem(it.text, name))
      || list.find((it) => !it.done && matchesCompound(it.text, name));
    if (item) {
      item.done = true;
      changed = true;
    }
  }
  if (changed) saveShoppingList(list);
}

function byNewest(a, b) {
  return b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0);
}

function lastPrice(text, entries, products) {
  const entry = entries.find((e) => matchesItem(text, e.name)) || entries.find((e) => matchesCompound(text, e.name));
  if (entry) return entry.unitFinalPrice;
  return products.find((p) => p.normalPrice != null && matchesItem(text, p.name))?.normalPrice ?? null;
}

const plain = (text) => String(text || '').toLowerCase()
  .replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]);

/**
 * Alles schon mal Gekaufte, das Häufigste zuerst. Ein Einkauf (gleicher Tag, gleiches Geschäft)
 * zählt je Produkt einmal, egal wie viele Stück. Erwartet die neuesten Einträge zuerst.
 */
export function boughtProducts(entries) {
  const nameOfBarcode = new Map();
  const found = new Map();
  for (const entry of entries) {
    if (!entry.name) continue;
    if (entry.barcode && !nameOfBarcode.has(entry.barcode)) nameOfBarcode.set(entry.barcode, entry.name);
    const name = (entry.barcode && nameOfBarcode.get(entry.barcode)) || entry.name;
    const key = plain(name).trim();
    if (!found.has(key)) found.set(key, { name, trips: new Set() });
    found.get(key).trips.add(`${entry.date}|${entry.storeId || ''}`);
  }
  return [...found.values()]
    .map(({ name, trips }) => ({ name, count: trips.size }))
    .sort((a, b) => b.count - a.count);
}

/** Ohne Suche die 5 häufigsten, die noch nicht auf dem Zettel stehen. Mit Suche alles Passende. */
function suggest(typed, list, bought) {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (!words.length) {
    return bought.filter(({ name }) => !list.some((it) => matchesItem(it.text, name))).slice(0, MAX_SUGGESTIONS);
  }
  return bought
    .filter(({ name }) => words.every((word) => plain(name).includes(word)))
    .slice(0, MAX_RESULTS)
    .map((item) => ({ ...item, listed: list.some((it) => !it.done && plain(it.text) === plain(item.name)) }));
}

export function initShopping({ showToast }) {
  const $ = (id) => document.getElementById(id);
  const itemsEl = $('shopping-items');
  const emptyEl = $('shopping-empty');
  const input = $('shopping-input');
  const totalEl = $('shopping-total');
  const totalRow = $('shopping-total-row');
  const suggestEl = $('shopping-suggestions');
  const suggestBox = $('shopping-suggest-box');
  const searchInput = $('gekauft-suche');
  const noneEl = $('gekauft-leer');
  const clearBtn = $('btn-shopping-clear');
  const shareBtn = $('btn-shopping-share');

  function render() {
    const list = getShoppingList();
    const entries = getEntries().sort(byNewest);
    const products = getProductsList();
    let total = 0;

    itemsEl.innerHTML = list.map((item) => {
      const single = lastPrice(item.text, entries, products);
      const price = single == null ? null : roundMoney(single * pieces(item.text));
      if (price != null && !item.done) total += price;
      return `
        <li>
          <button type="button" class="zettel-row" role="checkbox" aria-checked="${item.done}" data-tick="${escapeHtml(item.id)}">
            <span class="haken" aria-hidden="true"><svg viewBox="0 0 28 28" width="28" height="28" fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="haken-box" d="M5 6.5 22 5.6l.7 16.8L5.7 23z"/><path class="haken-strich" pathLength="1" d="M8.5 13.5l5 6L25 3"/></svg></span>
            <span class="zettel-text">${escapeHtml(item.text)}</span>
            ${price != null ? `<span class="zettel-preis">${formatEuro(price)}</span>` : ''}
          </button>
        </li>`;
    }).join('');

    const doneCount = list.filter((it) => it.done).length;
    emptyEl.classList.toggle('hidden', list.length > 0);
    shareBtn.classList.toggle('hidden', !list.some((it) => !it.done));
    totalRow.classList.toggle('hidden', total <= 0);
    totalEl.textContent = formatEuro(total);
    clearBtn.classList.toggle('hidden', !doneCount);
    clearBtn.textContent = `Abgehakte entfernen (${doneCount})`;

    const bought = boughtProducts(entries);
    const typed = searchInput.value.trim() || input.value.trim();
    const found = suggest(typed, list, bought);
    suggestBox.classList.toggle('hidden', !bought.length);
    noneEl.classList.toggle('hidden', found.length > 0);
    noneEl.textContent = typed ? `„${typed}“ hast du noch nicht gekauft.` : 'Alles davon steht schon auf dem Zettel.';
    suggestEl.innerHTML = found.map(({ name, count, listed }) => `
      <button type="button" class="vorschlag" data-suggest="${escapeHtml(name)}"${listed ? ' disabled' : ''}>
        <span class="vorschlag-name">${escapeHtml(name)}</span>
        <span class="vorschlag-zahl">${listed ? 'steht drauf' : `${count}× gekauft`}</span>
      </button>`).join('');
  }

  function add(text) {
    const clean = text.trim().slice(0, 80);
    if (!clean) return;
    const list = getShoppingList();
    const known = list.find((it) => it.text.toLowerCase() === clean.toLowerCase());
    if (known) known.done = false;
    else {
      const place = shelf(clean);
      const at = list.findIndex((it) => shelf(it.text) > place);
      list.splice(at < 0 ? list.length : at, 0, { id: generateId(), text: clean, done: false });
    }
    saveShoppingList(list);
    input.value = '';
    searchInput.value = '';
    render();
  }

  $('form-shopping').addEventListener('submit', (e) => {
    e.preventDefault();
    add(input.value);
    input.focus();
    input.scrollIntoView({ block: 'center' });
  });
  input.addEventListener('input', render);
  searchInput.addEventListener('input', render);
  suggestEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-suggest]');
    if (btn) add(btn.dataset.suggest);
  });

  itemsEl.addEventListener('click', (e) => {
    const row = e.target.closest('[data-tick]');
    if (!row) return;
    const list = getShoppingList();
    const item = list.find((it) => it.id === row.dataset.tick);
    if (!item) return;
    item.done = !item.done;
    saveShoppingList(list);
    render();
    const fresh = itemsEl.querySelector(`[data-tick="${CSS.escape(item.id)}"]`);
    fresh.focus({ preventScroll: true });
    fresh.classList.toggle('gerade-abgehakt', item.done);
  });

  clearBtn.addEventListener('click', () => {
    const before = getShoppingList();
    saveShoppingList(before.filter((it) => !it.done));
    render();
    showToast('Abgehakte entfernt', {
      actionLabel: 'Rückgängig',
      onAction: () => {
        saveShoppingList(before);
        render();
      }
    });
  });

  shareBtn.addEventListener('click', async () => {
    const text = getShoppingList().filter((it) => !it.done).map((it) => `- ${it.text}`).join('\n');
    try {
      if (navigator.share) await navigator.share({ title: 'Einkaufszettel', text });
      else {
        await navigator.clipboard.writeText(text);
        showToast('Einkaufszettel kopiert');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') showToast('Teilen hat nicht geklappt');
    }
  });

  return { render };
}
