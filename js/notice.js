import { APP_CONFIG } from './config.js?v=75';
import { getSettings, saveSettings } from './db.js?v=75';
import { isDue, noticeCardHtml, readNotice } from './hinweis-karte.js?v=75';

const CHECK_AGAIN = 60 * 1000;
const today = () => new Intl.DateTimeFormat('sv-SE').format(new Date());
const platform = () => (window.Capacitor?.isNativePlatform?.() ? window.Capacitor.getPlatform() : 'web');

/** Adresse im Store. Leer heißt: hier gibt es keinen Knopf „Aktualisieren“. */
const storeUrl = (notice) => notice.stores[platform()] || notice.link || APP_CONFIG.storeUrls[platform()] || '';

/** Webseite: neue Dateien holen und neu starten. App: den Store öffnen. */
async function update(notice) {
  if (platform() !== 'web') {
    window.open(storeUrl(notice), '_blank', 'noopener,noreferrer');
    return;
  }
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => null);
  await registration?.update().catch(() => {});
  location.reload();
}

/**
 * Zeigt die Mitteilung von skontio.lehr.homes, ganz ohne App-Update.
 * Die letzte Mitteilung bleibt auf dem Gerät, damit sie auch ohne Internet da ist.
 */
export function initNotice() {
  const box = document.getElementById('hinweis');
  let notice = null;
  let checkedAt = 0;

  const show = () => {
    const settings = getSettings();
    notice = readNotice(settings.lastNotice);
    const hide = !notice || !isDue(notice, today(), APP_CONFIG.build)
      || (notice.kind === 'update' ? settings.noticeLater === `${notice.id} ${today()}` : settings.seenNoticeId === notice.id);
    box.classList.toggle('hidden', hide);
    if (hide) return;
    box.dataset.art = notice.kind;
    box.innerHTML = noticeCardHtml(notice, { canUpdate: platform() === 'web' || Boolean(storeUrl(notice)) });
  };

  const check = async () => {
    if (Date.now() - checkedAt < CHECK_AGAIN) { show(); return; }
    checkedAt = Date.now();
    try {
      const res = await fetch(APP_CONFIG.noticeUrl, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error();
      saveSettings({ lastNotice: await res.json() });
    } catch {
      checkedAt = 0; // Kein Internet: beim nächsten Mal wieder versuchen
    }
    show();
  };

  box.addEventListener('click', (e) => {
    const action = e.target.closest('[data-hinweis]')?.dataset.hinweis;
    if (!action) return;
    if (action === 'update') {
      // Webseite: nach dem Neuladen nicht gleich wieder fragen, falls es noch nichts Neueres gibt
      if (platform() === 'web') saveSettings({ noticeLater: `${notice.id} ${today()}` });
      update(notice);
      return;
    }
    // „Später“ gilt bis morgen, „Verstanden“ für immer
    saveSettings(notice.kind === 'update' ? { noticeLater: `${notice.id} ${today()}` } : { seenNoticeId: notice.id });
    box.classList.add('hidden');
  });

  show();
  check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
