/**
 * Präzise Zwei-Wege-Rabattberechnung & deutsche Zahlenformatierung.
 */

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function roundPercent(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10) / 10;
}

/**
 * Parst deutsche und englische Dezimalzahlen ("2,49" oder "2.49").
 * Gibt null zurück, wenn das Feld leer oder ungültig ist.
 */
export function parseDecimal(raw) {
  if (raw === null || raw === undefined) return null;
  let cleaned = String(raw).replace(/[\s€]/g, '');
  if (cleaned.includes(',')) cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function formatEuro(amount) {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR'
  }).format(safe);
}

export function formatInputMoney(amount) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '';
  return roundMoney(amount).toFixed(2).replace('.', ',');
}

export function formatPercent(pct) {
  if (!Number.isFinite(pct) || pct <= 0) return '0';
  const rounded = roundPercent(pct);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
}

/**
 * Berechnet Endpreis & Ersparnis aus Normalpreis + Rabatt in %.
 */
export function calcFromPercent(unitNormalPrice, discountPercent, quantity = 1) {
  const normal = Math.max(0, roundMoney(unitNormalPrice || 0));
  const pct = Math.min(100, Math.max(0, roundPercent(discountPercent || 0)));
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));

  const unitFinal = roundMoney(normal * (1 - pct / 100));
  const unitSavings = Math.max(0, roundMoney(normal - unitFinal));

  const totalNormal = roundMoney(normal * qty);
  const totalFinal = roundMoney(unitFinal * qty);
  const totalSavings = Math.max(0, roundMoney(totalNormal - totalFinal));

  return {
    unitNormalPrice: normal,
    unitFinalPrice: unitFinal,
    unitSavings,
    discountPercent: pct,
    quantity: qty,
    totalNormalPrice: totalNormal,
    totalFinalPrice: totalFinal,
    totalSavings,
    isFinalHigher: false
  };
}

/**
 * Berechnet Rabatt in % & Ersparnis aus Normalpreis + Endpreis ("Wert").
 */
export function calcFromFinalPrice(unitNormalPrice, unitFinalPrice, quantity = 1) {
  const normal = Math.max(0, roundMoney(unitNormalPrice || 0));
  const finalVal = Math.max(0, roundMoney(unitFinalPrice || 0));
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));

  const isFinalHigher = normal > 0 && finalVal > normal;
  const unitSavings = isFinalHigher ? 0 : Math.max(0, roundMoney(normal - finalVal));
  const pct = normal > 0 && !isFinalHigher
    ? Math.min(100, Math.max(0, roundPercent((unitSavings / normal) * 100)))
    : 0;

  const totalNormal = roundMoney(normal * qty);
  const totalFinal = roundMoney(finalVal * qty);
  const totalSavings = isFinalHigher ? 0 : Math.max(0, roundMoney(totalNormal - totalFinal));

  return {
    unitNormalPrice: normal,
    unitFinalPrice: finalVal,
    unitSavings,
    discountPercent: pct,
    quantity: qty,
    totalNormalPrice: totalNormal,
    totalFinalPrice: totalFinal,
    totalSavings,
    isFinalHigher
  };
}

/**
 * Teilt einen Rabatt auf mehrere Preise auf, im Verhältnis und auf den Cent genau.
 * null, wenn der Rabatt größer als der Einkauf ist.
 */
export function splitDiscount(prices, amount) {
  let base = roundMoney(prices.reduce((sum, p) => sum + p, 0));
  let left = roundMoney(amount);
  if (left <= 0 || left > base) return null;
  return prices.map((price) => {
    const share = base > 0 ? Math.min(price, roundMoney((left * price) / base)) : 0;
    base = roundMoney(base - price);
    left = roundMoney(left - share);
    return share;
  });
}
