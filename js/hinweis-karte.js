/** Meldung für Neuigkeiten, Events und Updates. mitteilung.html benutzt dieselben Regeln und dasselbe Gesicht. */

const KINDS = ['neuigkeit', 'event', 'update'];

/** Das Prozentzeichen mit Augen aus dem Logo. */
export const FACE = '<svg class="gesicht" viewBox="0 0 132 132" aria-hidden="true"><path class="gesicht-rand" d="M104 14 28 118" fill="none" stroke="#fbd35a" stroke-width="24" stroke-linecap="round"/><circle class="gesicht-rand" cx="36" cy="38" r="31" fill="none" stroke="#fbd35a" stroke-width="11"/><path d="M104 14 28 118" fill="none" stroke="#1b1a17" stroke-width="14" stroke-linecap="round"/><g fill="#fff" stroke="#1b1a17" stroke-width="9"><circle cx="36" cy="38" r="27"/><circle cx="96" cy="94" r="27"/></g><g class="gesicht-blick" fill="#1b1a17"><circle cx="40" cy="45" r="10"/><circle cx="100" cy="101" r="10"/><g fill="#fff"><circle cx="43" cy="41" r="3"/><circle cx="103" cy="97" r="3"/></g></g></svg>';

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const day = (value) => (/^\d{4}-\d\d-\d\d$/.test(text(value, 10)) ? value.trim() : '');
const https = (value) => (text(value, 300).startsWith('https://') ? text(value, 300) : '');
const safe = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Macht aus hinweis.json eine geprüfte Mitteilung. null, wenn keine da ist. */
export function readNotice(data) {
  const notice = {
    id: text(data?.id, 60),
    kind: KINDS.includes(data?.art) ? data.art : 'neuigkeit',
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

export function noticeHtml(notice, { canUpdate = true } = {}) {
  const button = (action, label, look) => `<button type="button" class="${look}" data-hinweis="${action}">${label}</button>`;
  const link = notice.link ? `<a class="hinweis-leise" href="${safe(notice.link)}" target="_blank" rel="noopener noreferrer">${safe(notice.linkLabel)}</a>` : '';
  return `
    ${FACE}
    <h2 id="hinweis-titel" tabindex="-1">${safe(notice.title || 'Neu in Skontio')}</h2>
    <p>${safe(notice.body)}</p>
    ${notice.kind === 'update' && canUpdate
    ? button('update', 'Aktualisieren', 'hinweis-los') + button('zu', 'Später', 'hinweis-leise')
    : button('zu', 'Verstanden', 'hinweis-los') + link}`;
}
