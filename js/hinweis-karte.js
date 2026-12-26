/** Die Karte für Neuigkeiten, Events und Updates. Dieselbe Karte zeigt mitteilung.html als Vorschau. */

const ICONS = {
  neuigkeit: '<path d="M4 10v4h3l7 4V6l-7 4z"/><path d="M18 9.5a4 4 0 0 1 0 5"/>',
  event: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>',
  update: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>'
};

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const day = (value) => (/^\d{4}-\d\d-\d\d$/.test(text(value, 10)) ? value.trim() : '');
const https = (value) => (text(value, 300).startsWith('https://') ? text(value, 300) : '');
const safe = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Macht aus hinweis.json eine geprüfte Mitteilung. null, wenn keine da ist. */
export function readNotice(data) {
  const notice = {
    id: text(data?.id, 60),
    kind: ICONS[data?.art] ? data.art : 'neuigkeit',
    title: text(data?.titel, 60),
    body: text(data?.text, 240),
    link: https(data?.link),
    // Update: eigene Adresse je Store, denn eine Mitteilung geht an iPhone und Android
    stores: { ios: https(data?.appStore), android: https(data?.playStore) },
    linkLabel: text(data?.linkText, 30) || 'Ansehen',
    from: day(data?.ab),
    until: day(data?.bis),
    // Update: gilt für alle, deren App älter ist als diese Nummer
    build: Number.parseInt(data?.version, 10) || 0
  };
  return notice.id && notice.body ? notice : null;
}

/** today als JJJJ-MM-TT, build ist die Nummer der installierten App. */
export function isDue(notice, today, build) {
  if (notice.from && today < notice.from) return false;
  if (notice.until && today > notice.until) return false;
  return notice.kind !== 'update' || !notice.build || !build || build < notice.build;
}

export function noticeCardHtml(notice, { canUpdate = true } = {}) {
  const update = notice.kind === 'update' && canUpdate;
  const link = notice.link && !update
    ? `<a class="hinweis-knopf" href="${safe(notice.link)}" target="_blank" rel="noopener noreferrer">${safe(notice.linkLabel)}</a>` : '';
  return `
    <div class="hinweis-kopf">
      <span class="hinweis-bild" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[notice.kind]}</svg></span>
      <p>${notice.title ? `<b>${safe(notice.title)}</b>` : ''}<span>${safe(notice.body)}</span></p>
    </div>
    <div class="hinweis-knoepfe">
      ${update
        ? '<button type="button" class="hinweis-knopf" data-hinweis="spaeter">Später</button><button type="button" class="hinweis-knopf ist-gelb" data-hinweis="update">Aktualisieren</button>'
        : `${link}<button type="button" class="hinweis-knopf ist-voll" data-hinweis="zu">Verstanden</button>`}
    </div>`;
}
