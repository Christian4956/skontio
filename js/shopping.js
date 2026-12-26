/** Einkaufszettel: aufschreiben, abhaken, beim Scannen von selbst abhaken. */

import { formatEuro } from './calculator.js?v=44';
import { generateId, getEntries, getProductsList, getShoppingList, saveShoppingList } from './db.js?v=44';
import { escapeHtml } from './ui.js?v=44';

const MAX_SUGGESTIONS = 5;

/** Wörter ohne Mengen und Endungen, damit „Bananen“ auch „Banane Bio 1 kg“ findet. */
function wordStems(text) {
  return String(text || '')
    .toLowerCase()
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

/** Hakt alles ab, was gerade gekauft wurde. */
export function tickOffPurchased(names) {
  const list = getShoppingList();
  let changed = false;
  for (const name of names) {
    const item = list.find((it) => !it.done && matchesItem(it.text, name));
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
  const entry = entries.find((e) => matchesItem(text, e.name));
  if (entry) return entry.unitFinalPrice;
  return products.find((p) => p.normalPrice != null && matchesItem(text, p.name))?.normalPrice ?? null;
}

function suggest(typed, list, entries, products) {
  const query = typed.trim().toLowerCase();
  const counts = new Map();
  for (const { name } of [...entries, ...products]) {
    if (name && !list.some((it) => matchesItem(it.text, name)) && name.toLowerCase().includes(query)) {
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_SUGGESTIONS).map(([name]) => name);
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
  const clearBtn = $('btn-shopping-clear');
  const shareBtn = $('btn-shopping-share');

  function render() {
    const list = getShoppingList();
    const entries = getEntries().sort(byNewest);
    const products = getProductsList();
    let total = 0;

    itemsEl.innerHTML = list.map((item) => {
      const price = lastPrice(item.text, entries, products);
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

    const names = suggest(input.value, list, entries, products);
    suggestBox.classList.toggle('hidden', !names.length);
    suggestEl.innerHTML = names.map((name) => `<button type="button" class="vorschlag" data-suggest="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('');
  }

  function add(text) {
    const clean = text.trim().slice(0, 80);
    if (!clean) return;
    const list = getShoppingList();
    const known = list.find((it) => it.text.toLowerCase() === clean.toLowerCase());
    if (known) known.done = false;
    else list.push({ id: generateId(), text: clean, done: false });
    saveShoppingList(list);
    input.value = '';
    render();
  }

  $('form-shopping').addEventListener('submit', (e) => {
    e.preventDefault();
    add(input.value);
    input.focus();
  });
  input.addEventListener('input', render);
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
