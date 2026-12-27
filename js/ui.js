import { createSearch } from './suche.js?v=78';
import {
  CATEGORIES,
  getCustomCategories,
  getSubcategoriesFor,
  resolveCategoryHierarchy
} from './categories.js?v=78';
import {
  formatEuro,
  formatInputMoney,
  formatPercent,
  roundMoney,
  roundPercent
} from './calculator.js?v=78';
import { getEntries, getProductPreferredDefaults, getStoreById } from './db.js?v=78';
import { allSeenPrices, seenPrice } from './preise.js?v=78';
import { renderIcon } from './icons.js?v=78';
import { groupStores } from './stores.js?v=78';

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getWeekBounds(date) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const start = new Date(copy);
  start.setDate(copy.getDate() + diffToMonday);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start, end };
}

function getISOWeekNumber(date) {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  return Math.ceil((((temp - yearStart) / 86400000) + 1) / 7);
}

export function isSamePeriod(a, b, period) {
  if (period === 'day') return toISODate(a) === toISODate(b);
  if (period === 'month') {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  }
  const wa = getWeekBounds(a);
  const wb = getWeekBounds(b);
  return toISODate(wa.start) === toISODate(wb.start);
}

export function formatPeriodLabel(date, period) {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (period === 'day') {
    const iso = toISODate(date);
    const short = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(date);
    if (iso === toISODate(today)) return `Heute, ${short}`;
    if (iso === toISODate(yesterday)) return `Gestern, ${short}`;
    return new Intl.DateTimeFormat('de-DE', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
    }).format(date);
  }

  if (period === 'week') {
    const { start, end } = getWeekBounds(date);
    const kw = getISOWeekNumber(date);
    const sameMonth = start.getMonth() === end.getMonth();
    const fmtStart = sameMonth
      ? `${start.getDate()}.`
      : new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(start);
    const fmtEnd = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(end);
    return `KW ${kw} (${fmtStart}–${fmtEnd})`;
  }

  const label = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatShortEntryDate(iso) {
  const todayIso = toISODate(new Date());
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (iso === todayIso) return 'Heute';
  if (iso === toISODate(yest)) return 'Gestern';
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(parseISODate(iso));
}

export function filterEntriesByPeriod(entries, anchorDate, period) {
  if (period === 'day') {
    const target = toISODate(anchorDate);
    return entries.filter((e) => e.date === target);
  }
  if (period === 'week') {
    const { start, end } = getWeekBounds(anchorDate);
    const startIso = toISODate(start);
    const endIso = toISODate(end);
    return entries.filter((e) => e.date >= startIso && e.date <= endIso);
  }
  const monthPrefix = `${anchorDate.getFullYear()}-${String(anchorDate.getMonth() + 1).padStart(2, '0')}`;
  return entries.filter((e) => e.date.startsWith(monthPrefix));
}

export function computeSummary(entries) {
  let spent = 0;
  let saved = 0;
  let regular = 0;
  let totalPieces = 0;

  for (const e of entries) {
    spent += Number(e.totalFinalPrice) || 0;
    saved += Number(e.totalSavings) || 0;
    regular += Number(e.totalNormalPrice) || 0;
    totalPieces += Number(e.quantity) || 1;
  }

  spent = roundMoney(spent);
  saved = roundMoney(saved);
  regular = roundMoney(regular);
  const savingsRate = regular > 0 ? roundPercent((saved / regular) * 100) : 0;

  return { spent, saved, regular, totalPieces, entryCount: entries.length, savingsRate };
}

function buildCategoryOptionsHtml({ includeFilterAll = false, selectedId = '' } = {}) {
  const customCats = getCustomCategories();
  const parts = [];

  if (includeFilterAll) {
    parts.push('<option value="">Alle Kategorien</option>');
    if (customCats.length) {
      parts.push('<option value="__custom__">Nur eigene Kategorien</option>');
    }
    parts.push('<option value="__auto__">Nur automatische Kategorien</option>');
  }

  if (customCats.length) {
    parts.push(
      `<optgroup label="Eigene Kategorien">${customCats
        .map((c) => `<option value="${escapeHtml(c.id)}"${c.id === selectedId ? ' selected' : ''}>${escapeHtml(c.label)}</option>`)
        .join('')}</optgroup>`
    );
  }

  parts.push(
    `<optgroup label="Automatische Kategorien">${CATEGORIES
      .map((c) => `<option value="${escapeHtml(c.id)}"${c.id === selectedId ? ' selected' : ''}>${escapeHtml(c.label)}</option>`)
      .join('')}</optgroup>`
  );

  return parts.join('');
}

export function populateCategorySelect(selectEl, { includeFilterAll = false, selectedId = '' } = {}) {
  if (!selectEl) return;
  selectEl.innerHTML = buildCategoryOptionsHtml({ includeFilterAll, selectedId });
  if (selectedId) {
    const resolved = resolveCategoryHierarchy(selectedId);
    const hasExact = Array.from(selectEl.options || []).some((opt) => opt.value === selectedId);
    selectEl.value = hasExact ? selectedId : resolved.main.id;
  }
}

function buildSubcategoryOptionsHtml(parentCategoryId, { includeNone = true, selectedId = '' } = {}) {
  const subs = getSubcategoriesFor(parentCategoryId);
  const customSubs = subs.filter((s) => s.custom);
  const autoSubs = subs.filter((s) => !s.custom);
  const parts = [];

  if (includeNone) {
    parts.push(`<option value=""${!selectedId ? ' selected' : ''}>Keine Unterkategorie</option>`);
  }

  if (customSubs.length) {
    parts.push(
      `<optgroup label="Eigene Unterkategorien">${customSubs
        .map((s) => `<option value="${escapeHtml(s.id)}"${s.id === selectedId ? ' selected' : ''}>${escapeHtml(s.label)}</option>`)
        .join('')}</optgroup>`
    );
  }

  if (autoSubs.length) {
    parts.push(
      `<optgroup label="Automatische Unterkategorien">${autoSubs
        .map((s) => `<option value="${escapeHtml(s.id)}"${s.id === selectedId ? ' selected' : ''}>${escapeHtml(s.label)}</option>`)
        .join('')}</optgroup>`
    );
  }

  return { html: parts.join(''), subs };
}

export function populateSubcategorySelect(selectEl, parentCategoryId, { includeNone = true, selectedId = '' } = {}) {
  if (!selectEl) return [];
  const { html, subs } = buildSubcategoryOptionsHtml(parentCategoryId, { includeNone, selectedId });
  selectEl.innerHTML = html;
  const validSelected = selectedId && subs.some((s) => s.id === selectedId) ? selectedId : '';
  selectEl.value = validSelected;
  return subs;
}

export function populateStoreSelect(selectEl, stores, { selectedId = '', includeEmpty = true, emptyLabel = 'Kein Geschäft' } = {}) {
  if (!selectEl) return;
  const parts = [];
  if (includeEmpty) {
    parts.push(`<option value="">${escapeHtml(emptyLabel)}</option>`);
  }
  for (const s of (stores || [])) {
    const suffix = s.isFavorite ? ' ★' : '';
    parts.push(`<option value="${escapeHtml(s.id)}"${s.id === selectedId ? ' selected' : ''}>${escapeHtml(s.name + suffix)}</option>`);
  }
  selectEl.innerHTML = parts.join('');
  if (selectedId && (stores || []).some((s) => s.id === selectedId)) {
    selectEl.value = selectedId;
  }
}

function renderEntryRowHtml(entry, { groupBy = 'category' } = {}) {
  const { main, sub } = resolveCategoryHierarchy(entry.categoryId, entry.subcategoryId);
  const store = entry.storeId ? getStoreById(entry.storeId) : null;
  const hasDiscount = (entry.totalSavings || 0) > 0.004;
  const when = formatShortEntryDate(entry.date);
  const place = groupBy === 'store' ? (sub ? sub.label : main.label) : store?.name;
  const meta = place ? `${place}, ${when.replace(/^(Heute|Gestern)$/, (word) => word.toLowerCase())}` : when;

  return `
    <div class="zettel-zug">
    <button type="button" class="zettel-weg" data-weg="${escapeHtml(entry.id)}" aria-label="${escapeHtml(entry.name)} löschen">Löschen</button>
    <button type="button" class="entry-row" data-edit-entry="${escapeHtml(entry.id)}">
      ${entry.quantity > 1 ? `<span class="rand">${escapeHtml(String(entry.quantity).replace('.', ','))}×</span>` : ''}
      <span class="entry-left">
        <span class="entry-name">${escapeHtml(entry.name)}</span>
        <span class="entry-meta">${escapeHtml(meta)}</span>
      </span>
      <span class="entry-right">
        <span class="item-price-final">${formatEuro(entry.totalFinalPrice)}</span>
        ${hasDiscount ? `<span class="item-price-normal">statt <s>${formatEuro(entry.totalNormalPrice)}</s></span>` : ''}
      </span>
    </button>
    </div>
  `;
}

/** Das %-Zeichen aus dem Logo steht überall für „gespart“. */
const PERCENT_MARK = '<span class="prozent" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><circle cx="7" cy="7" r="2.7"/><circle cx="17" cy="17" r="2.7"/><path d="M18.5 5.5l-13 13"/></svg></span>';

export function renderBreakdown({ container, entries, openCategories, groupBy = 'category' }) {
  if (!entries.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h3 class="empty-title">Hier steht noch nichts</h3>
        <p class="schritte-text leer-text">Sobald du einen Einkauf speicherst, siehst du hier, wofür du Geld ausgibst.</p>
        <button type="button" class="text-btn text-btn--eng" data-empty-action="manual">Von Hand eintragen</button>
      </div>
    `;
    return;
  }

  const mode = groupBy === 'store' ? 'store' : 'category';
  const groupsMap = new Map();

  if (mode === 'store') {
    for (const entry of entries) {
      const store = entry.storeId ? getStoreById(entry.storeId) : null;
      const storeKey = store ? `store:${store.id}` : 'store:__none__';
      if (!groupsMap.has(storeKey)) {
        groupsMap.set(storeKey, {
          groupKey: storeKey,
          label: store ? store.name : 'Ohne Geschäft',
          items: [],
          spent: 0,
          saved: 0,
          pieces: 0
        });
      }
      const g = groupsMap.get(storeKey);
      g.items.push(entry);
      g.spent = roundMoney(g.spent + (entry.totalFinalPrice || 0));
      g.saved = roundMoney(g.saved + (entry.totalSavings || 0));
      g.pieces += entry.quantity || 1;
    }
  } else {
    for (const entry of entries) {
      const { main } = resolveCategoryHierarchy(entry.categoryId, entry.subcategoryId);
      const key = main.id;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          groupKey: key,
          label: main.label,
          items: [],
          spent: 0,
          saved: 0,
          pieces: 0
        });
      }
      const g = groupsMap.get(key);
      g.items.push(entry);
      g.spent = roundMoney(g.spent + (entry.totalFinalPrice || 0));
      g.saved = roundMoney(g.saved + (entry.totalSavings || 0));
      g.pieces += entry.quantity || 1;
    }
  }

  const groups = Array.from(groupsMap.values()).sort((a, b) => b.spent - a.spent);

  container.innerHTML = groups.map((g) => {
    const isOpen = openCategories.has(g.groupKey);
    const countText = g.pieces === 1 ? '1 Artikel' : `${g.pieces} Artikel`;

    return `
      <div class="cat-accordion ${isOpen ? 'open' : ''}" data-cat-group="${escapeHtml(g.groupKey)}">
        <button type="button" class="cat-header" data-toggle-cat="${escapeHtml(g.groupKey)}" aria-expanded="${isOpen}">
          <span class="cat-name">${escapeHtml(g.label)}</span>
          <span class="cat-total">${formatEuro(g.spent)}</span>
          <span class="cat-count">${countText}</span>
          ${g.saved > 0 ? `<span class="cat-saved">${PERCENT_MARK}${formatEuro(g.saved)} gespart</span>` : ''}
          <svg class="cat-pfeil" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
        </button>
        <div class="cat-items-wrap">
          <div class="cat-items">
            ${g.items.map((item) => renderEntryRowHtml(item, { groupBy: mode })).join('')}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

export function renderStorePickerList({ container, stores, selectedId, favoriteStoreId, query, limitedTo = '', categoryId = '' }) {
  const q = String(query || '').trim();
  const qLower = q.toLowerCase();

  const filtered = qLower
    ? stores.filter((s) => s.name.toLowerCase().includes(qLower))
    : stores;

  const exactMatch = stores.some((s) => s.name.toLowerCase() === qLower);
  const rows = [];

  if (limitedTo) {
    rows.push(`
      <div class="picker-nur">
        <span>Hausmarke, gibt es nur bei ${escapeHtml(limitedTo)}</span>
        <button type="button" class="picker-alle" data-show-all-stores>Alle zeigen</button>
      </div>
    `);
  }

  if (q && !exactMatch && !limitedTo) {
    rows.push(`
      <button type="button" class="picker-option picker-option-add" data-add-store="${escapeHtml(q)}">
        <span>+ „${escapeHtml(q)}“ hinzufügen</span>
        <span class="picker-badge">Neu</span>
      </button>
    `);
  }

  if (!q) {
    rows.push(`
      <button type="button" class="picker-option ${!selectedId ? 'selected' : ''}" data-select-store="">
        <span>Kein Geschäft</span>
        ${!selectedId ? renderIcon('check', { size: 16 }) : ''}
      </button>
    `);
  }

  const groups = q || limitedTo ? [{ label: '', stores: filtered }] : groupStores(filtered, categoryId);
  for (const { label, stores: members } of groups) {
  if (label) rows.push(`<p class="picker-gruppe">${escapeHtml(label)}</p>`);
  for (const s of members) {
    const isSelected = s.id === selectedId;
    const isProductFav = Boolean(favoriteStoreId && s.id === favoriteStoreId);
    const isGlobalFav = Boolean(s.isFavorite);
    const badgeParts = [];
    if (isProductFav) badgeParts.push('Standard');
    else if (s.custom) badgeParts.push('Eigenes');
    if (isSelected) badgeParts.push(renderIcon('check', { size: 16 }));

    rows.push(`
      <div class="picker-option-row ${isSelected ? 'selected' : ''}">
        <button type="button" class="picker-option ${isSelected ? 'selected' : ''}" data-select-store="${escapeHtml(s.id)}">
          <span>${escapeHtml(s.name)}</span>
          <span class="picker-badge">${badgeParts.join(' ')}</span>
        </button>
        <button
          type="button"
          class="picker-star-btn ${isGlobalFav ? 'is-fav' : ''}"
          data-pin-favorite-store="${escapeHtml(s.id)}"
          aria-pressed="${isGlobalFav}"
          aria-label="${escapeHtml(s.name)} als Lieblings-Geschäft markieren"
          title="${isGlobalFav ? 'Aus Favoriten entfernen' : 'Als Lieblings-Geschäft merken'}"
        >
          ${renderIcon(isGlobalFav ? 'starFilled' : 'star', { size: 16 })}
        </button>
      </div>
    `);
  }
  }

  container.innerHTML = rows.join('');
}

/** Rabatte, die man selbst in den letzten sieben Tagen bezahlt hat: Barcode → { price, before, store, date }. */
function ownDeals() {
  const since = toISODate(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
  const deals = {};
  for (const e of getEntries()) {
    if (!e.barcode || e.date < since || !(e.unitFinalPrice > 0 && e.unitFinalPrice < e.unitNormalPrice)) continue;
    if (deals[e.barcode] && deals[e.barcode].date >= e.date) continue;
    deals[e.barcode] = { own: true, price: e.unitFinalPrice, before: e.unitNormalPrice, store: getStoreById(e.storeId)?.name || '', date: e.date };
  }
  return deals;
}

const dayAndMonth = (iso) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;

export function renderProductsList({
  container,
  products,
  query,
  categoryFilter = '',
  storeFilter = '',
  groupByCategory = false
}) {
  const q = (query || '').trim().toLowerCase();
  const search = createSearch(products);
  const hits = q ? search.find(products, q) : products;
  const named = new Set(hits);
  // Treffer im Namen zuerst, danach Kategorie, Geschäft und Barcode
  const filtered = [...hits, ...products.filter((p) => !named.has(p))].filter((p) => {
    const { main, sub } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
    if (categoryFilter === '__custom__' && !main.custom) return false;
    if (categoryFilter === '__auto__' && main.custom) return false;
    if (
      categoryFilter &&
      categoryFilter !== '__custom__' &&
      categoryFilter !== '__auto__' &&
      main.id !== categoryFilter
    ) {
      return false;
    }

    if (storeFilter) {
      const hasStore = p.favoriteStoreId === storeFilter || p.pricesByStore?.[storeFilter] != null;
      if (!hasStore) return false;
    }

    if (!q || named.has(p)) return true;
    const favStore = p.favoriteStoreId ? getStoreById(p.favoriteStoreId) : null;
    return (
      (p.barcode || '').includes(q) ||
      main.label.toLowerCase().includes(q) ||
      (sub && sub.label.toLowerCase().includes(q)) ||
      (favStore && favStore.name.toLowerCase().includes(q))
    );
  });

  if (!filtered.length) {
    const hasFilter = Boolean(q || categoryFilter || storeFilter);
    const guessed = q ? search.guess(products, q) : [];
    if (guessed.length) {
      const typed = query.trim();
      container.innerHTML = `
        <div class="empty-state">
          <h3 class="empty-title">„${escapeHtml(typed)}“ steht bei keinem Produkt</h3>
          <p class="empty-text">Meinst du eins davon? Die App merkt es sich.</p>
          <div class="blatt gemeint">${guessed.map((p) => `<button type="button" class="vorschlag" data-gemeint="${escapeHtml(typed)}" data-gemeint-name="${escapeHtml(p.name)}"><span class="vorschlag-name">${escapeHtml(p.name)}</span></button>`).join('')}</div>
        </div>`;
      return;
    }
    container.innerHTML = `
      <div class="empty-state">
        ${hasFilter ? '' : `<svg class="leer-milch" viewBox="0 0 110 184" aria-hidden="true"><g fill="#fff" stroke="#1b1a17" stroke-width="3" stroke-linejoin="round"><path d="M22 4h66v10H22z"/><path d="M4 46 22 14h66l18 32z" fill="#f6f4ef"/><path d="M4 46h102v140H4z"/><rect x="18" y="98" width="74" height="52" rx="6"/></g><path d="M28 107v34M35 107v34M44 107v34M52 107v34M61 107v34M67 107v34M76 107v34M82 107v34" stroke="#1b1a17" stroke-width="3.4"/><text x="17" y="82" font-size="25" font-weight="700" fill="#1b1a17">Milch</text></svg>`}
        <h3 class="empty-title">${hasFilter ? 'Kein Produkt gefunden' : 'Noch keine Produkte gespeichert'}</h3>
        <p class="empty-text">${hasFilter
          ? 'Versuche einen anderen Suchbegriff oder setze den Filter zurück.'
          : 'Scanne einen Barcode und speichere ihn, dann steht das Produkt hier.'}</p>
      </div>
    `;
    return;
  }

  const seenPrices = allSeenPrices();
  const paid = ownDeals();

  const renderCard = (p) => {
    const { main, sub } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
    const preferred = getProductPreferredDefaults(p);
    const favStore = preferred.storeId ? getStoreById(preferred.storeId) : null;
    const catDisplay = sub ? sub.label : main.label;

    const thumbHtml = p.imageUrl
      ? `<div class="product-db-thumb"><img src="${escapeHtml(p.imageUrl)}" alt="" /></div>`
      : `<div class="product-db-thumb">${renderIcon((sub || main).icon, { size: 22 })}</div>`;

    const hasPrice = preferred.normalPrice != null && preferred.normalPrice > 0;
    const seen = seenPrice(p.barcode, seenPrices);
    const normal = hasPrice ? preferred.normalPrice : seen?.price || null;
    const deal = [paid[p.barcode], seen?.deal].find((d) => d && (d.before || normal) > d.price) || null;
    const at = (store) => (store ? ` bei ${store}` : '');
    const metaText = deal
      ? `${deal.own ? 'Mit Rabatt' : 'Angebot'}${at(deal.store)}, ${dayAndMonth(deal.date)}`
      : !hasPrice && normal ? `Gesehen${at(seen.store)}, ${dayAndMonth(seen.date)}${seen.date.slice(0, 4)}`
      : favStore ? favStore.name : catDisplay;
    const metaHtml = `<span>${escapeHtml(metaText)}</span>`;
    const priceHtml = deal
      ? `<span class="product-db-price ist-angebot"><s><span class="visually-hidden">Statt </span>${formatEuro(deal.before || normal)}</s><span class="visually-hidden"> jetzt </span><b>${formatEuro(deal.price)}</b></span>`
      : normal ? `<span class="product-db-price">${formatEuro(normal)}</span>`
      : '<span class="product-db-price product-db-price--fehlt">Preis fehlt</span>';
    const pricedStores = Object.entries(p.pricesByStore || {})
      .map(([id, price]) => ({ store: getStoreById(id), price }))
      .filter(({ store, price }) => store && price > 0)
      .sort((a, b) => a.price - b.price);
    const unitPriceAttr = hasPrice ? String(preferred.normalPrice) : '0';

    return `
      <div class="product-swipe-row" data-swipe-barcode="${escapeHtml(p.barcode)}">
        <div class="swipe-actions swipe-actions--left" aria-hidden="true">
          <button type="button" class="swipe-action-btn swipe-action-edit" data-swipe-edit="${escapeHtml(p.barcode)}" tabindex="-1">
            <span class="wisch-wort">Bearbeiten</span>
          </button>
        </div>
        <div class="swipe-actions swipe-actions--right" aria-hidden="true">
          <button type="button" class="swipe-action-btn swipe-action-delete" data-swipe-delete="${escapeHtml(p.barcode)}" tabindex="-1">
            <span class="wisch-wort">Löschen</span>
          </button>
        </div>

        <div class="product-db-card" data-swipe-surface>
          <div class="product-db-main-row">
            <button type="button" class="product-db-card-btn" data-edit-product="${escapeHtml(p.barcode)}">
              ${thumbHtml}
              <div class="product-db-info">
                <div class="product-db-name"><span class="durchstreichen">${escapeHtml(p.name)}</span></div>
                <div class="product-db-meta">${metaHtml}</div>
              </div>
            </button>
            <div class="product-db-right">
              ${priceHtml}
              <button
                type="button"
                class="btn-instant-rebuy"
                data-open-qty-rebuy="${escapeHtml(p.barcode)}"
                aria-expanded="false"
                aria-label="${escapeHtml(p.name)} mit Menge erfassen"
                title="${hasPrice ? 'Menge wählen & erfassen' : 'Preis eingeben und erfassen'}"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14"/>
                </svg>
              </button>
            </div>
          </div>

          ${hasPrice ? `
          <div class="quick-qty-bar" data-qty-bar="${escapeHtml(p.barcode)}" data-unit-price="${unitPriceAttr}" data-qty="1" aria-hidden="true">
            <div class="quick-qty-inner${pricedStores.length > 1 ? ' mit-laden' : ''}">
              ${pricedStores.length > 1 ? `
              <select class="quick-qty-store" data-qty-store aria-label="Geschäft wählen">
                ${pricedStores.map(({ store, price }) => `<option value="${escapeHtml(store.id)}" data-price="${price}"${store.id === preferred.storeId ? ' selected' : ''}>${escapeHtml(store.name)}, ${formatEuro(price)}</option>`).join('')}
              </select>` : ''}
              <div class="quick-qty-stepper">
                <button type="button" class="quick-qty-step" data-qty-delta="-1" aria-label="Weniger">−</button>
                <span class="quick-qty-val tabular">1×</span>
                <button type="button" class="quick-qty-step" data-qty-delta="1" aria-label="Mehr">+</button>
              </div>
              <button type="button" class="btn btn--prominent quick-qty-confirm" data-confirm-rebuy="${escapeHtml(p.barcode)}">
                ${formatEuro(preferred.normalPrice)} eintragen
              </button>
              <div class="preis-frage">
                <span class="preis-frage-text">Stimmt der Preis?</span>
                <button type="button" class="preis-antwort" data-rebuy-change="price">Neuer Preis</button>
                <button type="button" class="preis-antwort" data-rebuy-change="discount">Rabatt</button>
              </div>
            </div>
          </div>
          ` : ''}
        </div>
      </div>
    `;
  };

  if (!groupByCategory) {
    container.innerHTML = filtered.map(renderCard).join('');
    return;
  }

  const groups = new Map();
  for (const p of filtered) {
    const { main } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
    if (!groups.has(main.id)) groups.set(main.id, { cat: main, items: [] });
    groups.get(main.id).items.push(p);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.cat.custom !== b.cat.custom) return a.cat.custom ? -1 : 1;
    return a.cat.label.localeCompare(b.cat.label, 'de');
  });

  container.innerHTML = ordered.map(({ cat, items }) => {
    return `
      <div class="products-group">
        <div class="products-group-head">
          <span class="products-group-title">${escapeHtml(cat.label)}</span>
          <span class="products-group-count">${items.length}</span>
        </div>
        <div class="products-group-items">
          ${items.map(renderCard).join('')}
        </div>
      </div>
    `;
  }).join('');
}

export function computeReceiptReviewSummary(items = []) {
  let selectedCount = 0;
  let totalPieces = 0;
  let totalNormal = 0;
  let totalSpent = 0;
  let totalSaved = 0;

  for (const item of items) {
    if (!item || item.included === false) continue;
    selectedCount += 1;
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const normal = roundMoney(Number(item.totalNormalPrice ?? item.normalPrice) || 0);
    const finalVal = roundMoney(Number(item.totalFinalPrice ?? item.finalPrice) || 0);
    const saved = Math.max(0, roundMoney(normal - finalVal));

    totalPieces += qty;
    totalNormal = roundMoney(totalNormal + normal);
    totalSpent = roundMoney(totalSpent + finalVal);
    totalSaved = roundMoney(totalSaved + saved);
  }

  return { selectedCount, totalPieces, totalNormal, totalSpent, totalSaved };
}

export function renderReceiptReviewList({ container, items = [] }) {
  if (!container) return;

  if (!items.length) {
    container.innerHTML = `
      <div class="empty-state receipt-empty-state">
        <h3 class="empty-title">Keine Artikel erkannt</h3>
        <p class="empty-text">Ergänze einen Artikel oder scanne den Bon nochmal.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = items.map((item, idx) => {
    const included = item.included !== false;
    const { main, sub } = resolveCategoryHierarchy(item.categoryId, item.subcategoryId);
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const totalNormal = roundMoney(Number(item.totalNormalPrice ?? item.normalPrice) || 0);
    const totalFinal = roundMoney(Number(item.totalFinalPrice ?? item.finalPrice) || 0);
    const savings = Math.max(0, roundMoney(totalNormal - totalFinal));
    const discountPct = totalNormal > 0 && savings > 0.004
      ? roundPercent((savings / totalNormal) * 100)
      : 0;

    const rawName = String(item.rawName || '').trim();
    const cleanName = String(item.name || '').trim();
    const renamed = Boolean(rawName && cleanName && rawName.toLowerCase() !== cleanName.toLowerCase());

    let aliasHintHtml = '';
    if (item.fromAlias && rawName) {
      aliasHintHtml = `<span class="receipt-alias-hint receipt-alias-hint--matched" data-receipt-alias-hint="${idx}">Kürzel erkannt: „${escapeHtml(rawName)}“</span>`;
    } else if (renamed) {
      aliasHintHtml = `<span class="receipt-alias-hint receipt-alias-hint--learn" data-receipt-alias-hint="${idx}">Kürzel „${escapeHtml(rawName)}“ wird beim Speichern gemerkt</span>`;
    } else if (rawName) {
      aliasHintHtml = `<span class="receipt-alias-hint" data-receipt-alias-hint="${idx}">So steht es auf dem Bon</span>`;
    }

    const catOptions = buildCategoryOptionsHtml({ selectedId: main.id });
    const { html: subOptions } = buildSubcategoryOptionsHtml(main.id, {
      includeNone: true,
      selectedId: sub ? sub.id : ''
    });

    return `
      <div class="receipt-item-card${included ? '' : ' is-excluded'}${item._open ? ' is-open' : ''}" data-receipt-idx="${idx}">
        <div class="receipt-item-top">
          <label class="receipt-check-wrap" aria-label="Artikel ${idx + 1} übernehmen">
            <input type="checkbox" class="receipt-item-check" data-receipt-field="included"${included ? ' checked' : ''} />
          </label>
          <button type="button" class="receipt-item-summary" data-receipt-toggle aria-expanded="${Boolean(item._open)}">
            <span class="receipt-item-title" data-receipt-title>${escapeHtml(cleanName || 'Neuer Artikel')}</span>
            <span class="receipt-item-price tabular" data-receipt-price>${formatEuro(totalFinal)}</span>
            ${renderIcon('chevronDown', { size: 17, className: 'receipt-item-chevron' })}
          </button>
        </div>

        ${item.priceReadAs || item.priceDoubt ? `<p class="bon-preis-hinweis">${item.priceReadAs
          ? `Preis korrigiert, gelesen war ${formatEuro(item.priceReadAs)}`
          : 'Preis bitte prüfen'}</p>` : ''}
        ${savings > 0.004 ? `
        <div class="receipt-item-discount-row">
          <span class="receipt-discount-badge">−${formatPercent(discountPct)} %, ${formatEuro(savings)} gespart</span>
          ${item.discountNote ? `<span class="receipt-discount-note">${escapeHtml(item.discountNote)}</span>` : ''}
        </div>
        ` : ''}

        <div class="receipt-item-details">
          <div class="receipt-item-name-col">
            <input
              type="text"
              class="field field-sm receipt-item-name"
              data-receipt-field="name"
              value="${escapeHtml(cleanName)}"
              placeholder="Artikelname"
              autocomplete="off"
              aria-label="Artikelname"
            />
            ${aliasHintHtml}
          </div>

        <div class="receipt-item-prices">
          <label class="receipt-mini-field receipt-mini-field--qty">
            <span class="receipt-mini-label">Menge</span>
            <input
              type="number"
              class="field field-sm tabular"
              data-receipt-field="quantity"
              min="1"
              max="99"
              inputmode="numeric"
              value="${qty}"
            />
          </label>

          <label class="receipt-mini-field">
            <span class="receipt-mini-label">Normalpreis (€)</span>
            <input
              type="text"
              class="field field-sm tabular"
              data-receipt-field="normalPrice"
              inputmode="decimal"
              value="${escapeHtml(formatInputMoney(totalNormal))}"
            />
          </label>

          <label class="receipt-mini-field">
            <span class="receipt-mini-label">Endpreis (€)</span>
            <input
              type="text"
              class="field field-sm tabular receipt-final-input"
              data-receipt-field="finalPrice"
              inputmode="decimal"
              value="${escapeHtml(formatInputMoney(totalFinal))}"
            />
          </label>
        </div>

        <div class="receipt-item-cats">
          <select class="field field-select field-sm receipt-item-cat" data-receipt-field="categoryId" aria-label="Hauptkategorie">
            ${catOptions}
          </select>
          <select class="field field-select field-sm receipt-item-subcat" data-receipt-field="subcategoryId" aria-label="Unterkategorie">
            ${subOptions}
          </select>
        </div>
        </div>
      </div>
    `;
  }).join('');
}
