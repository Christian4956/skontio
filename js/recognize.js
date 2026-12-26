/**
 * Entscheidet, was vor der Kamera liegt: Produkt-Barcode oder Kassenbon.
 * Reine Rechenfunktionen ohne Netz und ohne DOM.
 */

const MIN_TEXT_LINES = 7;
const STRIPS = 5;

/** Prüfziffer für EAN-13, EAN-8 und UPC-A. */
export function isProductCode(raw) {
  const code = String(raw || '').trim();
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function longestRun(length, isOn, maxGap) {
  let best = { start: 0, end: 0 };
  let start = -1;
  let lastOn = -1;
  for (let i = 0; i < length; i += 1) {
    if (!isOn(i)) continue;
    if (start < 0 || i - lastOn > maxGap + 1) start = i;
    lastOn = i;
    if (lastOn + 1 - start > best.end - best.start) best = { start, end: lastOn + 1 };
  }
  return best;
}

/**
 * Sucht einen hellen, hohen Papierstreifen mit vielen Textzeilen.
 * @param {{ data: Uint8ClampedArray, width: number, height: number }} image längste Seite ca. 480 px
 */
export function looksLikeReceipt({ data, width: w, height: h }) {
  const gray = new Uint8Array(w * h);
  const paper = new Uint8Array(w * h);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    const y = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    gray[i] = y;
    hist[y] += 1;
  }

  // Papierhelligkeit = helles Perzentil; alles deutlich Dunklere ist Hintergrund oder Schrift
  let seen = 0;
  let bright = 255;
  while (bright > 0 && seen < gray.length * 0.1) seen += hist[bright--];
  if (bright < 95) return false;
  const paperMin = bright * 0.72;

  const colPaper = new Uint32Array(w);
  for (let y = 0, i = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, i += 1) {
      const p = i * 4;
      const chroma = Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
      if (gray[i] >= paperMin && chroma < 60) {
        paper[i] = 1;
        colPaper[x] += 1;
      }
    }
  }

  const cols = longestRun(w, (x) => colPaper[x] > h * 0.4, 4);
  const bandW = cols.end - cols.start;
  if (bandW < w * 0.2) return false;

  const rows = longestRun(h, (y) => {
    let n = 0;
    for (let x = cols.start; x < cols.end; x += 1) n += paper[y * w + x];
    return n > bandW * 0.35;
  }, 6);
  const bandH = rows.end - rows.start;
  if (bandH < h * 0.45 || bandH < bandW) return false;

  // Zeilen zählen: Druckzeilen haben viele Hell-Dunkel-Wechsel, Lücken keine.
  // Ein gedrehter Barcode besteht aus durchgehenden Balken und hat deshalb kaum Wechsel.
  // Gezählt wird in schmalen Streifen: Hält man den Bon schief, laufen die Zeilen über die ganze Breite ineinander.
  const x0 = cols.start + Math.round(bandW * 0.06);
  const x1 = cols.end - Math.round(bandW * 0.06);
  const stripW = (x1 - x0) / STRIPS;
  let printed = 0;
  for (let s = 0; s < STRIPS; s += 1) {
    const from = Math.round(x0 + s * stripW) + 2;
    const to = Math.round(x0 + (s + 1) * stripW);
    let lines = 0;
    let thickness = 0;
    for (let y = rows.start; y <= rows.end; y += 1) {
      let changes = 0;
      if (y < rows.end) {
        for (let x = from; x < to; x += 1) {
          const i = y * w + x;
          if (Math.abs(gray[i] - gray[i - 2]) > bright * 0.13) changes += 1;
        }
      }
      if (changes >= Math.max(4, stripW * 0.1)) {
        thickness += 1;
      } else {
        if (thickness >= 2 && thickness <= bandH * 0.08) lines += 1;
        thickness = 0;
      }
    }
    if (lines >= MIN_TEXT_LINES) printed += 1;
  }
  return printed >= 2;
}

/** Prüft nach dem Lesen, ob der Text wirklich ein Kassenbon war. */
export function isReadableReceipt(parsed) {
  const count = parsed?.items?.length || 0;
  return count >= 2 || (count === 1 && (parsed.receiptTotal != null || Boolean(parsed.storeName)));
}
