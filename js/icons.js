/**
 * Einheitliches Vektor-Icon-System für Skontio.
 * Konsistente 24x24 ViewBox, 1.85px Strichstärke, abgerundete Enden (Apple HIG icons.md).
 * Keine Emojis – gestochen scharf in Light Mode, Dark Mode und auf jedem Betriebssystem.
 */

const ICON_PATHS = {
  // Allgemeine Hauptkategorien (Universal)
  lebensmittel: '<path d="M5 10h14l-1.4 8.5a2 2 0 0 1-2 1.5H8.4a2 2 0 0 1-2-1.5L5 10Z"/><path d="M3.5 10h17"/><path d="M8.5 10L10.5 5"/><path d="M15.5 10L13.5 5"/><path d="M10 14v2.5"/><path d="M14 14v2.5"/>',
  elektronik: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M8.5 19.5h7"/><path d="M12 16v3.5"/>',
  kleidung: '<path d="M8.5 4.5L5 6.5 3.5 10l3 1.5L8 9.5V19.5a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V9.5l1.5 2 3-1.5L19 6.5l-3.5-2a3.5 3.5 0 0 1-7 0Z"/>',
  wohnen: '<path d="M3.5 11.5L12 4.5l8.5 7"/><path d="M5.5 10v9a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-9"/><path d="M10 20.5v-5.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5.5"/>',
  mobilitaet: '<path d="M5.5 11l1.5-4a2 2 0 0 1 1.9-1.3h6.2a2 2 0 0 1 1.9 1.3l1.5 4"/><path d="M3.5 12.5A1.5 1.5 0 0 1 5 11h14a1.5 1.5 0 0 1 1.5 1.5V17a1 1 0 0 1-1 1h-1.2a1 1 0 0 1-1-1v-1H6.7v1a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-4.5Z"/><circle cx="7" cy="13.8" r="0.9" fill="currentColor" stroke="none"/><circle cx="17" cy="13.8" r="0.9" fill="currentColor" stroke="none"/>',
  freizeit: '<circle cx="12" cy="12" r="8.5"/><polygon points="15.2 8.8 13.5 13.5 8.8 15.2 10.5 10.5 15.2 8.8"/>',

  medien: '<path d="M12 6.5C10 5 7 4.6 4 5v13.5c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5Z"/><path d="M12 6.5V20"/>',
  kinder: '<rect x="4" y="12" width="8" height="8" rx="1"/><rect x="12" y="12" width="8" height="8" rx="1"/><rect x="8" y="4" width="8" height="8" rx="1"/>',
  tier: '<path d="M12 12.5c-2.6 0-5 2.6-5 4.9 0 1.6 1.2 2.6 2.7 2.6.9 0 1.5-.4 2.3-.4s1.4.4 2.3.4c1.5 0 2.7-1 2.7-2.6 0-2.3-2.4-4.9-5-4.9Z"/><circle cx="5" cy="11.5" r="1.6"/><circle cx="9.3" cy="6.8" r="1.7"/><circle cx="14.7" cy="6.8" r="1.7"/><circle cx="19" cy="11.5" r="1.6"/>',
  gesundheit: '<path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5V4Z"/>',
  buero: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19 4 20Z"/><path d="M14 6.5l3.5 3.5"/>',

  // Lebensmittel-Unterkategorien & bisherige Kategorien (100 % abwärtskompatibel)
  'obst-gemuese': '<path d="M12 20c4.5 0 7-3.2 7-7.5C19 8.8 16.5 6.5 14 6.5c-1.1 0-1.6.4-2 .8-.4-.4-.9-.8-2-.8-2.5 0-5 2.3-5 6 0 4.3 2.5 7.5 7 7.5Z"/><path d="M12 6.5C12 4.5 13.4 3 15.5 3"/><path d="M12 6.5c-1.4-1.5-3.2-1.8-4.5-1"/>',
  'milch-kaese': '<path d="M8 3h8l1 3.5V19a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6.5L8 3Z"/><path d="M7 10h10"/><path d="M8.5 6.5h7"/>',
  'brot-backwaren': '<path d="M5 17a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3.5C19 9.4 15.9 6.5 12 6.5S5 9.4 5 13.5V17Z"/><path d="M9.5 10.5l1.5 2"/><path d="M13.5 10l1.5 2"/>',
  'fleisch-fisch': '<path d="M6.5 12c2.2-3.5 6.2-5 10.5-4.5-1.2 2.2-1.2 6.8 0 9-4.3.5-8.3-1-10.5-4.5Z"/><path d="M17 12l3.5-3v6L17 12Z"/><circle cx="10" cy="11.5" r="0.8" fill="currentColor" stroke="none"/>',
  'getraenke': '<path d="M7 7h10l-1.3 12.2a2 2 0 0 1-2 1.8h-3.4a2 2 0 0 1-2-1.8L7 7Z"/><path d="M5.5 7h13"/><path d="M13 7l1.5-4h3"/>',
  'vorrat': '<rect x="6" y="6" width="12" height="15" rx="2.5"/><path d="M8.5 6V4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v2"/><path d="M6 11.5h12"/><path d="M9.5 15.5h5"/>',
  'tiefkuehl': '<path d="M12 3v18"/><path d="M4.2 7.5l15.6 9"/><path d="M19.8 7.5l-15.6 9"/><path d="M10 5l2 2 2-2"/><path d="M10 19l2-2 2 2"/>',
  'snacks': '<rect x="5" y="4" width="14" height="16" rx="2.5"/><path d="M5 10h14"/><path d="M5 15h14"/><path d="M12 4v16"/>',
  'drogerie': '<path d="M9 7h6v2.5a3 3 0 0 1 2 2.8V19a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-6.7a3 3 0 0 1 2-2.8V7Z"/><path d="M10.5 7V4.5h3V7"/><path d="M10 4.5h6"/>',
  'sonstiges': '<path d="M6 8h12l-1 11.5a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',

  // UI-Icons
  store: '<path d="M4 10V6.5L5.5 4h13L20 6.5V10"/><path d="M4 10a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 6 0"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/>',
  receipt: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21V3Z"/><path class="receipt-line" d="M9 8h6"/><path class="receipt-line" d="M9 12h6"/><path class="receipt-line" d="M9 16h3.5"/>',
  receiptScan: '<path d="M4 7V5.5A1.5 1.5 0 0 1 5.5 4H7"/><path d="M17 4h1.5A1.5 1.5 0 0 1 20 5.5V7"/><path d="M20 17v1.5a1.5 1.5 0 0 1-1.5 1.5H17"/><path d="M7 20H5.5A1.5 1.5 0 0 1 4 18.5V17"/><path d="M8 7.5h8v9l-1.3-1-1.3 1-1.4-1-1.4 1-1.3-1-1.3 1v-9Z"/><path d="M10.2 10.5h3.6"/><path d="M10.2 13h2.4"/>',
  layers: '<polygon points="12 4 3.5 8.5 12 13 20.5 8.5 12 4"/><path d="M3.5 12.5L12 17l8.5-4.5"/><path d="M3.5 16.5L12 21l8.5-4.5"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/><path d="M12 12L4 7.5"/>',
  star: '<polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.6 12 17.5 6.2 20.6 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8"/>',
  starFilled: '<polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.6 12 17.5 6.2 20.6 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  alert: '<path d="M12 9v4"/><circle cx="12" cy="16.5" r="0.8" fill="currentColor" stroke="none"/><path d="M10.3 4.2L2.8 17.5a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V4h9l8.6 8.6a2 2 0 0 1 0 .8Z"/><circle cx="7.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/>',
  coffee: '<path d="M17 9h1.5a3 3 0 0 1 0 6H17"/><path d="M4.5 9H17v6.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5V9Z"/><path class="coffee-steam steam-1" d="M8 5.5c0-1 .8-1.5.8-2.5"/><path class="coffee-steam steam-2" d="M11 5.5c0-1 .8-1.5.8-2.5"/><path class="coffee-steam steam-3" d="M14 5.5c0-1 .8-1.5.8-2.5"/>',
  feedback: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 18l6-6-6-6"/>'
};

/**
 * Rendert ein konsistentes Inline-SVG-Icon.
 * @param {string} name
 * @param {{ size?: number, className?: string }} [opts]
 */
export function renderIcon(name, { size = 20, className = '' } = {}) {
  const paths = ICON_PATHS[name] || ICON_PATHS.sonstiges;
  const cls = className ? ` class="${className}"` : '';
  return `<svg${cls} viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
