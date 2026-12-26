import { formatEuro, roundMoney } from './calculator.js?v=74';
import { getEntries, getSettings, saveSettings } from './db.js?v=74';

/** So viele Tage im neuen Monat ist der alte noch zu sehen, falls am letzten Tag niemand die App geöffnet hat. */
const GRACE_DAYS = 7;

const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthName = (d) => new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(d);

function sums(entries, month) {
  const own = entries.filter((e) => e.date?.startsWith(month));
  const add = (field) => roundMoney(own.reduce((sum, e) => sum + (e[field] || 0), 0));
  return { count: own.length, spent: add('totalFinalPrice'), saved: add('totalSavings') };
}

/** Welcher Monat ist gerade fertig? Am letzten Tag der laufende, kurz danach der vorige, sonst null. */
export function finishedMonth(now = new Date()) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (tomorrow.getDate() === 1) return new Date(now.getFullYear(), now.getMonth(), 1);
  return now.getDate() <= GRACE_DAYS ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : null;
}

/** Monatsabschluss: rechnet nur auf dem Gerät und geht auch ohne Internet. */
export function initMonthReview() {
  const box = document.getElementById('monat-fertig');
  const $ = (id) => document.getElementById(id);
  let shown = '';

  $('btn-monat-zu').addEventListener('click', () => {
    saveSettings({ seenMonth: shown });
    box.classList.add('hidden');
  });

  return {
    render() {
      const month = finishedMonth();
      const entries = month ? getEntries() : [];
      const now = month && sums(entries, key(month));
      const due = Boolean(now?.count) && getSettings().seenMonth !== key(month);
      box.classList.toggle('hidden', !due);
      if (!due) return;
      shown = key(month);
      const last = new Date(month.getFullYear(), month.getMonth() - 1, 1);
      const before = sums(entries, key(last));
      const diff = roundMoney(now.spent - before.spent);
      $('monat-titel').textContent = `Dein ${monthName(month)}`;
      $('monat-summe').textContent = formatEuro(now.spent);
      $('monat-gespart').textContent = `${formatEuro(now.saved)} gespart`;
      $('monat-gespart').parentElement.classList.toggle('hidden', !(now.saved > 0));
      $('monat-vergleich').textContent = diff === 0
        ? `Genauso viel wie im ${monthName(last)}`
        : `${formatEuro(Math.abs(diff))} ${diff < 0 ? 'weniger' : 'mehr'} als im ${monthName(last)}`;
      $('monat-vergleich').parentElement.classList.toggle('hidden', !before.count);
      box.querySelector('.monat-zeilen').classList.toggle('hidden', !(now.saved > 0) && !before.count);
    }
  };
}
