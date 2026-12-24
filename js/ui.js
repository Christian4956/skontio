import {
  CATEGORIES,
  getCustomCategories,
  getSubcategoriesFor,
  resolveCategoryHierarchy
} from './categories.js';
import {
  formatEuro,
  formatInputMoney,
  formatPercent,
  roundMoney,
  roundPercent
} from './calculator.js';
import { getProductPreferredDefaults, getStoreById } from './db.js';
import { renderIcon } from './icons.js';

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
  const qtyHtml = entry.quantity > 1 ? `<span class="qty-pill">${entry.quantity}×</span>` : '';

  const metaParts = [formatShortEntryDate(entry.date)];
  if (groupBy === 'category' && store) {
    metaParts.push(store.name);
  }
  if (entry.quantity > 1) {
    metaParts.push(`${formatEuro(entry.unitFinalPrice)} pro Stück`);
  }

  let badgeHtml = '';
  if (groupBy === 'category' && sub) {
    badgeHtml = `<span class="entry-subcat-pill">${escapeHtml(sub.label)}</span>`;
  } else if (groupBy === 'store') {
    const catText = sub ? `${main.label} · ${sub.label}` : main.label;
    badgeHtml = `<span class="entry-subcat-pill">${escapeHtml(catText)}</span>`;
  }

  return `
    <button type="button" class="entry-row" data-edit-entry="${escapeHtml(entry.id)}">
      <div class="entry-left">
        <div class="entry-title-line">
          ${qtyHtml}
          <span class="entry-name">${escapeHtml(entry.name)}</span>
        </div>
        <div class="entry-meta">
          ${badgeHtml}
          <span>${escapeHtml(metaParts.join(', '))}</span>
        </div>
      </div>
      <div class="entry-right">
        <div class="entry-prices">
          ${hasDiscount ? `<span class="item-price-normal">${formatEuro(entry.totalNormalPrice)}</span>` : ''}
          <span class="item-price-final">${formatEuro(entry.totalFinalPrice)}</span>
        </div>
        ${hasDiscount
          ? `<span class="item-savings-tag">${formatEuro(entry.totalSavings)} günstiger (−${formatPercent(entry.discountPercent)} %)</span>`
          : ''}
      </div>
    </button>
  `;
}

export function renderBreakdown({ container, entries, openCategories, totalSpent, groupBy = 'category' }) {
  if (!entries.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon-wrap" aria-hidden="true">${renderIcon('receipt', { size: 28 })}</div>
        <h3 class="empty-title">Noch keine Ausgaben in diesem Zeitraum</h3>
        <p class="empty-text">Scanne einen Barcode oder Kassenbon – oder erfasse einen Einkauf ohne Code.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn--prominent" data-empty-action="scan">Barcode scannen</button>
          <button type="button" class="btn btn--tinted" data-empty-action="receipt" data-open-receipt="true">Bon scannen</button>
          <button type="button" class="btn btn--tinted" data-empty-action="manual">Ohne Barcode</button>
        </div>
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
          icon: 'store',
          color: store ? 'var(--accent)' : '#636366',
          originTag: store?.custom
            ? '<span class="cat-origin-tag cat-origin-tag--custom">Eigenes</span>'
            : '',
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
          icon: main.icon,
          color: main.color,
          originTag: main.custom
            ? '<span class="cat-origin-tag cat-origin-tag--custom">Eigene</span>'
            : '<span class="cat-origin-tag">Auto</span>',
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
    const sharePct = totalSpent > 0 ? Math.max(3, Math.round((g.spent / totalSpent) * 100)) : 0;
    const countText = g.pieces === 1 ? '1 Artikel' : `${g.pieces} Artikel`;
    const savedHtml = g.saved > 0
      ? `<span class="cat-saved">${formatEuro(g.saved)} gespart</span>`
      : `<span>${sharePct} % Anteil</span>`;

    return `
      <div class="cat-accordion ${isOpen ? 'open' : ''}" data-cat-group="${escapeHtml(g.groupKey)}">
        <button type="button" class="cat-header" data-toggle-cat="${escapeHtml(g.groupKey)}" aria-expanded="${isOpen}">
          <div class="cat-icon-badge" style="background: color-mix(in srgb, ${g.color} 15%, transparent); color: ${g.color};">
            ${renderIcon(g.icon, { size: 21 })}
          </div>
          <div class="cat-meta">
            <div class="cat-name-row">
              <span class="cat-name-wrap">
                <span class="cat-name">${escapeHtml(g.label)}</span>
                ${g.originTag}
              </span>
              <span class="cat-total">${formatEuro(g.spent)}</span>
            </div>
            <div class="cat-sub-row">
              <span>${countText}</span>
              ${savedHtml}
            </div>
            <div class="cat-share-bar">
              <div class="cat-share-fill" style="width:${sharePct}%; background:${g.color}"></div>
            </div>
          </div>
          ${renderIcon('chevronDown', { size: 19, className: 'cat-chevron' })}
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

export function renderStorePickerList({ container, stores, selectedId, favoriteStoreId, query }) {
  const q = String(query || '').trim();
  const qLower = q.toLowerCase();

  const filtered = qLower
    ? stores.filter((s) => s.name.toLowerCase().includes(qLower))
    : stores;

  const exactMatch = stores.some((s) => s.name.toLowerCase() === qLower);
  const rows = [];

  if (q && !exactMatch) {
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

  for (const s of filtered) {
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

  container.innerHTML = rows.join('');
}

export function renderProductsList({
  container,
  products,
  query,
  categoryFilter = '',
  storeFilter = '',
  groupByCategory = false
}) {
  const q = (query || '').trim().toLowerCase();
  const filtered = products.filter((p) => {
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

    if (!q) return true;
    const favStore = p.favoriteStoreId ? getStoreById(p.favoriteStoreId) : null;
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.barcode || '').includes(q) ||
      main.label.toLowerCase().includes(q) ||
      (sub && sub.label.toLowerCase().includes(q)) ||
      (favStore && favStore.name.toLowerCase().includes(q))
    );
  });

  if (!filtered.length) {
    const hasFilter = Boolean(q || categoryFilter || storeFilter);
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon-wrap" aria-hidden="true">${renderIcon('box', { size: 28 })}</div>
        <h3 class="empty-title">${hasFilter ? 'Kein Produkt gefunden' : 'Noch keine Produkte gespeichert'}</h3>
        <p class="empty-text">${hasFilter
          ? 'Versuche einen anderen Suchbegriff oder setze den Filter zurück.'
          : 'Sobald du einen Barcode scannst und sicherst, merkt sich Skontio dein Foto, dein Favoriten-Geschäft und den Normalpreis.'}</p>
      </div>
    `;
    return;
  }

  const renderCard = (p) => {
    const { main, sub } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
    const preferred = getProductPreferredDefaults(p);
    const favStore = preferred.storeId ? getStoreById(preferred.storeId) : null;
    const catOrigin = main.custom ? ' (Eigene)' : '';
    const catDisplay = sub
      ? `${main.label}${catOrigin} · ${sub.label}`
      : `${main.label}${catOrigin}`;

    const thumbHtml = p.imageUrl
      ? `<div class="product-db-thumb"><img src="${escapeHtml(p.imageUrl)}" alt="" /></div>`
      : `<div class="product-db-thumb" style="background: color-mix(in srgb, ${main.color} 15%, transparent); color: ${main.color};">${renderIcon(main.icon, { size: 20 })}</div>`;

    const metaHtml = favStore
      ? `<span class="product-fav-tag">${renderIcon('starFilled', { size: 12 })} ${escapeHtml(favStore.name)}</span><span>${escapeHtml(catDisplay)}</span>`
      : `<span>${escapeHtml(catDisplay)}, ${escapeHtml(p.barcode)}</span>`;

    const hasPrice = preferred.normalPrice != null && preferred.normalPrice > 0;
    const unitPriceAttr = hasPrice ? String(preferred.normalPrice) : '0';

    return `
      <div class="product-swipe-row" data-swipe-barcode="${escapeHtml(p.barcode)}">
        <div class="swipe-actions swipe-actions--left" aria-hidden="true">
          <button type="button" class="swipe-action-btn swipe-action-edit" data-swipe-edit="${escapeHtml(p.barcode)}" tabindex="-1">
            <span>Bearbeiten</span>
          </button>
        </div>
        <div class="swipe-actions swipe-actions--right" aria-hidden="true">
          <button type="button" class="swipe-action-btn swipe-action-delete" data-swipe-delete="${escapeHtml(p.barcode)}" tabindex="-1">
            <span>Löschen</span>
          </button>
        </div>

        <div class="product-db-card" data-swipe-surface>
          <div class="product-db-main-row">
            <button type="button" class="product-db-card-btn" data-edit-product="${escapeHtml(p.barcode)}">
              ${thumbHtml}
              <div class="product-db-info">
                <div class="product-db-name">${escapeHtml(p.name)}</div>
                <div class="product-db-meta">${metaHtml}</div>
              </div>
            </button>
            <div class="product-db-right">
              <span class="product-db-price">${preferred.normalPrice != null ? formatEuro(preferred.normalPrice) : '–'}</span>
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
            <div class="quick-qty-inner">
              <div class="quick-qty-stepper">
                <button type="button" class="quick-qty-step" data-qty-delta="-1" aria-label="Weniger">−</button>
                <span class="quick-qty-val tabular">1×</span>
                <button type="button" class="quick-qty-step" data-qty-delta="1" aria-label="Mehr">+</button>
              </div>
              <button type="button" class="btn btn--prominent quick-qty-confirm" data-confirm-rebuy="${escapeHtml(p.barcode)}">
                Erfassen · ${formatEuro(preferred.normalPrice)}
              </button>
              <button type="button" class="quick-qty-cancel" data-cancel-rebuy="${escapeHtml(p.barcode)}" aria-label="Abbrechen">×</button>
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
    const badge = cat.custom
      ? '<span class="cat-origin-tag cat-origin-tag--custom">Eigene</span>'
      : '<span class="cat-origin-tag">Auto</span>';
    return `
      <div class="products-group">
        <div class="products-group-head">
          <span class="products-group-dot" style="background:${cat.color}"></span>
          <span class="products-group-title">${escapeHtml(cat.label)}</span>
          ${badge}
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
        <div class="empty-icon-wrap" aria-hidden="true">${renderIcon('receipt', { size: 26 })}</div>
        <h3 class="empty-title">Keine Positionen erkannt</h3>
        <p class="empty-text">Füge manuell eine Position hinzu oder wähle ein schärferes Foto vom Kassenbon.</p>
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
      aliasHintHtml = `<span class="receipt-alias-hint" data-receipt-alias-hint="${idx}">Bon-Kürzel: „${escapeHtml(rawName)}“ · Umbenennen merkt es lokal</span>`;
    }

    const catOptions = buildCategoryOptionsHtml({ selectedId: main.id });
    const { html: subOptions } = buildSubcategoryOptionsHtml(main.id, {
      includeNone: true,
      selectedId: sub ? sub.id : ''
    });

    return `
      <div class="receipt-item-card${included ? '' : ' is-excluded'}" data-receipt-idx="${idx}">
        <div class="receipt-item-top">
          <label class="receipt-check-wrap" aria-label="Position ${idx + 1} übernehmen">
            <input type="checkbox" class="receipt-item-check" data-receipt-field="included"${included ? ' checked' : ''} />
          </label>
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

        ${savings > 0.004 ? `
        <div class="receipt-item-discount-row">
          <span class="receipt-discount-badge">−${formatPercent(discountPct)} % · ${formatEuro(savings)} gespart</span>
          ${item.discountNote ? `<span class="receipt-discount-note">${escapeHtml(item.discountNote)}</span>` : ''}
        </div>
        ` : ''}

        <div class="receipt-item-cats">
          <select class="field field-select field-sm receipt-item-cat" data-receipt-field="categoryId" aria-label="Hauptkategorie">
            ${catOptions}
          </select>
          <select class="field field-select field-sm receipt-item-subcat" data-receipt-field="subcategoryId" aria-label="Unterkategorie">
            ${subOptions}
          </select>
        </div>
      </div>
    `;
  }).join('');
}
