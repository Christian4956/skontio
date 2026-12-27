import { getAllStores } from './db.js?v=78';
import { escapeHtml } from './ui.js?v=78';

/** Offizielle Angebotsseiten. Die Geschäfte bieten keine offene Schnittstelle an, darum nur Links. */
const PAGES = {
  rewe: 'https://www.rewe.de/angebote/nationale-angebote/',
  edeka: 'https://www.edeka.de/angebote/',
  lidl: 'https://www.lidl.de/c/online-prospekte/s10005610',
  'aldi-sued': 'https://www.aldi-sued.de/produkte/wochenangebote/k/1588161426582123',
  'aldi-nord': 'https://www.aldi-nord.de/angebote.html',
  kaufland: 'https://filiale.kaufland.de/angebote/uebersicht.html',
  netto: 'https://www.netto-online.de/ueber-netto/Online-Prospekte.chtm',
  penny: 'https://www.penny.de/angebote',
  norma: 'https://www.norma-online.de/de/angebote/',
  globus: 'https://www.globus.de/angebote',
  tegut: 'https://www.tegut.com/angebote-produkte/angebote.html',
  dm: 'https://www.dm.de/angebote',
  rossmann: 'https://www.rossmann.de/de/angebote/c/online-angebote'
};

export function renderOfferLinks(container) {
  const stores = getAllStores().filter((s) => PAGES[s.id]).sort((a, b) => Number(b.isFavorite || 0) - Number(a.isFavorite || 0));
  container.innerHTML = stores.map((s) => `
    <a class="angebote-zeile" href="${PAGES[s.id]}" target="_blank" rel="noopener noreferrer">
      <span>${escapeHtml(s.name)}</span>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 16 17 7M9 7h8v8"/></svg>
    </a>`).join('');
}
