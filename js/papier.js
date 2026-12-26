/**
 * Sucht den Kassenbon im Foto: Wo liegt das helle Papier, und wie schief steht die Schrift?
 * Ohne den dunklen Tisch drumherum stimmt der Kontrast, und auf geraden Zeilen bleibt der Preis beim Artikel.
 */

const LOOK_SIZE = 900;

function otsu(hist, from, to) {
  let total = 0;
  let sum = 0;
  for (let i = from; i < to; i += 1) { total += hist[i]; sum += i * hist[i]; }
  let back = 0;
  let backSum = 0;
  let best = -1;
  let at = from;
  for (let i = from; i < to; i += 1) {
    back += hist[i];
    backSum += i * hist[i];
    if (!back || back === total) continue;
    const diff = backSum / back - (sum - backSum) / (total - back);
    const spread = back * (total - back) * diff * diff;
    if (spread > best) { best = spread; at = i; }
  }
  return at;
}

/** Von wo bis wo mindestens ein Viertel der üblichen Menge liegt. */
function bounds(counts) {
  const usual = [...counts].sort((a, b) => b - a)[Math.floor(counts.length * 0.1)];
  const from = counts.findIndex((n) => n > usual * 0.25);
  const to = counts.findLastIndex((n) => n > usual * 0.25);
  return [Math.max(0, from), to < 0 ? counts.length - 1 : to];
}

/** Größte zusammenhängende helle Fläche als Rahmen. */
function brightArea(gray, w, h, threshold) {
  const seen = new Uint8Array(gray.length);
  const stack = new Int32Array(gray.length);
  let best = null;
  for (let s = 0; s < gray.length; s += 7) {
    if (seen[s] || gray[s] <= threshold) continue;
    const a = { n: 0, cols: new Uint32Array(w), rows: new Uint32Array(h) };
    let top = 0;
    stack[top++] = s;
    seen[s] = 1;
    while (top) {
      const i = stack[--top];
      const x = i % w;
      const y = (i - x) / w;
      a.n += 1;
      a.cols[x] += 1;
      a.rows[y] += 1;
      if (x > 0 && !seen[i - 1] && gray[i - 1] > threshold) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (x < w - 1 && !seen[i + 1] && gray[i + 1] > threshold) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (y > 0 && !seen[i - w] && gray[i - w] > threshold) { seen[i - w] = 1; stack[top++] = i - w; }
      if (y < h - 1 && !seen[i + w] && gray[i + w] > threshold) { seen[i + w] = 1; stack[top++] = i + w; }
    }
    if (!best || a.n > best.n) best = a;
  }
  if (!best) return null;
  // Helle Sprenkel auf dem Tisch hängen oft am Papier. Spalten und Zeilen mit wenig Fläche zählen nicht
  [best.x0, best.x1] = bounds(best.cols);
  [best.y0, best.y1] = bounds(best.rows);
  best.n = 0;
  for (let y = best.y0; y <= best.y1; y += 1) {
    for (let x = best.x0; x <= best.x1; x += 1) if (gray[y * w + x] > threshold) best.n += 1;
  }
  best.w = best.x1 - best.x0 + 1;
  best.h = best.y1 - best.y0 + 1;
  best.fill = best.n / (best.w * best.h);
  best.share = (best.w * best.h) / (w * h);
  return best;
}

/** Wie deutlich hebt sich der Rahmen an seiner schwächsten Seite vom Rest ab? */
function edgeContrast(gray, w, h, a) {
  const mean = (x0, x1, y0, y1) => {
    let sum = 0;
    let n = 0;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(h, y1); y += 2) {
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(w, x1); x += 2) { sum += gray[y * w + x]; n += 1; }
    }
    return n ? sum / n : 0;
  };
  const dx = a.w * 0.08;
  const dy = a.h * 0.05;
  const [l, r, t, b] = [a.x0 + a.w * 0.25, a.x1 - a.w * 0.25, a.y0 + a.h * 0.2, a.y1 - a.h * 0.2];
  const sides = [
    [a.x0 < 4, mean(a.x0 + dx, a.x0 + 2 * dx, t, b), mean(a.x0 - 2 * dx, a.x0 - dx / 2, t, b)],
    [a.x1 > w - 5, mean(a.x1 - 2 * dx, a.x1 - dx, t, b), mean(a.x1 + dx / 2, a.x1 + 2 * dx, t, b)],
    [a.y0 < 4, mean(l, r, a.y0 + dy, a.y0 + 2 * dy), mean(l, r, a.y0 - 2 * dy, a.y0 - dy / 2)],
    [a.y1 > h - 5, mean(l, r, a.y1 - 2 * dy, a.y1 - dy), mean(l, r, a.y1 + dy / 2, a.y1 + 2 * dy)]
  ];
  // Geht das Blatt über den Bildrand hinaus, gibt es dort nichts zu vergleichen
  return Math.min(...sides.map(([cut, inside, outside]) => (cut ? 0.3 : 1 - outside / Math.max(1, inside))));
}

/** Winkel, bei dem die dunklen Punkte die klarsten Zeilen bilden. */
function textAngle(gray, w, h, box) {
  const xs = [];
  const ys = [];
  const r = 6;
  for (let y = box.y0 + r; y < box.y1 - r; y += 1) {
    for (let x = box.x0 + r; x < box.x1 - r; x += 1) {
      const i = y * w + x;
      const around = (gray[i - r] + gray[i + r] + gray[i - r * w] + gray[i + r * w]) / 4;
      if (gray[i] < around - 28) { xs.push(x); ys.push(y); }
    }
  }
  if (xs.length < 400) return 0;
  const step = Math.max(1, Math.floor(xs.length / 40000));
  const bins = new Uint32Array(w + h + 10);
  const score = (deg) => {
    bins.fill(0);
    const s = Math.sin((deg * Math.PI) / 180);
    const c = Math.cos((deg * Math.PI) / 180);
    const shift = s > 0 ? s * w : 0;
    for (let i = 0; i < xs.length; i += step) bins[Math.round(ys[i] * c - xs[i] * s + shift)] += 1;
    let sum = 0;
    for (let i = 1; i < bins.length; i += 1) sum += (bins[i] - bins[i - 1]) ** 2;
    return sum;
  };
  let best = 0;
  let bestScore = score(0) * 1.03;
  for (let d = -12; d <= 12; d += 0.5) {
    const v = score(d);
    if (v > bestScore) { bestScore = v; best = d; }
  }
  for (let d = best - 0.4; d <= best + 0.41; d += 0.1) {
    const v = score(d);
    if (v > bestScore) { bestScore = v; best = d; }
  }
  return Math.abs(best) < 0.25 ? 0 : best;
}

/**
 * @returns {{ cx: number, cy: number, w: number, h: number, angle: number }} Mitte und Größe des Bons im Foto, Winkel in Grad
 */
export function findPaper(source, width, height) {
  const scale = Math.min(1, LOOK_SIZE / Math.max(width, height) * (Math.max(width, height) / Math.min(width, height) > 2.2 ? 2 : 1));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const whole = { cx: width / 2, cy: height / 2, w: width, h: height, angle: 0 };
  if (w < 60 || h < 60) return whole;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  canvas.width = 0;
  const gray = new Uint8Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
    hist[gray[i]] += 1;
  }

  const first = otsu(hist, 0, 256);
  const all = { x0: 0, y0: 0, x1: w - 1, y1: h - 1, w, h };
  // Liegt ein Teil des Bons im Schatten, trennt die erste Schwelle nur hell und dunkel auf dem Papier.
  // Deshalb mehrere Schwellen: Es zählt der Rahmen, der sich rundherum am deutlichsten abhebt.
  const low = otsu(hist, 0, first);
  const box = [0, 0.25, 0.5, 0.75, 1, 1.15].map((f) => brightArea(gray, w, h, Math.round(low + (first - low) * f)))
    .filter((a) => a && a.share > 0.05 && a.share < 0.95 && a.fill > 0.55)
    .map((a) => ({ ...a, edge: edgeContrast(gray, w, h, a) }))
    .filter((a) => a.edge > 0.12)
    .sort((a, b) => b.edge - a.edge)[0] || all;
  const angle = textAngle(gray, w, h, box);
  if (box !== all) {
    // Der Rahmen eines schiefen Blatts ist größer als das Blatt
    const s = Math.abs(Math.sin((angle * Math.PI) / 180));
    const c = Math.cos((angle * Math.PI) / 180);
    const d = c * c - s * s;
    const sheetW = Math.min(box.w, Math.max(box.w * 0.8, (box.w * c - box.h * s) / d));
    const sheetH = Math.min(box.h, Math.max(box.h * 0.85, (box.h * c - box.w * s) / d));
    return {
      cx: (box.x0 + box.x1 + 1) / 2 / scale,
      cy: (box.y0 + box.y1 + 1) / 2 / scale,
      w: (sheetW * 1.05) / scale,
      h: (sheetH * 1.03) / scale,
      angle
    };
  }
  return { ...whole, angle };
}
