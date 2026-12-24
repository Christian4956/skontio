/**
 * Zentrale App-Konfiguration.
 * Hier trägst du einmalig deinen Google-Formular-Link und deinen Coffee-Link ein –
 * sie werden automatisch in den Einstellungen und im Support-Popup verwendet.
 */

export const APP_CONFIG = {
  appName: 'Skontio',
  version: '1.0.0',

  // Google-Formular für Feedback & Fehler:
  feedbackFormUrl: 'https://forms.gle/N37uhQy1DqRtp7Vp7',

  // Ko-fi-Link für Kaffeespenden:
  coffeeUrl: 'https://ko-fi.com/christians3ddruck',

  // Fester Wochen-Zeitplan (lokale Gerätezeit, erscheinen NIE gemeinsam):
  // Wochentage: 0 = So, 1 = Mo, 2 = Di, 3 = Mi, 4 = Do, 5 = Fr, 6 = Sa
  coffeeSchedule: { dayOfWeek: 3, hour: 12 },    // jeden Mittwoch ab 12:00 Uhr
  feedbackSchedule: { dayOfWeek: 6, hour: 12 },  // jeden Samstag ab 12:00 Uhr

  // Rechtliche Angaben für Impressum & Datenschutzerklärung (einmalig hier eintragen):
  legal: {
    fullName: '[Dein Vor- und Nachname]',
    street: '[Deine Straße und Hausnummer]',
    city: '[PLZ und Ort]',
    email: '[Deine Kontakt-E-Mail]'
  }
};

export function isPlaceholderUrl(url) {
  return !url || url.includes('DEIN-');
}
