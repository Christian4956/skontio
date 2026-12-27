import { APP_CONFIG, isPlaceholderUrl } from './config.js?v=78';
import { initNotice } from './notice.js?v=78';
import { initMonthReview } from './monat.js?v=78';
import { initPullToReload } from './ziehen.js?v=78';
import { buildDiagnosticSummary, initErrorCapture } from './diagnostics.js?v=78';
import {
  CATEGORIES,
  CUSTOM_CATEGORY_COLORS,
  addCustomCategory,
  addCustomSubcategory,
  deleteCustomCategory,
  deleteCustomSubcategory,
  detectCategory,
  getCategory,
  getCustomCategories,
  getCustomSubcategories,
  resolveCategoryHierarchy,
  restoreCustomCategory,
  restoreCustomSubcategory
} from './categories.js?v=78';
import {
  calcFromFinalPrice,
  calcFromPercent,
  formatEuro,
  formatInputMoney,
  formatPercent,
  parseDecimal,
  roundMoney,
  roundPercent
} from './calculator.js?v=78';
import {
  addCustomStore,
  setProductPrices,
  clearAllEntries,
  compressProductPhoto,
  storeProductImagesLocally,
  deleteEntry,
  deleteProduct,
  exportBackupJSON,
  exportProductListJSON,
  getAllStores,
  getEntries,
  getEntryById,
  getProductByBarcode,
  getProductPreferredDefaults,
  getProductsList,
  getSettings,
  getStoreById,
  importBackupJSON,
  importStorePackJSON,
  learnReceiptAlias,
  restoreEntry,
  getShoppingList,
  saveShoppingList,
  deleteCustomStore,
  restoreCustomStore,
  restoreProduct,
  saveEntry,
  saveSettings,
  toggleFavoriteStore,
  upsertProduct
} from './db.js?v=78';
import { renderIcon } from './icons.js?v=78';
import { compareWithLastMonth, entriesToCSV, pastPurchases, priceHistoryHtml, unitPrice } from './extras.js?v=78';
import { initShopping, tickOffPurchased } from './shopping.js?v=78';
import { chainLabel, storesForProduct } from './housebrands.js?v=78';
import { groupStores } from './stores.js?v=78';
import { fetchMissingWords, learnWord } from './suche.js?v=78';
import { initSwipeDelete } from './wischen.js?v=78';
import { catchUp, placeholderName, waitFor, waitingBarcodes } from './nachholen.js?v=78';
import {
  animateStretchBubble,
  closeModalToOrigin,
  enableSheetSwipeDismiss,
  openModalWithOrigin,
  pulsePop,
  resolveMotionLevel,
  swapDateLabel
} from './motion.js?v=78';
import { closePostit, openPostit } from './postit.js?v=78';
import { startTutorial } from './anleitung.js?v=78';
import { initTripDiscount } from './rabatt.js?v=78';
import { lookupBarcode } from './openfoodfacts.js?v=78';
import { refreshPrices } from './preise.js?v=78';
import { renderOfferLinks } from './angebote.js?v=78';
import { parseGermanReceiptText, scanReceiptImage, spreadBasketDiscount } from './receipt.js?v=78';
import { captureFrame, findBarcodeInCanvas, photoToCanvas, startScanner, stopScanner, toggleTorch } from './scanner.js?v=78';
import { isReadableReceipt } from './recognize.js?v=78';
import {
  computeReceiptReviewSummary,
  computeSummary,
  escapeHtml,
  filterEntriesByPeriod,
  formatPeriodLabel,
  formatShortEntryDate,
  isSamePeriod,
  parseISODate,
  populateCategorySelect,
  populateStoreSelect,
  populateSubcategorySelect,
  renderBreakdown,
  renderProductsList,
  renderReceiptReviewList,
  renderStorePickerList,
  toISODate
} from './ui.js?v=78';

// --- App State ---
const state = {
  tab: 'dashboard',
  period: 'month',
  breakdownMode: 'category',
  anchorDate: new Date(),
  openCategories: new Set(),
  productSearch: '',
  productCategoryFilter: '',
  productStoreFilter: '',
  productGroupByCategory: false,
  selectedCustomCatColor: CUSTOM_CATEGORY_COLORS[0],
  selectedInlineCatColor: CUSTOM_CATEGORY_COLORS[0],

  displayedSpent: 0,
  displayedSaved: 0,

  // Entry / Product Sheet State
  calcLastEdited: 'percent',
  userPickedCategory: false,
  currentCalc: null,
  currentFavoriteStoreId: '',
  setStoreAsFavorite: false,
  barcodeLookupToken: 0,

  // Receipt Scanner Sheet State
  receipt: {
    scanToken: 0,
    detectedStoreName: '',
    items: [],
    receiptTotal: null,
    basketDiscounts: [],
    confidence: null
  },
  scanTrigger: null
};


// --- DOM References ---
const els = {
  launchScreen: document.getElementById('launch-screen'),
  views: {
    dashboard: document.getElementById('view-dashboard'),
    shopping: document.getElementById('view-shopping'),
    products: document.getElementById('view-products'),
    settings: document.getElementById('view-settings')
  },
  navItems: document.querySelectorAll('[data-tab]'),
  mobileTabbar: document.getElementById('mobile-tabbar'),
  mobileTabIndicator: document.querySelector('#mobile-tabbar .tabbar-indicator'),
  sidebarNav: document.getElementById('sidebar-nav'),
  sidebarIndicator: document.getElementById('sidebar-indicator'),
  toolbarTitle: document.getElementById('toolbar-title'),
  periodSegmented: document.getElementById('period-segmented'),
  periodTabs: document.querySelectorAll('.period-tab'),
  datePrev: document.getElementById('btn-date-prev'),
  dateNext: document.getElementById('btn-date-next'),
  dateLabel: document.getElementById('date-label'),
  dateTodayBtn: document.getElementById('btn-date-today'),

  statSpent: document.getElementById('stat-spent'),
  statSaved: document.getElementById('stat-saved'),
  statItemsCount: document.getElementById('stat-items-count'),
  statRegularNote: document.getElementById('stat-regular-note'),

  budgetTitle: document.getElementById('budget-title'),
  budgetNumbers: document.getElementById('budget-numbers'),
  budgetProgressbar: document.getElementById('budget-progressbar'),
  budgetFill: document.getElementById('budget-fill'),
  budgetRemaining: document.getElementById('budget-remaining'),
  btnEditBudget: document.getElementById('btn-edit-budget'),

  breakdownViewSegmented: document.getElementById('breakdown-view-segmented'),
  breakdownModeTabs: document.querySelectorAll('.breakdown-mode-tab'),
  breakdownContainer: document.getElementById('breakdown-container'),

  // Products
  productsSearch: document.getElementById('products-search'),
  btnToggleProductsFilter: document.getElementById('btn-toggle-products-filter'),
  productsFilterDot: document.getElementById('products-filter-dot'),
  productsFilterPanel: document.getElementById('products-filter-panel'),
  productsFilterCategory: document.getElementById('products-filter-category'),
  productsFilterStore: document.getElementById('products-filter-store'),
  btnProductsGroupCat: document.getElementById('btn-products-group-cat'),
  btnProductsFilterReset: document.getElementById('btn-products-filter-reset'),
  productsList: document.getElementById('products-list'),

  // Settings
  appearanceSegmented: document.getElementById('appearance-segmented'),
  appearanceBtns: document.querySelectorAll('[data-set-appearance]'),
  motionSegmented: document.getElementById('motion-segmented'),
  motionBtns: document.querySelectorAll('[data-set-motion]'),
  settingsFavStoresSummary: document.getElementById('settings-fav-stores-summary'),
  settingsFavStores: document.getElementById('settings-fav-stores'),
  formAddFavStore: document.getElementById('form-add-fav-store'),
  inputFavStoreAdd: document.getElementById('input-fav-store-add'),
  settingsLookSummary: document.getElementById('settings-look-summary'),
  settingsBudgetSummary: document.getElementById('settings-budget-summary'),
  settingsBackupSummary: document.getElementById('settings-backup-summary'),
  settingsProductsSummary: document.getElementById('settings-products-summary'),
  settingsCustomCatCount: document.getElementById('settings-custom-cat-count'),
  settingsCustomCats: document.getElementById('settings-custom-cats'),
  settingsCustomSubcats: document.getElementById('settings-custom-subcats'),
  formAddCustomSubcat: document.getElementById('form-add-custom-subcat'),
  selectSubcatParent: document.getElementById('select-subcat-parent'),
  inputCustomSubcatName: document.getElementById('input-custom-subcat-name'),
  settingsAutoCats: document.getElementById('settings-auto-cats'),
  formAddCustomCat: document.getElementById('form-add-custom-cat'),
  inputCustomCatName: document.getElementById('input-custom-cat-name'),
  settingsCatColors: document.getElementById('settings-cat-colors'),
  btnOpenPackBuilder: document.getElementById('btn-open-pack-builder'),
  btnTriggerImportPack: document.getElementById('btn-trigger-import-pack'),
  inputImportPack: document.getElementById('input-import-pack'),
  btnExportJson: document.getElementById('btn-export-json'),
  btnTriggerImportJson: document.getElementById('btn-trigger-import-json'),
  inputImportJson: document.getElementById('input-import-json'),
  btnClearEntries: document.getElementById('btn-clear-entries'),

  // Product List Builder Modal
  modalPackBuilder: document.getElementById('modal-pack-builder'),
  packBuilderName: document.getElementById('pack-builder-name'),
  packBuilderSearch: document.getElementById('pack-builder-search'),
  packBuilderStore: document.getElementById('pack-builder-store'),
  btnPackSelectVisible: document.getElementById('btn-pack-select-visible'),
  btnPackClearSelection: document.getElementById('btn-pack-clear-selection'),
  packBuilderList: document.getElementById('pack-builder-list'),
  packBuilderSummary: document.getElementById('pack-builder-summary'),
  btnPackBuilderExport: document.getElementById('btn-pack-builder-export'),

  // Scanner Modal
  modalScanner: document.getElementById('modal-scanner'),
  scannerViewport: document.getElementById('scanner-viewport'),
  scannerReader: document.getElementById('scanner-reader'),
  scannerHint: document.getElementById('scanner-hint'),
  btnShutter: document.getElementById('btn-shutter'),
  btnScannerTorch: document.getElementById('btn-scanner-torch'),
  scannerFileInput: document.getElementById('scanner-file-input'),
  btnSwitchToManual: document.getElementById('btn-switch-to-manual'),
  formManualBarcode: document.getElementById('form-manual-barcode'),
  inputManualBarcode: document.getElementById('input-manual-barcode'),

  // Entry / Product Modal
  modalEntry: document.getElementById('modal-entry'),
  entryModalTitle: document.getElementById('entry-modal-title'),
  entrySourceHint: document.getElementById('entry-source-hint'),
  entryLookupLoader: document.getElementById('entry-lookup-loader'),
  formEntry: document.getElementById('form-entry'),
  entryMode: document.getElementById('entry-mode'),
  entryId: document.getElementById('entry-id'),
  entryBarcode: document.getElementById('entry-barcode'),
  entryStoreId: document.getElementById('entry-store-id'),
  entryImageUrl: document.getElementById('entry-image-url'),
  entryThumb: document.getElementById('entry-thumb'),
  entryPhotoInput: document.getElementById('entry-photo-input'),
  btnRemovePhoto: document.getElementById('btn-remove-photo'),
  entryName: document.getElementById('entry-name'),

  // Searchable Store Picker + Favorite
  btnPickStore: document.getElementById('btn-pick-store'),
  storeControl: document.querySelector('#modal-entry .store-control-group'),
  entryPriceBox: document.getElementById('entry-price-box'),
  storePrices: document.getElementById('store-prices'),
  storePricesNote: document.getElementById('store-prices-note'),
  storePricesList: document.getElementById('store-prices-list'),
  btnStorePricesMore: document.getElementById('btn-store-prices-more'),
  storePricesOnly: document.getElementById('store-prices-only'),
  storePricesAdd: document.getElementById('store-prices-add'),
  storePillText: document.getElementById('store-pill-text'),
  btnToggleFavorite: document.getElementById('btn-toggle-favorite'),
  storePickerDrawer: document.getElementById('store-picker-drawer'),
  inputStoreSearch: document.getElementById('input-store-search'),
  storePickerList: document.getElementById('store-picker-list'),

  entryQtyWrap: document.getElementById('entry-qty-wrap'),
  entryQty: document.getElementById('entry-qty'),
  btnQtyMinus: document.getElementById('btn-qty-minus'),
  btnQtyPlus: document.getElementById('btn-qty-plus'),
  btnToggleMore: document.getElementById('btn-toggle-more'),
  moreSummaryText: document.getElementById('more-summary-text'),
  entryMoreOptions: document.getElementById('entry-more-options'),
  entryCategory: document.getElementById('entry-category'),
  entrySubcategoryGroup: document.getElementById('entry-subcategory-group'),
  entrySubcategory: document.getElementById('entry-subcategory'),
  btnToggleInlineSubcat: document.getElementById('btn-toggle-inline-subcat'),
  inlineSubcatCreator: document.getElementById('inline-subcat-creator'),
  inputInlineSubcatName: document.getElementById('input-inline-subcat-name'),
  btnCreateInlineSubcat: document.getElementById('btn-create-inline-subcat'),
  autoCatBadge: document.getElementById('auto-cat-badge'),
  btnToggleInlineCat: document.getElementById('btn-toggle-inline-cat'),
  inlineCatCreator: document.getElementById('inline-cat-creator'),
  inputInlineCatName: document.getElementById('input-inline-cat-name'),
  inlineCatColors: document.getElementById('inline-cat-colors'),
  btnCreateInlineCat: document.getElementById('btn-create-inline-cat'),
  entryDateGroup: document.getElementById('entry-date-group'),
  entryDate: document.getElementById('entry-date'),

  entryNormalPrice: document.getElementById('entry-normal-price'),
  savedPriceHint: document.getElementById('saved-price-hint'),
  priceQuestion: document.getElementById('price-question'),
  entryDiscountBlock: document.getElementById('entry-discount-block'),
  entryDiscountPct: document.getElementById('entry-discount-pct'),
  entryFinalPrice: document.getElementById('entry-final-price'),
  priceHigherNotice: document.getElementById('price-higher-notice'),
  btnAdoptNormalPrice: document.getElementById('btn-adopt-normal-price'),
  liveResultBanner: document.getElementById('live-result-banner'),
  liveTotalLabel: document.getElementById('live-total-label'),
  liveTotalFinal: document.getElementById('live-total-final'),
  liveSavingsText: document.getElementById('live-savings-text'),
  btnDeleteEntry: document.getElementById('btn-delete-entry'),
  btnSaveEntry: document.getElementById('btn-save-entry'),

  // Einstellungen (direkte Links) + getrennte Kaffee- & Feedback-Popups
  btnSettingsFeedback: document.getElementById('btn-settings-feedback'),
  btnSettingsCoffee: document.getElementById('btn-settings-coffee'),
  btnCopyDiag: document.getElementById('btn-copy-diag'),
  modalCoffee: document.getElementById('modal-coffee'),
  coffeeSavingsPill: document.getElementById('coffee-savings-pill'),
  btnModalCoffee: document.getElementById('btn-modal-coffee'),
  modalFeedback: document.getElementById('modal-feedback'),
  btnModalFeedback: document.getElementById('btn-modal-feedback'),
  btnModalCopyDiag: document.getElementById('btn-modal-copy-diag'),

  // Rechtliches (Impressum & Datenschutz)
  btnOpenImpressum: document.getElementById('btn-open-impressum'),
  btnOpenPrivacy: document.getElementById('btn-open-privacy'),
  modalImpressum: document.getElementById('modal-impressum'),
  modalPrivacy: document.getElementById('modal-privacy'),

  // Budget Modal
  modalBudget: document.getElementById('modal-budget'),
  formBudget: document.getElementById('form-budget'),
  statCompare: document.getElementById('stat-compare'),
  priceHistory: document.getElementById('price-history'),
  unitPriceHint: document.getElementById('unit-price-hint'),
  nameSuggestions: document.getElementById('name-suggestions'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  backupNote: document.getElementById('backup-note'),
  btnBudgetOff: document.getElementById('btn-budget-off'),
  inputBudgetAmount: document.getElementById('input-budget-amount'),

  // Receipt Scanner Modal
  modalReceipt: document.getElementById('modal-receipt'),
  receiptProgressText: document.getElementById('receipt-progress-text'),
  receiptProgressBar: document.getElementById('receipt-progress-bar'),
  receiptProgressFill: document.getElementById('receipt-progress-fill'),
  receiptDetectedHint: document.getElementById('receipt-detected-hint'),
  btnReceiptRescan: document.getElementById('btn-receipt-rescan'),
  receiptStore: document.getElementById('receipt-store'),
  receiptDate: document.getElementById('receipt-date'),
  receiptTotalNotice: document.getElementById('receipt-total-notice'),
  btnReceiptToggleAll: document.getElementById('btn-receipt-toggle-all'),
  btnReceiptAddItem: document.getElementById('btn-receipt-add-item'),
  receiptItemsList: document.getElementById('receipt-items-list'),
  receiptReviewSummary: document.getElementById('receipt-review-summary'),
  receiptReviewSavings: document.getElementById('receipt-review-savings'),
  btnReceiptSaveAll: document.getElementById('btn-receipt-save-all'),

  // Top / Global Actions
  btnQuickManual: document.getElementById('btn-quick-manual'),
  btnHeaderScan: document.getElementById('btn-header-scan'),
  btnOpenScanner: document.getElementById('btn-open-scanner'),
  toast: document.getElementById('toast')
};

function getMotionSetting() {
  const raw = getSettings().motion || 'normal';
  return raw === 'reduced' || raw === 'off' ? 'off' : 'normal';
}

// --- Preferences (Appearance, Accent, Motion, Launch Screen) ---
function applyPreferences(settings = getSettings()) {
  const root = document.documentElement;
  const appearance = settings.appearance || 'system';
  const rawMotion = settings.motion || 'normal';
  const motion = rawMotion === 'reduced' || rawMotion === 'off' ? 'off' : 'normal';

  root.dataset.theme = appearance;
  root.dataset.motion = motion;
  // Die Uhrzeit-Zeile bekommt dieselbe Papierfarbe, auch wenn hier anders gewählt ist als im Handy
  const paperColor = { light: '#efeeea', dark: '#161512' };
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    const system = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = paperColor[appearance] || paperColor[system];
  });

  // Sync Settings UI controls
  const appIdx = { system: '0', light: '1', dark: '2' };
  if (els.appearanceSegmented) els.appearanceSegmented.dataset.activeIndex = appIdx[appearance] ?? '0';
  els.appearanceBtns.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.setAppearance === appearance));
  });

  const motIdx = { off: '0', normal: '1' };
  if (els.motionSegmented) els.motionSegmented.dataset.activeIndex = motIdx[motion] ?? '1';
  els.motionBtns.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.setMotion === motion));
  });
  els.settingsLookSummary.textContent = { system: 'System', light: 'Hell', dark: 'Dunkel' }[appearance] + (motion === 'off' ? ', ohne Animationen' : '');
}

// --- Number Roll Animation ---
const activeNumberAnims = new WeakMap();

function animateEuroValue(el, fromVal, toVal) {
  // Zwischendurch neu gezeichnet, Zahl aber gleich: die laufende Rolle zu Ende bringen
  if (activeNumberAnims.has(el) && Math.abs(toVal - fromVal) < 0.01) return;
  activeNumberAnims.get(el)?.cancel();
  activeNumberAnims.delete(el);

  const level = resolveMotionLevel(getMotionSetting());
  if (level === 'off' || Math.abs(toVal - fromVal) < 0.01) {
    el.textContent = formatEuro(toVal);
    return;
  }

  // Wie ein Zählwerk: Nur geänderte Ziffern rollen, bei mehr nach oben, bei weniger nach unten
  const target = formatEuro(toVal);
  const before = formatEuro(fromVal).padStart(target.length, ' ').slice(-target.length);
  const up = toVal > fromVal;
  const rolls = [];
  el.textContent = '';
  [...target].forEach((char, i) => {
    const slot = document.createElement('span');
    el.append(slot);
    const to = Number(char);
    const from = /\d/.test(before[i]) ? Number(before[i]) : 0;
    if (!/\d/.test(char) || from === to) {
      slot.textContent = char;
      return;
    }
    const digits = [from];
    while (digits.at(-1) !== to) digits.push((digits.at(-1) + (up ? 1 : 9)) % 10);
    if (!up) digits.reverse();
    slot.className = 'rolle';
    slot.innerHTML = `<span>${digits.map((d) => `<i>${d}</i>`).join('')}</span>`;
    const away = `translateY(${-100 * (digits.length - 1) / digits.length}%)`;
    rolls.push({ strip: slot.firstChild, frames: up ? ['none', away] : [away, 'none'] });
  });
  const anims = rolls.map(({ strip, frames }, i) => strip.animate(
    { transform: frames },
    { duration: 520, delay: i * 45, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
  ));
  const run = { cancel: () => anims.forEach((a) => a.cancel()) };
  activeNumberAnims.set(el, run);
  Promise.all(anims.map((a) => a.finished)).then(() => {
    if (activeNumberAnims.get(el) !== run) return;
    activeNumberAnims.delete(el);
    el.textContent = target;
  }).catch(() => { /* von einer neueren Zahl abgelöst */ });
}

// --- Launch Screen (immer aktiv; bei Animationen = Aus komplett statisch ohne jede Animation) ---
/** Erst starten, wenn das Handy wirklich zeichnet: Beim Kaltstart liefe die Animation sonst unsichtbar ab. */
function whenVisible(start) {
  let started = false;
  const once = () => { if (!started) { started = true; start(); } };
  requestAnimationFrame(() => requestAnimationFrame(once));
  setTimeout(once, 2000);
}

function playLaunchScreen() {
  const settings = getSettings();
  const level = resolveMotionLevel(settings.motion);
  const screen = els.launchScreen;
  if (!screen) return;

  // Bei "Aus": gar keine Animation (auch kein Ausblenden-Fade)
  if (level === 'off') {
    screen.classList.remove('hidden', 'is-leaving');
    let closed = false;
    const hideNow = () => {
      if (closed) return;
      closed = true;
      screen.classList.add('hidden');
    };
    screen.addEventListener('pointerdown', hideNow, { once: true });
    whenVisible(() => { screen.classList.add('laeuft'); setTimeout(hideNow, 1800); });
    return;
  }

  screen.classList.remove('hidden', 'is-leaving');

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    screen.classList.add('is-leaving');
    setTimeout(() => {
      screen.classList.add('hidden');
      screen.classList.remove('is-leaving');
    }, 220);
  };

  screen.addEventListener('pointerdown', dismiss, { once: true });
  whenVisible(() => { screen.classList.add('laeuft'); setTimeout(dismiss, 3000); });
}

// --- Toast (mit optionalem Rückgängig-Knopf) ---
let toastTimer = null;
function showToast(message, { actionLabel = '', onAction = null, duration = 2600 } = {}) {
  els.toast.innerHTML = '';
  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.textContent = message;
  els.toast.appendChild(textSpan);

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      clearTimeout(toastTimer);
      els.toast.classList.add('hidden');
      onAction();
    }, { once: true });
    els.toast.appendChild(btn);
  }

  els.toast.getAnimations().forEach((a) => a.cancel());
  els.toast.style.cssText = '';
  els.toast.classList.remove('hidden');
  hideToastAfter(actionLabel ? Math.max(duration, 4200) : duration);
}

function hideToastAfter(ms) {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

/** Meldung mit dem Finger nach unten wegschieben. „Rückgängig“ bleibt antippbar. */
function initToastSwipe() {
  const { toast } = els;
  let drag = null;
  const place = (y) => {
    toast.style.animation = 'none';
    toast.style.transform = `translate(-50%, ${y}px)`;
    toast.style.opacity = String(Math.max(0.3, 1 - Math.max(0, y) / 140));
  };
  toast.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, startY: e.clientY, y: 0, moved: false, lastY: e.clientY, lastT: e.timeStamp, speed: 0 };
  });
  toast.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dy) < 6) return;
      drag.moved = true;
      clearTimeout(toastTimer);
      toast.setPointerCapture(e.pointerId);
    }
    drag.speed = (e.clientY - drag.lastY) / Math.max(1, e.timeStamp - drag.lastT);
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
    // Nach oben geht es nicht weiter, darum nur zäh
    drag.y = dy > 0 ? dy : dy * 0.2;
    place(drag.y);
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { y, moved, speed } = drag;
    drag = null;
    if (!moved) return;
    // Das Loslassen über „Rückgängig“ darf nicht als Tippen zählen
    toast.addEventListener('click', stopClick, { capture: true, once: true });
    setTimeout(() => toast.removeEventListener('click', stopClick, { capture: true }), 60);
    const away = e.type === 'pointerup' && (y > 32 || (y > 8 && speed > 0.4));
    const still = getMotionSetting() === 'off';
    const from = { transform: `translate(-50%, ${y}px)`, opacity: toast.style.opacity };
    if (away) {
      const end = { transform: `translate(-50%, ${y + 90}px)`, opacity: 0 };
      const done = () => { toast.classList.add('hidden'); toast.style.cssText = ''; };
      if (still) done();
      else toast.animate([from, end], { duration: 180, easing: 'ease-out', fill: 'forwards' }).finished.then(done, () => {});
      return;
    }
    place(0);
    if (!still) toast.animate([from, { transform: 'translate(-50%, 0)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    hideToastAfter(3000);
  };
  const stopClick = (e) => { e.stopPropagation(); e.preventDefault(); };
  toast.addEventListener('pointerup', release);
  toast.addEventListener('pointercancel', release);
}

// --- Origin-Morph Modal Helpers ---
function openModal(modalEl, triggerEl = null) {
  els.toast.classList.add('hidden');
  if ('postit' in modalEl.dataset) {
    openPostit(modalEl, triggerEl, getMotionSetting(), closeModal);
    syncSegmentedIndicators();
    return;
  }
  openModalWithOrigin(modalEl, triggerEl, getMotionSetting());
}

async function closeModal(modalEl) {
  if (modalEl.id === 'hinweis') { await noticeSheet.dismiss(); return; }
  if (modalEl === els.modalScanner) {
    state.receipt.scanToken += 1;
    await stopScanner();
  }
  if (modalEl === els.modalEntry) {
    state.barcodeLookupToken += 1;
  }
  if ('postit' in modalEl.dataset) await closePostit(modalEl, getMotionSetting());
  else await closeModalToOrigin(modalEl, getMotionSetting());
}

// --- Render Dashboard, Products & Settings ---
let shopping = null;
let tripDiscount = null;
let monthReview = null;
let noticeSheet = null;

/** Bilder aus dem Internet im Hintergrund aufs Gerät holen, die Seite bleibt dabei bedienbar. */
function keepProductImages() {
  storeProductImagesLocally().then((stored) => { if (stored) renderProductsTab(); }).catch(() => {});
}

function renderAll({ animate = false } = {}) {
  keepProductImages();
  renderDashboard({ animate });
  shopping?.render();
  renderProductsTab({ animate });
  renderSettingsTab();
  renderWaiting();
}

function renderDashboard({ animate = false, labelTransition = null } = {}) {
  const allEntries = getEntries();
  const settings = getSettings();
  const filtered = filterEntriesByPeriod(allEntries, state.anchorDate, state.period);
  const summary = computeSummary(filtered);
  const nextLabel = formatPeriodLabel(state.anchorDate, state.period);
  if (labelTransition) {
    swapDateLabel(els.dateLabel, nextLabel, {
      axis: labelTransition.axis,
      direction: labelTransition.direction,
      settingLevel: getMotionSetting()
    });
  } else {
    els.dateLabel.textContent = nextLabel;
  }
  els.dateLabel.classList.toggle('is-long', nextLabel.length > 14);
  const isCurrent = isSamePeriod(state.anchorDate, new Date(), state.period);
  if (els.dateTodayBtn.classList.contains('hidden') !== isCurrent) {
    els.dateTodayBtn.classList.toggle('hidden', isCurrent);
    // „Heute“ nimmt dem Umschalter Platz weg: Markierung neu ausmessen
    requestAnimationFrame(() => syncStretchIndicators());
  }

  els.statSpent.classList.toggle('lange-summe', summary.spent >= 1000);
  animateEuroValue(els.statSpent, state.displayedSpent, summary.spent);
  animateEuroValue(els.statSaved, state.displayedSaved, summary.saved);
  state.displayedSpent = summary.spent;
  state.displayedSaved = summary.saved;

  els.statItemsCount.textContent = summary.totalPieces === 1
    ? '1 Artikel'
    : `${summary.totalPieces} Artikel`;

  const comparison = state.period === 'month' ? compareWithLastMonth(allEntries, state.anchorDate) : '';
  els.statCompare.textContent = comparison;
  els.statCompare.classList.toggle('hidden', !comparison);

  if (summary.saved > 0) {
    els.statRegularNote.classList.remove('hidden');
  } else {
    els.statRegularNote.classList.add('hidden');
  }

  const monthEntries = filterEntriesByPeriod(allEntries, state.anchorDate, 'month');
  const monthSummary = computeSummary(monthEntries);
  const budget = Number(settings.monthlyBudget) || 0;
  els.btnEditBudget.classList.toggle('ohne-budget', !budget);
  els.btnEditBudget.querySelector('.budget-edit').textContent = budget ? 'Ändern' : 'Festlegen';
  const ratio = budget ? (monthSummary.spent / budget) * 100 : 0;
  const clampedWidth = Math.min(100, Math.max(0, ratio));
  const remaining = roundMoney(budget - monthSummary.spent);
  const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(state.anchorDate);
  const capMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);

  els.budgetTitle.textContent = state.period === 'month'
    ? 'Monatsbudget'
    : `Monatsbudget (${capMonth})`;
  els.budgetNumbers.textContent = `von ${formatEuro(budget)}`;
  els.budgetFill.style.width = `${clampedWidth.toFixed(1)}%`;
  els.budgetFill.classList.remove('warn', 'over');
  els.budgetRemaining.classList.remove('warn', 'over');

  if (remaining < 0) {
    els.budgetFill.classList.add('over');
    els.budgetRemaining.classList.add('over');
    els.budgetRemaining.innerHTML = `${renderIcon('alert', { size: 15 })}<span>${escapeHtml(formatEuro(Math.abs(remaining)))} über Budget</span>`;
  } else if (ratio >= 80) {
    els.budgetFill.classList.add('warn');
    els.budgetRemaining.classList.add('warn');
    els.budgetRemaining.innerHTML = `${renderIcon('alert', { size: 15 })}<span>Noch ${escapeHtml(formatEuro(remaining))} übrig</span>`;
  } else {
    els.budgetRemaining.textContent = `Noch ${formatEuro(remaining)} übrig`;
  }

  els.budgetProgressbar.setAttribute('aria-valuenow', String(Math.round(clampedWidth)));

  renderBreakdown({
    container: els.breakdownContainer,
    entries: filtered,
    openCategories: state.openCategories,
    groupBy: state.breakdownMode
  });
  tripDiscount?.render();
  monthReview?.render();
}

/** Sagt nur dann „Automatisch gewählt“, wenn Skontio die Kategorie wirklich selbst gesetzt hat. */
function updateCategoryOriginBadge(catId) {
  els.autoCatBadge?.classList.toggle('hidden', state.userPickedCategory || catId === 'sonstiges');
}

function renderColorPickerDots(container, selectedColor) {
  if (!container) return;
  container.innerHTML = CUSTOM_CATEGORY_COLORS.map((hex) => `
    <button
      type="button"
      class="cat-color-dot ${hex === selectedColor ? 'active' : ''}"
      style="--cat-color:${hex}"
      data-pick-cat-color="${hex}"
      aria-label="Farbe ${hex}"
      aria-pressed="${hex === selectedColor}"
    ></button>
  `).join('');
}

function syncEntrySubcategorySelect(parentCategoryId, selectedSubId = '') {
  if (!els.entrySubcategory) return [];
  return populateSubcategorySelect(els.entrySubcategory, parentCategoryId, {
    includeNone: true,
    selectedId: selectedSubId
  });
}

function refreshCategoryControls() {
  const prevEntryCat = els.entryCategory?.value || 'sonstiges';
  const prevEntrySub = els.entrySubcategory?.value || '';
  if (els.entryCategory) {
    populateCategorySelect(els.entryCategory);
    const hasPrev = Array.from(els.entryCategory.options).some((o) => o.value === prevEntryCat);
    els.entryCategory.value = hasPrev ? prevEntryCat : 'sonstiges';
    syncEntrySubcategorySelect(els.entryCategory.value, prevEntrySub);
    updateCategoryOriginBadge(els.entryCategory.value);
  }

  if (els.productsFilterCategory) {
    populateCategorySelect(els.productsFilterCategory, { includeFilterAll: true });
    const hasFilter = Array.from(els.productsFilterCategory.options).some((o) => o.value === state.productCategoryFilter);
    els.productsFilterCategory.value = hasFilter ? state.productCategoryFilter : '';
    state.productCategoryFilter = els.productsFilterCategory.value;
  }

  if (els.selectSubcatParent) {
    const prevParent = els.selectSubcatParent.value || 'lebensmittel';
    populateCategorySelect(els.selectSubcatParent, { selectedId: prevParent });
  }

  const customCats = getCustomCategories();
  const customSubs = getCustomSubcategories();

  if (els.settingsCustomCats) {
    const totalCustom = customCats.length + customSubs.length;
    if (els.settingsCustomCatCount) {
      els.settingsCustomCatCount.textContent = totalCustom
        ? `${CATEGORIES.length} und ${totalCustom} eigene`
        : `${CATEGORIES.length}`;
    }
    if (!customCats.length) {
      els.settingsCustomCats.innerHTML = '<span class="settings-desc-note">Noch keine eigenen Hauptkategorien angelegt.</span>';
    } else {
      els.settingsCustomCats.innerHTML = customCats.map((c) => `
        <span class="cat-chip">
          <span class="cat-chip-dot" style="background:${c.color}"></span>
          <span>${escapeHtml(c.label)}</span>
          <button type="button" class="cat-chip-del" data-del-custom-cat="${escapeHtml(c.id)}" aria-label="${escapeHtml(c.label)} löschen">×</button>
        </span>
      `).join('');
    }
  }

  if (els.settingsCustomSubcats) {
    if (!customSubs.length) {
      els.settingsCustomSubcats.innerHTML = '<span class="settings-desc-note">Noch keine eigenen Unterkategorien angelegt.</span>';
    } else {
      els.settingsCustomSubcats.innerHTML = customSubs.map((s) => {
        const parent = getCategory(s.parentId);
        return `
          <span class="cat-chip">
            <span class="cat-chip-dot" style="background:${s.color}"></span>
            <span>${escapeHtml(parent.label)} › ${escapeHtml(s.label)}</span>
            <button type="button" class="cat-chip-del" data-del-custom-subcat="${escapeHtml(s.id)}" aria-label="${escapeHtml(s.label)} löschen">×</button>
          </span>
        `;
      }).join('');
    }
  }

  if (els.settingsAutoCats) {
    els.settingsAutoCats.innerHTML = CATEGORIES.map((c) => `
      <span class="cat-chip">
        <span class="cat-chip-dot" style="background:${c.color}"></span>
        <span>${escapeHtml(c.label)}</span>
      </span>
    `).join('');
  }

  renderColorPickerDots(els.settingsCatColors, state.selectedCustomCatColor);
  renderColorPickerDots(els.inlineCatColors, state.selectedInlineCatColor);
}

/** Zum Filtern reichen die Geschäfte, die bei Produkten wirklich vorkommen. */
function storesInUse() {
  const used = new Set(getProductsList().flatMap((p) => [p.favoriteStoreId, ...Object.keys(p.pricesByStore || {})]));
  return getAllStores().filter((s) => used.has(s.id));
}

function syncProductsFilterControls() {
  if (els.productsFilterStore) {
    const stores = storesInUse();
    els.productsFilterStore.innerHTML =
      '<option value="">Alle Geschäfte</option>' +
      stores.map((s) => `<option value="${escapeHtml(s.id)}">${s.isFavorite ? '★ ' : ''}${escapeHtml(s.name)}</option>`).join('');
    const valid = stores.some((s) => s.id === state.productStoreFilter);
    els.productsFilterStore.value = valid ? state.productStoreFilter : '';
    state.productStoreFilter = els.productsFilterStore.value;
  }
  const activeCount = (state.productCategoryFilter ? 1 : 0) + (state.productStoreFilter ? 1 : 0) + (state.productGroupByCategory ? 1 : 0);
  els.productsFilterDot?.classList.toggle('hidden', activeCount === 0);
  els.btnProductsFilterReset?.classList.toggle('hidden', activeCount === 0);
  if (els.btnProductsGroupCat) {
    els.btnProductsGroupCat.classList.toggle('is-fav', state.productGroupByCategory);
    els.btnProductsGroupCat.setAttribute('aria-pressed', String(state.productGroupByCategory));
  }
}

function renderProductsTab({ animate = false } = {}) {
  syncProductsFilterControls();
  renderProductsList({
    container: els.productsList,
    products: getProductsList(),
    query: state.productSearch,
    categoryFilter: state.productCategoryFilter,
    storeFilter: state.productStoreFilter,
    groupByCategory: state.productGroupByCategory
  });
}

function renderSettingsFavoriteStores() {
  if (!els.settingsFavStores) return;
  const stores = getAllStores();
  const favCount = stores.filter((s) => s.isFavorite).length;
  if (els.settingsFavStoresSummary) {
    els.settingsFavStoresSummary.textContent = favCount === 0
      ? 'Keine'
      : `${favCount}`;
  }
  const open = new Set([...els.settingsFavStores.querySelectorAll('details[open]')].map((d) => d.dataset.group));
  const chip = (s) => `<span class="laden-chip">
      <button
        type="button"
        class="fav-store-chip ${s.isFavorite ? 'is-fav' : ''}"
        data-toggle-fav-store="${escapeHtml(s.id)}"
        aria-pressed="${Boolean(s.isFavorite)}"
      >
        ${renderIcon(s.isFavorite ? 'starFilled' : 'star', { size: 13 })}
        <span>${escapeHtml(s.name)}</span>
      </button>${s.custom ? `<button type="button" class="chip-weg" data-delete-store="${escapeHtml(s.id)}" aria-label="${escapeHtml(s.name)} löschen">×</button>` : ''}</span>
    `;
  els.settingsFavStores.innerHTML = groupStores(stores).map((g) => (g.kind === 'mine'
    ? `<div class="fav-stores-chips">${g.stores.map(chip).join('')}</div>`
    : `<details class="laden-gruppe" data-group="${escapeHtml(g.label)}"${open.has(g.label) ? ' open' : ''}>
        <summary>${escapeHtml(g.label)}</summary>
        <div class="fav-stores-chips">${g.stores.map(chip).join('')}</div>
      </details>`)).join('');
}

function renderBackupNote() {
  const last = getSettings().lastBackupAt;
  els.backupNote.textContent = last
    ? `Zuletzt gesichert am ${new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' }).format(new Date(last))}.`
    : 'Noch nie gesichert.';
  els.settingsBackupSummary.textContent = last
    ? new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' }).format(new Date(last))
    : 'Noch nie';
}

/** Erinnert höchstens alle zwei Wochen, wenn etwas zu verlieren wäre. */
function remindBackup(exportBackup) {
  const DAY = 86400000;
  const { lastBackupAt = 0, backupRemindedAt = 0 } = getSettings();
  const now = Date.now();
  if (now - lastBackupAt < 30 * DAY || now - backupRemindedAt < 14 * DAY) return;
  const entries = getEntries();
  if (entries.length < 15 || !entries.some((e) => now - (e.createdAt || now) > 14 * DAY)) return;
  setTimeout(() => {
    if (document.querySelector('.modal-overlay:not(.hidden)')) return;
    saveSettings({ backupRemindedAt: now });
    showToast('Deine Daten sind nur auf diesem Gerät', { actionLabel: 'Sichern', onAction: exportBackup, duration: 9000 });
  }, 4000);
}

function renderSettingsTab() {
  const settings = getSettings();
  applyPreferences(settings);
  renderSettingsFavoriteStores();
  renderBackupNote();
  els.settingsBudgetSummary.textContent = settings.monthlyBudget ? formatEuro(settings.monthlyBudget) : 'Keins';
  els.settingsProductsSummary.textContent = String(getProductsList().length);
  refreshCategoryControls();
}

// --- Store Picker & Favorite Helpers ---
function updateStoreUI() {
  const storeId = els.entryStoreId.value;
  const barcode = els.entryBarcode.value.trim();
  const store = storeId ? getStoreById(storeId) : null;

  els.storePillText.textContent = store ? store.name : 'Geschäft';

  const showStar = Boolean(barcode && store);
  els.btnToggleFavorite.classList.toggle('hidden', !showStar);
  if (showStar) {
    const isFav = state.setStoreAsFavorite || (!state.currentFavoriteStoreId && Boolean(storeId));
    els.btnToggleFavorite.setAttribute('aria-pressed', String(isFav));
  }
}

/** Das Produkt im offenen Fenster, so weit bekannt: reicht, um die passenden Geschäfte zu finden. */
function productInForm() {
  const barcode = els.entryBarcode.value.trim();
  return { ...(getProductByBarcode(barcode) || {}), barcode, name: els.entryName.value, brand: state.entryBrand };
}

function renderStorePicker() {
  const all = getAllStores();
  const fit = storesForProduct(productInForm(), all);
  const limited = Boolean(fit.only) && !state.showAllStores;
  renderStorePickerList({
    container: els.storePickerList,
    stores: limited ? fit.stores : all,
    limitedTo: limited ? chainLabel(fit.only, all) : '',
    selectedId: els.entryStoreId.value,
    favoriteStoreId: state.currentFavoriteStoreId,
    query: els.inputStoreSearch.value,
    categoryId: els.entryCategory.value
  });
}

function selectStoreInSheet(storeId) {
  els.entryStoreId.value = storeId;
  els.storePickerDrawer.classList.add('hidden');
  els.btnPickStore.setAttribute('aria-expanded', 'false');
  els.inputStoreSearch.value = '';

  const barcode = els.entryBarcode.value.trim();
  const isProductMode = els.entryMode.value === 'product';
  const local = barcode ? getProductByBarcode(barcode) : null;

  if (!storeId) {
    state.setStoreAsFavorite = false;
  } else if (isProductMode || !state.currentFavoriteStoreId || storeId === state.currentFavoriteStoreId) {
    state.setStoreAsFavorite = true;
  } else {
    state.setStoreAsFavorite = false;
  }

  if (local && storeId && local.pricesByStore?.[storeId] != null) {
    els.entryNormalPrice.value = formatInputMoney(local.pricesByStore[storeId]);
    const store = getStoreById(storeId);
    els.savedPriceHint.textContent = `${store?.name || ''}-Preis`;
    els.savedPriceHint.classList.remove('hidden');
    recalculate({ source: 'normal' });
  } else if (local && !storeId && local.normalPrice != null) {
    els.entryNormalPrice.value = formatInputMoney(local.normalPrice);
    els.savedPriceHint.textContent = 'Gespeicherter Preis';
    els.savedPriceHint.classList.remove('hidden');
    recalculate({ source: 'normal' });
  } else if (local && storeId && !els.entryId.value) {
    // Der Preis eines anderen Geschäfts darf hier nicht stehen bleiben, selbst Getipptes schon
    const known = [local.normalPrice, ...Object.values(local.pricesByStore || {})].filter((p) => p != null).map(formatInputMoney);
    if (known.includes(els.entryNormalPrice.value)) {
      els.entryNormalPrice.value = '';
      els.entryFinalPrice.value = '';
      els.entryDiscountPct.value = '';
      state.calcLastEdited = 'percent';
    }
    if (!els.entryNormalPrice.value) {
      els.savedPriceHint.textContent = `Noch kein Preis bei ${getStoreById(storeId)?.name || 'diesem Geschäft'}`;
      els.savedPriceHint.classList.remove('hidden');
    }
    recalculate({ source: 'normal' });
  }

  updatePriceQuestion();
  updateStoreUI();
  updatePriceInfo();
}

// --- Preise je Geschäft (Produkt bearbeiten) ---
const VISIBLE_STORES = 5;

function storePriceRow(store, price, isUsual) {
  const id = escapeHtml(store.id);
  const name = escapeHtml(store.name);
  return `
    <div class="ladenpreis" data-price-store="${id}">
      <label for="ladenpreis-${id}">${name}</label>
      <button type="button" class="fav-star-btn" data-usual-store="${id}" aria-pressed="${isUsual}" aria-label="${name} als üblichen Laden merken">${renderIcon('starFilled', { size: 17 })}</button>
      <span class="ladenpreis-feld">
        <input type="text" id="ladenpreis-${id}" class="tabular" inputmode="decimal" autocomplete="off" placeholder="noch kein Preis" value="${price != null && price > 0 ? formatInputMoney(price) : ''}" />
        <span class="ladenpreis-euro" aria-hidden="true">€</span>
      </span>
    </div>`;
}

/** Schon Getipptes überlebt das Neuzeichnen, darum kommen die Werte aus `state.storePrices`. */
function renderStorePrices() {
  const all = getAllStores();
  const draft = state.storePrices;
  const fit = storesForProduct({ ...productInForm(), onlyStores: draft.onlyStores }, all);
  const hasPrice = (s) => Boolean(draft.values[s.id]?.trim());
  // Ein Preis, der schon eingetragen ist, wird nie versteckt
  const picked = (s) => hasPrice(s) || draft.extra.has(s.id);
  const category = els.entryCategory.value;
  // Ohne passende Kategorie: die Supermärkte als Vorschlag
  const kind = all.some((s) => s.kinds?.includes(category)) ? category : 'lebensmittel';
  const base = fit.only ? fit.stores : groupStores(all, kind).filter((g) => g.kind).flatMap((g) => g.stores);
  const stores = [...all.filter(picked), ...base.filter((s) => !picked(s))];
  const always = stores.filter((s) => picked(s) || s.isFavorite).length;
  const visible = draft.showAll || stores.length <= VISIBLE_STORES + 1 ? stores.length : Math.max(VISIBLE_STORES, always);

  els.storePricesList.innerHTML = (draft.loose != null
    ? `<p class="ladenpreise-hinweis">Bisher ohne Geschäft: ${formatEuro(draft.loose)}</p>` : '')
    + stores.slice(0, visible).map((s) => storePriceRow(s, null, s.id === draft.usual)).join('');
  for (const row of els.storePricesList.querySelectorAll('.ladenpreis')) {
    row.querySelector('input').value = draft.values[row.dataset.priceStore] || '';
  }
  els.btnStorePricesMore.textContent = `Weitere Geschäfte (${stores.length - visible})`;
  els.btnStorePricesMore.classList.toggle('hidden', visible >= stores.length);
  const others = all.filter((s) => !stores.includes(s));
  els.storePricesAdd.classList.toggle('hidden', Boolean(fit.only) || !others.length);
  els.storePricesAdd.innerHTML = '<option value="">Anderes Geschäft</option>' + storeOptions(others);

  const label = chainLabel(fit.only, all);
  els.storePricesNote.classList.toggle('hidden', !label);
  els.storePricesNote.textContent = !label ? ''
    : fit.source === 'brand' ? `Hausmarke erkannt, gibt es nur bei ${label}.`
      : fit.source === 'barcode' ? `Eigener Barcode von ${label}, gibt es nur dort.`
        : `Von dir festgelegt: nur bei ${label}.`;

  const auto = storesForProduct({ ...productInForm(), onlyStores: undefined }, all);
  const autoLabel = auto.only ? `Nur ${chainLabel(auto.only, all)} (erkannt)` : 'Allen Geschäften';
  const options = [['auto', autoLabel]];
  if (auto.only) options.push(['alle', 'Allen Geschäften']);
  const chosen = !Array.isArray(draft.onlyStores) ? 'auto' : (draft.onlyStores[0] || (auto.only ? 'alle' : 'auto'));
  const single = all.filter((s) => !(auto.only?.length === 1 && auto.only[0] === s.id));
  els.storePricesOnly.innerHTML = options.map(([value, text]) => `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`).join('')
    + storeOptions(single, 'Nur ');
  els.storePricesOnly.value = chosen;
  markCheapestStore();
}

function storeOptions(stores, prefix = '') {
  return groupStores(stores).map((g) => `<optgroup label="${escapeHtml(g.label)}">${g.stores
    .map((s) => `<option value="${escapeHtml(s.id)}">${prefix}${escapeHtml(s.name)}</option>`).join('')}</optgroup>`).join('');
}

function markCheapestStore() {
  const rows = [...els.storePricesList.querySelectorAll('.ladenpreis')];
  const priced = rows.map((row) => ({ row, price: parseDecimal(row.querySelector('input').value) })).filter(({ price }) => price > 0);
  const min = Math.min(...priced.map(({ price }) => price));
  const differs = priced.some(({ price }) => price !== min);
  rows.forEach((row) => row.classList.remove('ist-guenstig'));
  if (differs) priced.filter(({ price }) => price === min).forEach(({ row }) => row.classList.add('ist-guenstig'));
}

function openStorePrices(product) {
  const values = {};
  for (const [id, price] of Object.entries(product.pricesByStore || {})) if (price > 0) values[id] = formatInputMoney(price);
  const loose = !Object.keys(values).length && product.normalPrice > 0 ? product.normalPrice : null;
  // Ein Preis ohne Zuordnung gehört zum üblichen Laden, wenn es einen gibt
  if (loose != null && product.favoriteStoreId && getStoreById(product.favoriteStoreId)) values[product.favoriteStoreId] = formatInputMoney(loose);
  state.storePrices = {
    values,
    usual: product.favoriteStoreId || '',
    loose: Object.keys(values).length ? null : loose,
    onlyStores: Array.isArray(product.onlyStores) ? product.onlyStores : undefined,
    extra: new Set(),
    showAll: false
  };
  renderStorePrices();
}

// --- Two-Way Discount Calculator ---
function setThumb(imageUrl, categoryId, subcategoryId = '') {
  if (imageUrl) {
    els.entryThumb.innerHTML = `<img src="${escapeHtml(imageUrl)}" alt="" />`;
    els.entryThumb.style.background = '';
    els.entryThumb.style.color = '';
    els.btnRemovePhoto.classList.remove('hidden');
  } else {
    const { main, sub } = resolveCategoryHierarchy(categoryId, subcategoryId);
    const visual = sub || main;
    els.entryThumb.innerHTML = renderIcon(visual.icon, { size: 22 });
    els.entryThumb.style.background = '';
    els.entryThumb.style.color = '';
    els.btnRemovePhoto.classList.add('hidden');
  }
}

function updateMoreSummaryPill() {
  const { main, sub } = resolveCategoryHierarchy(els.entryCategory.value, els.entrySubcategory?.value || '');
  const parts = [(sub || main).label];
  if (els.entryMode.value !== 'product') {
    parts.push(formatShortEntryDate(els.entryDate.value || toISODate(new Date())).replace(/^(Heute|Gestern)$/, (word) => word.toLowerCase()));
  }
  els.moreSummaryText.textContent = parts.join(', ');
}

function renderLiveCalculatorBanner(calc, { pulse = false } = {}) {
  state.currentCalc = calc;
  const qty = calc.quantity;

  els.liveTotalLabel.textContent = qty > 1 ? `Gesamt (${qty}×)` : 'Du zahlst';
  const noPrice = !els.entryNormalPrice.value.trim() && !els.entryFinalPrice.value.trim();
  els.liveTotalFinal.textContent = noPrice ? '–' : formatEuro(calc.totalFinalPrice);
  els.liveTotalFinal.classList.toggle('ist-leer', noPrice);

  if (calc.totalSavings > 0.004) {
    els.liveResultBanner.classList.add('has-savings');
    els.liveSavingsText.textContent = `${formatEuro(calc.totalSavings)} gespart (−${formatPercent(calc.discountPercent)} %)`;
    if (pulse) pulsePop(els.liveResultBanner, getMotionSetting());
  } else {
    els.liveResultBanner.classList.remove('has-savings');
    els.liveSavingsText.textContent = 'Kein Rabatt';
  }

  els.priceHigherNotice.classList.toggle('hidden', !calc.isFinalHigher);
}

function recalculate({ source, pulse = false }) {
  const normalVal = parseDecimal(els.entryNormalPrice.value);
  const qty = Math.max(1, Math.min(99, parseInt(els.entryQty.value, 10) || 1));

  if (source === 'percent') {
    state.calcLastEdited = 'percent';
    const pctVal = parseDecimal(els.entryDiscountPct.value) ?? 0;
    const calc = calcFromPercent(normalVal ?? 0, pctVal, qty);
    if (normalVal !== null) els.entryFinalPrice.value = formatInputMoney(calc.unitFinalPrice);
    renderLiveCalculatorBanner(calc, { pulse });
    return;
  }

  if (source === 'final') {
    state.calcLastEdited = 'final';
    const finalVal = parseDecimal(els.entryFinalPrice.value);
    if (finalVal === null) {
      const calc = calcFromPercent(normalVal ?? 0, 0, qty);
      els.entryDiscountPct.value = '0';
      renderLiveCalculatorBanner(calc);
      return;
    }
    const calc = calcFromFinalPrice(normalVal ?? finalVal, finalVal, qty);
    els.entryDiscountPct.value = formatPercent(calc.discountPercent);
    renderLiveCalculatorBanner(calc, { pulse });
    return;
  }

  if (state.calcLastEdited === 'final' && parseDecimal(els.entryFinalPrice.value) !== null) {
    const finalVal = parseDecimal(els.entryFinalPrice.value);
    const calc = calcFromFinalPrice(normalVal ?? 0, finalVal, qty);
    els.entryDiscountPct.value = formatPercent(calc.discountPercent);
    renderLiveCalculatorBanner(calc, { pulse });
  } else {
    const pctVal = parseDecimal(els.entryDiscountPct.value) ?? 0;
    const calc = calcFromPercent(normalVal ?? 0, pctVal, qty);
    if (normalVal !== null) els.entryFinalPrice.value = formatInputMoney(calc.unitFinalPrice);
    else els.entryFinalPrice.value = '';
    renderLiveCalculatorBanner(calc, { pulse });
  }
}

/**
 * Vom Bon kommen Zeilen wie „3 Stück für 1,00 €“. Aus dem gerundeten Stückpreis lässt sich das nicht
 * zurückrechnen, darum bleiben die Summen stehen, solange niemand Preis oder Menge ändert.
 */
function pickTotals({ totalNormalPrice, totalFinalPrice, totalSavings, discountPercent, unitNormalPrice, unitFinalPrice, quantity }) {
  return { totalNormalPrice, totalFinalPrice, totalSavings, discountPercent, unitNormalPrice, unitFinalPrice, quantity };
}

function priceFields() {
  return [els.entryNormalPrice, els.entryDiscountPct, els.entryFinalPrice, els.entryQty].map((el) => el.value).join('|');
}

// --- Open Sheet (Purchase Entry OR Direct Product Edit) with Origin-Morph ---
const storeNameOf = (id) => (id ? getStoreById(id)?.name || '' : '');

/** Grundpreis und frühere Preise zum Artikel im offenen Fenster. */
function updatePriceInfo() {
  const name = els.entryName.value;
  const final = els.entryMode.value === 'product' ? null : parseDecimal(els.entryFinalPrice.value);
  const perUnit = els.entryMode.value === 'product' ? '' : unitPrice(name, final > 0 ? final : parseDecimal(els.entryNormalPrice.value));
  els.unitPriceHint.textContent = perUnit;
  els.unitPriceHint.classList.toggle('hidden', !perUnit);
  const html = priceHistoryHtml(
    pastPurchases(getEntries(), { barcode: els.entryBarcode.value, name, exceptId: els.entryId.value }),
    storeNameOf
  );
  if (els.priceHistory.innerHTML !== html) els.priceHistory.innerHTML = html;
  els.priceHistory.classList.toggle('hidden', !html);
}

function fillNameSuggestions(enabled) {
  const names = enabled ? [...new Set([...getEntries(), ...getProductsList()].map((e) => e.name).filter(Boolean))].slice(0, 200) : [];
  els.nameSuggestions.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('');
}

function openEntryForm({
  mode = 'purchase',
  id = '',
  barcode = '',
  name = '',
  categoryId = 'sonstiges',
  subcategoryId = '',
  storeId = '',
  favoriteStoreId = '',
  imageUrl = '',
  brand = '',
  quantity = 1,
  unitNormalPrice = null,
  unitFinalPrice = null,
  discountPercent = 0,
  date = null,
  sourceHint = '',
  priceHintText = '',
  deal = null,
  autoCategorized = false,
  loading = false,
  triggerEl = null,
  alreadyOpen = false,
  focusField = ''
} = {}) {
  if (!loading && !alreadyOpen) {
    state.barcodeLookupToken += 1;
  }

  const isProductMode = mode === 'product';
  const original = id ? getEntryById(id) : null;
  const resolvedCat = resolveCategoryHierarchy(categoryId, subcategoryId);

  els.entryMode.value = mode;
  state.entryBrand = brand || getProductByBarcode(barcode)?.brand || '';
  state.showAllStores = false;
  state.entryOffline = false;
  els.entryName.placeholder = NAME_PLACEHOLDER;
  els.entryModalTitle.textContent = isProductMode
    ? 'Produkt bearbeiten'
    : (id ? 'Eintrag bearbeiten' : (focusField ? 'Noch einmal kaufen' : barcode ? 'Gescanntes Produkt' : 'Ohne Barcode'));

  if (sourceHint) {
    els.entrySourceHint.textContent = sourceHint;
    els.entrySourceHint.classList.remove('hidden');
  } else {
    els.entrySourceHint.classList.add('hidden');
  }

  els.entryLookupLoader.classList.toggle('hidden', !loading);
  els.entryId.value = id;
  els.entryBarcode.value = barcode;
  els.entryStoreId.value = storeId || '';
  els.entryImageUrl.value = imageUrl;
  els.entryName.value = name;
  populateCategorySelect(els.entryCategory, { selectedId: resolvedCat.main.id });
  els.entryCategory.value = resolvedCat.main.id || 'sonstiges';
  if (!els.entryCategory.value) els.entryCategory.value = 'sonstiges';
  syncEntrySubcategorySelect(els.entryCategory.value, resolvedCat.sub ? resolvedCat.sub.id : '');

  state.userPickedCategory = Boolean(id || isProductMode);
  updateCategoryOriginBadge(els.entryCategory.value);
  els.inlineCatCreator?.classList.add('hidden');
  els.btnToggleInlineCat?.setAttribute('aria-expanded', 'false');
  els.inlineSubcatCreator?.classList.add('hidden');
  els.btnToggleInlineSubcat?.setAttribute('aria-expanded', 'false');
  if (els.inputInlineSubcatName) els.inputInlineSubcatName.value = '';
  setThumb(imageUrl, els.entryCategory.value, els.entrySubcategory?.value || '');

  state.currentFavoriteStoreId = favoriteStoreId || '';
  state.setStoreAsFavorite = Boolean(
    storeId && (isProductMode || !favoriteStoreId || storeId === favoriteStoreId)
  );

  els.storePickerDrawer.classList.add('hidden');
  els.btnPickStore.setAttribute('aria-expanded', 'false');
  els.inputStoreSearch.value = '';
  els.entryMoreOptions.classList.add('hidden');
  els.btnToggleMore.setAttribute('aria-expanded', 'false');

  els.entryQtyWrap.classList.toggle('hidden', isProductMode);
  els.entryDateGroup.classList.toggle('hidden', isProductMode);
  els.entryDiscountBlock.classList.toggle('hidden', isProductMode);
  els.entryPriceBox.classList.toggle('hidden', isProductMode);
  els.storeControl.classList.toggle('hidden', isProductMode);
  els.storePrices.classList.toggle('hidden', !isProductMode);

  els.entryQty.value = String(quantity || 1);

  if (priceHintText) {
    els.savedPriceHint.textContent = priceHintText;
    els.savedPriceHint.classList.remove('hidden');
  } else {
    els.savedPriceHint.classList.add('hidden');
  }

  if (unitNormalPrice !== null && unitNormalPrice !== undefined) {
    els.entryNormalPrice.value = formatInputMoney(unitNormalPrice);
  } else {
    els.entryNormalPrice.value = '';
  }

  if (!isProductMode) {
    if (unitFinalPrice !== null && unitFinalPrice !== undefined) {
      els.entryFinalPrice.value = formatInputMoney(unitFinalPrice);
      els.entryDiscountPct.value = formatPercent(discountPercent || 0);
      state.calcLastEdited = 'final';
      const calc = calcFromFinalPrice(unitNormalPrice ?? unitFinalPrice, unitFinalPrice, quantity || 1);
      renderLiveCalculatorBanner(original ? { ...calc, ...pickTotals(original) } : calc);
    } else {
      els.entryDiscountPct.value = '';
      state.calcLastEdited = 'percent';
      recalculate({ source: 'normal' });
    }
  }

  state.askPrice = !isProductMode && !id && !loading && !focusField;
  state.deal = isProductMode || id ? null : deal;
  updatePriceQuestion();
  updateDeal();

  els.entryDate.value = date || toISODate(new Date());
  updateStoreUI();
  updateMoreSummaryPill();

  updatePriceInfo();
  fillNameSuggestions(!barcode && !id);

  state.originalPrices = original ? { fields: priceFields(), totals: pickTotals(original) } : null;

  els.btnDeleteEntry.classList.toggle('hidden', !(id || isProductMode));
  els.btnSaveEntry.textContent = 'Speichern';

  // Beim Produkt und nach dem Scannen will man erst den Preis sehen, nicht die Tastatur
  els.modalEntry.dataset.ohneTastatur = String(isProductMode || Boolean(barcode && !id));
  if (!alreadyOpen) {
    openModal(els.modalEntry, triggerEl);
  }
  if (focusField) focusPrice(focusField);

  if (!loading) {
    setTimeout(() => {
      if (els.modalEntry.classList.contains('hidden') || els.modalEntry.dataset.closing === 'true') return;
      if (document.activeElement?.matches('#form-entry input, #form-entry select')) return;
      if (!name) els.entryName.focus();
      else if (isProductMode) return;
      else if (unitNormalPrice === null || unitNormalPrice === undefined) els.entryNormalPrice.focus();
      else if (focusField) focusPrice(focusField);
      else if (id) els.entryDiscountPct.focus();
    }, 180);
  }
}

/** „Stimmt der Preis?“ steht nur da, solange ein Preis vorgeschlagen und noch nicht beantwortet ist. */
function updatePriceQuestion() {
  els.priceQuestion.classList.toggle('hidden', !(state.askPrice && els.entryNormalPrice.value));
}

/** Angebot, das andere gerade im Laden gesehen haben. Es gilt erst, wenn man es übernimmt. */
function updateDeal() {
  const { deal } = state;
  const before = deal?.before || parseDecimal(els.entryNormalPrice.value);
  const box = document.getElementById('entry-angebot');
  const good = Boolean(deal) && before > deal.price;
  box.classList.toggle('hidden', !good);
  if (!good) return;
  document.getElementById('entry-angebot-preis').innerHTML = `<b>${formatEuro(deal.price)}</b> statt ${formatEuro(before)}`;
  document.getElementById('entry-angebot-wo').textContent = `${deal.store ? `Bei ${deal.store} ` : ''}gesehen am ${Number(deal.date.slice(8, 10))}.${Number(deal.date.slice(5, 7))}. Gilt vielleicht nicht in deinem Laden.`;
}

function takeDeal() {
  const { deal } = state;
  const store = getAllStores().find((s) => deal.store.toLowerCase().startsWith(s.name.toLowerCase()));
  if (store && !els.entryStoreId.value) selectStoreInSheet(store.id);
  if (deal.before) els.entryNormalPrice.value = formatInputMoney(deal.before);
  els.entryFinalPrice.value = formatInputMoney(deal.price);
  recalculate({ source: 'final', pulse: true });
  state.askPrice = false;
  state.deal = null;
  updatePriceQuestion();
  updateDeal();
}

/** „Neuer Preis“ ändert den Normalpreis, „Rabatt“ gilt nur für diesen Einkauf. */
function focusPrice(field) {
  const input = field === 'discount' ? els.entryDiscountPct : els.entryNormalPrice;
  input.focus({ preventScroll: true });
  input.select();
}

const NAME_PLACEHOLDER = 'Produkt- oder Artikelname';

/** Zeigt an, was noch auf Internet wartet. */
function renderWaiting() {
  const count = waitingBarcodes().length;
  document.querySelectorAll('[data-warte]').forEach((el) => {
    el.classList.toggle('hidden', !count);
    el.textContent = count === 1
      ? '1 Artikel wartet auf Internet. Name und Bild kommen dann von selbst.'
      : `${count} Artikel warten auf Internet. Namen und Bilder kommen dann von selbst.`;
  });
}

/** Holt Namen und Bilder nach, sobald es geht. Ein offenes Fenster wird dabei nie verändert. */
async function catchUpWaiting() {
  if (!waitingBarcodes().length) return;
  if (document.querySelector('.modal-overlay:not(.hidden)')) {
    clearTimeout(catchUpWaiting.timer);
    catchUpWaiting.timer = setTimeout(catchUpWaiting, 5000);
    return;
  }
  const { found, missing } = await catchUp();
  if (!found.length && !missing.length) return;
  renderAll();
  if (missing.length) {
    showToast(missing.length === 1 ? 'Ein Artikel ist unbekannt, gib ihm einen Namen' : `${missing.length} Artikel sind unbekannt, gib ihnen Namen`, {
      actionLabel: 'Ansehen',
      onAction: () => { setActiveTab('products'); openProductEditForm(missing[0]); },
      duration: 9000
    });
  } else {
    showToast(found.length === 1 ? `„${found[0]}“ ergänzt` : `${found.length} Artikel ergänzt`, { duration: 4200 });
  }
}

/** Preise und Angebote für die gespeicherten Produkte. Die Liste wird nicht unter dem Finger neu gezeichnet. */
async function updateSeenPrices() {
  if (!await refreshPrices(getProductsList().map((p) => p.barcode))) return;
  if (!els.productsList.querySelector('.quick-qty-bar.open') && !els.productsList.querySelector('.is-dragging')) renderProductsTab();
}

// Von Hand eintragen: ein Post-it mit dem Nötigsten. Rabatt, Menge und Datum stehen im großen Fenster.
const quick = {
  note: document.getElementById('postit-von-hand'),
  form: document.getElementById('form-von-hand'),
  name: document.getElementById('von-hand-name'),
  price: document.getElementById('von-hand-preis'),
  store: document.getElementById('von-hand-geschaeft'),
  more: document.getElementById('btn-von-hand-mehr')
};

function openQuickEntry(triggerEl = null) {
  quick.form.reset();
  quick.store.innerHTML = `<option value="">Geschäft</option>${storeOptions(getAllStores())}`;
  fillNameSuggestions(true);
  openModal(quick.note, triggerEl);
  quick.name.focus({ preventScroll: true });
}

function initQuickEntry() {
  const draft = () => {
    const name = quick.name.value.trim();
    const { matched, categoryId, subcategoryId } = detectCategory({ name });
    return {
      name,
      categoryId: matched ? categoryId : 'sonstiges',
      subcategoryId: (matched && subcategoryId) || '',
      storeId: quick.store.value
    };
  };

  quick.name.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    quick.price.focus();
  });

  quick.more.addEventListener('click', async () => {
    const values = draft();
    const price = parseDecimal(quick.price.value);
    await closeModal(quick.note);
    openEntryForm({ ...values, unitNormalPrice: price > 0 ? price : null, triggerEl: els.btnOpenScanner });
  });

  quick.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (quick.note.dataset.closing === 'true') return;
    const values = draft();
    const price = parseDecimal(quick.price.value);
    if (!values.name) {
      showToast('Bitte gib einen Produktnamen ein.');
      quick.name.focus();
      return;
    }
    if (price === null || price <= 0) {
      showToast('Bitte gib einen Preis ein.');
      quick.price.focus();
      return;
    }
    const saved = saveEntry({ ...values, barcode: '', imageUrl: '', ...calcFromPercent(price, 0, 1), date: toISODate(new Date()) });
    document.activeElement?.blur();
    await finishNewEntry(saved, quick.note);
    showToast('Gespeichert');
    maybeTriggerPeriodicSupportPopup({ reason: 'save' });
  });
}

/** Nach dem Speichern: Zettel abhaken, Fenster zu und den Einkauf zeigen. */
async function finishNewEntry(saved, modal, { isNew = true } = {}) {
  if (isNew) tickOffPurchased([saved.name], saved.storeId);
  state.openCategories.add(saved.categoryId);
  state.openCategories.add(saved.storeId ? `store:${saved.storeId}` : 'store:__none__');
  await closeModal(modal);
  showPeriodOf(saved.date);
  renderAll({ animate: true });
}

async function handleBarcodeFound(barcode, triggerEl = null) {
  await closeModal(els.modalScanner);
  const lookupToken = ++state.barcodeLookupToken;

  openEntryForm({
    barcode,
    sourceHint: `Barcode ${barcode}`,
    loading: true,
    triggerEl
  });

  const result = await lookupBarcode(barcode, getProductByBarcode);

  if (
    lookupToken !== state.barcodeLookupToken ||
    els.modalEntry.classList.contains('hidden') ||
    els.modalEntry.dataset.closing === 'true'
  ) {
    return;
  }

  // Wer während der Suche schon tippt, behält seine Eingaben
  const typed = [els.entryName, els.entryNormalPrice, els.entryDiscountPct, els.entryFinalPrice, els.entryQty]
    .map((el) => [el, el.value]).filter(([el, value]) => value.trim() && value !== el.defaultValue);
  const typedDate = els.entryDate.value;
  const typedStore = els.entryStoreId.value;
  const lastEdited = state.calcLastEdited;
  const typing = els.formEntry.contains(document.activeElement) ? document.activeElement : null;

  let hint = `Barcode ${barcode}`;
  if (result.source === 'local') hint = 'Schon gespeichert';
  else if (result.source === 'online') hint = `Erkannt, ${barcode}`;
  else if (result.source === 'offline') hint = 'Kein Internet';
  else if (result.source === 'unknown') hint = `Neuer Barcode, ${barcode}`;

  let priceHintText = '';
  if (result.source === 'local' && result.normalPrice != null) {
    const favStore = result.favoriteStoreId ? getStoreById(result.favoriteStoreId) : null;
    priceHintText = favStore ? `Favorit: ${favStore.name}` : 'Gespeicherter Preis';
  }
  if (result.priceSeen) {
    const month = new Date(result.priceSeen.date).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    priceHintText = `${result.priceSeen.store || 'Gesehen'}, ${month}`;
  }

  // Hausmarke mit nur einem möglichen Geschäft: gleich eintragen
  if (!result.storeId) {
    const fit = storesForProduct(result, getAllStores());
    const own = fit.stores.filter((s) => s.isFavorite);
    const likely = fit.stores.length === 1 ? fit.stores[0] : (own.length === 1 ? own[0] : null);
    if (fit.only && likely) result.storeId = likely.id;
  }

  openEntryForm({
    barcode,
    brand: result.brand,
    name: result.name,
    categoryId: result.categoryId,
    subcategoryId: result.subcategoryId || '',
    storeId: result.storeId || '',
    favoriteStoreId: result.favoriteStoreId || '',
    imageUrl: result.imageUrl,
    unitNormalPrice: result.normalPrice,
    sourceHint: hint,
    priceHintText,
    deal: result.deal,
    autoCategorized: result.autoCategorized,
    loading: false,
    alreadyOpen: true
  });
  els.entryDate.value = typedDate;
  if (typedStore) selectStoreInSheet(typedStore);
  if (typed.length) {
    typed.forEach(([el, value]) => { el.value = value; });
    state.calcLastEdited = lastEdited;
    recalculate({ source: 'normal' });
    if (typed.some(([el]) => el === els.entryNormalPrice)) state.askPrice = false;
  }
  updatePriceQuestion();
  updateMoreSummaryPill();
  state.entryOffline = result.source === 'offline';
  els.entryName.placeholder = state.entryOffline ? 'Name kommt von selbst' : NAME_PLACEHOLDER;
  if (state.entryOffline && (!typing || typing === els.entryName) && !els.entryName.value) els.entryNormalPrice.focus();
  else typing?.focus();
}

function openProductEditForm(barcode, triggerEl = null) {
  const product = getProductByBarcode(barcode);
  if (!product) return;
  const preferred = getProductPreferredDefaults(product);

  openEntryForm({
    mode: 'product',
    barcode: product.barcode,
    name: product.name,
    categoryId: product.categoryId,
    subcategoryId: product.subcategoryId || '',
    storeId: preferred.storeId,
    favoriteStoreId: product.favoriteStoreId || '',
    imageUrl: product.imageUrl || '',
    unitNormalPrice: preferred.normalPrice,
    sourceHint: `Barcode ${product.barcode}`,
    triggerEl
  });
  openStorePrices(product);
}

// --- Scanner: ein Fenster für Barcode und Kassenbon ---
const SCAN_HINT = 'Barcode oder Kassenbon ins Bild halten';

/** starting | live | receipt | reading | error */
function setScanState(name, hint = '') {
  els.scannerViewport.dataset.scanState = name;
  if (els.scannerHint.textContent !== hint) els.scannerHint.textContent = hint;
}

async function openScannerModal(triggerEl = null) {
  state.scanTrigger = triggerEl;
  els.inputManualBarcode.value = '';
  // Sonst springt beim nächsten Öffnen gleich die Tastatur auf
  els.formManualBarcode.closest('details').open = false;
  openModal(els.modalScanner, triggerEl);
  await startCamera();
}

async function startCamera({ hint = SCAN_HINT, autoReceipt = true } = {}) {
  els.scannerReader.innerHTML = '';
  setScanState('starting', 'Kamera startet…');
  els.btnScannerTorch.classList.add('is-off');
  els.btnScannerTorch.setAttribute('aria-pressed', 'false');

  await startScanner({
    elementId: 'scanner-reader',
    onDetected: (code) => {
      setScanState('live', 'Barcode erkannt');
      handleBarcodeFound(code, state.scanTrigger);
    },
    onReceiptProgress: (progress) => {
      if (progress > 0) setScanState('receipt', 'Kassenbon erkannt, kurz stillhalten');
      else setScanState('live', hint);
    },
    onReceipt: autoReceipt ? (frame) => readReceipt(frame) : null,
    onTorchSupport: (supported) => els.btnScannerTorch.classList.toggle('is-off', !supported),
    onStatusChange: (msg, active) => setScanState(active ? 'live' : 'error', active ? hint : msg)
  });
}

/** Zeigt das aufgenommene Bild, solange Skontio es auswertet. */
async function freezeFrame(canvas) {
  await stopScanner();
  els.scannerReader.replaceChildren(canvas);
  setReceiptProgress({ label: 'Bild wird geprüft…', progress: 0.02 });
}

/** Auslöser und Foto: erst nach einem Barcode suchen, sonst als Kassenbon lesen. */
async function identifyImage(canvas) {
  const token = ++state.receipt.scanToken;
  await freezeFrame(canvas);
  const code = await findBarcodeInCanvas(canvas, 'scanner-reader');
  if (state.receipt.scanToken !== token) return;
  if (code) handleBarcodeFound(code, state.scanTrigger);
  else await readReceipt(canvas);
}

async function readReceipt(canvas) {
  const token = ++state.receipt.scanToken;
  await freezeFrame(canvas);

  let parsed = null;
  let failure = 'Nichts erkannt. Geh näher ran und sorge für mehr Licht.';
  try {
    parsed = await scanReceiptImage(canvas, {
      stores: getAllStores(),
      onProgress: (info) => {
        if (state.receipt.scanToken === token) setReceiptProgress(info);
      }
    });
  } catch (err) {
    failure = err?.message || failure;
  }
  if (state.receipt.scanToken !== token) return;

  if (!isReadableReceipt(parsed)) {
    // Danach nur noch per Auslöser, sonst löst dasselbe Bild sofort wieder aus
    await startCamera({ autoReceipt: false, hint: failure });
    if (state.receipt.scanToken === token && els.scannerViewport.dataset.scanState === 'error') showToast(failure, { duration: 4000 });
    return;
  }

  await closeModal(els.modalScanner);
  showReceiptReview(parsed);
  openModal(els.modalReceipt, state.scanTrigger);
}

function setReceiptProgress(info = {}) {
  const pct = Math.round(Math.max(0, Math.min(1, Number(info.progress) || 0)) * 100);
  setScanState('reading');
  els.receiptProgressText.textContent = info.label || 'Kassenbon wird gelesen…';
  els.receiptProgressBar.setAttribute('aria-valuenow', String(pct));
  els.receiptProgressFill.style.transform = `scaleX(${pct / 100})`;
}

function updateReceiptReviewSummary() {
  const items = state.receipt.items || [];
  const summary = computeReceiptReviewSummary(items);

  if (els.btnReceiptToggleAll) {
    const all = items.length > 0 && items.every((it) => it.included !== false);
    els.btnReceiptToggleAll.firstElementChild.textContent = all ? 'Alle abwählen' : 'Alle auswählen';
  }

  if (els.receiptReviewSummary) {
    const label = `${summary.totalPieces} Artikel`;
    els.receiptReviewSummary.textContent = `${label}, ${formatEuro(summary.totalSpent)}`;
  }

  if (els.receiptReviewSavings) {
    if (summary.totalSaved > 0.004) {
      els.receiptReviewSavings.textContent = `${formatEuro(summary.totalSaved)} gespart`;
      els.receiptReviewSavings.classList.remove('hidden');
    } else {
      els.receiptReviewSavings.textContent = '';
      els.receiptReviewSavings.classList.add('hidden');
    }
  }

  if (els.btnReceiptSaveAll) {
    els.btnReceiptSaveAll.disabled = summary.selectedCount === 0;
  }

  if (els.receiptTotalNotice) {
    const notices = [];
    let restAsDiscount = 0;
    if (state.receipt.receiptTotal != null && summary.selectedCount > 0) {
      const diff = roundMoney(summary.totalSpent - state.receipt.depositReturn - state.receipt.receiptTotal);
      if (Math.abs(diff) > 0.05) {
notices.push(`Zu zahlen waren ${formatEuro(state.receipt.receiptTotal)}, die Artikel ergeben ${formatEuro(roundMoney(summary.totalSpent - state.receipt.depositReturn))}. ${diff > 0 ? 'Schau zuerst, ob ein Preis falsch gelesen ist. Stimmen alle, war es ein Rabatt.' : 'Schau kurz, ob ein Artikel fehlt.'}`);
        if (diff > 0) restAsDiscount = diff;
      }
    }
    if (state.receipt.basketDiscounts?.length) {
      const basketSum = roundMoney(state.receipt.basketDiscounts.reduce((acc, d) => acc + (d.amount || 0), 0));
      if (basketSum > 0) {
        notices.push(`${formatEuro(basketSum)} Rabatt auf den ganzen Einkauf ist auf alle Artikel verteilt.`);
      }
    }
    if (notices.length) {
      els.receiptTotalNotice.textContent = notices.join(' ');
      if (restAsDiscount) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'text-btn';
        btn.textContent = `${formatEuro(restAsDiscount)} als Rabatt abziehen`;
        btn.addEventListener('click', () => {
          const chosen = items.filter((it) => it.included !== false);
          if (!spreadBasketDiscount(chosen, restAsDiscount, 'Rabatt')) return;
          state.receipt.basketDiscounts.push({ label: 'Rabatt', amount: restAsDiscount });
          renderReceiptReviewList({ container: els.receiptItemsList, items });
          updateReceiptReviewSummary();
        });
        els.receiptTotalNotice.append(btn);
      }
      els.receiptTotalNotice.classList.remove('hidden');
    } else {
      els.receiptTotalNotice.textContent = '';
      els.receiptTotalNotice.classList.add('hidden');
    }
  }
}

function toggleReceiptItem(card, open = !card.classList.contains('is-open')) {
  card.classList.toggle('is-open', open);
  card.querySelector('[data-receipt-toggle]').setAttribute('aria-expanded', String(open));
  const item = state.receipt.items[Number(card.dataset.receiptIdx)];
  if (item) item._open = open;
}

function focusReceiptField(idx, field) {
  const card = els.receiptItemsList?.querySelector(`[data-receipt-idx="${idx}"]`);
  if (!card) return;
  toggleReceiptItem(card, true);
  card.querySelector(`[data-receipt-field="${field}"]`)?.focus();
}

function updateReceiptItemCardDiscountUI(card, item) {
  if (!card || !item) return;
  const savings = Math.max(0, roundMoney((item.totalNormalPrice || 0) - (item.totalFinalPrice || 0)));
  const existingRow = card.querySelector('.receipt-item-discount-row');

  if (savings > 0.004) {
    const pct = item.totalNormalPrice > 0
      ? Math.min(100, Math.max(0, roundPercent((savings / item.totalNormalPrice) * 100)))
      : 0;
    const html = `
      <span class="receipt-discount-badge">−${formatPercent(pct)} %, ${formatEuro(savings)} gespart</span>
      ${item.discountNote ? `<span class="receipt-discount-note">${escapeHtml(item.discountNote)}</span>` : ''}
    `;
    if (existingRow) {
      existingRow.innerHTML = html;
    } else {
      const row = document.createElement('div');
      row.className = 'receipt-item-discount-row';
      row.innerHTML = html;
      const detailsEl = card.querySelector('.receipt-item-details');
      if (detailsEl) card.insertBefore(row, detailsEl);
      else card.appendChild(row);
    }
  } else if (existingRow) {
    existingRow.remove();
  }
}

function showReceiptReview(parsed) {
  const items = Array.isArray(parsed?.items) ? parsed.items.map((it) => ({ ...it })) : [];
  state.receipt.items = items;
  state.receipt.detectedStoreName = parsed?.storeName || '';
  state.receipt.receiptTotal = parsed?.receiptTotal ?? null;
  state.receipt.basketDiscounts = Array.isArray(parsed?.basketDiscounts) ? parsed.basketDiscounts : [];
  state.receipt.depositReturn = parsed?.depositReturn || 0;
  state.receipt.confidence = parsed?.confidence ?? null;

  // Geschäft-Dropdown befüllen (inkl. neu erkanntem Geschäft als Vorschlag)
  const stores = getAllStores();
  populateStoreSelect(els.receiptStore, stores, {
    selectedId: parsed?.storeId || '',
    includeEmpty: true,
    emptyLabel: 'Kein Geschäft'
  });
  if (els.receiptStore && !parsed?.storeId && parsed?.storeName) {
    const opt = document.createElement('option');
    opt.value = '__detected__';
    opt.textContent = `${parsed.storeName} (neu anlegen)`;
    els.receiptStore.insertBefore(opt, els.receiptStore.options[1] || null);
    els.receiptStore.value = '__detected__';
  }

  if (els.receiptDate) {
    els.receiptDate.value = parsed?.date || toISODate(new Date());
  }

  if (els.receiptDetectedHint) {
    els.receiptDetectedHint.textContent = parsed?.storeName
      ? `Stimmt alles? ${parsed.storeName}`
      : 'Stimmt alles?';
  }

  renderReceiptReviewList({
    container: els.receiptItemsList,
    items: state.receipt.items
  });
  updateReceiptReviewSummary();
}

async function saveCheckedReceiptItems() {
  const checked = (state.receipt.items || [])
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item && item.included !== false);

  if (!checked.length) {
    showToast('Wähle mindestens einen Artikel aus.');
    return;
  }

  // Prüfen, ob alle markierten Positionen Name und gültigen Preis haben
  for (const { item, idx } of checked) {
    const cleanName = String(item.name || '').trim();
    const totalFinal = roundMoney(Number(item.totalFinalPrice ?? item.finalPrice) || 0);
    const totalNormal = roundMoney(Number(item.totalNormalPrice ?? item.normalPrice) || 0);
    if (!cleanName) {
      focusReceiptField(idx, 'name');
      showToast(`Gib Artikel ${idx + 1} einen Namen.`);
      return;
    }
    if (totalFinal <= 0 && totalNormal <= 0) {
      focusReceiptField(idx, 'finalPrice');
      showToast(`Bitte gib für „${cleanName}“ einen Preis ein.`);
      return;
    }
  }

  // Geschäft auflösen (ggf. neu erkanntes Geschäft jetzt anlegen)
  let storeId = els.receiptStore?.value || '';
  if (storeId === '__detected__') {
    const createdStore = addCustomStore(state.receipt.detectedStoreName);
    storeId = createdStore ? createdStore.id : '';
  }

  const date = els.receiptDate?.value || toISODate(new Date());
  const savedEntries = [];
  const shoppingBefore = getShoppingList();

  for (const { item } of checked) {
    const cleanName = String(item.name || '').trim();
    const qty = Math.max(1, Math.min(99, Math.floor(Number(item.quantity) || 1)));
    const rawFinal = roundMoney(Math.max(0, Number(item.totalFinalPrice ?? item.finalPrice) || 0));
    const rawNormal = roundMoney(Math.max(0, Number(item.totalNormalPrice ?? item.normalPrice) || 0));

    const isFree = Number(item.totalFinalPrice ?? item.finalPrice) === 0;
    const totalFinalPrice = rawFinal > 0 || isFree ? rawFinal : rawNormal;
    const totalNormalPrice = rawNormal > 0 ? rawNormal : totalFinalPrice;
    const totalSavings = totalNormalPrice > totalFinalPrice
      ? roundMoney(totalNormalPrice - totalFinalPrice)
      : 0;
    const unitNormalPrice = roundMoney(totalNormalPrice / qty);
    const unitFinalPrice = roundMoney(totalFinalPrice / qty);
    const discountPercent = totalNormalPrice > 0 && totalSavings > 0
      ? Math.min(100, Math.max(0, roundPercent((totalSavings / totalNormalPrice) * 100)))
      : 0;

    const { main, sub } = resolveCategoryHierarchy(item.categoryId, item.subcategoryId);

    const saved = saveEntry({
      barcode: item.barcode || '',
      name: cleanName,
      categoryId: main.id,
      subcategoryId: sub ? sub.id : '',
      storeId,
      imageUrl: item.imageUrl || '',
      quantity: qty,
      unitNormalPrice,
      unitFinalPrice,
      discountPercent,
      totalNormalPrice,
      totalFinalPrice,
      totalSavings,
      fromReceipt: true,
      date
    });
    tickOffPurchased([saved.name], saved.storeId);

    savedEntries.push(saved);
    state.openCategories.add(saved.categoryId);
    state.openCategories.add(saved.storeId ? `store:${saved.storeId}` : 'store:__none__');

    // Abkürzungsgedächtnis lokal trainieren (für jede bestätigte oder umbenannte Bon-Zeile)
    if (item.rawName && String(item.rawName).trim().length >= 2) {
      learnReceiptAlias(item.rawName, {
        name: cleanName,
        categoryId: saved.categoryId,
        subcategoryId: saved.subcategoryId,
        barcode: item.barcode || ''
      });
    }
  }

  // Zeitraum auf das Bon-Datum setzen, falls außerhalb des aktuellen Zeitraums
  showPeriodOf(date);

  await closeModal(els.modalReceipt);

  if (state.tab !== 'dashboard') {
    setActiveTab('dashboard');
  } else {
    renderAll({ animate: true });
  }

  const totalSaved = roundMoney(savedEntries.reduce((acc, e) => acc + (e.totalSavings || 0), 0));
  const countLabel = `${savedEntries.reduce((acc, e) => acc + e.quantity, 0)} Artikel`;
  const savingsSuffix = totalSaved > 0.004 ? `, ${formatEuro(totalSaved)} gespart` : '';

  showToast(`${countLabel} gespeichert${savingsSuffix}`, {
    actionLabel: 'Rückgängig',
    onAction: () => {
      savedEntries.forEach((e) => deleteEntry(e.id));
      saveShoppingList(shoppingBefore);
      renderAll({ animate: false });
      showToast('Bon-Einträge rückgängig gemacht');
    }
  });

  maybeTriggerPeriodicSupportPopup({ reason: 'save' });
}

// --- Getrennte Kaffee- (1x/Woche) & Feedback-Popups (nie gemeinsam!) ---
function openExternalSupportUrl(url, label) {
  if (isPlaceholderUrl(url)) {
    showToast(`Trage deinen ${label}-Link in js/config.js ein.`);
    return;
  }
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

async function copyDiagnosticsToClipboard() {
  const text = buildDiagnosticSummary();
  try {
    await navigator.clipboard.writeText(text);
    showToast('Fehlerbericht kopiert');
  } catch {
    window.prompt('Fehlerbericht kopieren:', text);
  }
}

function openCoffeeModal(triggerEl = null) {
  const totalSaved = computeSummary(getEntries()).saved;
  if (totalSaved >= 0.5) {
    els.coffeeSavingsPill.textContent = `Schon ${formatEuro(totalSaved)} mit Skontio gespart`;
    els.coffeeSavingsPill.classList.remove('hidden');
  } else {
    els.coffeeSavingsPill.classList.add('hidden');
  }

  saveSettings({ lastCoffeePromptAt: Date.now() });
  openModal(els.modalCoffee, triggerEl);
}

function openFeedbackModal(triggerEl = null) {
  saveSettings({
    savesSinceFeedbackPrompt: 0,
    lastFeedbackPromptAt: Date.now()
  });
  openModal(els.modalFeedback, triggerEl);
}

/**
 * Berechnet den jüngsten vergangenen Wochen-Zeitpunkt (lokale Zeit),
 * z. B. letzter Mittwoch 12:00 Uhr (dayOfWeek = 3, hour = 12) <= now.
 */
function getLatestWeeklySlot(nowMs, dayOfWeek, hour = 12) {
  const now = new Date(nowMs);
  const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  const diffDays = (now.getDay() - dayOfWeek + 7) % 7;
  slot.setDate(slot.getDate() - diffDays);
  if (slot.getTime() > nowMs) {
    slot.setDate(slot.getDate() - 7);
  }
  return slot.getTime();
}

/**
 * Steuert Kaffee-Popup (jeden Mittwoch ab 12:00 Uhr) und Feedback-Popup
 * (jeden Samstag ab 12:00 Uhr) beim App-Start – immer höchstens eins pro Start.
 */
function maybeTriggerPeriodicSupportPopup({ reason = 'launch' } = {}) {
  if (reason !== 'launch') return;

  const settings = getSettings();
  const now = Date.now();

  const lastCoffee = Number(settings.lastCoffeePromptAt) || 0;
  const lastFeedback = Number(settings.lastFeedbackPromptAt) || 0;

  // Beim allerersten App-Start Startzeit merken -> erstes Popup kommt ab dem nächsten Mittwoch/Samstag 12 Uhr
  if (!lastCoffee && !lastFeedback) {
    saveSettings({ lastCoffeePromptAt: now, lastFeedbackPromptAt: now });
    return;
  }

  const coffeeCfg = APP_CONFIG.coffeeSchedule || { dayOfWeek: 3, hour: 12 };
  const feedbackCfg = APP_CONFIG.feedbackSchedule || { dayOfWeek: 6, hour: 12 };

  const latestCoffeeSlot = getLatestWeeklySlot(now, coffeeCfg.dayOfWeek, coffeeCfg.hour);
  const latestFeedbackSlot = getLatestWeeklySlot(now, feedbackCfg.dayOfWeek, feedbackCfg.hour);

  const coffeeDue = lastCoffee < latestCoffeeSlot;
  const feedbackDue = lastFeedback < latestFeedbackSlot;

  if (!coffeeDue && !feedbackDue) return;

  // Immer höchstens EIN Popup pro Öffnen – bei beiden fällig gewinnt der jüngere Termin
  let which = null;
  if (coffeeDue && feedbackDue) {
    which = latestCoffeeSlot >= latestFeedbackSlot ? 'coffee' : 'feedback';
  } else if (coffeeDue) {
    which = 'coffee';
  } else {
    which = 'feedback';
  }

  setTimeout(() => {
    if (document.querySelector('.modal-overlay:not(.hidden)')) return;
    if (which === 'coffee') openCoffeeModal(null);
    else openFeedbackModal(null);
  }, 1500);
}

// --- Budget Modal (Origin-Morph from clicked Budget Button/Row!) ---
function openBudgetModal(triggerEl = null) {
  const settings = getSettings();
  els.inputBudgetAmount.value = settings.monthlyBudget ? formatInputMoney(settings.monthlyBudget) : '';
  els.btnBudgetOff.classList.toggle('hidden', !settings.monthlyBudget);
  openModal(els.modalBudget, triggerEl);
  setTimeout(() => {
    if (els.modalBudget.classList.contains('hidden') || els.modalBudget.dataset.closing === 'true') return;
    els.inputBudgetAmount.focus();
    els.inputBudgetAmount.select();
  }, 180);
}

// --- Date Navigation ---
/** Blättert zum Datum, damit ein gespeicherter Eintrag auch zu sehen ist. */
function showPeriodOf(iso) {
  const date = parseISODate(iso);
  if (!isSamePeriod(date, state.anchorDate, state.period)) state.anchorDate = date;
}

function shiftAnchorDate(delta) {
  const d = new Date(state.anchorDate.getFullYear(), state.anchorDate.getMonth(), state.anchorDate.getDate());
  if (state.period === 'day') d.setDate(d.getDate() + delta);
  else if (state.period === 'week') d.setDate(d.getDate() + delta * 7);
  else {
    d.setDate(1);
    d.setMonth(d.getMonth() + delta);
  }
  state.anchorDate = d;
  renderDashboard({
    animate: false,
    labelTransition: { axis: 'x', direction: delta }
  });
}

async function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const platform = document.documentElement.dataset.platform || 'web';
  const isCapacitorNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const preferShare = isCapacitorNative || platform === 'ios' || platform === 'android';

  if (preferShare && typeof navigator.share === 'function' && typeof File === 'function') {
    try {
      const file = new File([blob], filename, { type: mime });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      }
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }

  if (isCapacitorNative && platform === 'ios') {
    return 'failed';
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}

function syncSegmentedIndicators() {
  [els.periodSegmented, els.breakdownViewSegmented, els.appearanceSegmented, els.motionSegmented].forEach((seg) => {
    if (!seg) return;
    const ind = seg.querySelector('.segmented-indicator');
    const active = seg.querySelector('button[aria-pressed="true"]');
    if (ind && active) animateStretchBubble(ind, active, active, 'off', { axis: 'x' });
  });
}

function syncStretchIndicators() {
  const mobileActive = els.mobileTabbar?.querySelector(`.tab[data-tab="${state.tab}"]`);
  if (els.mobileTabIndicator && mobileActive) {
    animateStretchBubble(els.mobileTabIndicator, mobileActive, mobileActive, 'off', { axis: 'x' });
  }
  const sidebarActive = els.sidebarNav?.querySelector(`.sidebar-item[data-tab="${state.tab}"]`);
  if (els.sidebarIndicator && sidebarActive) {
    animateStretchBubble(els.sidebarIndicator, sidebarActive, sidebarActive, 'off', { axis: 'y' });
  }
  syncSegmentedIndicators();
}

function setActiveTab(target) {
  if (state.tab === target) return;
  const prevTab = state.tab;
  const motion = getMotionSetting();

  // Vorherige & neue Nav-Buttons für elastische Stretch-Bubble sichern
  const prevMobileBtn = els.mobileTabbar?.querySelector(`.tab[data-tab="${prevTab}"]`);
  const nextMobileBtn = els.mobileTabbar?.querySelector(`.tab[data-tab="${target}"]`);
  const prevSideBtn = els.sidebarNav?.querySelector(`.sidebar-item[data-tab="${prevTab}"]`);
  const nextSideBtn = els.sidebarNav?.querySelector(`.sidebar-item[data-tab="${target}"]`);

  state.tab = target;
  const tabIdxMap = { dashboard: '0', shopping: '1', products: '2', settings: '3' };
  const titleMap = { dashboard: 'Ausgaben', shopping: 'Einkaufszettel', products: 'Produkte', settings: 'Einstellungen' };

  if (els.mobileTabbar) {
    els.mobileTabbar.dataset.activeTab = tabIdxMap[target] ?? '0';
  }

  // Elastische Stretch-Bubble (Mobile Tabbar + Desktop Sidebar)
  if (els.mobileTabIndicator && nextMobileBtn) {
    animateStretchBubble(els.mobileTabIndicator, prevMobileBtn, nextMobileBtn, motion, { axis: 'x' });
  }
  if (els.sidebarIndicator && nextSideBtn) {
    animateStretchBubble(els.sidebarIndicator, prevSideBtn, nextSideBtn, motion, { axis: 'y' });
  }

  els.navItems.forEach((n) => {
    const active = n.dataset.tab === target;
    n.classList.toggle('active', active);
    if (active) {
      n.setAttribute('aria-current', 'page');
    } else {
      n.removeAttribute('aria-current');
    }
  });

  Object.entries(els.views).forEach(([key, section]) => {
    section.classList.toggle('active', key === target);
  });
  document.getElementById('app-main').scrollTop = 0;
  // Der Inhalt kommt von der Seite, zu der man blättert. Das Papier selbst bleibt liegen.
  if (resolveMotionLevel(motion) !== 'off') {
    const side = Number(tabIdxMap[target]) > Number(tabIdxMap[prevTab]) ? 1 : -1;
    for (const part of els.views[target].children) {
      part.animate(
        [{ transform: `translateX(${side * 36}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
  }

  if (els.toolbarTitle) {
    els.toolbarTitle.textContent = titleMap[target] || 'Ausgaben';
  }

  renderAll();
  requestAnimationFrame(() => syncSegmentedIndicators());
}

function setActivePeriod(period) {
  if (state.period === period) return;
  const prevPeriod = state.period;
  const idxMap = { day: 0, week: 1, month: 2 };
  const dir = (idxMap[period] ?? 2) >= (idxMap[prevPeriod] ?? 2) ? 1 : -1;
  const motion = getMotionSetting();

  const prevBtn = els.periodSegmented?.querySelector(`[data-period="${prevPeriod}"]`);
  const nextBtn = els.periodSegmented?.querySelector(`[data-period="${period}"]`);
  const segInd = els.periodSegmented?.querySelector('.segmented-indicator');

  state.period = period;

  if (els.periodSegmented) {
    els.periodSegmented.dataset.activeIndex = String(idxMap[period] ?? 2);
  }
  if (segInd && nextBtn) {
    animateStretchBubble(segInd, prevBtn, nextBtn, motion, { axis: 'x' });
  }
  els.periodTabs.forEach((t) => {
    const active = t.dataset.period === period;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
    t.setAttribute('aria-pressed', String(active));
  });
  renderDashboard({
    animate: true,
    labelTransition: { axis: 'y', direction: dir }
  });
}

function setBreakdownMode(mode) {
  const next = mode === 'store' ? 'store' : 'category';
  if (state.breakdownMode === next) return;
  const prev = state.breakdownMode;
  const idxMap = { category: 0, store: 1 };
  const motion = getMotionSetting();

  const prevBtn = els.breakdownViewSegmented?.querySelector(`[data-breakdown-mode="${prev}"]`);
  const nextBtn = els.breakdownViewSegmented?.querySelector(`[data-breakdown-mode="${next}"]`);
  const ind = els.breakdownViewSegmented?.querySelector('.segmented-indicator');

  state.breakdownMode = next;
  if (els.breakdownViewSegmented) {
    els.breakdownViewSegmented.dataset.activeIndex = String(idxMap[next]);
  }
  if (ind && nextBtn) {
    animateStretchBubble(ind, prevBtn, nextBtn, motion, { axis: 'x' });
  }
  els.breakdownModeTabs.forEach((btn) => {
    const active = btn.dataset.breakdownMode === next;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
    btn.setAttribute('aria-pressed', String(active));
  });

  renderDashboard({ animate: true });
}

// --- Event Wiring ---
function initEvents() {
  initQuickEntry();
  document.addEventListener('click', (e) => {
    const manual = e.target.closest('[data-empty-action="manual"]');
    if (manual) openQuickEntry(manual);
  });
  document.getElementById('btn-anleitung').addEventListener('click', showTutorial);
  els.navItems.forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  els.periodTabs.forEach((tab) => {
    tab.addEventListener('click', () => setActivePeriod(tab.dataset.period));
  });

  els.breakdownModeTabs.forEach((tab) => {
    tab.addEventListener('click', () => setBreakdownMode(tab.dataset.breakdownMode));
  });

  els.datePrev.addEventListener('click', () => shiftAnchorDate(-1));
  els.dateNext.addEventListener('click', () => shiftAnchorDate(1));
  els.dateTodayBtn.addEventListener('click', () => {
    const dir = state.anchorDate > new Date() ? -1 : 1;
    state.anchorDate = new Date();
    renderDashboard({
      animate: true,
      labelTransition: { axis: 'x', direction: dir }
    });
  });

  // Smooth Accordion + Staggered Entry Rows + Origin-Morph Edit
  els.breakdownContainer.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-toggle-cat]');
    if (toggleBtn) {
      const catId = toggleBtn.dataset.toggleCat;
      const card = toggleBtn.closest('.cat-accordion');
      const willOpen = !state.openCategories.has(catId);
      if (willOpen) state.openCategories.add(catId);
      else state.openCategories.delete(catId);
      if (card) {
        card.classList.toggle('open', willOpen);
        toggleBtn.setAttribute('aria-expanded', String(willOpen));
        if (willOpen) {
        }
      } else {
        renderDashboard();
      }
      return;
    }

    const editBtn = e.target.closest('[data-edit-entry]');
    if (editBtn) {
      const entry = getEntryById(editBtn.dataset.editEntry);
      if (entry) {
        const prod = entry.barcode ? getProductByBarcode(entry.barcode) : null;
        openEntryForm({
          mode: 'purchase',
          id: entry.id,
          barcode: entry.barcode,
          name: entry.name,
          categoryId: entry.categoryId,
          subcategoryId: entry.subcategoryId || '',
          storeId: entry.storeId || '',
          favoriteStoreId: prod?.favoriteStoreId || '',
          imageUrl: entry.imageUrl || prod?.imageUrl || '',
          quantity: entry.quantity,
          unitNormalPrice: entry.unitNormalPrice,
          unitFinalPrice: entry.unitFinalPrice,
          discountPercent: entry.discountPercent,
          date: entry.date,
          sourceHint: entry.barcode ? `Barcode ${entry.barcode}` : '',
          triggerEl: editBtn
        });
      }
      return;
    }

  });

  // Top & Floating Actions -> EVERY trigger morphs its window cleanly out of itself!
  els.btnQuickManual.addEventListener('click', (e) => openQuickEntry(e.currentTarget));
  els.btnHeaderScan?.addEventListener('click', (e) => openScannerModal(e.currentTarget));
  els.btnOpenScanner.addEventListener('click', (e) => openScannerModal(e.currentTarget));
  els.btnEditBudget.addEventListener('click', (e) => openBudgetModal(e.currentTarget));
  document.getElementById('btn-settings-budget').addEventListener('click', (e) => openBudgetModal(e.currentTarget));
  document.querySelectorAll('[data-open-postit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.openPostit === 'postit-angebote') renderOfferLinks(document.getElementById('angebote-liste'));
      openModal(document.getElementById(btn.dataset.openPostit), btn);
    });
  });

  // Settings Controls (Appearance, Accent, Motion, Launch Screen)
  els.appearanceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const prevBtn = els.appearanceSegmented?.querySelector('button[aria-pressed="true"]');
      const ind = els.appearanceSegmented?.querySelector('.segmented-indicator');
      const updated = saveSettings({ appearance: btn.dataset.setAppearance });
      applyPreferences(updated);
      if (ind) animateStretchBubble(ind, prevBtn, btn, getMotionSetting(), { axis: 'x' });
    });
  });

  els.motionBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const prevBtn = els.motionSegmented?.querySelector('button[aria-pressed="true"]');
      const ind = els.motionSegmented?.querySelector('.segmented-indicator');
      const updated = saveSettings({ motion: btn.dataset.setMotion });
      applyPreferences(updated);
      if (ind) animateStretchBubble(ind, prevBtn, btn, getMotionSetting(), { axis: 'x' });
    });
  });

  window.addEventListener('resize', syncStretchIndicators);

  // Lieblings-Geschäfte in Einstellungen an- und abwählen + neues Geschäft anlegen
  els.settingsFavStores?.addEventListener('click', (e) => {
    const del = e.target.closest('[data-delete-store]');
    if (del) {
      const store = getStoreById(del.dataset.deleteStore);
      const wasFavorite = store.isFavorite;
      if (wasFavorite) toggleFavoriteStore(store.id);
      deleteCustomStore(store.id);
      renderAll();
      showToast(`„${store.name}“ gelöscht`, {
        actionLabel: 'Rückgängig',
        onAction: () => {
          restoreCustomStore({ id: store.id, name: store.name, custom: true });
          if (wasFavorite) toggleFavoriteStore(store.id);
          renderAll();
        }
      });
      return;
    }
    const btn = e.target.closest('[data-toggle-fav-store]');
    if (!btn) return;
    toggleFavoriteStore(btn.dataset.toggleFavStore);
    renderSettingsFavoriteStores();
    els.settingsFavStores.querySelector(`[data-toggle-fav-store="${CSS.escape(btn.dataset.toggleFavStore)}"]`)?.focus({ preventScroll: true });
  });

  els.formAddFavStore?.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = els.inputFavStoreAdd?.value.trim();
    if (!raw) return;
    const created = addCustomStore(raw);
    if (created) {
      if (!created.isFavorite) toggleFavoriteStore(created.id);
      els.inputFavStoreAdd.value = '';
      renderSettingsFavoriteStores();
      showToast(`„${created.name}“ als Favorit gespeichert`);
    }
  });

  // Eigene Kategorien in Einstellungen anlegen & löschen
  els.settingsCatColors?.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-pick-cat-color]');
    if (!dot) return;
    state.selectedCustomCatColor = dot.dataset.pickCatColor;
    renderColorPickerDots(els.settingsCatColors, state.selectedCustomCatColor);
  });

  els.formAddCustomCat?.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = els.inputCustomCatName?.value.trim();
    if (!raw) return;
    const created = addCustomCategory(raw, state.selectedCustomCatColor);
    if (created) {
      els.inputCustomCatName.value = '';
      refreshCategoryControls();
      renderAll();
      showToast(created.custom
        ? `Kategorie „${created.label}“ angelegt`
        : `„${created.label}“ gibt es schon als automatische Kategorie`);
    }
  });

  els.settingsCustomCats?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-del-custom-cat]');
    if (!delBtn) return;
    const id = delBtn.dataset.delCustomCat;
    const removed = getCustomCategories().find((c) => c.id === id);
    if (!removed) return;
    deleteCustomCategory(id);
    refreshCategoryControls();
    renderAll();
    showToast(`Kategorie „${removed.label}“ entfernt`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        restoreCustomCategory(removed);
        refreshCategoryControls();
        renderAll();
        showToast(`„${removed.label}“ wiederhergestellt`);
      }
    });
  });

  // Eigene Unterkategorien in Einstellungen anlegen & löschen
  els.formAddCustomSubcat?.addEventListener('submit', (e) => {
    e.preventDefault();
    const parentId = els.selectSubcatParent?.value || 'lebensmittel';
    const raw = els.inputCustomSubcatName?.value.trim();
    if (!raw) {
      els.inputCustomSubcatName?.focus();
      return;
    }
    const created = addCustomSubcategory(parentId, raw);
    if (created) {
      els.inputCustomSubcatName.value = '';
      refreshCategoryControls();
      renderAll();
      showToast(created.custom
        ? `Unterkategorie „${created.label}“ angelegt`
        : `„${created.label}“ gibt es schon als automatische Unterkategorie`);
    }
  });

  els.settingsCustomSubcats?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-del-custom-subcat]');
    if (!delBtn) return;
    const id = delBtn.dataset.delCustomSubcat;
    const removed = getCustomSubcategories().find((s) => s.id === id);
    if (!removed) return;
    deleteCustomSubcategory(id);
    refreshCategoryControls();
    renderAll();
    showToast(`Unterkategorie „${removed.label}“ entfernt`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        restoreCustomSubcategory(removed);
        refreshCategoryControls();
        renderAll();
        showToast(`„${removed.label}“ wiederhergestellt`);
      }
    });
  });

  // Inline eigene Kategorie direkt im Scannen-/Erfassen-Fenster anlegen
  els.btnToggleInlineCat?.addEventListener('click', () => {
    const willOpen = els.inlineCatCreator.classList.contains('hidden');
    els.inlineCatCreator.classList.toggle('hidden', !willOpen);
    els.btnToggleInlineCat.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      renderColorPickerDots(els.inlineCatColors, state.selectedInlineCatColor);
      setTimeout(() => els.inputInlineCatName?.focus(), 40);
    }
  });

  els.inlineCatColors?.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-pick-cat-color]');
    if (!dot) return;
    state.selectedInlineCatColor = dot.dataset.pickCatColor;
    renderColorPickerDots(els.inlineCatColors, state.selectedInlineCatColor);
  });

  function createInlineCategory() {
    const raw = els.inputInlineCatName?.value.trim();
    if (!raw) {
      els.inputInlineCatName?.focus();
      return;
    }
    const created = addCustomCategory(raw, state.selectedInlineCatColor);
    if (!created) return;
    els.inputInlineCatName.value = '';
    els.inlineCatCreator.classList.add('hidden');
    els.btnToggleInlineCat.setAttribute('aria-expanded', 'false');
    refreshCategoryControls();
    els.entryCategory.value = created.id;
    syncEntrySubcategorySelect(created.id, '');
    state.userPickedCategory = true;
    updateCategoryOriginBadge(created.id);
    if (!els.entryImageUrl.value) setThumb('', created.id, '');
    updateMoreSummaryPill();
    showToast(`Eigene Kategorie „${created.label}“ gewählt`);
  }

  els.btnCreateInlineCat?.addEventListener('click', createInlineCategory);
  els.inputInlineCatName?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createInlineCategory();
    }
  });

  // Inline eigene Unterkategorie direkt im Scannen-/Erfassen-Fenster anlegen
  els.btnToggleInlineSubcat?.addEventListener('click', () => {
    const willOpen = els.inlineSubcatCreator.classList.contains('hidden');
    els.inlineSubcatCreator.classList.toggle('hidden', !willOpen);
    els.btnToggleInlineSubcat.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      setTimeout(() => els.inputInlineSubcatName?.focus(), 40);
    }
  });

  function createInlineSubcategory() {
    const raw = els.inputInlineSubcatName?.value.trim();
    if (!raw) {
      els.inputInlineSubcatName?.focus();
      return;
    }
    const parentId = els.entryCategory?.value || 'sonstiges';
    const created = addCustomSubcategory(parentId, raw);
    if (!created) return;
    els.inputInlineSubcatName.value = '';
    els.inlineSubcatCreator.classList.add('hidden');
    els.btnToggleInlineSubcat.setAttribute('aria-expanded', 'false');
    refreshCategoryControls();
    syncEntrySubcategorySelect(parentId, created.id);
    state.userPickedCategory = true;
    if (!els.entryImageUrl.value) setThumb('', parentId, created.id);
    updateMoreSummaryPill();
    showToast(`Unterkategorie „${created.label}“ gewählt`);
  }

  els.btnCreateInlineSubcat?.addEventListener('click', createInlineSubcategory);
  els.inputInlineSubcatName?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createInlineSubcategory();
    }
  });

  // Produkte-Tab: Zugeklappter Filter
  els.btnToggleProductsFilter?.addEventListener('click', () => {
    const willOpen = !els.productsFilterPanel.classList.contains('open');
    els.productsFilterPanel.classList.toggle('open', willOpen);
    els.btnToggleProductsFilter.setAttribute('aria-expanded', String(willOpen));
    els.productsFilterPanel.setAttribute('aria-hidden', String(!willOpen));
  });

  els.productsFilterCategory?.addEventListener('change', () => {
    state.productCategoryFilter = els.productsFilterCategory.value;
    renderProductsTab();
  });

  els.productsFilterStore?.addEventListener('change', () => {
    state.productStoreFilter = els.productsFilterStore.value;
    renderProductsTab();
  });

  els.btnProductsGroupCat?.addEventListener('click', () => {
    state.productGroupByCategory = !state.productGroupByCategory;
    renderProductsTab();
  });

  els.btnProductsFilterReset?.addEventListener('click', () => {
    state.productCategoryFilter = '';
    state.productStoreFilter = '';
    state.productGroupByCategory = false;
    refreshCategoryControls();
    renderProductsTab();
  });
  els.btnSettingsFeedback?.addEventListener('click', () => {
    openExternalSupportUrl(APP_CONFIG.feedbackFormUrl, 'Google-Formular');
  });

  els.btnSettingsCoffee?.addEventListener('click', (e) => {
    openExternalSupportUrl(APP_CONFIG.coffeeUrl, 'Coffee');
  });

  els.btnCopyDiag?.addEventListener('click', async () => {
    await copyDiagnosticsToClipboard();
    if (els.btnCopyDiag) {
      els.btnCopyDiag.textContent = 'Kopiert ✓';
      setTimeout(() => {
        if (els.btnCopyDiag) els.btnCopyDiag.textContent = 'Fehlerbericht';
      }, 1600);
    }
  });

  els.btnModalFeedback?.addEventListener('click', async (e) => {
    openExternalSupportUrl(APP_CONFIG.feedbackFormUrl, 'Google-Formular');
    await closeModal(els.modalFeedback);
  });

  els.btnModalCoffee?.addEventListener('click', async (e) => {
    openExternalSupportUrl(APP_CONFIG.coffeeUrl, 'Coffee');
    await closeModal(els.modalCoffee);
  });

  els.btnModalCopyDiag?.addEventListener('click', () => copyDiagnosticsToClipboard());

  // Rechtliches (Impressum & Datenschutzerklärung aus APP_CONFIG.legal füllen)
  const legalData = APP_CONFIG.legal || {};
  document.querySelectorAll('[data-legal-field]').forEach((el) => {
    const key = el.dataset.legalField;
    el.textContent = legalData[key] || '';
  });

  els.btnOpenImpressum?.addEventListener('click', (e) => openModal(els.modalImpressum, e.currentTarget));
  els.btnOpenPrivacy?.addEventListener('click', (e) => openModal(els.modalPrivacy, e.currentTarget));

  // Swipe-Down-to-Dismiss auf ALLEN Bottom-Sheet-Modals aktivieren
  [
    els.modalScanner,
    els.modalEntry,
    els.modalPackBuilder,
    els.modalReceipt,
    els.modalImpressum,
    els.modalPrivacy
  ].forEach((modalEl) => {
    if (modalEl) {
      enableSheetSwipeDismiss(modalEl, {
        onClose: (el) => closeModal(el),
        getMotionSetting
      });
    }
  });

  // Close Modals (morphs back into trigger!)
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = document.getElementById(btn.dataset.closeModal);
      if (modal) closeModal(modal);
    });
  });

  // Backdrop click schließt nur, wenn sowohl pointerdown ALS AUCH click direkt auf dem Overlay liegen
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    let pointerStartedOnBackdrop = false;
    overlay.addEventListener('pointerdown', (e) => {
      pointerStartedOnBackdrop = e.target === overlay;
    });
    overlay.addEventListener('click', (e) => {
      const startedOnBackdrop = pointerStartedOnBackdrop;
      pointerStartedOnBackdrop = false;
      if (startedOnBackdrop && e.target === overlay && overlay.dataset.closeOnlyX !== 'true') {
        closeModal(overlay);
      }
    });
  });

  // Tastatur-Escape: schließt erst innere Drawer in #modal-entry, sonst nur das oberste sichtbare Modal (inkl. Kaffee/Feedback)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const openModals = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'))
      .filter((m) => m.dataset.closing !== 'true');
    if (!openModals.length) return;
    const topModal = openModals[openModals.length - 1];

    if (topModal === els.modalEntry) {
      if (els.storePickerDrawer && !els.storePickerDrawer.classList.contains('hidden')) {
        els.storePickerDrawer.classList.add('hidden');
        els.btnPickStore?.setAttribute('aria-expanded', 'false');
        els.btnPickStore?.focus({ preventScroll: true });
        e.preventDefault();
        return;
      }
      if (els.inlineCatCreator && !els.inlineCatCreator.classList.contains('hidden')) {
        els.inlineCatCreator.classList.add('hidden');
        els.btnToggleInlineCat?.setAttribute('aria-expanded', 'false');
        els.btnToggleInlineCat?.focus({ preventScroll: true });
        e.preventDefault();
        return;
      }
      if (els.inlineSubcatCreator && !els.inlineSubcatCreator.classList.contains('hidden')) {
        els.inlineSubcatCreator.classList.add('hidden');
        els.btnToggleInlineSubcat?.setAttribute('aria-expanded', 'false');
        els.btnToggleInlineSubcat?.focus({ preventScroll: true });
        e.preventDefault();
        return;
      }
      if (els.entryMoreOptions && !els.entryMoreOptions.classList.contains('hidden')) {
        els.entryMoreOptions.classList.add('hidden');
        els.btnToggleMore?.setAttribute('aria-expanded', 'false');
        els.btnToggleMore?.focus({ preventScroll: true });
        e.preventDefault();
        return;
      }
    }

    e.preventDefault();
    closeModal(topModal);
  });

  // Kassenbon prüfen
  els.btnReceiptRescan?.addEventListener('click', async () => {
    await closeModal(els.modalReceipt);
    openScannerModal(state.scanTrigger);
  });

  els.btnReceiptToggleAll?.addEventListener('click', () => {
    const items = state.receipt.items || [];
    if (!items.length) return;
    const allIncluded = items.every((it) => it.included !== false);
    items.forEach((it) => { it.included = !allIncluded; });
    renderReceiptReviewList({ container: els.receiptItemsList, items });
    updateReceiptReviewSummary();
  });

  els.btnReceiptAddItem?.addEventListener('click', () => {
    state.receipt.items.push({
      rawName: '',
      name: '',
      quantity: 1,
      unitNormalPrice: 0,
      unitFinalPrice: 0,
      normalPrice: 0,
      finalPrice: 0,
      totalNormalPrice: 0,
      totalFinalPrice: 0,
      discountPercent: 0,
      savings: 0,
      totalSavings: 0,
      discountNote: '',
      categoryId: 'lebensmittel',
      subcategoryId: '',
      barcode: '',
      imageUrl: '',
      fromAlias: false,
      included: true,
      _isManualNew: true
    });
    renderReceiptReviewList({ container: els.receiptItemsList, items: state.receipt.items });
    updateReceiptReviewSummary();
    focusReceiptField(state.receipt.items.length - 1, 'name');
  });

  els.receiptItemsList?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-receipt-toggle]')?.closest('[data-receipt-idx]');
    if (card) toggleReceiptItem(card);
  });

  els.receiptItemsList?.addEventListener('input', (e) => {
    const fieldEl = e.target.closest('[data-receipt-field]');
    if (!fieldEl) return;
    const card = fieldEl.closest('[data-receipt-idx]');
    if (!card) return;
    const idx = Number(card.dataset.receiptIdx);
    const item = state.receipt.items[idx];
    if (!item) return;

    const field = fieldEl.dataset.receiptField;
    if (field === 'name') {
      item.name = fieldEl.value;
      card.querySelector('[data-receipt-title]').textContent = item.name.trim() || 'Neuer Artikel';
      const hintEl = card.querySelector(`[data-receipt-alias-hint="${idx}"]`);
      if (hintEl && item.rawName) {
        const renamed = item.name.trim().toLowerCase() !== item.rawName.trim().toLowerCase();
        if (renamed) {
          hintEl.textContent = `Kürzel „${item.rawName}“ wird beim Speichern gemerkt`;
          hintEl.className = 'receipt-alias-hint receipt-alias-hint--learn';
        } else if (item.fromAlias) {
          hintEl.textContent = `Kürzel erkannt: „${item.rawName}“`;
          hintEl.className = 'receipt-alias-hint receipt-alias-hint--matched';
        } else {
          hintEl.textContent = `So steht es auf dem Bon`;
          hintEl.className = 'receipt-alias-hint';
        }
      }
      if (!item._userPickedCat && item.name.trim().length >= 3) {
        const detected = detectCategory({ name: item.name });
        if (detected.matched) {
          item.categoryId = detected.categoryId;
          item.subcategoryId = detected.subcategoryId || '';
          const catSelect = card.querySelector('[data-receipt-field="categoryId"]');
          const subSelect = card.querySelector('[data-receipt-field="subcategoryId"]');
          if (catSelect) catSelect.value = item.categoryId;
          if (subSelect) populateSubcategorySelect(subSelect, item.categoryId, { includeNone: true, selectedId: item.subcategoryId });
        }
      }
      return;
    }

    if (field === 'quantity') {
      const qty = Math.max(1, Math.min(99, parseInt(fieldEl.value, 10) || 1));
      item.quantity = qty;
      item.unitNormalPrice = roundMoney((item.totalNormalPrice || 0) / qty);
      item.unitFinalPrice = roundMoney((item.totalFinalPrice || 0) / qty);
      updateReceiptReviewSummary();
      return;
    }

    if (field === 'normalPrice' || field === 'finalPrice') {
      const val = parseDecimal(fieldEl.value);
      if (val === null) return;
      const cleanVal = roundMoney(val);
      if (field === 'normalPrice') {
        item.totalNormalPrice = cleanVal;
        item.normalPrice = cleanVal;
        item.unitNormalPrice = roundMoney(cleanVal / Math.max(1, item.quantity || 1));
        if (item._isManualNew && !item._finalEdited) {
          item.totalFinalPrice = cleanVal;
          item.finalPrice = cleanVal;
          item.unitFinalPrice = item.unitNormalPrice;
          const finalInput = card.querySelector('[data-receipt-field="finalPrice"]');
          if (finalInput) finalInput.value = formatInputMoney(cleanVal);
        }
      } else {
        item._finalEdited = true;
        item.totalFinalPrice = cleanVal;
        item.finalPrice = cleanVal;
        item.unitFinalPrice = roundMoney(cleanVal / Math.max(1, item.quantity || 1));
      }
      item.totalSavings = Math.max(0, roundMoney((item.totalNormalPrice || 0) - (item.totalFinalPrice || 0)));
      item.savings = item.totalSavings;
      item.discountPercent = item.totalNormalPrice > 0 && item.totalSavings > 0
        ? Math.min(100, Math.max(0, roundPercent((item.totalSavings / item.totalNormalPrice) * 100)))
        : 0;
      card.querySelector('[data-receipt-price]').textContent = formatEuro(item.totalFinalPrice || 0);
      updateReceiptItemCardDiscountUI(card, item);
      updateReceiptReviewSummary();
    }
  });

  els.receiptItemsList?.addEventListener('change', (e) => {
    const fieldEl = e.target.closest('[data-receipt-field]');
    if (!fieldEl) return;
    const card = fieldEl.closest('[data-receipt-idx]');
    if (!card) return;
    const idx = Number(card.dataset.receiptIdx);
    const item = state.receipt.items[idx];
    if (!item) return;

    const field = fieldEl.dataset.receiptField;
    if (field === 'included') {
      item.included = Boolean(fieldEl.checked);
      card.classList.toggle('is-excluded', !item.included);
      updateReceiptReviewSummary();
      return;
    }

    if (field === 'categoryId') {
      item._userPickedCat = true;
      item.categoryId = fieldEl.value;
      item.subcategoryId = '';
      const subSelect = card.querySelector('[data-receipt-field="subcategoryId"]');
      if (subSelect) {
        populateSubcategorySelect(subSelect, item.categoryId, { includeNone: true, selectedId: '' });
      }
      return;
    }

    if (field === 'subcategoryId') {
      item._userPickedCat = true;
      item.subcategoryId = fieldEl.value;
    }
  });

  els.btnReceiptSaveAll?.addEventListener('click', () => {
    saveCheckedReceiptItems();
  });

  // Scanner Controls
  els.btnScannerTorch?.addEventListener('click', async () => {
    const isOn = await toggleTorch();
    els.btnScannerTorch.setAttribute('aria-pressed', String(isOn));
  });

  els.btnSwitchToManual.addEventListener('click', async (e) => {
    const trigger = els.btnOpenScanner?.offsetParent
      ? els.btnOpenScanner
      : (els.btnQuickManual?.offsetParent ? els.btnQuickManual : e.currentTarget);
    await closeModal(els.modalScanner);
    openQuickEntry(trigger);
  });

  els.formManualBarcode.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = els.inputManualBarcode.value.trim();
    if (!code) {
      showToast('Bitte gib einen Barcode ein.');
      return;
    }
    handleBarcodeFound(code, els.btnOpenScanner);
  });

  els.scannerFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await identifyImage(await photoToCanvas(file));
    } catch {
      showToast('Dieses Bild lässt sich nicht öffnen. Wähle ein anderes.');
    }
  });

  els.btnShutter.addEventListener('click', () => {
    const frame = captureFrame();
    if (frame) identifyImage(frame);
  });

  // Custom Product Photo
  els.entryPhotoInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressProductPhoto(file);
      els.entryImageUrl.value = dataUrl;
      setThumb(dataUrl, els.entryCategory.value);
      pulsePop(els.entryThumb, getMotionSetting());
      showToast('Produktfoto hinzugefügt');
    } catch {
      showToast('Bild konnte nicht geladen werden.');
    }
  });

  els.btnRemovePhoto.addEventListener('click', () => {
    els.entryImageUrl.value = '';
    setThumb('', els.entryCategory.value, els.entrySubcategory?.value || '');
  });

  // Searchable Store Picker + Custom Store + Favorite
  els.btnPickStore.addEventListener('click', () => {
    const willOpen = els.storePickerDrawer.classList.contains('hidden');
    els.storePickerDrawer.classList.toggle('hidden', !willOpen);
    els.btnPickStore.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      els.entryMoreOptions.classList.add('hidden');
      els.btnToggleMore.setAttribute('aria-expanded', 'false');
      renderStorePicker();
      setTimeout(() => els.inputStoreSearch.focus(), 60);
    }
  });

  els.inputStoreSearch.addEventListener('input', () => renderStorePicker());

  // Preise je Geschäft
  els.storePricesList.addEventListener('input', (e) => {
    const row = e.target.closest('.ladenpreis');
    if (!row) return;
    state.storePrices.values[row.dataset.priceStore] = e.target.value;
    markCheapestStore();
  });
  els.storePricesList.addEventListener('click', (e) => {
    const star = e.target.closest('[data-usual-store]');
    if (!star) return;
    state.storePrices.usual = star.dataset.usualStore;
    els.storePricesList.querySelectorAll('[data-usual-store]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn === star)));
    showToast(`${getStoreById(star.dataset.usualStore)?.name} ist jetzt dein üblicher Laden dafür`);
  });
  els.btnStorePricesMore.addEventListener('click', () => {
    state.storePrices.showAll = true;
    renderStorePrices();
  });
  els.storePricesAdd.addEventListener('change', () => {
    const id = els.storePricesAdd.value;
    if (!id) return;
    state.storePrices.extra.add(id);
    renderStorePrices();
    document.getElementById(`ladenpreis-${id}`)?.focus();
  });
  els.storePricesOnly.addEventListener('change', () => {
    const value = els.storePricesOnly.value;
    state.storePrices.onlyStores = value === 'auto' ? undefined : (value === 'alle' ? [] : [value]);
    renderStorePrices();
  });
  els.entryName.addEventListener('change', () => {
    if (els.entryMode.value === 'product') renderStorePrices();
  });

  els.storePickerList.addEventListener('click', (e) => {
    if (e.target.closest('[data-show-all-stores]')) {
      state.showAllStores = true;
      renderStorePicker();
      return;
    }
    const pinBtn = e.target.closest('[data-pin-favorite-store]');
    if (pinBtn) {
      e.stopPropagation();
      const storeId = pinBtn.dataset.pinFavoriteStore;
      const isNowFav = toggleFavoriteStore(storeId);
      const store = getStoreById(storeId);
      renderStorePicker();
      renderSettingsFavoriteStores();
      showToast(isNowFav
        ? `„${store?.name || 'Geschäft'}“ zu Favoriten hinzugefügt`
        : `„${store?.name || 'Geschäft'}“ aus Favoriten entfernt`);
      return;
    }

    const addBtn = e.target.closest('[data-add-store]');
    if (addBtn) {
      const created = addCustomStore(addBtn.dataset.addStore);
      if (created) {
        selectStoreInSheet(created.id);
        renderSettingsFavoriteStores();
        showToast(`„${created.name}“ gespeichert`);
      }
      return;
    }

    const optBtn = e.target.closest('[data-select-store]');
    if (optBtn) selectStoreInSheet(optBtn.dataset.selectStore);
  });

  els.btnToggleFavorite.addEventListener('click', () => {
    const storeId = els.entryStoreId.value;
    if (!storeId) return;
    const isCurrentlyFav = els.btnToggleFavorite.getAttribute('aria-pressed') === 'true';
    state.setStoreAsFavorite = !isCurrentlyFav;
    els.btnToggleFavorite.setAttribute('aria-pressed', String(state.setStoreAsFavorite));
    const store = getStoreById(storeId);
    if (state.setStoreAsFavorite) {
      showToast(`${store?.name || 'Geschäft'} wird als Favorit gespeichert`);
    } else {
      showToast('Nur für diesen Einkauf gewählt');
    }
  });

  // Progressive Disclosure: Category & Date
  els.btnToggleMore.addEventListener('click', () => {
    const willOpen = els.entryMoreOptions.classList.contains('hidden');
    els.entryMoreOptions.classList.toggle('hidden', !willOpen);
    els.btnToggleMore.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      els.storePickerDrawer.classList.add('hidden');
      els.btnPickStore.setAttribute('aria-expanded', 'false');
    }
  });

  els.entryName.addEventListener('input', () => {
    if (state.userPickedCategory) return;
    const detected = detectCategory({ name: els.entryName.value });
    if (detected.matched) {
      els.entryCategory.value = detected.categoryId;
      syncEntrySubcategorySelect(detected.categoryId, detected.subcategoryId || '');
      updateCategoryOriginBadge(detected.categoryId);
      if (!els.entryImageUrl.value) setThumb('', detected.categoryId, detected.subcategoryId || '');
      updateMoreSummaryPill();
    }
  });

  els.entryCategory.addEventListener('change', () => {
    state.userPickedCategory = true;
    syncEntrySubcategorySelect(els.entryCategory.value, '');
    updateCategoryOriginBadge(els.entryCategory.value);
    if (!els.entryImageUrl.value) setThumb('', els.entryCategory.value, '');
    updateMoreSummaryPill();
  });

  els.entrySubcategory?.addEventListener('change', () => {
    state.userPickedCategory = true;
    if (!els.entryImageUrl.value) setThumb('', els.entryCategory.value, els.entrySubcategory.value);
    updateMoreSummaryPill();
  });

  els.entryDate.addEventListener('change', () => updateMoreSummaryPill());

  // Quantity Stepper
  els.btnQtyMinus.addEventListener('click', () => {
    const cur = parseInt(els.entryQty.value, 10) || 1;
    els.entryQty.value = String(Math.max(1, cur - 1));
    recalculate({ source: 'qty', pulse: true });
  });

  els.btnQtyPlus.addEventListener('click', () => {
    const cur = parseInt(els.entryQty.value, 10) || 1;
    els.entryQty.value = String(Math.min(99, cur + 1));
    recalculate({ source: 'qty', pulse: true });
  });

  els.entryQty.addEventListener('input', () => recalculate({ source: 'qty' }));

  // Bidirectional Calculator
  [els.entryName, els.entryNormalPrice, els.entryDiscountPct, els.entryFinalPrice]
    .forEach((field) => field.addEventListener('input', () => queueMicrotask(updatePriceInfo)));
  els.entryNormalPrice.addEventListener('input', () => {
    recalculate({ source: 'normal' });
    els.savedPriceHint.classList.add('hidden');
    state.askPrice = false;
    updatePriceQuestion();
  });
  document.getElementById('btn-angebot-nehmen').addEventListener('click', takeDeal);
  els.priceQuestion.addEventListener('click', (e) => {
    const answer = e.target.closest('[data-price-answer]')?.dataset.priceAnswer;
    if (!answer) return;
    if (answer !== 'yes') focusPrice(answer);
    state.askPrice = false;
    updatePriceQuestion();
  });
  els.entryDiscountPct.addEventListener('input', () => recalculate({ source: 'percent' }));
  els.entryFinalPrice.addEventListener('input', () => recalculate({ source: 'final' }));

  els.btnAdoptNormalPrice.addEventListener('click', () => {
    const finalVal = parseDecimal(els.entryFinalPrice.value);
    if (finalVal !== null) {
      els.entryNormalPrice.value = formatInputMoney(finalVal);
      els.entryDiscountPct.value = '';
      recalculate({ source: 'percent' });
      showToast('Normalpreis aktualisiert');
    }
  });

  // Save Entry OR Product
  els.formEntry.addEventListener('submit', async (e) => {
    e.preventDefault();
    const isProductMode = els.entryMode.value === 'product';
    const barcode = els.entryBarcode.value.trim();
    const waits = state.entryOffline && !isProductMode && Boolean(barcode);
    const name = els.entryName.value.trim() || (waits ? placeholderName(barcode) : '');
    const normalVal = parseDecimal(els.entryNormalPrice.value);
    const storeId = els.entryStoreId.value;

    if (!name) {
      showToast('Bitte gib einen Produktnamen ein.');
      els.entryName.focus();
      return;
    }

    if (isProductMode) {
      const draft = state.storePrices;
      const prices = {};
      for (const [id, raw] of Object.entries(draft.values)) {
        if (!raw.trim()) continue;
        const price = parseDecimal(raw);
        if (price === null || price <= 0) {
          showToast(`Der Preis bei ${getStoreById(id)?.name || 'einem Geschäft'} stimmt nicht.`);
          document.getElementById(`ladenpreis-${id}`)?.focus();
          return;
        }
        prices[id] = price;
      }
      upsertProduct({
        barcode,
        name,
        categoryId: els.entryCategory.value,
        subcategoryId: els.entrySubcategory?.value || '',
        imageUrl: els.entryImageUrl.value
      });
      setProductPrices(barcode, { prices, favoriteStoreId: draft.usual, loosePrice: draft.loose, onlyStores: draft.onlyStores });
      await closeModal(els.modalEntry);
      renderAll({ animate: true });
      showToast('Produkt gespeichert');
      return;
    }

    if (normalVal === null || normalVal <= 0) {
      showToast('Bitte gib einen Normalpreis ein.');
      els.entryNormalPrice.focus();
      return;
    }

    const finalValInput = parseDecimal(els.entryFinalPrice.value);
    const qty = Math.max(1, Math.min(99, parseInt(els.entryQty.value, 10) || 1));
    const calc = state.originalPrices?.fields === priceFields()
      ? state.originalPrices.totals
      : state.calcLastEdited === 'final' && finalValInput !== null
        ? calcFromFinalPrice(normalVal, finalValInput, qty)
        : calcFromPercent(normalVal, parseDecimal(els.entryDiscountPct.value) ?? 0, qty);

    const isEdit = Boolean(els.entryId.value);
    const saved = saveEntry({
      id: els.entryId.value || undefined,
      barcode,
      name,
      categoryId: els.entryCategory.value,
      subcategoryId: els.entrySubcategory?.value || '',
      storeId,
      imageUrl: els.entryImageUrl.value,
      ...(state.entryBrand ? { brand: state.entryBrand } : {}),
      quantity: calc.quantity,
      unitNormalPrice: calc.unitNormalPrice,
      unitFinalPrice: calc.unitFinalPrice,
      discountPercent: calc.discountPercent,
      totalNormalPrice: calc.totalNormalPrice,
      totalFinalPrice: calc.totalFinalPrice,
      totalSavings: calc.totalSavings,
      date: els.entryDate.value || toISODate(new Date())
    }, { setAsFavorite: state.setStoreAsFavorite });

    if (waits) waitFor(barcode);
    await finishNewEntry(saved, els.modalEntry, { isNew: !isEdit });

    if (waits) {
      showToast('Gespeichert, der Rest kommt mit Internet');
    } else if (saved.totalSavings > 0) {
      showToast(isEdit
        ? 'Änderungen gespeichert'
        : `Gespeichert, ${formatEuro(saved.totalSavings)} gespart`);
    } else {
      showToast(isEdit ? 'Änderungen gespeichert' : 'Gespeichert');
    }

    if (!isEdit) {
      maybeTriggerPeriodicSupportPopup({ reason: 'save' });
    }
  });

  // Delete Entry or Product (mit direktem Rückgängig-Knopf!)
  function deleteEntryWithUndo(id) {
    const removed = getEntryById(id);
    if (!removed) return;
    deleteEntry(id);
    renderAll({ animate: false });
    showToast(`„${removed.name}“ gelöscht`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        restoreEntry(removed);
        renderAll({ animate: false });
        showToast(`„${removed.name}“ wiederhergestellt`);
      }
    });
  }
  function deleteProductWithUndo(barcode) {
    const removed = deleteProduct(barcode);
    if (!removed) return;
    renderAll({ animate: false });
    showToast(`„${removed.name}“ gelöscht`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        restoreProduct(removed);
        renderAll({ animate: false });
        showToast(`„${removed.name}“ wiederhergestellt`);
      }
    });
  }

  els.btnDeleteEntry.addEventListener('click', async () => {
    if (els.entryMode.value === 'product') {
      const code = els.entryBarcode.value.trim();
      if (!code) return;
      await closeModal(els.modalEntry);
      deleteProductWithUndo(code);
      return;
    }
    const id = els.entryId.value;
    if (!id) return;
    await closeModal(els.modalEntry);
    deleteEntryWithUndo(id);
  });
  initSwipeDelete(els.breakdownContainer, deleteEntryWithUndo);

  // Budget Modal
  els.formBudget.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseDecimal(els.inputBudgetAmount.value);
    if (amount === null || amount <= 0) {
      showToast('Bitte gib ein gültiges Monatsbudget ein.');
      return;
    }
    saveSettings({ monthlyBudget: roundMoney(amount) });
    await closeModal(els.modalBudget);
    renderAll();
    pulsePop(els.btnEditBudget, getMotionSetting());
    showToast(`Monatsbudget auf ${formatEuro(amount)} gesetzt`);
  });

  els.btnBudgetOff.addEventListener('click', async () => {
    const before = getSettings().monthlyBudget;
    saveSettings({ monthlyBudget: 0 });
    await closeModal(els.modalBudget);
    renderAll();
    showToast('Monatsbudget entfernt', {
      actionLabel: 'Rückgängig',
      onAction: () => {
        saveSettings({ monthlyBudget: before });
        renderAll();
      }
    });
  });

  // Products Tab -> Origin-Morph directly from clicked card or button!
  els.productsSearch.addEventListener('input', () => {
    state.productSearch = els.productsSearch.value;
    renderProductsTab();
  });

  // --- Products Tab: Swipe (Links = Löschen mit Rückgängig, Rechts = Bearbeiten) + Inline Mengen-Rebuy ---
  let openSwipeRow = null;
  let suppressNextProductClick = false;

  function setSwipeOffset(row, px) {
    const surface = row?.querySelector('[data-swipe-surface]');
    if (!surface) return;
    surface.style.transform = px === 0 ? '' : `translate3d(${px}px, 0, 0)`;
    row.dataset.swipeOffset = String(px);
    row.dataset.swipeDir = px > 0 ? 'right' : (px < 0 ? 'left' : '');
    // Der Rotstift folgt dem Finger: bei 135 px ist der Name ganz durchgestrichen
    row.style.setProperty('--zug', `${Math.min(0, px)}px`);
    row.style.setProperty('--strich', `${Math.min(100, Math.max(0, -px / 1.35))}%`);
    row.classList.toggle('ist-weit', Math.abs(px) >= 135);
  }

  function closeOpenSwipeRow(exceptRow = null) {
    if (openSwipeRow && openSwipeRow !== exceptRow) {
      setSwipeOffset(openSwipeRow, 0);
      openSwipeRow = null;
    }
  }

  let dragState = null;

  els.productsList.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.quick-qty-bar, .swipe-action-btn, .btn-instant-rebuy')) return;
    const row = e.target.closest('.product-swipe-row');
    if (!row) return;
    dragState = {
      row,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: Number(row.dataset.swipeOffset) || 0,
      currentOffset: Number(row.dataset.swipeOffset) || 0,
      locked: false,
      cancelled: false
    };
  });

  els.productsList.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId || dragState.cancelled) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;

    if (!dragState.locked) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        dragState.cancelled = true;
        return;
      }
      if (Math.abs(dx) > 10) {
        dragState.locked = true;
        closeOpenSwipeRow(dragState.row);
        dragState.row.classList.add('is-dragging');
      } else {
        return;
      }
    }

    const next = Math.max(-180, Math.min(180, dragState.baseOffset + dx));
    dragState.currentOffset = next;
    setSwipeOffset(dragState.row, next);
  });

  function finishSwipeDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { row, locked, currentOffset } = dragState;
    dragState = null;
    row.classList.remove('is-dragging');

    if (!locked) return;
    suppressNextProductClick = true;
    setTimeout(() => { suppressNextProductClick = false; }, 160);

    const barcode = row.dataset.swipeBarcode;
    // Weit nach links gewischt -> direkt löschen (mit Rückgängig!)
    if (currentOffset <= -135) {
      setSwipeOffset(row, 0);
      openSwipeRow = null;
      deleteProductWithUndo(barcode);
      return;
    }
    // Weit nach rechts gewischt -> direkt bearbeiten
    if (currentOffset >= 135) {
      setSwipeOffset(row, 0);
      openSwipeRow = null;
      openProductEditForm(barcode, row.querySelector('[data-swipe-surface]') || row);
      return;
    }
    // Halb nach links -> Löschen-Knopf offen halten
    if (currentOffset <= -48) {
      setSwipeOffset(row, -112);
      openSwipeRow = row;
      return;
    }
    // Halb nach rechts -> Bearbeiten-Knopf offen halten
    if (currentOffset >= 48) {
      setSwipeOffset(row, 112);
      openSwipeRow = row;
      return;
    }
    setSwipeOffset(row, 0);
    if (openSwipeRow === row) openSwipeRow = null;
  }

  els.productsList.addEventListener('pointerup', finishSwipeDrag);
  els.productsList.addEventListener('pointercancel', finishSwipeDrag);

  function closeAllQuickQtyBars(exceptBar = null) {
    els.productsList.querySelectorAll('.quick-qty-bar.open').forEach((bar) => {
      if (bar === exceptBar) return;
      bar.classList.remove('open');
      bar.setAttribute('aria-hidden', 'true');
      const card = bar.closest('.product-db-card');
      card?.querySelector('[data-open-qty-rebuy]')?.setAttribute('aria-expanded', 'false');
    });
  }

  function updateQuickQtyBar(bar, nextQty) {
    const qty = Math.max(1, Math.min(99, nextQty));
    const unitPrice = Number(bar.dataset.unitPrice) || 0;
    bar.dataset.qty = String(qty);
    const valEl = bar.querySelector('.quick-qty-val');
    const confirmBtn = bar.querySelector('.quick-qty-confirm');
    if (valEl) valEl.textContent = `${qty}×`;
    if (confirmBtn) confirmBtn.textContent = `${formatEuro(roundMoney(unitPrice * qty))} eintragen`;
  }

  els.productsList.addEventListener('click', (e) => {
    if (suppressNextProductClick) return;

    const meant = e.target.closest('[data-gemeint]');
    if (meant) {
      const { gemeint, gemeintName } = meant.dataset;
      const forget = learnWord(gemeintName, gemeint);
      renderProductsTab();
      showToast(`Gemerkt: „${gemeint}“ findet jetzt „${gemeintName}“`, { actionLabel: 'Vergessen', onAction: () => { forget(); renderProductsTab(); }, duration: 6000 });
      return;
    }

    // Swipe-Buttons (Löschen / Bearbeiten)
    const swipeDel = e.target.closest('[data-swipe-delete]');
    if (swipeDel) {
      closeOpenSwipeRow();
      deleteProductWithUndo(swipeDel.dataset.swipeDelete);
      return;
    }
    const swipeEdit = e.target.closest('[data-swipe-edit]');
    if (swipeEdit) {
      const row = swipeEdit.closest('.product-swipe-row');
      closeOpenSwipeRow();
      openProductEditForm(swipeEdit.dataset.swipeEdit, row?.querySelector('[data-swipe-surface]') || swipeEdit);
      return;
    }

    // Inline Mengen-Stepper (− / +)
    const qtyStep = e.target.closest('[data-qty-delta]');
    if (qtyStep) {
      const bar = qtyStep.closest('.quick-qty-bar');
      if (bar) updateQuickQtyBar(bar, (Number(bar.dataset.qty) || 1) + Number(qtyStep.dataset.qtyDelta));
      return;
    }

    // Preis stimmt nicht: ins Fenster, Menge und Geschäft bleiben
    const change = e.target.closest('[data-rebuy-change]');
    if (change) {
      const bar = change.closest('.quick-qty-bar');
      const product = getProductByBarcode(bar.dataset.qtyBar);
      if (!product) return;
      const usual = getProductPreferredDefaults(product);
      const storeId = bar.querySelector('[data-qty-store]')?.value || usual.storeId;
      const plusBtn = change.closest('.product-db-card')?.querySelector('[data-open-qty-rebuy]');
      closeAllQuickQtyBars();
      openEntryForm({
        barcode: product.barcode,
        name: product.name,
        brand: product.brand || '',
        categoryId: product.categoryId,
        subcategoryId: product.subcategoryId || '',
        storeId,
        favoriteStoreId: product.favoriteStoreId || '',
        imageUrl: product.imageUrl || '',
        quantity: Number(bar.dataset.qty) || 1,
        unitNormalPrice: product.pricesByStore?.[storeId] ?? usual.normalPrice,
        focusField: change.dataset.rebuyChange,
        triggerEl: plusBtn
      });
      return;
    }

    // Inline Menge bestätigen & sofort buchen
    const confirmRebuy = e.target.closest('[data-confirm-rebuy]');
    if (confirmRebuy) {
      const bar = confirmRebuy.closest('.quick-qty-bar');
      const qty = Math.max(1, Number(bar?.dataset.qty) || 1);
      const plusBtn = confirmRebuy.closest('.product-db-card')?.querySelector('[data-open-qty-rebuy]');
      closeAllQuickQtyBars();
      handleInstantRebuy(confirmRebuy.dataset.confirmRebuy, plusBtn, qty, bar?.querySelector('[data-qty-store]')?.value);
      return;
    }

    // + Knopf auf Produktkarte -> Mengen-Leiste öffnen (oder Formular falls noch kein Preis)
    const openQtyBtn = e.target.closest('[data-open-qty-rebuy]');
    if (openQtyBtn) {
      closeOpenSwipeRow();
      const barcode = openQtyBtn.dataset.openQtyRebuy;
      const card = openQtyBtn.closest('.product-db-card');
      const bar = card?.querySelector('.quick-qty-bar');
      if (!bar) {
        handleBarcodeFound(barcode, openQtyBtn);
        return;
      }
      const willOpen = !bar.classList.contains('open');
      closeAllQuickQtyBars(willOpen ? bar : null);
      if (willOpen) {
        updateQuickQtyBar(bar, 1);
        bar.classList.add('open');
        bar.setAttribute('aria-hidden', 'false');
        openQtyBtn.setAttribute('aria-expanded', 'true');
      } else {
        bar.classList.remove('open');
        bar.setAttribute('aria-hidden', 'true');
        openQtyBtn.setAttribute('aria-expanded', 'false');
      }
      return;
    }

    const editBtn = e.target.closest('[data-edit-product]');
    if (editBtn) {
      const row = editBtn.closest('.product-swipe-row');
      if (row && Number(row.dataset.swipeOffset)) {
        closeOpenSwipeRow();
        return;
      }
      openProductEditForm(editBtn.dataset.editProduct, editBtn.closest('.product-db-card') || editBtn);
    }
  });

  els.productsList.addEventListener('change', (e) => {
    const select = e.target.closest('[data-qty-store]');
    if (!select) return;
    const bar = select.closest('.quick-qty-bar');
    bar.dataset.unitPrice = select.selectedOptions[0].dataset.price;
    updateQuickQtyBar(bar, Number(bar.dataset.qty) || 1);
  });

  function handleInstantRebuy(barcode, triggerBtn, quantity = 1, chosenStoreId = '') {
    const product = getProductByBarcode(barcode);
    if (!product) return;
    const preferred = product.pricesByStore?.[chosenStoreId] > 0
      ? { storeId: chosenStoreId, normalPrice: product.pricesByStore[chosenStoreId] }
      : getProductPreferredDefaults(product);

    if (preferred.normalPrice == null || preferred.normalPrice <= 0) {
      handleBarcodeFound(barcode, triggerBtn);
      return;
    }

    const qty = Math.max(1, Math.min(99, Number(quantity) || 1));
    const unitPrice = roundMoney(preferred.normalPrice);
    const totalPrice = roundMoney(unitPrice * qty);
    const shoppingBefore = getShoppingList();
    const saved = saveEntry({
      barcode: product.barcode,
      name: product.name,
      categoryId: product.categoryId || 'sonstiges',
      subcategoryId: product.subcategoryId || '',
      storeId: preferred.storeId || '',
      date: toISODate(new Date()),
      quantity: qty,
      unitNormalPrice: unitPrice,
      unitFinalPrice: unitPrice,
      discountPercent: 0,
      totalNormalPrice: totalPrice,
      totalFinalPrice: totalPrice,
      totalSavings: 0,
      imageUrl: product.imageUrl || ''
    });
    tickOffPurchased([saved.name], saved.storeId);

    const motion = getMotionSetting();
    if (triggerBtn) {
      triggerBtn.classList.add('is-confirmed');
      triggerBtn.innerHTML = renderIcon('check', { size: 19 });
      pulsePop(triggerBtn, motion);
      setTimeout(() => {
        if (!triggerBtn.isConnected) return;
        triggerBtn.classList.remove('is-confirmed');
        triggerBtn.innerHTML =
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
      }, 900);
    }

    state.openCategories.add(saved.categoryId);
    state.openCategories.add(saved.storeId ? `store:${saved.storeId}` : 'store:__none__');
    renderDashboard();

    showToast(`+${qty}× ${product.name} (${formatEuro(totalPrice)})`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        deleteEntry(saved.id);
        saveShoppingList(shoppingBefore);
        renderDashboard();
        showToast('Rückgängig gemacht');
      }
    });

    maybeTriggerPeriodicSupportPopup({ reason: 'save' });
  }

  // Aufklappbare Hilfe-Links in Einstellungen (delegiert für 100 % Zuverlässigkeit)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-toggle-guide]');
    if (!btn) return;
    const panel = document.getElementById(btn.dataset.toggleGuide);
    if (!panel) return;
    const willOpen = !panel.classList.contains('open');
    panel.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
    panel.setAttribute('aria-hidden', String(!willOpen));
  });

  // Echte Buttons für Datei-Importe (identische Optik auf iOS & Mac)
  els.btnTriggerImportPack?.addEventListener('click', () => els.inputImportPack?.click());
  els.btnTriggerImportJson?.addEventListener('click', () => els.inputImportJson?.click());

  // --- Produktlisten-Builder (frei benennbar, Suche, Geschäftsfilter, keine Duplikate, inkl. Bilder) ---
  const packSelection = new Set();

  function getFilteredBuilderProducts() {
    const q = (els.packBuilderSearch?.value || '').trim().toLowerCase();
    const storeFilter = els.packBuilderStore?.value || '';
    const all = getProductsList().filter((p) => Boolean(p?.barcode));

    return all.filter((p) => {
      if (storeFilter) {
        const matchesStore = p.favoriteStoreId === storeFilter || p.pricesByStore?.[storeFilter] != null;
        if (!matchesStore) return false;
      }
      if (!q) return true;
      const favStore = p.favoriteStoreId ? getStoreById(p.favoriteStoreId) : null;
      const { main, sub } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        main.label.toLowerCase().includes(q) ||
        (sub && sub.label.toLowerCase().includes(q)) ||
        (favStore && favStore.name.toLowerCase().includes(q))
      );
    });
  }

  function renderPackBuilderList() {
    if (!els.packBuilderList) return;
    const filtered = getFilteredBuilderProducts();

    if (!filtered.length) {
      els.packBuilderList.innerHTML = '<p class="help-panel-copy" style="padding:12px 4px;">Keine passenden Produkte gefunden.</p>';
    } else {
      els.packBuilderList.innerHTML = filtered.map((p) => {
        const selected = packSelection.has(p.barcode);
        const { main, sub } = resolveCategoryHierarchy(p.categoryId, p.subcategoryId);
        const pref = getProductPreferredDefaults(p);
        const st = pref.storeId ? getStoreById(pref.storeId) : null;
        const thumb = p.imageUrl
          ? `<div class="pack-pick-thumb"><img src="${escapeHtml(p.imageUrl)}" alt="" /></div>`
          : `<div class="pack-pick-thumb">${renderIcon(main.icon, { size: 18 })}</div>`;
        const catMeta = sub ? sub.label : main.label;
        const metaParts = [st ? st.name : catMeta];
        if (pref.normalPrice != null) metaParts.push(formatEuro(pref.normalPrice));

        return `
          <label class="pack-pick-item ${selected ? 'is-selected' : ''}">
            <input type="checkbox" data-pack-pick="${escapeHtml(p.barcode)}" ${selected ? 'checked' : ''} />
            ${thumb}
            <div class="pack-pick-info">
              <div class="pack-pick-name">${escapeHtml(p.name)}</div>
              <div class="pack-pick-meta">${escapeHtml(metaParts.join(', '))}</div>
            </div>
          </label>
        `;
      }).join('');
    }

    // Zusammenfassung (dedupliziert)
    const allMap = new Map(getProductsList().map((p) => [p.barcode, p]));
    let imgCount = 0;
    packSelection.forEach((code) => {
      if (allMap.get(code)?.imageUrl) imgCount += 1;
    });
    const n = packSelection.size;
    const imgTxt = imgCount > 0 ? ` (${imgCount} mit Bild)` : '';
    if (els.packBuilderSummary) {
      els.packBuilderSummary.textContent = n === 1
        ? `1 Produkt gewählt${imgTxt}`
        : `${n} Produkte gewählt${imgTxt}`;
    }
    if (els.btnPackBuilderExport) {
      els.btnPackBuilderExport.disabled = n === 0;
    }
  }

  function openPackBuilderModal(triggerEl = null) {
    const products = getProductsList().filter((p) => Boolean(p?.barcode));
    if (!products.length) {
      showToast('Scanne zuerst ein paar Produkte, bevor du ein Produktpaket erstellst.');
      return;
    }

    packSelection.clear();
    if (els.packBuilderName) els.packBuilderName.value = '';
    if (els.packBuilderSearch) els.packBuilderSearch.value = '';

    // Geschäftsfilter füllen (Lieblings-Geschäfte stehen automatisch oben)
    if (els.packBuilderStore) {
      const stores = storesInUse();
      els.packBuilderStore.innerHTML =
        '<option value="">Alle Geschäfte</option>' +
        stores.map((s) => `<option value="${escapeHtml(s.id)}">${s.isFavorite ? '★ ' : ''}${escapeHtml(s.name)}</option>`).join('');
      els.packBuilderStore.value = '';
    }

    renderPackBuilderList();
    openModal(els.modalPackBuilder, triggerEl);
  }

  els.btnOpenPackBuilder?.addEventListener('click', (e) => openPackBuilderModal(e.currentTarget));
  els.packBuilderSearch?.addEventListener('input', renderPackBuilderList);
  els.packBuilderStore?.addEventListener('change', renderPackBuilderList);

  els.packBuilderList?.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-pack-pick]');
    if (!cb) return;
    const code = cb.dataset.packPick;
    if (cb.checked) packSelection.add(code);
    else packSelection.delete(code);
    renderPackBuilderList();
  });

  els.btnPackSelectVisible?.addEventListener('click', () => {
    getFilteredBuilderProducts().forEach((p) => packSelection.add(p.barcode));
    renderPackBuilderList();
  });

  els.btnPackClearSelection?.addEventListener('click', () => {
    packSelection.clear();
    renderPackBuilderList();
  });

  els.btnPackBuilderExport?.addEventListener('click', async () => {
    const listName = els.packBuilderName?.value.trim() || '';
    if (!listName) {
      showToast('Bitte gib dem Produktpaket zuerst einen Namen.');
      els.packBuilderName?.focus();
      return;
    }
    try {
      const pack = exportProductListJSON({ name: listName, barcodes: Array.from(packSelection) });
      const res = await downloadFile(pack.json, pack.filename, 'application/json');
      if (res === 'cancelled') return;
      if (res === 'failed') {
        showToast('Teilen auf diesem Gerät nicht unterstützt.');
        return;
      }
      await closeModal(els.modalPackBuilder);
      const imgInfo = pack.imageCount > 0 ? ` (${pack.imageCount} mit Bild)` : '';
      showToast(`Produktpaket „${pack.listName}“ gespeichert: ${pack.itemCount} Produkte${imgInfo}`);
    } catch (err) {
      showToast(err.message || 'Produktpaket konnte nicht erstellt werden.');
    }
  });

  els.inputImportPack?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = importStorePackJSON(text);
      renderAll({ animate: true });
      const total = res.addedProducts + res.updatedProducts;
      const imgInfo = res.withImagesCount > 0 ? `, ${res.withImagesCount} Bilder` : '';
      showToast(`Produktpaket „${res.listName}“ importiert: ${total} Produkte${imgInfo}`);
    } catch (err) {
      showToast(err.message || 'Datei hat kein gültiges Skontio-Format.');
    }
  });

  // Backup Export & Smart Import
  const exportBackup = async () => {
    const res = await downloadFile(exportBackupJSON(), `skontio-backup-${toISODate(new Date())}.json`, 'application/json');
    if (res === 'cancelled') return;
    if (res === 'failed') {
      showToast('Teilen auf diesem Gerät nicht unterstützt.');
      return;
    }
    saveSettings({ lastBackupAt: Date.now() });
    renderBackupNote();
    showToast('Daten gesichert');
  };
  els.btnExportJson.addEventListener('click', exportBackup);
  remindBackup(exportBackup);

  els.btnExportCsv.addEventListener('click', async () => {
    const entries = getEntries();
    if (!entries.length) {
      showToast('Noch keine Einkäufe gespeichert');
      return;
    }
    const res = await downloadFile(entriesToCSV(entries, storeNameOf), `skontio-einkaeufe-${toISODate(new Date())}.csv`, 'text/csv');
    if (res === 'cancelled') return;
    showToast(res === 'failed' ? 'Teilen auf diesem Gerät nicht unterstützt.' : 'Tabelle erstellt');
  });

  els.inputImportJson.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const stats = importBackupJSON(text);
      renderAll({ animate: true });
      showToast(stats.importedProducts || stats.importedEntries
        ? `Übertragen: ${stats.importedProducts} Produkte, ${stats.importedEntries} Einträge`
        : 'In der Datei waren keine Einkäufe oder Produkte');
    } catch (err) {
      showToast(err.message || 'Backup konnte nicht gelesen werden.');
    }
  });

  els.btnClearEntries.addEventListener('click', async () => {
    const removed = getEntries();
    clearAllEntries();
    state.openCategories.clear();
    await closeModal(document.getElementById('postit-loeschen'));
    renderAll();
    if (!removed.length) return;
    showToast('Alle Ausgaben gelöscht', {
      actionLabel: 'Rückgängig',
      duration: 10000,
      onAction: () => {
        removed.forEach(restoreEntry);
        renderAll();
      }
    });
  });
}

function detectPlatform() {
  const capPlatform = window.Capacitor?.getPlatform?.();
  if (capPlatform === 'ios' || capPlatform === 'android') return capPlatform;
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  return 'web';
}

/** Android: Zurück schließt erst das offene Fenster, dann geht es zur Übersicht, erst danach aus der App. */
function goBackInApp() {
  const topModal = [...document.querySelectorAll('.modal-overlay:not(.hidden)')].pop();
  if (topModal) closeModal(topModal);
  else if (state.tab !== 'dashboard') setActiveTab('dashboard');
  else return false;
  return true;
}

function initBackButton() {
  const nativeApp = window.Capacitor?.Plugins?.App;
  if (nativeApp?.addListener) {
    nativeApp.addListener('backButton', () => { if (!goBackInApp()) nativeApp.exitApp(); });
    return;
  }
  // Im Browser fängt ein zusätzlicher Verlaufseintrag die Zurück-Geste ab
  const guard = () => { if (!history.state?.guard) history.pushState({ guard: true }, ''); };
  document.addEventListener('click', guard);
  window.addEventListener('popstate', () => { if (goBackInApp()) guard(); });
}

/** Die App bleibt auf dem Homebildschirm oft tagelang offen: am neuen Tag auch den neuen Tag zeigen. */
function initNewDay() {
  let today = toISODate(new Date());
  document.addEventListener('visibilitychange', () => {
    const now = toISODate(new Date());
    if (document.hidden || now === today) return;
    if (isSamePeriod(state.anchorDate, parseISODate(today), state.period)) state.anchorDate = new Date();
    today = now;
    renderAll();
  });
}

/** innerHeight schrumpft auf dem iPhone mit, sobald die Seite verschoben ist. Die Höhe der Seite selbst bleibt. */
function keyboardHeight() {
  return Math.max(0, Math.round(document.documentElement.clientHeight - window.visualViewport.height));
}

function initPlatformAdaptation() {
  const platform = detectPlatform();
  document.documentElement.dataset.platform = platform;
  if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) document.documentElement.dataset.homescreen = '';

  if (platform === 'android') initBackButton();

  // Das iPhone legt die Tastatur über die Seite, statt sie kleiner zu machen: Fenster und Blatt rücken darüber
  if (window.visualViewport) {
    const vv = window.visualViewport;
    let open = false;
    let lastHeight = 0;
    let settle = 0;
    const liftAboveKeyboard = () => {
      const height = keyboardHeight();
      const isOpen = height > 80;
      // Das iPhone schiebt bei Feldern weiter unten die ganze Seite hoch. Hier rückt schon das Fenster, also zurück.
      if (isOpen && (window.scrollY > 0 || vv.offsetTop > 0)) window.scrollTo(0, 0);
      document.documentElement.style.setProperty('--tastatur', `${isOpen ? height : 0}px`);
      document.documentElement.classList.toggle('tastatur-offen', isOpen);
      open = isOpen;
      // Die Tastatur wächst in Schritten: nach jedem nachrücken, aber nicht beim Scrollen
      if (isOpen && height !== lastHeight) {
        requestAnimationFrame(showField);
        clearTimeout(settle);
        settle = setTimeout(showField, 160);
      }
      lastHeight = isOpen ? height : 0;
    };
    // Das Feld, in das man tippt, steht immer frei über der Tastatur
    const showField = () => {
      const field = document.activeElement;
      if (field?.matches('input, textarea, select')) field.scrollIntoView({ block: field.closest('.modal-overlay') ? 'center' : 'nearest' });
    };
    document.addEventListener('focusin', () => { if (open) requestAnimationFrame(showField); });
    vv.addEventListener('resize', liftAboveKeyboard);
    vv.addEventListener('scroll', liftAboveKeyboard);
  }

  // Toast bleibt bei geöffneter iOS/Android-Tastatur sichtbar
  if (window.visualViewport && els.toast) {
    const syncToastKeyboardOffset = () => {
      const kbHeight = keyboardHeight();
      els.toast.style.bottom = kbHeight > 80 ? `${Math.round(kbHeight + 16)}px` : '';
    };
    window.visualViewport.addEventListener('resize', syncToastKeyboardOffset);
    window.visualViewport.addEventListener('scroll', syncToastKeyboardOffset);
  }
}

// --- Bootstrap ---
// iPhones beachten das Zoom-Verbot im Viewport nicht immer
function preventPageZoom() {
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) stop(e); }, { passive: false });
}

function showTutorial() {
  startTutorial({
    still: resolveMotionLevel(getMotionSetting()) === 'off',
    onEnd: (scan) => {
      saveSettings({ introSkipped: true });
      setActiveTab('dashboard');
      if (scan) openScannerModal(els.btnOpenScanner);
    }
  });
}

function init() {
  preventPageZoom();
  initPlatformAdaptation();
  initErrorCapture();
  initNewDay();
  // Voller Speicher darf nicht still scheitern
  const reportStorage = (err) => { if (err?.message?.startsWith('Gerätespeicher voll')) showToast(err.message, { duration: 6000 }); };
  window.addEventListener('error', (e) => reportStorage(e.error));
  window.addEventListener('unhandledrejection', (e) => reportStorage(e.reason));
  applyPreferences();
  refreshCategoryControls();
  initEvents();
  shopping = initShopping({ showToast, openNote: openModal, closeNote: closeModal });
  tripDiscount = initTripDiscount({ showToast, openNote: openModal, closeNote: closeModal, onChange: () => renderAll({ animate: true }) });
  monthReview = initMonthReview();
  document.getElementById('app-version').textContent = `Version ${APP_CONFIG.build}`;
  const firstStart = !getEntries().length && !getSettings().introSkipped;
  renderAll();
  requestAnimationFrame(() => syncStretchIndicators());
  playLaunchScreen();
  // Liegt schon unter dem Startbild bereit
  if (firstStart) showTutorial();
  else maybeTriggerPeriodicSupportPopup({ reason: 'launch' });
  noticeSheet = initNotice();
  initToastSwipe();
  initPullToReload({ getTab: () => state.tab, setTab: setActiveTab });
  catchUpWaiting();
  setTimeout(fetchMissingWords, 6000);
  setTimeout(updateSeenPrices, 1500);
  window.addEventListener('online', catchUpWaiting);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { catchUpWaiting(); updateSeenPrices(); } });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js?v=78').catch(() => {});
  }
}

init();
