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

  // Getrennte Zeitpläne (Kaffee & Feedback erscheinen NIE gemeinsam):
  coffeeCooldownDays: 7,       // Kaffeespende: regelmäßig 1× pro Woche
  feedbackEveryNSaves: 6,      // Feedback-Fenster: nach jedem 6. Einkauf
  feedbackCooldownDays: 10,    // Feedback-Fenster: frühestens alle 10 Tage
  minGapBetweenPopupsDays: 3   // Mindestens 3 Tage Abstand zwischen beiden Fenstern
};

export function isPlaceholderUrl(url) {
  return !url || url.includes('DEIN-');
}
