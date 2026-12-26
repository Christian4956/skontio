/** Einkaufszettel: aufschreiben, abhaken, beim Scannen von selbst abhaken. */

import { formatEuro, roundMoney } from './calculator.js?v=72';
import { SUBCATEGORIES, detectCategory } from './categories.js?v=72';
import {
  addShoppingList, generateId, getAllStores, getEntries, getProductsList, getShoppingList,
  getShoppingLists, saveShoppingList, saveShoppingLists
} from './db.js?v=72';
import { storesForProduct } from './housebrands.js?v=72';
import { groupStores } from './stores.js?v=72';
import { createSearch, learnWord, plain } from './suche.js?v=72';
import { escapeHtml } from './ui.js?v=72';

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

/** Hakt alles ab, was gerade gekauft wurde: zuerst auf dem Zettel des Geschäfts, dann auf „Allgemein“, dann auf den übrigen. */
export function tickOffPurchased(names, storeId = '') {
  const list = getShoppingList();
  const search = createSearch();
  const storeOf = new Map(getShoppingLists().map((l) => [l.id, l.storeId]));
  const rank = (it) => {
    if (storeId && storeOf.get(it.listId) === storeId) return 0;
    return it.listId && storeOf.has(it.listId) ? 2 : 1;
  };
  const ordered = [...list].sort((a, b) => rank(a) - rank(b));
  let changed = false;
  for (const bought of names) {
    const name = search.fullName({ name: bought });
    const item = ordered.find((it) => !it.done && matchesItem(it.text, name))
      || ordered.find((it) => !it.done && matchesCompound(it.text, name));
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

/** Letzter Preis, auf dem Zettel eines Geschäfts zuerst der von dort. */
function lastPrice(text, entries, products, storeId, search) {
  if (storeId) {
    const there = products.find((p) => p.pricesByStore?.[storeId] > 0 && matchesItem(text, search.fullName(p)))?.pricesByStore[storeId];
    const paid = lastPrice(text, entries.filter((e) => e.storeId === storeId), [], '', search);
    if (there != null || paid != null) return there ?? paid;
  }
  const entry = entries.find((e) => matchesItem(text, e.name)) || entries.find((e) => matchesCompound(text, search.fullName(e)));
  if (entry) return entry.unitFinalPrice;
  return products.find((p) => p.normalPrice != null && matchesItem(text, search.fullName(p)))?.normalPrice ?? null;
}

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
    if (!found.has(key)) found.set(key, { name, barcode: entry.barcode || '', categoryId: entry.categoryId, subcategoryId: entry.subcategoryId, trips: new Set() });
    found.get(key).trips.add(`${entry.date}|${entry.storeId || ''}`);
  }
  return [...found.values()]
    .map(({ trips, ...item }) => ({ ...item, count: trips.size }))
    .sort((a, b) => b.count - a.count);
}

/** Ohne Suche die 5 häufigsten, die noch nicht auf dem Zettel stehen. Mit Suche alles Passende. */
function suggest(typed, list, bought, search) {
  if (!typed) {
    return bought.filter((item) => !list.some((it) => matchesItem(it.text, search.fullName(item)))).slice(0, MAX_SUGGESTIONS);
  }
  return search.find(bought, typed)
    .slice(0, MAX_RESULTS)
    .map((item) => ({ ...item, listed: list.some((it) => !it.done && plain(it.text) === plain(item.name)) }));
}

export function initShopping({ showToast, openNote, closeNote }) {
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
  const tabsEl = $('zettel-reiter');
  const removeBtn = $('btn-zettel-weg');
  const newNote = $('postit-neuer-zettel');
  const newInput = $('input-zettel-neu');
  const newStores = $('zettel-neu-geschaefte');
  let drag = null;
  let openRow = null;
  let current = localStorage.getItem('skontio_zettel_offen') || '';

  const lists = () => getShoppingLists();
  const active = () => lists().find((l) => l.id === current) || lists()[0];
  /** Artikel eines gelöschten Zettels tauchen auf „Allgemein“ wieder auf, nie im Nichts. */
  const listOf = (item, all) => (all.some((l) => l.id === item.listId) ? item.listId : '');
  const itemsOn = (id) => { const all = lists(); return getShoppingList().filter((it) => listOf(it, all) === id); };

  function show(id) {
    current = id;
    localStorage.setItem('skontio_zettel_offen', id);
    render();
    tabsEl.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function renderTabs() {
    const all = lists();
    const open = getShoppingList().filter((it) => !it.done);
    const { id: activeId } = active();
    tabsEl.innerHTML = all.map((l) => {
      const count = open.filter((it) => listOf(it, all) === l.id).length;
      return `<button type="button" class="reiter" data-zettel="${escapeHtml(l.id)}" aria-pressed="${l.id === activeId}"><span>${escapeHtml(l.name)}</span>${count ? `<small aria-label="${count} offen">${count}</small>` : ''}</button>`;
    }).join('') + '<button type="button" class="reiter reiter-neu" data-zettel-neu>+ Zettel</button>';
  }

  /** Ohne Suche deine Geschäfte und die bekanntesten, mit Suche alle passenden. */
  function renderNewStores() {
    const typed = plain(newInput.value).trim();
    const taken = new Set(lists().map((l) => l.storeId).filter(Boolean));
    const visited = new Set(getEntries().map((e) => e.storeId));
    const free = getAllStores().filter((s) => !taken.has(s.id));
    const found = typed
      ? free.filter((s) => plain(s.name).includes(typed))
      : [...new Set([...free.filter((s) => s.isFavorite || visited.has(s.id)), ...groupStores(free, 'lebensmittel').flatMap((g) => g.stores)])];
    newStores.innerHTML = found.slice(0, 10)
      .map((s) => `<button type="button" class="fav-store-chip" data-zettel-geschaeft="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`).join('');
  }

  function create(name, storeId) {
    const list = addShoppingList(name, storeId);
    if (!list) return;
    show(list.id);
    closeNote(newNote);
  }

  function render() {
    openRow = null;
    drag = null;
    renderTabs();
    const { id: listId, name: listName, storeId } = active();
    const list = itemsOn(listId);
    const entries = getEntries().sort(byNewest);
    const products = getProductsList();
    const search = createSearch(products);
    let total = 0;

    itemsEl.innerHTML = list.map((item) => {
      const single = lastPrice(item.text, entries, products, storeId, search);
      const price = single == null ? null : roundMoney(single * pieces(item.text));
      if (price != null && !item.done) total += price;
      return `
        <li class="zettel-zug">
          <button type="button" class="zettel-weg" data-weg="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.text)} löschen">Löschen</button>
          <button type="button" class="zettel-row" role="checkbox" aria-checked="${item.done}" data-tick="${escapeHtml(item.id)}">
            <span class="haken" aria-hidden="true"><svg viewBox="0 0 26 26" width="26" height="26" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect class="haken-box" x="1" y="1" width="24" height="24" rx="7"/><path class="haken-strich" pathLength="1" d="M7.5 13.6l3.8 3.8 7.4-8.4"/></svg></span>
            <span class="zettel-text"><span>${escapeHtml(item.text)}</span></span>
            ${price != null ? `<span class="zettel-preis">${formatEuro(price)}</span>` : ''}
          </button>
        </li>`;
    }).join('');

    const doneCount = list.filter((it) => it.done).length;
    emptyEl.classList.toggle('hidden', list.length > 0);
    emptyEl.querySelector('span').textContent = listId
      ? `Schreib auf, was du ${storeId ? `bei ${listName} brauchst` : `für „${listName}“ brauchst`}.`
      : 'Schreib auf, was du brauchst. Was du scannst, hakt Skontio von selbst ab.';
    removeBtn.classList.toggle('hidden', !listId);
    removeBtn.textContent = `Zettel „${listName}“ wegwerfen`;
    shareBtn.classList.toggle('hidden', !list.some((it) => !it.done));
    totalRow.classList.toggle('hidden', total <= 0);
    totalEl.textContent = formatEuro(total);
    clearBtn.classList.toggle('hidden', !doneCount);
    clearBtn.textContent = `Abgehakte entfernen (${doneCount})`;

    // Auf dem Zettel eines Geschäfts zuerst, was dort gekauft wurde, und keine Hausmarken anderer Läden
    let bought = boughtProducts(entries);
    if (storeId) {
      const stores = getAllStores();
      const there = boughtProducts(entries.filter((e) => e.storeId === storeId));
      const names = new Set(there.map((b) => b.name));
      const sold = ({ name }) => { const { only, stores: at } = storesForProduct({ name }, stores); return !only || at.some((s) => s.id === storeId); };
      bought = [...there, ...bought.filter((b) => !names.has(b.name) && sold(b))];
    }
    const typed = searchInput.value.trim() || input.value.trim();
    const found = suggest(typed, list, bought, search);
    // Nichts gefunden: Ähnliches zum Antippen anbieten. Was du wählst, merkt sich die App
    const guessed = typed && !found.length ? search.guess(bought, typed).map((b) => ({ ...b, guess: typed })) : [];
    suggestBox.classList.toggle('hidden', !bought.length);
    noneEl.classList.toggle('hidden', found.length > 0);
    noneEl.textContent = typed ? (guessed.length ? `„${typed}“ steht bei keinem Einkauf. Meinst du eins davon?` : `„${typed}“ hast du noch nicht gekauft.`) : 'Alles davon steht schon auf dem Zettel.';
    suggestEl.innerHTML = [...found, ...guessed].map(({ name, count, listed, guess }) => `
      <button type="button" class="vorschlag" data-suggest="${escapeHtml(name)}"${guess ? ` data-gemeint="${escapeHtml(guess)}"` : ''}${listed ? ' disabled' : ''}>
        <span class="vorschlag-name">${escapeHtml(name)}</span>
        <span class="vorschlag-zahl">${listed ? 'steht drauf' : `${count}× gekauft`}</span>
      </button>`).join('');
  }

  /** Zeichnet neu und lässt die Zeilen an ihren neuen Platz rutschen, eine neue wird kurz gelb. */
  function renderMoved(newId = '') {
    const rows = () => [...itemsEl.querySelectorAll('[data-tick]')];
    const before = new Map(rows().map((r) => [r.dataset.tick, r.getBoundingClientRect().top]));
    render();
    if (still()) return;
    for (const row of rows()) {
      const shift = (before.get(row.dataset.tick) ?? NaN) - row.getBoundingClientRect().top;
      if (shift) row.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      if (row.dataset.tick === newId) row.classList.add('ist-neu');
    }
  }

  function add(text) {
    const clean = text.trim().slice(0, 80);
    if (!clean) return;
    const list = getShoppingList();
    const all = lists();
    const listId = active().id;
    const known = list.find((it) => listOf(it, all) === listId && it.text.toLowerCase() === clean.toLowerCase());
    let newId = '';
    if (known) known.done = false;
    else {
      newId = generateId();
      const place = shelf(clean);
      const at = list.findIndex((it) => listOf(it, all) === listId && shelf(it.text) > place);
      list.splice(at < 0 ? list.length : at, 0, { id: newId, text: clean, done: false, listId });
    }
    saveShoppingList(list);
    input.value = '';
    searchInput.value = '';
    renderMoved(newId);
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
    if (!btn) return;
    const { suggest: name, gemeint } = btn.dataset;
    const forget = gemeint ? learnWord(name, gemeint) : null;
    add(name);
    if (forget) {
      showToast(`Gemerkt: „${gemeint}“ findet jetzt „${name}“`, { actionLabel: 'Vergessen', onAction: () => { forget(); render(); }, duration: 6000 });
    }
  });

  // Nach links wischen: ein Stück zeigt „Löschen“, weit oder schnell löscht sofort. Rückgängig geht immer.
  const OPEN = 112;
  let justDragged = false;
  const still = () => document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const place = (li, x) => {
    li.style.setProperty('--zug', `${x}px`);
    li.classList.toggle('ist-offen', x < 0);
    li.classList.toggle('ist-weit', x <= -li.offsetWidth * 0.45);
  };
  const shut = (except = null) => {
    if (openRow && openRow !== except) { place(openRow, 0); openRow = null; }
  };

  async function removeItem(li, id) {
    const before = getShoppingList();
    const at = before.findIndex((it) => it.id === id);
    if (at < 0) return;
    const item = before[at];
    openRow = null;
    if (!still()) {
      const row = li.querySelector('.zettel-row');
      await row.animate([{ transform: getComputedStyle(row).transform }, { transform: 'translateX(-105%)' }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    }
    saveShoppingList(getShoppingList().filter((it) => it.id !== id));
    renderMoved();
    showToast(`„${item.text}“ gelöscht`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        const now = getShoppingList();
        if (!now.some((it) => it.id === id)) now.splice(Math.min(at, now.length), 0, item);
        saveShoppingList(now);
        renderMoved(id);
      }
    });
  }

  itemsEl.addEventListener('pointerdown', (e) => {
    justDragged = false;
    const li = e.target.closest('.zettel-zug');
    if (e.button !== 0 || !li || e.target.closest('[data-weg]')) return;
    drag = { li, id: e.pointerId, startX: e.clientX, startY: e.clientY, from: li === openRow ? -OPEN : 0, x: 0, moved: false, lastX: e.clientX, lastT: e.timeStamp, speed: 0 };
  });
  itemsEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < 10) return;
      drag.moved = true;
      drag.startX = e.clientX;
      shut(drag.li);
      drag.li.classList.add('wird-gezogen');
      itemsEl.setPointerCapture(e.pointerId);
      return;
    }
    drag.speed = (e.clientX - drag.lastX) / Math.max(1, e.timeStamp - drag.lastT);
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;
    drag.x = Math.min(0, drag.from + dx);
    place(drag.li, drag.x);
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { li, x, moved, speed } = drag;
    drag = null;
    if (!moved) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 160);
    li.classList.remove('wird-gezogen');
    if (e.type === 'pointerup' && (li.classList.contains('ist-weit') || (x < -60 && speed < -0.6))) {
      removeItem(li, li.querySelector('[data-weg]').dataset.weg);
      return;
    }
    const stay = e.type === 'pointerup' && x < -48 && speed < 0.4;
    place(li, stay ? -OPEN : 0);
    openRow = stay ? li : null;
  };
  itemsEl.addEventListener('pointerup', release);
  itemsEl.addEventListener('pointercancel', release);

  itemsEl.addEventListener('click', (e) => {
    if (justDragged) return;
    const weg = e.target.closest('[data-weg]');
    if (weg) { removeItem(weg.closest('li'), weg.dataset.weg); return; }
    // Ein offenes „Löschen“ geht beim Antippen erst einmal zu
    if (openRow) { shut(); return; }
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
    const done = new Set(itemsOn(active().id).filter((it) => it.done).map((it) => it.id));
    saveShoppingList(before.filter((it) => !done.has(it.id)));
    renderMoved();
    showToast('Abgehakte entfernt', {
      actionLabel: 'Rückgängig',
      onAction: () => {
        saveShoppingList(before);
        render();
      }
    });
  });

  shareBtn.addEventListener('click', async () => {
    const { id, name } = active();
    const title = id ? `Einkaufszettel ${name}` : 'Einkaufszettel';
    const text = itemsOn(id).filter((it) => !it.done).map((it) => `- ${it.text}`).join('\n');
    try {
      if (navigator.share) await navigator.share({ title, text });
      else {
        await navigator.clipboard.writeText(text);
        showToast('Einkaufszettel kopiert');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') showToast('Teilen hat nicht geklappt');
    }
  });

  tabsEl.addEventListener('click', (e) => {
    const plus = e.target.closest('[data-zettel-neu]');
    if (plus) {
      newInput.value = '';
      renderNewStores();
      openNote(newNote, plus);
      return;
    }
    const tab = e.target.closest('[data-zettel]');
    if (tab) show(tab.dataset.zettel);
  });
  newInput.addEventListener('input', renderNewStores);
  newStores.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-zettel-geschaeft]');
    if (chip) create(chip.textContent, chip.dataset.zettelGeschaeft);
  });
  $('form-zettel-neu').addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = newInput.value.trim();
    const store = getAllStores().find((s) => s.name.toLowerCase() === typed.toLowerCase());
    create(store?.name || typed, store?.id || '');
  });

  removeBtn.addEventListener('click', () => {
    const { id, name } = active();
    if (!id) return;
    const listsBefore = lists();
    const gone = itemsOn(id);
    const ids = new Set(gone.map((it) => it.id));
    saveShoppingList(getShoppingList().filter((it) => !ids.has(it.id)));
    saveShoppingLists(listsBefore.filter((l) => l.id !== id));
    show('');
    showToast(`Zettel „${name}“ weggeworfen`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        const known = new Set(listsBefore.map((l) => l.id));
        saveShoppingLists([...listsBefore, ...lists().filter((l) => !known.has(l.id))]);
        saveShoppingList([...getShoppingList(), ...gone]);
        show(id);
      }
    });
  });

  return { render };
}
