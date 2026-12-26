import { APP_CONFIG } from './config.js?v=74';

/**
 * Leichtgewichtiges lokales Fehlerprotokoll (0 € / kein Server / 100 % lokal).
 * Speichert höchstens die letzten 20 technischen Ereignisse ohne private Einkaufsdaten,
 * damit Nutzer sie bei einem Fehler mit einem Klick ins Google-Formular kopieren können.
 */

const LOG_KEY = 'sparscan_diag_v1';
const MAX_LOGS = 20;

function readLogs() {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function logDiagnostic(kind, message) {
  try {
    const logs = readLogs();
    logs.unshift({
      at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      kind: String(kind || 'info'),
      msg: String(message || '').slice(0, 180)
    });
    localStorage.setItem(LOG_KEY, JSON.stringify(logs.slice(0, MAX_LOGS)));
  } catch {
    // Speicher voll – ignorieren
  }
}

export function initErrorCapture() {
  window.addEventListener('error', (event) => {
    logDiagnostic('error', event.message || 'Unbekannter Fehler');
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason?.message || String(event.reason || 'Promise-Fehler');
    logDiagnostic('async', reason);
  });
}

export function buildDiagnosticSummary() {
  const logs = readLogs();
  const lines = [
    `${APP_CONFIG.appName} v${APP_CONFIG.version} (${APP_CONFIG.build})`,
    `Plattform: ${navigator.platform || 'unbekannt'} (${window.innerWidth}x${window.innerHeight})`,
    `Online: ${navigator.onLine ? 'Ja' : 'Nein'}`
  ];

  if (logs.length) {
    lines.push('Letzte Meldungen:');
    logs.slice(0, 6).forEach((entry) => {
      lines.push(`- [${entry.at}] ${entry.kind}: ${entry.msg}`);
    });
  } else {
    lines.push('Keine technischen Fehler protokolliert.');
  }

  return lines.join('\n');
}
