import { APP_CONFIG } from './config.js?v=78';
import { getSettings, saveSettings } from './db.js?v=78';
import { resolveMotionLevel } from './motion.js?v=78';
import { isDue, noticeHtml, readNotice } from './hinweis-karte.js?v=78';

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

/** Erst zeigen, wenn nichts anderes offen ist: Startbild, Anleitung oder ein Fenster. */
const isFree = () => document.getElementById('launch-screen').classList.contains('hidden')
  && !document.getElementById('anleitung')
  && !document.querySelector('.modal-overlay:not(.hidden)');

/**
 * Zeigt die Mitteilung von skontio.lehr.homes, ganz ohne App-Update.
 * Die letzte Mitteilung bleibt auf dem Gerät, damit sie auch ohne Internet da ist.
 */
export function initNotice() {
  const overlay = document.getElementById('hinweis');
  const sheet = overlay.querySelector('.hinweis-blatt');
  const still = () => resolveMotionLevel(document.documentElement.dataset.motion) === 'off';
  let notice = null;
  let checkedAt = 0;
  let waiting = 0;

  const wanted = () => {
    const settings = getSettings();
    notice = readNotice(settings.lastNotice);
    return Boolean(notice) && isDue(notice, today(), APP_CONFIG.build)
      && (notice.kind === 'update' ? settings.noticeLater !== `${notice.id} ${today()}` : settings.seenNoticeId !== notice.id);
  };

  const show = () => {
    clearTimeout(waiting);
    if (!overlay.classList.contains('hidden') || !wanted()) return;
    if (!isFree()) { waiting = setTimeout(show, 500); return; }
    sheet.innerHTML = noticeHtml(notice, { canUpdate: platform() === 'web' || Boolean(storeUrl(notice)) });
    overlay.classList.remove('hidden');
    const body = sheet.querySelector('p');
    body.classList.toggle('ist-lang', body.scrollHeight > body.clientHeight + 1);
    sheet.querySelector('h2').focus({ preventScroll: true });
    if (still()) return;
    overlay.animate([{ backgroundColor: 'transparent' }, {}], { duration: 260, easing: 'ease-out' });
    sheet.animate([{ transform: 'translateY(calc(100% + 80px))' }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  };

  /** „Später“ gilt bis morgen, „Verstanden“ für immer. Wegwischen und Zurück zählen genauso. */
  const dismiss = async () => {
    if (overlay.classList.contains('hidden') || overlay.dataset.closing) return;
    saveSettings(notice.kind === 'update' ? { noticeLater: `${notice.id} ${today()}` } : { seenNoticeId: notice.id });
    if (!still()) {
      overlay.dataset.closing = 'true';
      const options = { duration: 240, easing: 'ease-in', fill: 'forwards' };
      const runs = [
        overlay.animate([{}, { backgroundColor: 'transparent' }], options),
        sheet.animate([{ transform: sheet.style.transform || 'none' }, { transform: 'translateY(calc(100% + 80px))' }], options)
      ];
      await Promise.all(runs.map((run) => run.finished)).catch(() => {});
      runs.forEach((run) => run.cancel());
      delete overlay.dataset.closing;
    }
    overlay.classList.add('hidden');
    sheet.style.transform = '';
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

  sheet.addEventListener('click', (e) => {
    const action = e.target.closest('[data-hinweis]')?.dataset.hinweis;
    if (!action) return;
    if (action === 'update') update(notice);
    // Auch nach „Aktualisieren“ erst morgen wieder fragen, falls es noch nichts Neueres gibt
    dismiss();
  });

  // Nach unten wischen schließt
  let grab = null;
  sheet.addEventListener('pointerdown', (e) => { if (e.button === 0) grab = { id: e.pointerId, y: e.clientY, at: e.timeStamp, on: false }; });
  sheet.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grab?.id) return;
    const dy = e.clientY - grab.y;
    if (!grab.on && Math.abs(dy) < 10) return;
    if (!grab.on) { grab.on = true; sheet.setPointerCapture(e.pointerId); }
    sheet.style.transform = `translateY(${dy > 0 ? dy : dy / 8}px)`;
  });
  const release = (e) => {
    if (e.pointerId !== grab?.id) return;
    const { on, y, at } = grab;
    grab = null;
    if (!on) return;
    const dy = e.clientY - y;
    if (e.type === 'pointerup' && (dy > 110 || (dy > 30 && dy / (e.timeStamp - at) > 0.5))) { dismiss(); return; }
    const from = sheet.style.transform;
    sheet.style.transform = '';
    if (!still()) sheet.animate([{ transform: from }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  };
  sheet.addEventListener('pointerup', release);
  sheet.addEventListener('pointercancel', release);

  show();
  check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  return { dismiss };
}
