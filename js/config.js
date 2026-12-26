/**
 * Zentrale App-Konfiguration.
 * Hier trägst du einmalig deinen Google-Formular-Link und deinen Coffee-Link ein –
 * sie werden automatisch in den Einstellungen und im Support-Popup verwendet.
 */

export const APP_CONFIG = {
  appName: 'Skontio',
  version: '1.0.0',
  // Laufende Nummer aus sw.js, setzt scripts/build-www.mjs beim Bauen ein
  build: 74,

  // Google-Formular für Feedback & Fehler:
  feedbackFormUrl: 'https://forms.gle/N37uhQy1DqRtp7Vp7',

  // Ko-fi-Link für Kaffeespenden:
  coffeeUrl: 'https://ko-fi.com/christians3ddruck',

  // Hinweis, der ohne App-Update erscheint. Volle Adresse, weil die Store-Apps ihre Dateien selbst mitbringen:
  noticeUrl: 'https://skontio.lehr.homes/hinweis.json',

  // Dahin führt „Aktualisieren“. Die Adresse im App Store gibt es erst, wenn die App dort angelegt ist:
  storeUrls: {
    android: 'https://play.google.com/store/apps/details?id=de.skontio.app',
    ios: ''
  },

  // Fester Wochen-Zeitplan (lokale Gerätezeit, erscheinen NIE gemeinsam):
  // Wochentage: 0 = So, 1 = Mo, 2 = Di, 3 = Mi, 4 = Do, 5 = Fr, 6 = Sa
  coffeeSchedule: { dayOfWeek: 3, hour: 12 },    // jeden Mittwoch ab 12:00 Uhr
  feedbackSchedule: { dayOfWeek: 6, hour: 12 },  // jeden Samstag ab 12:00 Uhr

  // Rechtliche Angaben für Impressum & Datenschutzerklärung (einmalig hier eintragen):
  legal: {
    fullName: 'Christian Lehr',
    street: 'Schlesierstraße 11',
    city: '67360 Lingenfeld',
    email: '151christian151@gmail.com'
  }
};

export function isPlaceholderUrl(url) {
  return !url || url.includes('DEIN-');
}
