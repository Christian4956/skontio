/**
 * Rabatt auf den ganzen Einkauf, wenn man die Produkte einzeln scannt (App-Rabatt, Gutschein, Coupon).
 * Zusammen gehört, was heute im selben Geschäft in den letzten drei Stunden dazukam.
 */
import { formatEuro, formatInputMoney, parseDecimal, roundMoney, roundPercent, splitDiscount } from './calculator.js?v=74';
import { getEntries, getSettings, replaceEntries, saveSettings } from './db.js?v=74';

const TOGETHER_MS = 3 * 60 * 60 * 1000;

function currentTrip() {
  const doneAt = Number(getSettings().tripDoneAt) || 0;
  const fresh = getEntries()
    .filter((e) => !e.fromReceipt && e.createdAt > doneAt && Date.now() - e.createdAt < TOGETHER_MS && e.totalFinalPrice > 0)
    .sort((a, b) => b.createdAt - a.createdAt);
  const [last] = fresh;
  return last ? fresh.filter((e) => e.storeId === last.storeId && e.date === last.date) : [];
}

const sumOf = (entries) => roundMoney(entries.reduce((sum, e) => sum + e.totalFinalPrice, 0));

export function initTripDiscount({ openNote, closeNote, showToast, onChange }) {
  const $ = (id) => document.getElementById(id);
  const card = $('einkauf-rabatt');
  const note = $('postit-rabatt');
  const euro = $('rabatt-euro');
  const percent = $('rabatt-prozent');
  const paid = $('rabatt-bezahlt');
  let trip = [];

  const render = () => {
    const now = currentTrip();
    card.classList.toggle('hidden', now.length < 2);
    if (now.length < 2) return;
    const pieces = now.reduce((n, e) => n + (e.quantity || 1), 0);
    $('einkauf-rabatt-text').textContent = `${pieces} Artikel für ${formatEuro(sumOf(now))}. Wurde an der Kasse noch etwas abgezogen?`;
  };

  $('btn-rabatt-auf').addEventListener('click', (e) => {
    trip = currentTrip();
    $('form-rabatt').reset();
    $('rabatt-summe').textContent = `${formatEuro(sumOf(trip))} ohne den Rabatt`;
    openNote(note, e.currentTarget);
    euro.focus({ preventScroll: true });
  });
  $('btn-rabatt-nein').addEventListener('click', () => {
    saveSettings({ tripDoneAt: Date.now() });
    render();
  });

  // Ein Feld ausfüllen reicht, die anderen beiden rechnen mit
  const fill = (from) => {
    const sum = sumOf(trip);
    const value = parseDecimal(from.value);
    const off = value === null ? null : from === euro ? value : from === percent ? (sum * value) / 100 : sum - value;
    if (from !== euro) euro.value = off === null ? '' : formatInputMoney(roundMoney(off));
    if (from !== percent) percent.value = off === null ? '' : String(roundPercent((off / sum) * 100)).replace('.', ',');
    if (from !== paid) paid.value = off === null ? '' : formatInputMoney(roundMoney(sum - off));
  };
  [euro, percent, paid].forEach((field) => field.addEventListener('input', () => fill(field)));

  $('form-rabatt').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (note.dataset.closing === 'true') return;
    const amount = parseDecimal(euro.value);
    const shares = amount > 0 ? splitDiscount(trip.map((t) => t.totalFinalPrice), amount) : null;
    if (!shares) {
      showToast(amount > 0 ? 'Der Rabatt ist größer als der Einkauf.' : 'Trag ein, wie viel abgezogen wurde.');
      euro.focus();
      return;
    }
    const before = new Map(trip.map((t) => [t.id, t]));
    const share = new Map(trip.map((t, i) => [t.id, shares[i]]));
    const doneBefore = getSettings().tripDoneAt || 0;
    replaceEntries(getEntries().map((t) => {
      if (!share.has(t.id)) return t;
      const totalFinalPrice = roundMoney(t.totalFinalPrice - share.get(t.id));
      const totalSavings = roundMoney(t.totalNormalPrice - totalFinalPrice);
      return {
        ...t,
        totalFinalPrice,
        totalSavings,
        unitFinalPrice: roundMoney(totalFinalPrice / (t.quantity || 1)),
        discountPercent: roundPercent((totalSavings / t.totalNormalPrice) * 100),
        updatedAt: Date.now()
      };
    }));
    saveSettings({ tripDoneAt: Date.now() });
    document.activeElement?.blur();
    await closeNote(note);
    onChange();
    showToast(`${formatEuro(amount)} Rabatt abgezogen`, {
      actionLabel: 'Rückgängig',
      onAction: () => {
        replaceEntries(getEntries().map((t) => before.get(t.id) || t));
        saveSettings({ tripDoneAt: doneBefore });
        onChange();
        showToast('Rabatt entfernt');
      }
    });
  });

  return { render };
}
