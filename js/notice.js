import { APP_CONFIG } from './config.js?v=56';
import { getSettings, saveSettings } from './db.js?v=56';

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Nur gültige, nicht abgelaufene Hinweise. `bis` ist der letzte Tag im Format JJJJ-MM-TT, leer heißt ohne Ende. */
export function parseNotice(data, now = new Date()) {
  const notice = {
    id: text(data?.id, 60),
    title: text(data?.titel, 60),
    body: text(data?.text, 240),
    link: text(data?.link, 300),
    linkLabel: text(data?.linkText, 30) || 'Ansehen'
  };
  if (!notice.id || !notice.body) return null;
  if (!notice.link.startsWith('https://')) notice.link = '';
  const until = text(data.bis, 10);
  if (until && !(now <= new Date(`${until}T23:59:59`))) return null;
  return notice;
}

/** Holt den Hinweis im Hintergrund. Ohne Internet oder bei einer kaputten Datei passiert nichts. */
export async function initNotice() {
  const box = document.getElementById('hinweis');
  let notice = null;
  document.getElementById('btn-hinweis-zu').addEventListener('click', () => {
    saveSettings({ seenNoticeId: notice.id });
    box.classList.add('hidden');
  });

  try {
    const res = await fetch(APP_CONFIG.noticeUrl, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.ok) notice = parseNotice(await res.json());
  } catch { /* offline */ }
  if (!notice || getSettings().seenNoticeId === notice.id) return;

  // Nur als Text einsetzen, nie als HTML
  document.getElementById('hinweis-titel').textContent = notice.title;
  document.getElementById('hinweis-text').textContent = notice.body;
  const link = document.getElementById('hinweis-link');
  link.classList.toggle('hidden', !notice.link);
  if (notice.link) {
    link.href = notice.link;
    link.textContent = notice.linkLabel;
  }
  box.classList.remove('hidden');
}
