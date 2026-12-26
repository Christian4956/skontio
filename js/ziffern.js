/**
 * Prüft Ziffern in Preisen am Bild nach. Viele Kassen drucken die Null mit Schrägstrich, und die
 * Texterkennung liest sie dann als 8. Beide haben zwei Löcher: Bei der 8 liegen sie übereinander,
 * bei der Null mit Strich schräg versetzt.
 */

const ZOOM = 4;
const PRICE_WORD = /^[-−–]?\d{1,4}[.,]?\d{0,2}[-−–]?$/;

/** Zusammenhängende Flächen gleicher Farbe: [{ n, x0, x1, y0, y1, cx, cy, edge }] */
function areas(mask, w, h, value) {
  const seen = new Uint8Array(mask.length);
  const found = [];
  const stack = [];
  for (let s = 0; s < mask.length; s += 1) {
    if (seen[s] || mask[s] !== value) continue;
    const a = { n: 0, x0: w, x1: 0, y0: h, y1: 0, cx: 0, cy: 0, edge: false, start: s };
    stack.push(s);
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      a.n += 1; a.cx += x; a.cy += y;
      a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x);
      a.y0 = Math.min(a.y0, y); a.y1 = Math.max(a.y1, y);
      if (!x || !y || x === w - 1 || y === h - 1) a.edge = true;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!seen[j] && mask[j] === value) { seen[j] = 1; stack.push(j); }
      }
    }
    a.cx /= a.n; a.cy /= a.n;
    found.push(a);
  }
  return found;
}

/** '0' (mit Strich), '8' oder '' (nicht sicher). Schrift = 1, Papier = 0. */
export function zeroOrEight(mask, w, h, box) {
  const bw = box.x1 - box.x0 + 3;
  const bh = box.y1 - box.y0 + 3;
  const cut = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      const sx = box.x0 - 1 + x;
      const sy = box.y0 - 1 + y;
      if (sx >= 0 && sy >= 0 && sx < w && sy < h) cut[y * bw + x] = mask[sy * w + sx];
    }
  }
  const holes = areas(cut, bw, bh, 0).filter((a) => !a.edge && a.n > bw * bh * 0.015).sort((a, b) => a.cy - b.cy);
  if (holes.length !== 2) return '';
  const shift = (holes[1].cx - holes[0].cx) / bw;
  if (shift > 0.14) return '0';
  return Math.abs(shift) < 0.07 && holes[1].y0 >= holes[0].y1 ? '8' : '';
}

function checkWord(source, word, tmp) {
  const digits = word.text.replace(/\D/g, '');
  if (!/[08]/.test(digits)) return word.text;
  const { x0, y0, x1, y1 } = word.bbox;
  const w = (x1 - x0 + 4) * ZOOM;
  const h = (y1 - y0 + 4) * ZOOM;
  if (w < 8 || h < 24 || w * h > 1.5e6) return word.text;
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4] < 140 ? 1 : 0;

  const blobs = areas(mask, w, h, 1);
  const tall = Math.max(0, ...blobs.map((b) => b.y1 - b.y0));
  const glyphs = blobs.filter((b) => b.y1 - b.y0 > tall * 0.6).sort((a, b) => a.x0 - b.x0);
  if (glyphs.length !== digits.length) return word.text;
  let n = -1;
  return word.text.replace(/\d/g, (d) => {
    n += 1;
    return d === '8' || d === '0' ? zeroOrEight(mask, w, h, glyphs[n]) || d : d;
  });
}

/** Der erkannte Text, bei dem 0 und 8 in Zahlen am Bild nachgeprüft sind. */
export function checkedText(canvas, data) {
  const lines = data?.lines;
  if (!Array.isArray(lines) || !lines.length) return String(data?.text || '');
  const tmp = document.createElement('canvas');
  return lines.map((line) => {
    let out = '';
    let rest = String(line.text || '').replace(/\n+$/, '');
    for (const word of line.words || []) {
      const at = rest.indexOf(word.text);
      if (at < 0 || !PRICE_WORD.test(word.text)) continue;
      out += rest.slice(0, at) + checkWord(canvas, word, tmp);
      rest = rest.slice(at + word.text.length);
    }
    return out + rest;
  }).join('\n');
}
