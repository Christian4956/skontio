/**
 * Lokale Kassenbon-Texterkennung (OCR) & deutscher Kassenbon-Parser (100 % lokal auf dem Gerät).
 *
 * Architektur:
 * 1. `preprocessReceiptImage(fileOrBlob)` – Skaliert Smartphone-Fotos sicher für iOS Safari herunter,
 *    konvertiert zu BT.601-Graustufen, streckt Kontrast (2.–98. Perzentil), schärft leicht (3×3 Unsharp Mask)
 *    und normalisiert Schatten/Knitter per sanfter adaptiver Otsu-Helligkeitskurve.
 * 2. `recognizeTextFromCanvas(canvas, { onProgress })` – Kapselt die OCR-Engine an genau einer Stelle
 *    (Standard: lazy-geladenes Tesseract.js v5 mit deutschem Sprachpaket `deu`; vorbereitet für ein
 *    späteres natives Capacitor-Plugin mit Apple Vision / Google ML Kit).
 * 3. `parseGermanReceiptText(rawText, { stores })` – Erkennt Geschäft, Datum, Positionen, Mengen,
 *    Gewichtsartikel und Rabattzeilen, prüft zuerst das lokale Abkürzungsgedächtnis (`findReceiptAlias`)
 *    und schlägt sonst Kategorien über `detectCategory` vor.
 * 4. `scanReceiptImage(file, { onProgress, stores })` – End-to-End-Pipeline mit garantierter
 *    Speicherfreigabe (`worker.terminate()` & Canvas-Cleanup im `finally`-Block).
 */

import { findPaper } from './papier.js?v=72';
import { detectCategory } from './categories.js?v=72';
import { getAllStores, getEntries, findReceiptAlias, getProductByBarcode } from './db.js?v=72';
import { splitDiscount } from './calculator.js?v=72';
import { checkedText } from './ziffern.js?v=72';
import { DEFAULT_STORES } from './stores.js?v=72';

// Alle OCR-Dateien liegen in vendor/ (siehe scripts/build-vendor.mjs) – kein Internet nötig
const TESSERACT_DIR = new URL('../vendor/tesseract', import.meta.url).href;
const TESSERACT_ESM_URL = `${TESSERACT_DIR}/tesseract.esm.min.js`;
const DEFAULT_MAX_DIMENSION = 5000;
const MAX_PIXELS = 4e6;
const MIN_UPSCALE_WIDTH = 700;

let cachedTesseractPromise = null;
let nativeOcrHandler = null;

// --- Hilfsfunktionen für Geld & Datum ---

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function roundPercent(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10) / 10;
}

function toLocalISODate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeTextForMatch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/gi, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// --- 1. Bildvorverarbeitung auf Offscreen-/2D-Canvas (iOS-Safari-sicher) ---

async function loadImageSource(fileOrBlob) {
  if (!fileOrBlob) {
    throw new Error('Kein Kassenbon-Bild ausgewählt.');
  }

  // Bereits geladene Canvas/Image/ImageBitmap direkt verwenden
  if (typeof HTMLCanvasElement !== 'undefined' && fileOrBlob instanceof HTMLCanvasElement) {
    return { source: fileOrBlob, width: fileOrBlob.width, height: fileOrBlob.height, cleanup: () => {} };
  }
  if (typeof HTMLImageElement !== 'undefined' && fileOrBlob instanceof HTMLImageElement) {
    return {
      source: fileOrBlob,
      width: fileOrBlob.naturalWidth || fileOrBlob.width,
      height: fileOrBlob.naturalHeight || fileOrBlob.height,
      cleanup: () => {}
    };
  }
  if (typeof ImageBitmap !== 'undefined' && fileOrBlob instanceof ImageBitmap) {
    return { source: fileOrBlob, width: fileOrBlob.width, height: fileOrBlob.height, cleanup: () => {} };
  }

  // Bevorzugt createImageBitmap (respektiert EXIF-Ausrichtung in modernen Browsern & spart Speicher)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(fileOrBlob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close?.();
          } catch {
            // Ignorieren
          }
        }
      };
    } catch {
      // Fallback auf HTMLImageElement (ältere Safari-Versionen / spezielle Blob-Typen)
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('Bildverarbeitung wird in dieser Umgebung nicht unterstützt.');
  }

  const objectUrl = URL.createObjectURL(fileOrBlob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Kassenbon-Bild konnte nicht geladen werden.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignorieren
        }
      }
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Berechnet die Otsu-Schwelle aus einem 256-Bin-Graustufen-Histogramm.
 */
function computeOtsuThreshold(histogram, totalPixels) {
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * histogram[i];

  let sumB = 0;
  let wB = 0;
  let maxVariance = -1;
  let threshold = 140;

  for (let t = 0; t < 256; t += 1) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = totalPixels - wB;
    if (wF === 0) break;

    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const diff = mB - mF;
    const between = wB * wF * diff * diff;
    if (between > maxVariance) {
      maxVariance = between;
      threshold = t;
    }
  }

  return threshold;
}

/** Gleicht Schatten aus: Jede Stelle wird mit der Helligkeit des Papiers direkt drumherum verglichen. */
function evenLight(gray, w, h) {
  const cell = Math.max(24, Math.round(Math.min(w, h) / 24));
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  let paper = new Float32Array(cols * rows);
  const hist = new Uint32Array(256);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      hist.fill(0);
      let n = 0;
      for (let y = r * cell; y < Math.min(h, (r + 1) * cell); y += 2) {
        for (let x = c * cell; x < Math.min(w, (c + 1) * cell); x += 2) { hist[gray[y * w + x]] += 1; n += 1; }
      }
      let v = 255;
      for (let left = n * 0.15; v > 0; v -= 1) { left -= hist[v]; if (left <= 0) break; }
      paper[r * cols + c] = v;
    }
  }
  const brightest = Math.max(...paper);
  // Ein schwarzes Logo ist kein Schatten: den hellsten Wert der Nachbarn nehmen, dann glätten
  const around = (from, pick) => from.map((_, i) => {
    const values = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const r = Math.floor(i / cols) + dr;
        const c = (i % cols) + dc;
        if (r >= 0 && c >= 0 && r < rows && c < cols) values.push(from[r * cols + c]);
      }
    }
    return pick(values);
  });
  paper = around(paper, (v) => v.sort((a, b) => b - a)[Math.min(2, v.length - 1)]);
  paper = around(paper, (v) => v.reduce((a, b) => a + b, 0) / v.length).map((v) => Math.max(v, brightest * 0.3, 30));
  for (let y = 0; y < h; y += 1) {
    const fy = Math.max(0, Math.min(rows - 1, y / cell - 0.5));
    const r0 = Math.floor(fy);
    const r1 = Math.min(rows - 1, r0 + 1);
    for (let x = 0; x < w; x += 1) {
      const fx = Math.max(0, Math.min(cols - 1, x / cell - 0.5));
      const c0 = Math.floor(fx);
      const c1 = Math.min(cols - 1, c0 + 1);
      const top = paper[r0 * cols + c0] * (1 - fx + c0) + paper[r0 * cols + c1] * (fx - c0);
      const low = paper[r1 * cols + c0] * (1 - fx + c0) + paper[r1 * cols + c1] * (fx - c0);
      const v = (gray[y * w + x] * 245) / (top * (1 - fy + r0) + low * (fy - r0));
      gray[y * w + x] = v > 255 ? 255 : v;
    }
  }
}

/**
 * Bereitet ein Kassenbon-Foto auf einem 2D-Canvas für optimale Tesseract-Erkennung vor:
 * - sicheres Herunterskalieren für iOS Safari (höchstens 4 Millionen Punkte) bzw. leichtes Hochskalieren winziger Ausschnitte
 * - BT.601-Graustufenkonvertierung
 * - Perzentil-Kontraststreckung (2. bis 98. Perzentil gegen Staub/Lichtreflexe)
 * - 3×3-Gaussian-Unsharp-Mask für schärfere Thermodruck-Buchstaben
 * - sanfte lokale Schatten-Normalisierung + Otsu-geführtes weiches Thresholding
 *   (knitterige/graue Bons werden sauber schwarz auf weiß, ohne Schatten oder Buchstabenkanten zu zerstören)
 *
 * @param {File|Blob|HTMLImageElement|HTMLCanvasElement|ImageBitmap} fileOrBlob
 * @param {{ maxDimension?: number, mode?: 'gentle'|'grayscale'|'otsu' }} [options]
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function preprocessReceiptImage(fileOrBlob, options = {}) {
  const maxDimension = Math.max(600, Number(options.maxDimension) || DEFAULT_MAX_DIMENSION);
  const mode = options.mode || 'gentle';

  const loaded = await loadImageSource(fileOrBlob);
  try {
    const whole = { cx: loaded.width / 2, cy: loaded.height / 2, w: loaded.width, h: loaded.height, angle: 0 };
    const paper = options.wholeImage ? whole : findPaper(loaded.source, loaded.width, loaded.height);
    const srcW = Math.max(1, paper.w);
    const srcH = Math.max(1, paper.h);
    const maxSide = Math.max(srcW, srcH);

    // Nach Fläche verkleinern, nicht nach der langen Seite: Ein langer, schmaler Bon wäre sonst
    // nur noch 400 Punkte breit und die Schrift nicht mehr lesbar. Sehr kleine Ausschnitte bis 2x größer.
    let scale = Math.min(1, Math.sqrt((options.maxPixels || MAX_PIXELS) / (srcW * srcH)), maxDimension / maxSide);
    if (scale === 1 && srcW < MIN_UPSCALE_WIDTH) {
      scale = Math.max(1, Math.min(2, maxDimension / maxSide, MIN_UPSCALE_WIDTH / srcW));
    }

    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('2D-Canvas-Kontext nicht verfügbar.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    ctx.rotate((-paper.angle * Math.PI) / 180);
    ctx.drawImage(loaded.source, -paper.cx, -paper.cy, loaded.width, loaded.height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const imageData = ctx.getImageData(0, 0, w, h);
    const rgba = imageData.data;
    const count = w * h;

    // 1. BT.601-Luminanz + Histogramm in einem Durchlauf
    const gray = new Uint8Array(count);
    const hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < count; i += 1, p += 4) {
      gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
    evenLight(gray, w, h);
    for (let i = 0; i < count; i += 1) hist[gray[i]] += 1;

    // 2. Kontraststreckung anhand 2. und 98. Perzentil (robust gegen Glanzpunkte & dunkle Ränder)
    const lowTarget = Math.floor(count * 0.02);
    const highTarget = Math.ceil(count * 0.98);
    let cumulative = 0;
    let minVal = 0;
    let maxVal = 255;

    for (let i = 0; i < 256; i += 1) {
      cumulative += hist[i];
      if (cumulative >= lowTarget) {
        minVal = i;
        break;
      }
    }
    cumulative = 0;
    for (let i = 0; i < 256; i += 1) {
      cumulative += hist[i];
      if (cumulative >= highTarget) {
        maxVal = i;
        break;
      }
    }

    // Bei wenig Schrift auf hellem Papier liegt auch das 2. Perzentil auf dem Papier.
    // Ohne Mindestabstand würde das Papier selbst schwarz gerechnet.
    minVal = Math.max(0, Math.min(minVal, maxVal - 80));
    const range = Math.max(12, maxVal - minVal);
    const stretched = new Uint8Array(count);
    const stretchedHist = new Uint32Array(256);
    const lut = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) {
      const norm = Math.round(((i - minVal) * 255) / range);
      lut[i] = norm < 0 ? 0 : norm > 255 ? 255 : norm;
    }
    for (let i = 0; i < count; i += 1) {
      const v = lut[gray[i]];
      stretched[i] = v;
      stretchedHist[v] += 1;
    }

    // 3. Leichtes 3×3-Gaussian-Unsharp-Masking (schärft verblassten Thermodruck)
    const sharpened = new Uint8Array(count);
    const unsharpAmount = 0.75;
    for (let y = 0; y < h; y += 1) {
      const yUp = y > 0 ? y - 1 : 0;
      const yDn = y < h - 1 ? y + 1 : h - 1;
      const rowOff = y * w;
      const upOff = yUp * w;
      const dnOff = yDn * w;

      for (let x = 0; x < w; x += 1) {
        const xL = x > 0 ? x - 1 : 0;
        const xR = x < w - 1 ? x + 1 : w - 1;
        const idx = rowOff + x;

        const blur = (
          stretched[upOff + xL] + (stretched[upOff + x] << 1) + stretched[upOff + xR] +
          (stretched[rowOff + xL] << 1) + (stretched[idx] << 2) + (stretched[rowOff + xR] << 1) +
          stretched[dnOff + xL] + (stretched[dnOff + x] << 1) + stretched[dnOff + xR]
        ) >> 4;

        const orig = stretched[idx];
        const sharp = Math.round(orig + (orig - blur) * unsharpAmount);
        sharpened[idx] = sharp < 0 ? 0 : sharp > 255 ? 255 : sharp;
      }
    }

    // 4. Ausgabe-Tonwertkurve: reines Graustufen, hartes Otsu oder sanftes adaptives Otsu-Thresholding
    const out = new Uint8Array(count);

    if (mode === 'grayscale') {
      out.set(sharpened);
    } else {
      const otsuT = computeOtsuThreshold(stretchedHist, count);

      if (mode === 'otsu') {
        for (let i = 0; i < count; i += 1) {
          out[i] = sharpened[i] < otsuT ? 0 : 255;
        }
      } else {
        // Integralbild für schnellen lokalen Mittelwert (kompensiert Schatten & Falten auf Thermopapier)
        const stride = w + 1;
        const integral = new Float64Array((w + 1) * (h + 1));
        for (let y = 0; y < h; y += 1) {
          let rowSum = 0;
          const srcRow = y * w;
          const intRow = (y + 1) * stride;
          const prevRow = y * stride;
          for (let x = 0; x < w; x += 1) {
            rowSum += stretched[srcRow + x];
            integral[intRow + x + 1] = integral[prevRow + x + 1] + rowSum;
          }
        }

        // Fenstergröße proportional zur Bildbreite (~2.5 %, typisch 21–41 px)
        const radius = Math.max(10, Math.min(22, Math.round(w * 0.015)));
        const globalRef = Math.max(95, Math.min(205, otsuT));

        for (let y = 0; y < h; y += 1) {
          const y1 = Math.max(0, y - radius);
          const y2 = Math.min(h - 1, y + radius);
          const r1 = y1 * stride;
          const r2 = (y2 + 1) * stride;
          const rowOff = y * w;

          for (let x = 0; x < w; x += 1) {
            const x1 = Math.max(0, x - radius);
            const x2 = Math.min(w - 1, x + radius);
            const area = (x2 - x1 + 1) * (y2 - y1 + 1);
            const localSum =
              integral[r2 + x2 + 1] -
              integral[r1 + x2 + 1] -
              integral[r2 + x1] +
              integral[r1 + x1];
            const localMean = localSum / area;

            // Lokale Schwelle aus Nachbarschaft & globalem Otsu kombinieren
            const localThresh = localMean * 0.72 + globalRef * 0.28 - 10;
            const px = sharpened[rowOff + x];

            // Sanfte S-Kurve (Anti-Aliasing an Buchstabenkanten bleibt erhalten, Hintergrund wird weiß)
            const delta = px - localThresh;
            let val;
            if (delta >= 14) {
              val = 255;
            } else if (delta <= -24) {
              val = 0;
            } else {
              // Linear + leichtes Gamma zwischen -24..+14 -> 0..255
              const t = (delta + 24) / 38;
              val = Math.round(t * t * (3 - 2 * t) * 255);
            }
            out[rowOff + x] = val;
          }
        }
      }
    }

    for (let i = 0, p = 0; i < count; i += 1, p += 4) {
      const v = out[i];
      rgba[p] = v;
      rgba[p + 1] = v;
      rgba[p + 2] = v;
      rgba[p + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas;
  } finally {
    loaded.cleanup();
  }
}

// --- 2. Lokale OCR-Engine (Lazy Tesseract.js v5 + Hook für natives Capacitor OCR) ---

/**
 * Registriert optional eine native OCR-Engine (z. B. Capacitor Apple Vision / ML Kit),
 * die an genau einer Stelle statt Tesseract.js v5 verwendet wird.
 *
 * @param {((canvas: HTMLCanvasElement, options?: { onProgress?: Function, lang?: string }) => Promise<{ text: string, confidence?: number|null }>)|null} handler
 */
export function registerNativeOcrEngine(handler) {
  nativeOcrHandler = typeof handler === 'function' ? handler : null;
}

async function loadTesseract() {
  if (!cachedTesseractPromise) {
    cachedTesseractPromise = import(TESSERACT_ESM_URL).then((mod) => {
      const createWorker = mod?.createWorker || mod?.default?.createWorker;
      if (typeof createWorker !== 'function') {
        throw new Error('Texterkennung konnte nicht geladen werden.');
      }
      return { createWorker };
    });
  }

  try {
    return await cachedTesseractPromise;
  } catch (err) {
    cachedTesseractPromise = null;
    throw err;
  }
}

function mapProgressStatus(rawStatus) {
  const s = String(rawStatus || '').toLowerCase();
  if (s === 'preprocess') return { label: 'Beleg wird optimiert…', range: [0.02, 0.14] };
  if (s.includes('loading tesseract')) return { label: 'Texterkennung wird geladen…', range: [0.14, 0.24] };
  if (s.includes('initializing tesseract') || s.includes('initializing api')) {
    return { label: 'Texterkennung wird gestartet…', range: [0.24, 0.30] };
  }
  if (s.includes('traineddata') || s.includes('loading language')) {
    return { label: 'Deutsches Sprachpaket wird geladen…', range: [0.30, 0.42] };
  }
  if (s.includes('recognizing text')) return { label: 'Kassenbon wird gelesen…', range: [0.42, 0.94] };
  if (s === 'parsing') return { label: 'Positionen werden erkannt…', range: [0.94, 0.99] };
  if (s === 'done') return { label: 'Fertig', range: [1, 1] };
  return { label: 'Kassenbon wird verarbeitet…', range: [0.15, 0.90] };
}

function createProgressEmitter(onProgress) {
  let maxEmitted = 0;
  let again = false;
  return (status, phaseProgress = 0) => {
    // Zweiter Versuch: Der Balken beginnt neu und sagt, warum es länger dauert
    if (status === 'again') { again = true; maxEmitted = 0; return; }
    if (typeof onProgress !== 'function') return;
    const clampedPhase = Math.max(0, Math.min(1, Number(phaseProgress) || 0));
    const { label: usual, range } = mapProgressStatus(status);
    const label = again && status !== 'done' ? 'Wird noch einmal genauer gelesen…' : usual;
    const mapped = range[0] + (range[1] - range[0]) * clampedPhase;
    const progress = status === 'done' ? 1 : Math.max(maxEmitted, Math.min(0.99, mapped));
    maxEmitted = progress;

    try {
      onProgress({
        status,
        label,
        progress: Math.round(progress * 1000) / 1000,
        phaseProgress: Math.round(clampedPhase * 1000) / 1000
      });
    } catch {
      // UI-Callback-Fehler sollen OCR nicht abbrechen
    }
  };
}

/**
 * Zentrale OCR-Schnittstelle für ein vorbereitetes Canvas.
 * Ein späteres natives Capacitor-Plugin (Apple Vision / Google ML Kit) muss nur hier angebunden werden.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{ onProgress?: Function, lang?: string }} [options]
 * @returns {Promise<{ text: string, confidence: number|null, engine: string }>}
 */
export async function recognizeTextFromCanvas(canvas, options = {}) {
  const { onProgress, lang = 'deu' } = options;
  const emit = options._emit || createProgressEmitter(onProgress);

  // 1. Optionaler nativer Capacitor-Pfad (Apple Vision auf iOS / ML Kit auf Android)
  const capacitorPlugin = globalThis.Capacitor?.Plugins?.SkontioOCR;
  if (nativeOcrHandler) {
    emit('recognizing text', 0.15);
    const res = await nativeOcrHandler(canvas, { onProgress, lang });
    emit('recognizing text', 1);
    return {
      text: String(res?.text || ''),
      confidence: Number.isFinite(res?.confidence) ? res.confidence : null,
      engine: 'native'
    };
  }
  if (capacitorPlugin && typeof capacitorPlugin.recognizeReceipt === 'function') {
    emit('recognizing text', 0.15);
    const base64 = canvas.toDataURL('image/jpeg', 0.92).split(',')[1] || '';
    const res = await capacitorPlugin.recognizeReceipt({ base64, lang });
    emit('recognizing text', 1);
    return {
      text: String(res?.text || ''),
      confidence: Number.isFinite(res?.confidence) ? res.confidence : null,
      engine: 'capacitor-native'
    };
  }

  // 2. Standard: 100 % lokales Tesseract.js v5 im Browser-Web-Worker
  emit('loading tesseract core', 0.1);
  const tesseract = await loadTesseract();

  let worker = options.keep?.worker || null;
  try {
    worker = worker || await tesseract.createWorker(lang, 1, {
      workerPath: `${TESSERACT_DIR}/worker.min.js`,
      workerBlobURL: false,
      corePath: TESSERACT_DIR,
      langPath: TESSERACT_DIR,
      gzip: true,
      logger: (m) => {
        if (m && m.status) {
          emit(m.status, m.progress ?? 0);
        }
      }
    });

    // PSM 6 hält Artikel und Preis in einer Zeile. PSM 4 verliert auf breiten Bons die Preisspalte
    // und dient nur als zweiter Versuch, wenn kaum Preise gefunden wurden.
    if (options.keep) options.keep.worker = worker;
    const read = async (mode) => {
      await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' });
      const { data } = await worker.recognize(canvas);
      const readText = checkedText(canvas, data);
      return {
        text: readText,
        prices: (readText.match(/\d+[.,]\d{2}(?!\d)/g) || []).length,
        confidence: Number.isFinite(data?.confidence) ? Math.round(data.confidence * 10) / 10 : null
      };
    };

    let best = await read(options.pageMode || '6');
    if (best.prices < 3) {
      const second = await read('4');
      if (second.prices > best.prices) best = second;
    }
    const { text, confidence } = best;

    return {
      text,
      confidence,
      engine: 'tesseract-v5'
    };
  } finally {
    if (worker && !options.keep) {
      try {
        await worker.terminate();
      } catch {
        // Ignorieren
      }
    }
  }
}

// --- 3. Intelligenter deutscher Kassenbon-Parser ---

/**
 * Eingebaute Geschäftserkennung für deutsche Supermärkte, Drogerien, Elektronik-, Bau-, Möbel- & Tankstellen-Ketten.
 * `headerOnly: true` verhindert Fehlzuordnungen durch Artikelnamen (z. B. "Müller Milchreis" auf einem REWE-Bon).
 */
const BUILTIN_STORE_MATCHERS = [
  { id: 'hit', name: 'HIT', patterns: [/\bh[ie]t\s+(?:\d{3,4}\b|handels)/i], headerPatterns: [/^\W*HIT\W*$/m] },
  { id: 'rewe', name: 'REWE', patterns: [/\brewe\s*(?:markt|city|center|to\s*go|group|digital)?\b/i] },
  { id: 'edeka', name: 'EDEKA', patterns: [/\bedeka\b/i, /\be[\s-]?center\b/i, /\be[\s-]?neukauf\b/i, /\bmarktkauf\b/i] },
  { id: 'lidl', name: 'Lidl', patterns: [/\blidl\b/i] },
  { id: 'aldi-sued', name: 'ALDI Süd', patterns: [/\baldi\s*s[uü]d\b/i, /\baldi\s*sued\b/i] },
  { id: 'aldi-nord', name: 'ALDI Nord', patterns: [/\baldi\s*nord\b/i, /\baldi\s*einkauf\b/i] },
  { id: 'aldi-sued', name: 'ALDI', patterns: [/\baldi\b/i] },
  { id: 'kaufland', name: 'Kaufland', patterns: [/\bkaufland\b/i] },
  {
    id: 'netto',
    name: 'Netto',
    patterns: [/\bnetto\s*marken/i, /\bnetto[\s-]*online\b/i],
    // „Netto“ steht auf jedem Bon in der Steuertabelle, deshalb nur als eigene Kopfzeile
    headerPatterns: [/^\W*netto\W*$/im]
  },
  { id: 'penny', name: 'Penny', patterns: [/\bpenny[\s-]?markt\b/i, /\bpenny\b/i] },
  {
    id: 'dm',
    name: 'dm',
    patterns: [/\bdm[\s-]{0,2}drog/i, /\bdm\.de\b/i],
    headerPatterns: [/^\s*dm\b/i, /\bdm\s+markt\b/i]
  },
  { id: 'rossmann', name: 'Rossmann', patterns: [/\brossmann\b/i, /\bdirk\s+rossmann\b/i] },
  {
    id: 'norma',
    name: 'Norma',
    patterns: [/\bnorma\s+lebensmittel\b/i, /\bnorma\.de\b/i],
    headerPatterns: [/\bnorma\b/i]
  },
  { id: 'globus', name: 'Globus', patterns: [/\bglobus\b/i] },
  { id: 'tegut', name: 'tegut…', patterns: [/\btegut\b/i] },
  { id: 'mediamarkt', name: 'MediaMarkt', patterns: [/\bmedia[\s-]?markt\b/i] },
  { id: 'saturn', name: 'Saturn', patterns: [/\bsaturn\b/i] },
  { id: 'ikea', name: 'IKEA', patterns: [/\bikea\b/i] },
  { id: 'bauhaus', name: 'Bauhaus', patterns: [/\bbauhaus\b/i] },
  {
    id: 'obi',
    name: 'OBI',
    patterns: [/\bobi\s+(?:baumarkt|gmbh|heimwerkermarkt|ag)\b/i, /\bobi\.de\b/i],
    headerPatterns: [/\bobi\b/i]
  },
  {
    id: 'action',
    name: 'Action',
    patterns: [/\baction\s+deutschland\b/i, /\baction\.com\b/i],
    headerPatterns: [/\baction\b/i]
  },
  {
    id: 'mueller',
    name: 'Müller',
    patterns: [/\bm[uü]ller\s+(?:ltd|drogerie|handels|holding)\b/i, /\bmueller\.de\b/i],
    headerPatterns: [/^\s*m[uü]ller(?:\s|$)/i]
  },
  { id: 'aral', name: 'Aral', patterns: [/\baral\b/i] },
  {
    id: 'shell',
    name: 'Shell',
    patterns: [/\bshell\s+(?:station|deutschland|tankstelle|clubsmart)\b/i, /\bshell\.de\b/i],
    headerPatterns: [/\bshell\b/i]
  }
];

function matchStoreInList(stores, candidateId, candidateName) {
  if (!Array.isArray(stores) || !stores.length) return null;
  if (candidateId) {
    const byId = stores.find((s) => s && s.id === candidateId);
    if (byId) return byId;
  }
  const normName = normalizeTextForMatch(candidateName);
  if (!normName) return null;
  return stores.find((s) => {
    const sNorm = normalizeTextForMatch(s?.name);
    return sNorm && (sNorm === normName || sNorm.startsWith(`${normName} `) || normName.startsWith(`${sNorm} `));
  }) || null;
}

/**
 * Erkennt das Geschäft aus dem Kassenbon-Text (Kopfzeilen zuerst, inkl. benutzerdefinierter Geschäfte).
 */
export function detectReceiptStore(rawText, stores = null) {
  const storeList = Array.isArray(stores) ? stores : getAllStores();
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // „A L D I“ gesperrt gedruckt
  const headerLines = lines.slice(0, 10).map((l) => l.replace(/^\W*((?:\p{Lu} ){2,}\p{Lu})\W*$/u, (_, w) => w.replace(/ /g, '')));
  const headerText = headerLines.join('\n');
  const fullText = lines.join('\n');

  const testScope = (text, isHeader) => {
    // 1. Zuerst eigene/benutzerdefinierte Geschäfte im Header/Text prüfen (spezifischer als Defaults)
    const customStores = storeList
      .filter((s) => s?.custom && s.name && s.name.trim().length >= 2)
      .sort((a, b) => b.name.length - a.name.length);

    for (const cs of customStores) {
      const cleanName = cs.name.trim();
      const pattern = new RegExp(`(?:^|[^a-z0-9äöüß])${escapeRegex(cleanName)}(?:$|[^a-z0-9äöüß])`, 'i');
      if (pattern.test(text)) {
        return { storeId: cs.id, storeName: cs.name, storeMatchedInList: true };
      }
    }

    // 2. Eingebaute deutsche Ketten prüfen
    for (const matcher of BUILTIN_STORE_MATCHERS) {
      const patterns = isHeader && matcher.headerPatterns
        ? [...matcher.patterns, ...matcher.headerPatterns]
        : matcher.patterns;

      if (patterns.some((re) => re.test(text))) {
        const listHit = matchStoreInList(storeList, matcher.id, matcher.name);
        if (listHit) {
          return { storeId: listHit.id, storeName: listHit.name, storeMatchedInList: true };
        }
        return { storeId: '', storeName: matcher.name, storeMatchedInList: false };
      }
    }

    // 3. Übrige Geschäfte nur in der Kopfzeile, dort steht der Name des Ladens
    if (isHeader) {
      const known = new Set(BUILTIN_STORE_MATCHERS.map((m) => m.id));
      for (const s of DEFAULT_STORES) {
        if (s.common || known.has(s.id)) continue;
        const pattern = new RegExp(`(?:^|[^a-z0-9äöüß])${escapeRegex(s.name)}(?:$|[^a-z0-9äöüß])`, 'im');
        if (pattern.test(text)) return { storeId: s.id, storeName: s.name, storeMatchedInList: true };
      }
    }

    return null;
  };

  // Kopfzeilen priorisieren (z. B. REWE oben statt "PAYBACK bei dm/Aral" im Fußtext)
  const headerMatch = testScope(headerText, true);
  if (headerMatch) return headerMatch;

  const fullMatch = testScope(fullText, false);
  if (fullMatch) return fullMatch;

  return { storeId: '', storeName: '', storeMatchedInList: false };
}

/**
 * Validiert und formatiert ein erkanntes Kalenderdatum nach ISO YYYY-MM-DD.
 */
function buildValidatedISODate(year, month, day, maxYear) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 2015 || year > maxYear) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Erkennt das Kaufdatum aus einem deutschen Kassenbon (DD.MM.YYYY, DD.MM.YY oder TSE YYYY-MM-DD).
 */
export function detectReceiptDate(rawText, fallbackDate = null) {
  const defaultIso = fallbackDate || toLocalISODate(new Date());
  const maxYear = new Date().getFullYear() + 2;
  const lines = String(rawText || '').split(/\r?\n/);

  const candidates = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Coupon-/MHD-Ablaufdaten wie "gültig bis 31.12.2027" abwerten
    const isExpiryLine = /\b(?:g[uü]ltig\s*bis|einl[oö]sbar\s*bis|mhd|verwendbar\s*bis|ablauf)\b/i.test(line);
    const hasDateHint = /\b(?:datum|date|zeit|uhr|bon|kasse|beleg|tse|transaktion)\b/i.test(line)
      || /\b\d{1,2}:\d{2}\b/.test(line);

    // 1. DD.MM.YYYY oder DD.MM.YY (auch mit OCR-Typo , oder / statt .)
    const dmyRe = /(?:^|[^\d])(\d{1,2})\s*[.,/]\s*(\d{1,2})\s*[.,/]\s*(\d{2,4})(?!\d)/g;
    let m;
    while ((m = dmyRe.exec(line)) !== null) {
      const day = parseInt(m[1], 10);
      const month = parseInt(m[2], 10);
      let year = parseInt(m[3], 10);
      if (m[3].length === 2) {
        year += year >= 70 ? 1900 : 2000;
      } else if (m[3].length !== 4) {
        continue;
      }
      const iso = buildValidatedISODate(year, month, day, maxYear);
      if (!iso) continue;
      let priority = 10;
      if (m[3].length === 4) priority += 5;
      if (hasDateHint) priority += 12;
      if (isExpiryLine) priority -= 25;
      candidates.push({ iso, priority });
    }

    // 2. ISO-Datum aus TSE-Zeitstempel (z. B. 2026-12-24T14:32:10)
    const isoRe = /(?:^|[^\d])(20\d{2})-(\d{2})-(\d{2})(?!\d)/g;
    while ((m = isoRe.exec(line)) !== null) {
      const iso = buildValidatedISODate(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), maxYear);
      if (!iso) continue;
      let priority = 14;
      if (hasDateHint) priority += 10;
      if (isExpiryLine) priority -= 25;
      candidates.push({ iso, priority });
    }
  }

  if (!candidates.length) {
    return { date: defaultIso, dateDetected: false };
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return { date: candidates[0].iso, dateDetected: true };
}

// --- Zeilen-Klassifikation (Summen, Rauschen, Rabatte, Mengen, Positionen) ---

// Markiert das Ende der Artikelliste (Gesamtsumme / Zahlung)
// Verhindert Fehlmatch bei Artikelnamen wie "TOTAL REPAIR SHAMPOO" oder "BARILLA SPAGHETTI"
const RECEIPT_TOTAL_LINE_RE =
  /^\s*(?:zu\s*zahlen|gesamt(?:betrag|summe|preis)?|summe(?:\s*(?:eur|€|brutto|netto))?|endbetrag|endpreis|rechnungsbetrag|total(?:\s*(?:eur|€))?|betrag\s*(?:eur|€))(?:\s*[:=]?\s*(?:eur|€)?\s*[-−–—]?\d|\s*$)/i;

// Zahlungszeilen (beenden nach bereits gelesenen Artikeln den Artikelbereich)
const PAYMENT_LINE_RE =
  /^\W*(?:geg\.|(?:ec[\s-]?(?:karte|cash)|(?:debit\s*)?master\s?(?:card)?\s*:?|geg\s+|girocard|kartenzahlung|kreditkarte|debitkarte|mastercard|maestro|v[\s-]?pay|amex|apple\s*pay|google\s*pay|kontaktlos|barzahlung|gegeben|erhalten|r[uü]ckgeld|wechselgeld|restgeld|zahlung|bezahlt|zur[uü]ck|gutschein\s*einl[oö]sung?)(?=\W|$)|(?:bar|karte|visa)(?:\s*(?:eur|€))?(?:\s*[:=]?\s*\d|\s*$))/i;

// Zwischensumme (überspringen, aber Artikelliste NICHT beenden!)
const SUBTOTAL_LINE_RE = /^\s*(?:zwischensumme|subtotal|teilsumme|posten|anzahl\s*artikel|barverkauf)\b/i;

// Allgemeine Rausch-, Kopf-, Steuer- und TSE-Zeilen
const NOISE_LINE_RE =
  /(?:https?:\/\/|\bwww\.|\S+@\S+\.\S+|\b(?:mwst|mehrwertsteuer|ust[\s-]?id|ust\.|steuer(?:satz|nr|nummer)?|netto(?:\s*betrag)?|brutto(?:\s*betrag)?|tse(?:[\s-]?(?:signatur|serien|transaktion|start|ende|nr|id|pr[uü]f))?|transaktions[\s-]?nr|signatur(?:z[aä]hler)?|seriennummer|pr[uü]fwert|kasse(?:n[\s-]?nr)?|bediener|kassierer|datum|uhrzeit|bon[\s-]?nr|beleg[\s-]?nr|quittung|filiale|markt[\s-]?nr|tel(?:efon)?\.?|fax|vielen\s+dank|danke\s+f[uü]r|auf\s+wiedersehen|sch[oö]nen\s+tag|payback|deutschlandcard|treuepunkte|punkte(?:stand)?|sammelpunkte|kundenkarte|iban|bic|karten[\s-]?pan|aid[\s:]+[a-f0-9]{6,}|vu[\s-]?nummer|terminal[\s-]?id|trace[\s-]?nr|autorisierung|genehmigungs[\s-]?nr|kundenbeleg|h[aä]ndlerbeleg|e[\s-]?bon|[oö]ffnungszeiten|art\.?[\s-]?nr\.?|artikel[\s-]?nr|plu[\s-]?nr|ean[\s-]?nr|gtin|preisvorteil\s*gesamt|sie\s+haben\s+.*gespart|ihre\s+ersparnis|ersparnis\s+gesamt|gespart\s+gesamt)\b)/i;

const COMPANY_OR_ADDRESS_RE =
  /\b(?:gmbh|ohg|co\.?\s*kg|mbh|kgaa|e\.?\s*k\.?|se\s*&\s*co|str\.|stra[sß]e|platz|allee|weg\s+\d|d-\d{5})\b|^\s*\d{5}\s+[a-zäöüß]/i;

const VAT_TABLE_ROW_RE =
  /^\s*(?:[a-z12]\s*[=:]?\s*)?\d{1,2}[.,]\d{1,2}\s*%(?!\s*[a-zäöü]{3})/i;

const DISCOUNT_LABEL_RE =
  /\b(?:rabatt|mwst\W{0,3}(?:senkung|rabatt|vor\w+)|aktion(?:s[\s-]?rabatt|s[\s-]?preis|snachlass)?|coupon|preisnachlass|nachlass|sonderpreis|sparpreis|sofortrabatt|app[\s-]?rabatt|kundenrabatt|mitarbeiterrabatt|mhd[\s-]?rabatt|reduziert|einsparung|vorteil|angebot|bonus|lidl\s*plus|rewe\s*bonus|penny\s*app|kaufland\s*card|aldi\s*aktion|rossmann\s*app|dm[\s-]?coupon|%\s*rabatt|%\s*nachlass)\b/i;

// Steht so ein Wort in der Zeile, ist es ein Abzug, auch wenn das Minus auf dem Foto nicht lesbar war
const SURE_DISCOUNT_RE = /(?:mwst\W{0,3}(?:senkung|vor\w+)|rabatt|nachlass|coupon|preisvorteil|app[\s-]?(?:vorteil|gutschein)|plus[\s-]?(?:vorteil|gutschein))\b/i;

// Gilt für den ganzen Einkauf, nicht für den Artikel darüber
const BASKET_DISCOUNT_RE = /mwst|auf\s+alle|gutschein|einkauf|warenkorb|gesamt/i;

// „Gesamter Preisvorteil 2,97“, „Sie haben 2,97 EUR gespart“: sagt nur, wie viel alle Rabatte zusammen sind
const SAVED_SUM_RE = /gesamt\w*\s*(?:preis)?(?:vorteil|rabatt|ersparnis)|(?:preisvorteil|ersparnis|rabatte?)\s*(?:ins)?gesamt|gespart|ihre\s+ersparnis/i;

// Nach Gutscheinen steht unter der Summe oft noch einmal, was wirklich zu zahlen war
const FINAL_TOTAL_RE = /^\s*(?:zu\s*zahlen|endbetrag|endpreis|endsumme|rechnungsbetrag|restbetrag|noch\s*zu\s*zahlen)/i;

const DEPOSIT_RETURN_RE =
  /\b(?:leergut|pfandbon|pfandr[uü]ckgabe|pfand\s*r[uü]ck|einweg\s*r[uü]ck|mehrweg\s*r[uü]ck|flaschenr[uü]ck|automat)\b/i;

const PFAND_ITEM_RE = /^\s*(?:einweg|mehrweg|kasten|flaschen|dpg)?\s*pfand\b/i;

const STORNO_RE = /\b(?:storno|storniert|korrektur)\b/i;

/** Wie viele Buchstaben sich unterscheiden. */
function letterDistance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/**
 * Erkennt die Summenzeile auch dann, wenn das Wort falsch gelesen wurde. Kassen drucken „SUMME“ gern
 * fett oder doppelt breit, und daraus wird dann „SEMME EUR“ oder „SHE EUR“.
 */
function isTotalLabel(label, price, sumSoFar, itemCount, onlyWithCurrency = false) {
  const words = String(label).replace(/[([|]\s*\d+\s*[)\]|]?/g, ' ').replace(/^\W*\d{1,3}\s+(?=total|summe)/i, '')
    .split(/[^\p{L}]+/u).filter(Boolean).map((w) => w.toLowerCase());
  const currency = words.length > 1 && /\s(?:eur|euro|er|fr|ewr|elr|für)\W*$/i.test(label) && !/\d/.test(label);
  while (words.length > 1 && /^(?:eur|euro|er|fr|ewr|elr|für|in|u|i)$/.test(words[words.length - 1])) words.pop();
  const word = words.join('');
  if (!word || /^zwi/.test(word)) return false;
  if (/^(?:eur|euro)$/.test(word)) return itemCount > 0 && Math.abs(price - sumSoFar) < 0.005;
  if (['summe', 'total', 'endsumme', 'gesamtbetrag', 'gesamtsumme', 'zuzahlen'].some((w) => letterDistance(word, w) <= (w.length > 6 ? 2 : 1)) || words.includes('summe')) return true;
  if (!itemCount) return false;
  if (currency && words.length === 1 && !/pfand|rabatt|bon|coupon/.test(word)) return true;
  // Genau so viel wie alles darüber zusammen: Das ist die Summe, egal wie das Wort gelesen wurde
  return (itemCount > 1 || onlyWithCurrency) && Math.abs(price - sumSoFar) < 0.005;
}

/**
 * Parst eine deutsche Zahl (inkl. Tausenderpunkt "1.299,00" und OCR-Punkt "1.99").
 */
function parseGermanPriceToken(token) {
  if (!token) return null;
  let cleaned = String(token).trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  let negative = false;
  if (cleaned.startsWith('-') || cleaned.startsWith('−') || cleaned.startsWith('–') || cleaned.startsWith('—')) {
    negative = true;
    cleaned = cleaned.slice(1).trim();
  }
  if (cleaned.endsWith('-') || cleaned.endsWith('−') || cleaned.endsWith('–')) {
    negative = true;
    cleaned = cleaned.slice(0, -1).trim();
  }

  // Tausenderpunkt "1.299,00" -> "1299.00"
  if (/^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    cleaned = cleaned.replace(',', '.');
  }

  if (!/^\d+\.\d{2}$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num > 50000) return null;
  return negative ? -num : num;
}

const TRAILING_PRICE_RE =
  /^(.*?)(?:^|[\s€„“”"'‘’|])((?:[-−–—]\s?€?\s?|€\s?[-−–—]?\s?)?(?:\d{1,3}(?:\.\d{3})+|\d{1,5})\s?[.,]\s?\d{2}(?!\d)\s?[-−–—]?)(?:[.,](?=\s*[A-Z]))?(?:\s*(?:EURO?|€|EWR|ER)(?![a-zäöü]))?(?:\s*([A-Za-z]{1,2}\*?|\d{1,2}|[&*#%])(?:\s+[A-Zx])?)?(?:\s*[^\p{L}\d\s%.:]{1,2})*\s*$/u;

// „1,50 L“ ist eine Menge und „19,00 %“ ein Steuersatz, kein Preis
const NOT_A_TAX_FLAG_RE = /^(?:l|ml|cl|g|kg|gr|x|m|cm|mm|%|L|KG)$/;

/**
 * Preis, bei dem ein Zeichen fehlt oder falsch ist: „0,9% C“, „6,128 F“ (das B klebt als 8 daran), „2,7“, „„99“.
 * `digits` ist das Muster in Cent, ein Punkt steht für die unlesbare Ziffer.
 */
function extractDamagedPrice(line) {
  const text = String(line || '').trim();
  const end = String.raw`(?:\s+[A-Za-z\d]{1,2})?(?:\s+[A-Z])?\W{0,3}$`;
  let m = text.match(new RegExp(String.raw`^(.*\s)(\d{1,3})\s?[.,]\s?(\d)(\d)(\d)\d?${end}`));
  if (m && !/\d\s*(?:kg|g|l|x)\W*$/i.test(text)) return { prefix: m[1].trim(), price: Number(`${m[2]}.${m[3]}${m[4]}`), digits: `${m[2]}(?:${m[3]}${m[4]}|${m[3]}${m[5]}|${m[4]}${m[5]})`, sure: true };
  // „3:29“ oder „3-00“: das Komma falsch gelesen
  m = text.match(new RegExp(String.raw`^(.*\p{L}.*\s{2,})(\d{1,3})\s?[:;-](\d\d)${end}`, 'u'));
  if (m && !/uhr|zeit/i.test(text)) return { prefix: m[1].trim(), price: Number(`${m[2]}.${m[3]}`), digits: `${m[2]}${m[3]}`, sure: true };
  m = text.match(new RegExp(String.raw`^(.*\s{2,}|\d{6,}\s+\d?\s*)(\d{1,3})\s?[.,]\s?(\d)[%$?&)]?${end}`));
  if (m) return { prefix: m[1].trim(), price: Number(`${m[2]}.${m[3]}9`), digits: `${m[2]}(?:${m[3]}.|.${m[3]})` };
  m = text.match(new RegExp(String.raw`^(.*\p{L}.*\s{2,})[„,.(‚]\s?(\d\d)${end}`, 'u'));
  if (m) return { prefix: m[1].trim(), price: Number(`0.${m[2]}`), digits: `.*${m[2]}` };
  return null;
}

/**
 * Extrahiert einen Preis am Zeilenende (inkl. optionalem führendem/nachgestelltem Minus, EUR/€ und Steuerkennzeichen A/B/1/2).
 */
function extractTrailingPrice(line) {
  // Kein Preis, wenn die Zeile mit einem Prozentwert oder einer Gewichtseinheit endet
  const trimmed = String(line || '').trim();
  if (!trimmed) return null;

  // Preis am Zeilenende: optionales Minus, Ziffern mit , oder . und genau 2 Nachkommastellen, optional
  // nachgestelltes Minus, EUR/€ und Steuerkennzeichen. Das Kennzeichen liest die Texterkennung oft falsch
  // („8“ statt „B“) oder ohne Abstand („0,75A“), dahinter bleiben manchmal Flecken vom Papierrand.
  const m = trimmed.match(TRAILING_PRICE_RE);
  if (!m || NOT_A_TAX_FLAG_RE.test(m[3] || '')) return null;

  const prefix = m[1].replace(/[\s€]+$/, '');
  const rawPrice = m[2].replace('€', '');
  const taxFlag = /^[A-Da-d12]$/.test(m[3] || '') ? m[3].toUpperCase() : '';

  // Datum (z. B. 24.12.26) oder Uhrzeit am Ende nicht als Preis missverstehen
  if (/(?:^|\s)\d{1,2}\.$/.test(prefix) || /^[\d\s.]+\.$/.test(prefix)) return null;

  const price = parseGermanPriceToken(rawPrice);
  if (price === null) return null;

  return {
    prefix,
    price,
    taxFlag,
    rawPrice: rawPrice.trim()
  };
}

/**
 * Prüft auf reine Mengenzeile ohne Gesamtpreis (z. B. "2 x 1,49" oder "3 Stk x 0,99 EUR").
 */
function parseStandaloneQuantityLine(line) {
  const m = String(line || '')
    .trim()
    .match(/^(\d{1,2})\s*(?:stk\.?|st\.?|st[uü]ck|x|×|\*)?\s*(?:x|×|\*|à|a|je|@)\s*(\d{1,4}\s*[.,]\s*\d{2})(?:\s*(?:EUR|€))?\s*$/i);
  if (!m) return null;

  const quantity = parseInt(m[1], 10);
  const unitPrice = parseGermanPriceToken(m[2]);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99 || unitPrice === null || unitPrice <= 0) {
    return null;
  }
  return { quantity, unitPrice };
}

/**
 * Prüft auf Mengenzeile MIT Gesamtpreis (REWE/EDEKA-Stil nach Namenszeile):
 * z. B. "2 Stk x 1,49   2,98 B" oder "2 x 1,49   2,98 B"
 */
function parseQuantityWithTotalLine(line) {
  const trailing = extractTrailingPrice(line);
  if (!trailing || trailing.price <= 0) return null;

  const qtyMatch = trailing.prefix.match(
    /^(\d{1,2})(?:[.,]0{3})?\s*(?:stk\.?|st\.?|st[uü]ck)?\s*(?:x|×|\*|à|a|je)\s*(\d{1,4}\s*[.,]\s*\d{2})(?:\s*(?:EUR|€)(?:\/stk\.?)?)?\s*$/i
  );
  if (!qtyMatch) return null;

  const quantity = parseInt(qtyMatch[1], 10);
  const unitPrice = parseGermanPriceToken(qtyMatch[2]);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99 || unitPrice === null || unitPrice <= 0) {
    return null;
  }
  return {
    quantity,
    unitPrice,
    totalPrice: trailing.price,
    taxFlag: trailing.taxFlag
  };
}

/**
 * Prüft auf Gewichtszeile MIT Gesamtpreis (z. B. "0,842 kg x 2,29 EUR/kg   1,93 B").
 */
function parseWeightWithTotalLine(line) {
  const trailing = extractTrailingPrice(line);
  if (!trailing || trailing.price <= 0) return null;

  const weightMatch = trailing.prefix.match(
    /^(\d{1,3}[.,]\d{1,3})\s*(?:kg|g|l)\s*(?:x|×|\*|à|a)\s*(\d{1,4}\s*[.,]\s*\d{2})(?:\s*(?:EUR|€)(?:\/(?:kg|g|l))?)?\s*$/i
  );
  if (!weightMatch) return null;

  return {
    weightLabel: `${weightMatch[1]} kg`,
    totalPrice: trailing.price,
    taxFlag: trailing.taxFlag
  };
}

/**
 * Bereinigt Artikelnamen auf Kassenbons (entfernt führende Artikelnummern, Sonderzeichen-Rauschen etc.).
 */
function cleanReceiptItemName(rawPrefix) {
  let text = String(rawPrefix || '').trim();
  let inlineBarcode = '';

  // Führende EAN-8/EAN-13 oder lange Artikelnummer entfernen (EAN behalten!)
  const leadingCode = text.match(/^(\d{6,14})\s+(.+)$/);
  if (leadingCode) {
    if (leadingCode[1].length === 8 || leadingCode[1].length === 13) {
      inlineBarcode = leadingCode[1];
    }
    text = leadingCode[2].trim();
  }

  // HIT: Nummer hinter dem Namen, „Leinsamen 4104420218949 3“ oder „Mutti Passata (563)“
  const trailingCode = text.match(/^(.*\p{L}.*?)\s*-?\s*(\d[\dA-Z]{3,13})\s+\d(?:\s+[A-Z]{1,2})?[\s,]*$/u);
  if (trailingCode) {
    text = trailingCode[1];
    if (/^\d{13}$/.test(trailingCode[2])) inlineBarcode = trailingCode[2];
  }
  text = text.replace(/\s*[([{]\d{3}[)\]}]$/, '');

  // Führendes/nachgestelltes Rauschen entfernen
  text = text
    .replace(/^[*•·_|:;,+\-–—‘’'“”„\"»«{}\s]+/, '')
    .replace(/[*•·_|:;,+\-–—‘’'“”„\"»«{}\s]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { text, inlineBarcode };
}

/**
 * Erweitert häufige deutsche Kassenbon-Abkürzungen ausschließlich für `detectCategory`,
 * damit auch stark gekürzte Bonzeilen (z. B. "G&G H-MLC 1,5%", "JA! TOIL.PAP") zuverlässig kategorisiert werden.
 */
const RECEIPT_ABBREV_EXPANSIONS = [
  [/\bh[\s-]?mlc\b/gi, 'h-milch'],
  [/\bvollm\.?\b/gi, 'vollmilch'],
  [/\bfrischk\.?\b/gi, 'frischkäse'],
  [/\bbr[oö]t\.?\b/gi, 'brötchen'],
  [/\bhackfl\.?\b/gi, 'hackfleisch'],
  [/\bh[aä]hnch\.?\b/gi, 'hähnchen'],
  [/\bgefl\.?\b/gi, 'geflügel'],
  [/\btoil\.?\s*pap\.?\b/gi, 'toilettenpapier'],
  [/\bk[uü]ch\.?\s*rol\.?\b/gi, 'küchenrolle'],
  [/\bsp[uü]lm\.?\b/gi, 'spülmittel'],
  [/\bwaschm\.?\b/gi, 'waschmittel'],
  [/\bduschg\.?\b/gi, 'duschgel'],
  [/\bzahnp\.?\b/gi, 'zahnpasta'],
  [/\bshamp\.?\b/gi, 'shampoo'],
  [/\bmin\.?\s*wass\.?\b/gi, 'mineralwasser'],
  [/\bo[\s-]?saft\b/gi, 'orangensaft'],
  [/\ba[\s-]?saft\b/gi, 'apfelsaft'],
  [/\bschok\.?\b/gi, 'schokolade'],
  [/\bkart\.?\b/gi, 'kartoffel'],
  [/\btom\.?\b/gi, 'tomate'],
  [/\bban\.?\b/gi, 'banane'],
  [/\bapf\.?\b/gi, 'apfel'],
  [/\bzwieb\.?\b/gi, 'zwiebel'],
  [/\bbutterk\.?\b/gi, 'butter'],
  [/\bjogh\.?\b/gi, 'joghurt'],
  [/\bspeiseq\.?\b/gi, 'quark'],
  [/\bkaff\.?\b/gi, 'kaffee'],
  [/\bhaferdr\.?\b/gi, 'haferdrink']
];

function expandReceiptAbbreviationsForDetection(name) {
  let out = String(name || '');
  for (const [re, replacement] of RECEIPT_ABBREV_EXPANSIONS) {
    out = out.replace(re, replacement);
  }
  return out;
}

/**
 * Erzeugt ein vollständiges Skontio-Bon-Item inkl. Abkürzungsgedächtnis & Kategorie-Erkennung.
 */
function buildParsedItem({
  rawName,
  quantity = 1,
  unitNormalPrice,
  totalNormalPrice,
  taxFlag = '',
  inlineBarcode = '',
  findAliasFn,
  getProductFn
}) {
  const safeQty = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));
  const cleanTotalNormal = roundMoney(Math.max(0, totalNormalPrice));
  const cleanUnitNormal = Number.isFinite(unitNormalPrice) && unitNormalPrice > 0
    ? roundMoney(unitNormalPrice)
    : roundMoney(cleanTotalNormal / safeQty);

  // 1. Zuerst lokales Abkürzungsgedächtnis prüfen
  const alias = typeof findAliasFn === 'function' ? findAliasFn(rawName) : null;

  let displayName = calmCapitals(rawName);
  let barcode = inlineBarcode || '';
  let categoryId = '';
  let subcategoryId = '';
  let imageUrl = '';
  let fromAlias = false;
  let aliasScore = 0;

  if (alias) {
    fromAlias = true;
    aliasScore = Number.isFinite(alias.score) ? alias.score : 1;
    displayName = alias.name || rawName;
    if (alias.barcode) barcode = alias.barcode;
    if (alias.categoryId) categoryId = alias.categoryId;
    if (alias.subcategoryId) subcategoryId = alias.subcategoryId;
  }

  // 2. Falls Barcode verknüpft ist, gespeichertes Produkt aus lokalem Katalog anreichern
  if (barcode && typeof getProductFn === 'function') {
    const prod = getProductFn(barcode);
    if (prod) {
      if (!fromAlias && prod.name) displayName = prod.name;
      if (!categoryId && prod.categoryId) categoryId = prod.categoryId;
      if (!subcategoryId && prod.subcategoryId) subcategoryId = prod.subcategoryId;
      if (prod.imageUrl) imageUrl = prod.imageUrl;
    }
  }

  // 3. Falls noch keine Kategorie feststeht, automatisch per detectCategory bestimmen
  if (!categoryId) {
    let detected = detectCategory({ name: displayName });
    if (!detected.matched) {
      const expanded = expandReceiptAbbreviationsForDetection(displayName);
      if (expanded !== displayName) {
        detected = detectCategory({ name: expanded });
      }
    }
    if (!detected.matched && rawName !== displayName) {
      detected = detectCategory({ name: expandReceiptAbbreviationsForDetection(rawName) });
    }
    categoryId = detected.categoryId;
    subcategoryId = detected.subcategoryId;
  }

  return {
    rawName,
    name: displayName,
    quantity: safeQty,
    unitNormalPrice: cleanUnitNormal,
    unitFinalPrice: cleanUnitNormal,
    normalPrice: cleanTotalNormal,
    finalPrice: cleanTotalNormal,
    totalNormalPrice: cleanTotalNormal,
    totalFinalPrice: cleanTotalNormal,
    discountPercent: 0,
    savings: 0,
    totalSavings: 0,
    discountNote: '',
    categoryId,
    subcategoryId,
    barcode,
    imageUrl,
    fromAlias,
    aliasScore,
    taxFlag,
    included: true
  };
}

/**
 * Wendet eine negative Rabatt-/Aktions-/Coupon-Zeile auf ein bereits erkanntes Produkt an.
 */
function applyDiscountToItem(item, discountAbs, label = '') {
  const addDiscount = roundMoney(Math.max(0, discountAbs));
  const totalSavings = roundMoney(Math.min(item.totalNormalPrice, item.totalSavings + addDiscount));
  const totalFinalPrice = roundMoney(Math.max(0, item.totalNormalPrice - totalSavings));
  const unitFinalPrice = roundMoney(totalFinalPrice / item.quantity);
  const discountPercent = item.totalNormalPrice > 0
    ? Math.min(100, Math.max(0, roundPercent((totalSavings / item.totalNormalPrice) * 100)))
    : 0;

  item.totalSavings = totalSavings;
  item.savings = totalSavings;
  item.totalFinalPrice = totalFinalPrice;
  item.finalPrice = totalFinalPrice;
  item.unitFinalPrice = unitFinalPrice;
  item.discountPercent = discountPercent;

  const cleanLabel = String(label || '').trim();
  if (cleanLabel) {
    item.discountNote = item.discountNote ? `${item.discountNote} + ${cleanLabel}` : cleanLabel;
  }
}

/** Verteilt einen Rabatt auf den ganzen Einkauf im Verhältnis der Preise, auf den Cent genau. */
export function spreadBasketDiscount(items, amount, label) {
  const shares = splitDiscount(items.map((it) => it.totalFinalPrice), amount);
  if (!shares) return false;
  items.forEach((item, i) => { if (shares[i] > 0) applyDiscountToItem(item, shares[i], label); });
  return true;
}

// Ziffern, die auf Kassenbons gern verwechselt werden
const LOOKALIKES = { 0: '8 6 9', 1: '7', 3: '8', 5: '6', 6: '0 8 5', 7: '1', 8: '0 3 6 9', 9: '0 8' };
const cents = (euro) => Math.round(euro * 100);

/** Andere Preise, die mit einer verwechselten Ziffer genauso aussähen (in Cent). */
function lookalikePrices(price) {
  const text = String(cents(price)).padStart(3, '0');
  return [...text].flatMap((digit, i) => (LOOKALIKES[digit] || '').split(' ').filter(Boolean)
    .map((other) => Number(text.slice(0, i) + other + text.slice(i + 1))))
    .concat(text.length === 4 && text[0] === '1' ? [Number(text.slice(1))] : [])
    .filter((value) => value > 0);
}

function correctPrice(item, newCents) {
  item.priceReadAs = item.totalNormalPrice;
  const saved = item.totalSavings;
  item.totalNormalPrice = newCents / 100;
  item.normalPrice = item.totalNormalPrice;
  item.totalFinalPrice = roundMoney(item.totalNormalPrice - saved);
  item.finalPrice = item.totalFinalPrice;
  item.unitNormalPrice = roundMoney(item.totalNormalPrice / item.quantity);
  item.unitFinalPrice = roundMoney(item.totalFinalPrice / item.quantity);
  item.discountPercent = saved > 0 ? roundPercent((saved / item.totalNormalPrice) * 100) : 0;
}

/**
 * Die Artikel ergeben nicht die Summe auf dem Bon: Sucht verwechselte Ziffern, mit denen es genau aufgeht.
 * Geändert wird nur, wenn es genau eine Lösung gibt. Sonst werden verdächtige Preise zum Prüfen markiert.
 */
export function repairPrices(items, wrongBy, lastPrice = () => null) {
  let diff = cents(wrongBy);
  // Bei mehreren Stück passt Stückpreis mal Menge schon zusammen
  const open = items.filter((it) => it.quantity === 1);
  const unclear = items.filter((it) => it.priceDigits);
  const settle = () => unclear.forEach((it) => { it.priceDoubt = false; });
  if (!diff) { settle(); return true; }
  // 0. In höchstens zwei Preisen war eine Ziffer nicht lesbar: Die Summe sagt, welche es ist
  if (unclear.length && unclear.length <= 2) {
    const options = (it) => {
      const re = new RegExp(`^${it.priceDigits}$`);
      const max = Math.max(1000, cents(it.totalNormalPrice) + 100);
      const found = [];
      for (let v = 1; v < max; v += 1) if (re.test(String(v).padStart(3, '0'))) found.push(v);
      return found;
    };
    const [a, b] = unclear;
    const target = unclear.reduce((acc, it) => acc + cents(it.totalNormalPrice), 0) - diff;
    const solve = (goal) => (b
      ? options(a).flatMap((x) => options(b).filter((y) => x + y === goal).map((y) => [x, y]))
      : options(a).filter((x) => x === goal).map((x) => [x]));
    let found = solve(target);
    // Zusätzlich eine 1 zu viel davor: „EH 14,37“ statt „EH 4,37“
    const tens = open.filter((it) => !it.priceDigits && it.totalNormalPrice >= 10 && it.totalNormalPrice < 20);
    if (!found.length && tens.length === 1) {
      found = solve(target + 1000);
      if (found.length === 1) correctPrice(tens[0], cents(tens[0].totalNormalPrice) - 1000);
    }
    if (found.length === 1) {
      unclear.forEach((it, i) => { correctPrice(it, found[0][i]); delete it.priceReadAs; });
      settle();
      return true;
    }
  }
  const canBe = (it, value) => value >= cents(it.totalSavings);

  // 1. Früher schon gekauft: Der alte Preis unterscheidet sich nur in einer Ziffer und bringt die Summe näher
  for (const item of open) {
    const before = lastPrice(item.name);
    const step = before ? cents(item.totalNormalPrice) - cents(before) : 0;
    if (step && canBe(item, cents(before)) && lookalikePrices(item.totalNormalPrice).includes(cents(before)) && Math.abs(diff - step) < Math.abs(diff)) {
      correctPrice(item, cents(before));
      diff -= step;
    }
  }
  if (!diff) return true;

  // 2. Eine einzige falsche Ziffer
  const singles = open.flatMap((item) => [...new Set(lookalikePrices(item.totalNormalPrice))]
    .filter((value) => canBe(item, value) && cents(item.totalNormalPrice) - value === diff)
    .map((value) => [[item, value]]));

  // 3. Mehrere Nullen vor dem Komma, die als 8, 6 oder 9 gelesen wurden
  const zeros = open.filter((it) => /^[689]\d\d$/.test(String(cents(it.totalNormalPrice))))
    .map((it) => [it, cents(it.totalNormalPrice) % 100])
    .filter(([it, value]) => value > 0 && canBe(it, value));
  const sets = [];
  const search = (start, left, chosen) => {
    if (!left && chosen.length > 1) sets.push(chosen);
    if (left <= 0 || sets.length > 1) return;
    for (let i = start; i < zeros.length; i += 1) {
      const [it, value] = zeros[i];
      search(i + 1, left - (cents(it.totalNormalPrice) - value), [...chosen, zeros[i]]);
    }
  };
  if (zeros.length <= 16) search(0, diff, []);

  const solutions = singles.length ? singles : sets;
  if (solutions.length === 1) {
    solutions[0].forEach(([item, value]) => correctPrice(item, value));
    return true;
  }
  (solutions.length ? solutions.flat().map(([item]) => item) : diff > 0 ? zeros.map(([item]) => item) : [])
    .forEach((item) => { item.priceDoubt = true; });
  return false;
}

/** Was dieser Artikel beim letzten Einkauf gekostet hat. */
function lastPaidNormalPrice(name) {
  const wanted = normalizeTextForMatch(name);
  const entry = getEntries().find((e) => normalizeTextForMatch(e.name) === wanted);
  return entry?.unitNormalPrice > 0 ? entry.unitNormalPrice : null;
}

/** „KERRYGOLD BUTTER“ -> „Kerrygold Butter“. Kurze Kürzel wie „G&G“ bleiben stehen. */
function calmCapitals(name) {
  if (/\p{Ll}{2}/u.test(name)) return name;
  return name.replace(/\p{L}+/gu, (word) => (word.length > 3 || /^(BIO|EIS|TEE)$/.test(word)
    ? word[0] + word.slice(1).toLowerCase()
    : word));
}

function isLikelyCandidateNameLine(line) {
  const s = String(line || '').trim();
  if (s.length < 2 || s.length > 64) return false;
  if (!/[a-zäöüß]{2,}/i.test(s)) return false;
  if (NOISE_LINE_RE.test(s) || COMPANY_OR_ADDRESS_RE.test(s) || VAT_TABLE_ROW_RE.test(s)) return false;
  if (RECEIPT_TOTAL_LINE_RE.test(s) || PAYMENT_LINE_RE.test(s) || SUBTOTAL_LINE_RE.test(s)) return false;
  if (DEPOSIT_RETURN_RE.test(s) || STORNO_RE.test(s)) return false;
  // Reine Datums-/Uhrzeit-/Trennlinien ausschließen
  if (/^[\d\s.,:/\-=*_#]+$/.test(s)) return false;
  return true;
}

/**
 * Parst erkannten deutschen Kassenbon-Text offline in strukturierte Positionen.
 * Exportiert für direkte Offline-Unit-Tests ohne Bilddateien.
 *
 * @param {string} rawText
 * @param {{
 *   stores?: Array<{id: string, name: string, custom?: boolean}>,
 *   findAlias?: typeof findReceiptAlias,
 *   getProduct?: typeof getProductByBarcode,
 *   today?: string
 * }} [options]
 */
export function parseGermanReceiptText(rawText, options = {}) {
  const text = String(rawText || '');
  const stores = Array.isArray(options.stores) ? options.stores : getAllStores();
  const findAliasFn = typeof options.findAlias === 'function' ? options.findAlias : findReceiptAlias;
  const getProductFn = typeof options.getProduct === 'function' ? options.getProduct : getProductByBarcode;

  const storeInfo = detectReceiptStore(text, stores);
  const dateInfo = detectReceiptDate(text, options.today || null);
  const lastPriceFn = typeof options.lastPrice === 'function' ? options.lastPrice : lastPaidNormalPrice;

  const lines = text
    .split(/\r?\n/)
    // Flecken und Papierkanten, die als Strich oder Anführungszeichen gelesen wurden
    .map((l) => l.replace(/\t+/g, '  ').replace(/^[„\s]+(?=[\p{L}\d])/u, '').replace(/(^|\s)[‘’'“”|‚;]+(?=\s*[\p{L}\d])/gu, '$1').replace(/\s[|;}\]]+\s*$/, '').trim())
    .filter(Boolean);

  const items = [];
  const basketDiscounts = [];
  let receiptTotal = null;
  let reachedFooter = false;
  let depositReturn = 0;
  let savedSum = 0;
  let afterSubtotal = false;
  let pendingQuantity = null;
  let pendingNameLine = '';
  // Preis steht über dem Namen (MediaMarkt, Saturn): Der nächste Text gehört dazu
  let pendingPriced = null;
  let stornoNext = false;
  let joinNext = null;
  let itemsWithCurrency = false;
  const paid = [];
  const pushItem = (name, { quantity = 1, unitPrice, totalPrice, taxFlag = '', digits = '' }) => {
    const { text: cleanName, inlineBarcode } = cleanReceiptItemName(name);
    if (!cleanName) return false;
    items.push(buildParsedItem({
      rawName: cleanName,
      quantity,
      unitNormalPrice: unitPrice || totalPrice,
      totalNormalPrice: totalPrice,
      taxFlag,
      inlineBarcode,
      findAliasFn,
      getProductFn
    }));
    if (digits) Object.assign(items[items.length - 1], { priceDigits: digits, priceDoubt: true });
    return true;
  };
  const flushPriced = () => {
    if (pendingPriced) pushItem('Artikel', pendingPriced);
    pendingPriced = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Deko-/Trennlinien ignorieren
    if (/^[-=*_~.#•·\s]+$/.test(line)) {
      pendingNameLine = '';
      continue;
    }

    // Was mit Karte bezahlt wurde, steht meist mehrmals auf dem Bon und hilft, die Summe zu prüfen
    if (/^\W*(?:geg|gegeben|betrag|master|visa|debit|girocard|ec|karten?zahlung|eur\b)/i.test(line) && !/\bbar(?:geld)?\b/i.test(line)) {
      const amount = Math.abs(extractTrailingPrice(line)?.price || 0);
      if (amount) paid.push(amount);
    }

    if (joinNext) {
      const brand = joinNext;
      joinNext = null;
      if (!extractTrailingPrice(line) && isLikelyCandidateNameLine(line) && !/^\d{3,4}\s+\p{Lu}/u.test(line)) {
        brand.rawName = `${brand.rawName} ${cleanReceiptItemName(line).text}`;
        brand.name = calmCapitals(brand.rawName);
        continue;
      }
    }
    if (pendingPriced) {
      if (!extractTrailingPrice(line) && isLikelyCandidateNameLine(line)) {
        if (pushItem(line, pendingPriced) && /^(?:MediaMarkt|Saturn)$/.test(storeInfo.storeName)) joinNext = items[items.length - 1];
        pendingPriced = null;
        continue;
      }
      // Deichmann: oben der Preis nach Rabatt, darunter „Adidas 64,99“ und der Rabatt selbst
      const next = extractTrailingPrice(line);
      if (next && next.price >= pendingPriced.totalPrice && /\p{L}{3}/u.test(next.prefix) && !isTotalLabel(next.prefix, 0, 1, 0) && !PAYMENT_LINE_RE.test(line)) pendingPriced = null;
      else flushPriced();
    }

    // Nur eine Angabe, wie viel alle Rabatte zusammen sind. Hilft am Ende beim Nachrechnen
    if (SAVED_SUM_RE.test(line)) {
      const amount = parseGermanPriceToken(line.match(/\d{1,4}\s*[.,]\s*\d{2}(?!\d)/)?.[0]);
      if (amount > 0) {
        savedSum = Math.max(savedSum, amount);
        continue;
      }
    }

    // Unter der Summe wurde noch etwas abgezogen: Es zählt, was wirklich zu zahlen war
    if (reachedFooter && receiptTotal !== null && FINAL_TOTAL_RE.test(line)) {
      const last = extractTrailingPrice(line);
      const drop = last ? roundMoney(receiptTotal - last.price) : 0;
      if (last?.price > 0 && drop > 0) {
        const reason = lines.slice(0, i).reverse().map(extractTrailingPrice)
          .find((l) => l && Math.abs(Math.abs(l.price) - drop) < 0.005);
        if (reason && DEPOSIT_RETURN_RE.test(reason.prefix)) depositReturn = roundMoney(depositReturn + drop);
        else basketDiscounts.push({ label: cleanReceiptItemName(reason?.prefix || '').text || 'Rabatt', amount: drop });
        receiptTotal = last.price;
      }
      continue;
    }

    // Gesamtsumme erkennen (auch im Footer-Übergang)
    const damaged = extractTrailingPrice(line) || /^\W*\d{1,2}\s*x\b/i.test(line) ? null : extractDamagedPrice(line);
    // Bei der Summenzeile reicht auch ein Betrag mit einer Ziffer zu viel („SUMME EUR 23,167“)
    const priced = extractTrailingPrice(line)
      || (damaged?.sure && isTotalLabel(damaged.prefix, 0, 1, 0) ? { taxFlag: '', ...damaged } : null);
    const sumSoFar = roundMoney(items.reduce((acc, it) => acc + it.totalFinalPrice, 0));
    // Ein Artikel kann zufällig so viel kosten wie alles darüber. Dann hat er aber ein Steuerkennzeichen wie die
    // anderen Artikel, und danach kommt keine Zahlung.
    const sameAsTotal = !(priced?.taxFlag && items.some((it) => it.taxFlag))
      && lines.slice(i + 1, i + 5).some((l) => PAYMENT_LINE_RE.test(l) || RECEIPT_TOTAL_LINE_RE.test(l) || /mwst|steuer|k-u-n-d/i.test(l));
    if (RECEIPT_TOTAL_LINE_RE.test(line) || (!reachedFooter && priced?.price > 0 && isTotalLabel(priced.prefix, priced.price, sameAsTotal ? sumSoFar : -1, items.length, /(?:€|EUR)\W*$/.test(line) && !itemsWithCurrency))) {
      // „Endsumme in €“ und der Betrag erst in der nächsten Zeile
      const trailing = priced || extractTrailingPrice(/^\W*\d+\s?[.,]\s?\d{2}\W*(?:€|EUR)?$/.test(lines[i + 1] || '') ? lines[i + 1] : '');
      if (trailing && trailing.price > 0 && receiptTotal === null) {
        receiptTotal = roundMoney(trailing.price);
      }
      if (items.length > 0 && trailing) {
        reachedFooter = true;
      }
      pendingQuantity = null;
      pendingNameLine = '';
      continue;
    }

    // Zahlungszeilen (EC-Karte, Bar, Rückgeld...) markieren den Footer nach erkannten Artikeln
    if (PAYMENT_LINE_RE.test(line)) {
      if (receiptTotal === null && !/r[uü]ck|wechselgeld|gegeben|erhalten|\bbar/i.test(line)) {
        const trailing = extractTrailingPrice(line);
        if (trailing && trailing.price) {
          receiptTotal = roundMoney(Math.abs(trailing.price));
        }
      }
      if (items.length > 0) {
        reachedFooter = true;
      }
      pendingQuantity = null;
      pendingNameLine = '';
      continue;
    }

    if (reachedFooter) {
      continue;
    }

    // Zwischensumme überspringen, aber weiter parsen (danach können Coupons/Rabatte folgen)
    if (SUBTOTAL_LINE_RE.test(line) || /^\W*z[wv]i\S{0,8}s[uü]\S{1,3}/i.test(line.replace(/[^\p{L}\d]/gu, ''))) {
      afterSubtotal = items.length > 0;
      pendingQuantity = null;
      pendingNameLine = '';
      continue;
    }

    // MwSt-/Steuertabellen-Zeilen überspringen (z. B. "A 19,0% 10,00 1,90 11,90")
    const decimalMatches = line.match(/\d+[.,]\d{2}/g);
    if (VAT_TABLE_ROW_RE.test(line) || (/%/.test(line) && decimalMatches && decimalMatches.length >= 3)) {
      pendingQuantity = null;
      pendingNameLine = '';
      continue;
    }

    // Allgemeine Kopf-/Fuß-/TSE-Rauschzeilen überspringen (außer es ist eine klare Rabattzeile!)
    if (NOISE_LINE_RE.test(line) && !DISCOUNT_LABEL_RE.test(line)) {
      pendingQuantity = null;
      pendingNameLine = '';
      continue;
    }

    // Reine Mengenzeile ohne Gesamtpreis (z. B. "2 x 1,49" oder "2 Stk x 1,49")
    const standaloneQty = parseStandaloneQuantityLine(line);
    if (standaloneQty) {
      const prev = items[items.length - 1];
      const expectedTotal = roundMoney(standaloneQty.quantity * standaloneQty.unitPrice);
      // REWE/dm-Stil: Mengenzeile folgt direkt NACH der Artikelzeile
      if (
        prev &&
        prev.quantity === 1 &&
        Math.abs(prev.totalNormalPrice - expectedTotal) <= 0.02
      ) {
        prev.quantity = standaloneQty.quantity;
        prev.unitNormalPrice = standaloneQty.unitPrice;
        prev.unitFinalPrice = roundMoney(prev.totalFinalPrice / prev.quantity);
        pendingQuantity = null;
      } else {
        // Lidl/ALDI-Stil: Mengenzeile steht VOR der Artikelzeile
        pendingQuantity = standaloneQty;
      }
      continue;
    }

    // HIT wiegt in zwei Zeilen: „kg  EUR/kg  EUR“ und darunter „0,384  14,49  5,56“
    if (/^\W*kg\s+\S{2,4}\s?\/\s?\S{1,3}\s+\S{2,4}\W*$/i.test(line)) continue;
    const weighed = pendingNameLine && line.match(/^(\d{1,3}[.,]\s?\d{3})\s+(\d{1,3}[.,]\s?\d{2})\s+(\d{1,4}[.,]\s?\d{2})\D{0,4}$/);
    if (weighed && pushItem(pendingNameLine, { totalPrice: parseGermanPriceToken(weighed[3]) })) {
      pendingNameLine = '';
      pendingQuantity = null;
      continue;
    }

    // Mengenzeile MIT Gesamtpreis direkt nach Namenszeile (z. B. "BARILLA SPAGHETTI\n 2 Stk x 1,49   2,98 B")
    const withTotal = parseQuantityWithTotalLine(line) || (pendingNameLine && parseWeightWithTotalLine(line));
    if (withTotal) {
      if (!pendingNameLine) pendingPriced = withTotal;
      else pushItem(pendingNameLine, withTotal);
      pendingNameLine = '';
      pendingQuantity = null;
      continue;
    }

    // Standardzeile mit Preis am Ende prüfen
    if (priced && /(?:€|EUR)\W*\w?\W*$/.test(line)) itemsWithCurrency = true;
    const trailing = priced || (damaged && { taxFlag: '', ...damaged });
    if (!trailing) {
      if (/storno/i.test(line)) stornoNext = true;
      // Eventuell eine Namenszeile für einen zweizeiligen Mengen-/Gewichtsartikel
      pendingNameLine = isLikelyCandidateNameLine(line) ? line : '';
      continue;
    }

    // In der Zeile steht nur eine Nummer oder Menge: Der Name ist die Zeile darüber, sonst die darunter
    const codeOnly = /^\W*(?:[\d.,]+\s*(?:stk?|stück)\b\W*\w{0,2}\W*|[\d\s.\-/|]{4,}|\d*\s*\d{6,}(?:\s+\d(?:\s+[A-Z]{1,2})?)?\W*|\d{6,}\s+\w\W*|\d\s+\d{7}[\d\s|[\]Il]*)$/i.test(trailing.prefix)
      || (pendingNameLine && /^\d{6,14}\s/.test(trailing.prefix) && !/\p{L}{5}/u.test(trailing.prefix));
    if (trailing.price > 0 && codeOnly && !RECEIPT_TOTAL_LINE_RE.test(line)) {
      const info = { totalPrice: trailing.price, taxFlag: trailing.taxFlag, digits: trailing.digits };
      const nameBelow = /^(?:MediaMarkt|Saturn|Deichmann)$/.test(storeInfo.storeName);
      if (pendingNameLine && !nameBelow) pushItem(pendingNameLine.replace(/\s+\d{1,2}\s*%$/, ''), info);
      else pendingPriced = info;
      pendingNameLine = '';
      pendingQuantity = null;
      continue;
    }

    pendingNameLine = '';

    // Storno: Der Artikel steht noch einmal mit Minus da, oft unter einer eigenen Zeile „ZEILENSTORNO“
    if (trailing.price < 0) {
      const label = normalizeTextForMatch(cleanReceiptItemName(trailing.prefix).text);
      const at = items.findLastIndex((it) => Math.abs(it.totalFinalPrice + trailing.price) < 0.005
        && (stornoNext || normalizeTextForMatch(it.rawName) === label));
      stornoNext = false;
      if (at >= 0) {
        items.splice(at, 1);
        continue;
      }
    }

    // Leergut- / Pfandrückgabe niemals als Produktrabatt oder Kaufartikel werten
    if (DEPOSIT_RETURN_RE.test(trailing.prefix)) {
      depositReturn = roundMoney(depositReturn + Math.abs(trailing.price));
      pendingQuantity = null;
      continue;
    }

    // Storno-Zeile: falls sie exakt dem vorherigen Artikel entspricht, diesen rückgängig machen
    if (STORNO_RE.test(trailing.prefix) && trailing.price < 0) {
      const prev = items[items.length - 1];
      if (prev && Math.abs(prev.totalFinalPrice - Math.abs(trailing.price)) <= 0.02) {
        items.pop();
      }
      pendingQuantity = null;
      continue;
    }

    // Galeria: „Aktionsnachlass 20,00%  11,99“ und „Reduzierung auf 49,99“ nennen den Preis nach dem Rabatt
    const above = items[items.length - 1];
    if (above && trailing.price > 0 && trailing.price < above.totalFinalPrice) {
      const percent = Number(trailing.prefix.match(/(\d{1,2})(?:[.,]\d{1,2})?\s*%/)?.[1] || 0);
      const isAfter = /reduzier\w*\s+auf/i.test(trailing.prefix)
        || (percent && /nachlass|rabatt/i.test(trailing.prefix) && Math.abs(above.totalFinalPrice * (1 - percent / 100) - trailing.price) < 0.02);
      if (isAfter) {
        applyDiscountToItem(above, above.totalFinalPrice - trailing.price, cleanReceiptItemName(trailing.prefix).text);
        continue;
      }
    }

    if (trailing.price > 0 && SURE_DISCOUNT_RE.test(trailing.prefix)) trailing.price = -trailing.price;

    // Negative Zeile -> Rabatt / Aktion / Coupon / Preisnachlass auf den vorherigen Artikel!
    if (trailing.price < 0) {
      const discountAbs = roundMoney(Math.abs(trailing.price));
      const discountLabel = cleanReceiptItemName(trailing.prefix).text || 'Rabatt';

      if (discountAbs > 0 && items.length > 0) {
        // Falls direkt vor dem Rabatt eine Pfand-Zeile steht, den eigentlichen Getränke-Artikel darüber bevorzugen
        let target = items[items.length - 1];
        if (
          items.length >= 2 &&
          PFAND_ITEM_RE.test(target.rawName) &&
          !PFAND_ITEM_RE.test(discountLabel) &&
          discountAbs > target.totalFinalPrice + 0.01
        ) {
          target = items[items.length - 2];
        }

        const wholeBasket = afterSubtotal || BASKET_DISCOUNT_RE.test(discountLabel);
        if (!wholeBasket && discountAbs <= target.totalFinalPrice + 0.01) {
          applyDiscountToItem(target, discountAbs, discountLabel);
        } else {
          // Größer als der vorherige Einzelartikel -> warenkorbweiter Coupon (nicht fälschlich zuordnen)
          basketDiscounts.push({ label: discountLabel, amount: discountAbs });
        }
      } else if (discountAbs > 0) {
        basketDiscounts.push({ label: discountLabel, amount: discountAbs });
      }
      pendingQuantity = null;
      continue;
    }

    // Positive Zeile: Preis muss > 0 sein und ein lesbarer Artikelname existieren
    if (trailing.price <= 0) {
      pendingQuantity = null;
      continue;
    }

    let namePart = trailing.prefix;
    let quantity = 1;
    let unitNormalPrice = trailing.price;

    // Lidl: „Gurke 0,49 x 2   0,98“, dm: „2x 2,95 Alverde Shampoo   5,90“ und „1 Balea Duschgel   0,95“
    const priceFirst = namePart.match(/^(.*?\p{L}.*?)\s+(\d{1,4}\s*[.,]\s*\d{2})\s*[x×*]\s*(\d{1,2})$/iu);
    const priceSecond = namePart.match(/^(\d{1,2})\s*[x×*]\s*(\d{1,4}[.,]\d{2})\s+(.*\p{L}.*)$/iu);
    const [nameOf, unitOf, countOf] = priceFirst
      ? [priceFirst[1], priceFirst[2], priceFirst[3]]
      : priceSecond ? [priceSecond[3], priceSecond[2], priceSecond[1]] : [];
    const count = Number(countOf);
    const unit = parseGermanPriceToken(unitOf);
    if (count >= 1 && unit > 0 && Math.abs(count * unit - trailing.price) <= 0.02) {
      namePart = nameOf.trim();
      quantity = count;
      unitNormalPrice = unit;
      pendingQuantity = null;
    } else if (storeInfo.storeName === 'dm') {
      namePart = namePart.replace(/^1\s+(?=\p{L}{2})/u, '');
    }

    // Inline-Menge am Ende des Namens (z. B. "MILKA ALPENMILCH  2 x 1,49   2,98 B")
    const inlineEndQty = namePart.match(
      /^(.*?)\s+(\d{1,2})\s*(?:stk\.?|st\.?)?\s*(?:x|×|\*)\s*(\d{1,4}\s*[.,]\s*\d{2})\s*$/i
    );
    if (inlineEndQty) {
      const q = parseInt(inlineEndQty[2], 10);
      const u = parseGermanPriceToken(inlineEndQty[3]);
      if (q >= 1 && q <= 99 && u !== null && u > 0) {
        namePart = inlineEndQty[1].trim();
        quantity = q;
        unitNormalPrice = u;
        pendingQuantity = null;
      }
    } else {
      // Inline-Menge am Zeilenanfang (z. B. "2x MILKA ALPENMILCH   2,98 B" oder "2 x MILKA   2,98 B")
      const inlineStartQty = namePart.match(/^(\d{1,2})\s*(?:stk\.?|st\.?)?\s*(?:x|×|\*)\s+(.+)$/i);
      if (inlineStartQty) {
        const q = parseInt(inlineStartQty[1], 10);
        if (q >= 1 && q <= 99) {
          quantity = q;
          namePart = inlineStartQty[2].trim();
          unitNormalPrice = roundMoney(trailing.price / quantity);
          pendingQuantity = null;
        }
      }
    }

    // Vorgelagerte Mengenzeile anwenden (Lidl/ALDI-Stil: "2 x 1,49" gefolgt von "MILKA 2,98 B")
    if (pendingQuantity && quantity === 1) {
      const expected = roundMoney(pendingQuantity.quantity * pendingQuantity.unitPrice);
      if (Math.abs(trailing.price - expected) <= 0.02) {
        quantity = pendingQuantity.quantity;
        unitNormalPrice = pendingQuantity.unitPrice;
      }
      pendingQuantity = null;
    }

    // Reine Firmen-/Adresszeilen mit Zufallszahlen ausschließen
    if (COMPANY_OR_ADDRESS_RE.test(namePart)) {
      continue;
    }

    const { text: cleanName, inlineBarcode } = cleanReceiptItemName(namePart);
    if (!cleanName || cleanName.length < 2 || !/[a-zäöüß]/i.test(cleanName)) {
      continue;
    }

    // Erkannte Store-Kopfzeile selbst nicht als Artikel erfassen
    if (
      items.length === 0 &&
      i < 4 &&
      storeInfo.storeName &&
      normalizeTextForMatch(cleanName) === normalizeTextForMatch(storeInfo.storeName)
    ) {
      continue;
    }

    items.push(
      buildParsedItem({
        rawName: cleanName,
        quantity,
        unitNormalPrice,
        totalNormalPrice: trailing.price,
        taxFlag: trailing.taxFlag,
        inlineBarcode,
        findAliasFn,
        getProductFn
      })
    );
    if (trailing.digits) Object.assign(items[items.length - 1], { priceDigits: trailing.digits, priceDoubt: true });
  }

  flushPriced();

  // Passen Artikel und Rabatte nicht zur Summe, erst falsch gelesene Ziffern suchen
  const sumOf = (field) => items.reduce((acc, it) => acc + it[field], 0);
  const basket = roundMoney(basketDiscounts.reduce((acc, d) => acc + d.amount, 0));
  // Nennt der Bon mehr Rabatt, als in den Zeilen zu lesen war, fehlt eine Zeile
  const unreadDiscount = Math.max(0, roundMoney(savedSum - sumOf('totalSavings') - basket));
  // Summe falsch oder gar nicht gelesen: Der bezahlte Betrag steht noch an anderer Stelle
  const shouldBe = roundMoney(sumOf('totalFinalPrice') - basket - depositReturn);
  if (items.length && (receiptTotal === null || Math.abs(shouldBe - receiptTotal) > 0.004)) {
    const often = paid.find((a) => paid.filter((b) => a === b).length > 1);
    receiptTotal = paid.find((a) => Math.abs(a - shouldBe) < 0.005) ?? (Math.abs(shouldBe - (receiptTotal ?? 1e9)) > 0.02 ? often : null) ?? receiptTotal ?? paid[0] ?? null;
  }
  if (receiptTotal !== null && items.length) {
    const wrongBy = roundMoney(sumOf('totalFinalPrice') - basket - depositReturn - receiptTotal);
    const missing = unreadDiscount > 0.004 && wrongBy > unreadDiscount - 0.02 ? unreadDiscount : 0;
    if (Math.abs(wrongBy - missing) > 0.02 || items.some((it) => it.priceDigits)) repairPrices(items, roundMoney(wrongBy - missing), lastPriceFn);
    if (missing) basketDiscounts.push({ label: 'Rabatt', amount: missing });
  }

  // Coupons auf den ganzen Einkauf: nur verteilen, wenn die Summe danach besser zum Bon passt
  const spreadDiscounts = [];
  for (const discount of basketDiscounts) {
    const sum = sumOf('totalFinalPrice') - depositReturn;
    const fits = receiptTotal === null || Math.abs(sum - discount.amount - receiptTotal) < Math.abs(sum - receiptTotal);
    if (fits && spreadBasketDiscount(items, discount.amount, discount.label)) spreadDiscounts.push(discount);
  }

  // Zweite Meinung: Steht ein anderer bezahlter Betrag mehrmals auf dem Bon, ist die Summe wohl falsch gelesen.
  // Und nennt der Bon eine Artikelanzahl, muss sie passen.
  const seen = (amount) => paid.filter((a) => a === amount).length;
  const pieces = Number(text.match(/anzahl\s*(?:der\s*)?artikel\D{0,40}?(\d{1,3})\b/i)?.[1] || 0);
  const totalDoubt = (receiptTotal !== null && !seen(receiptTotal) && paid.some((a) => seen(a) > 1))
    || (pieces > 0 && pieces !== items.reduce((sum, it) => sum + it.quantity, 0));

  // Schatten am linken Rand wird als Zeichen vor jedem Namen gelesen („2 Grüne Oliven“)
  const smudge = /^(?:\d{1,2}|\p{L})\s+(?=\S*\p{L}{3}|\S\s\p{L}{3})/u;
  if (items.length > 3 && items.filter((it) => smudge.test(it.rawName)).length >= items.length * 0.6) {
    items.forEach((it) => {
      const clean = it.rawName.replace(smudge, '');
      if (!it.fromAlias && it.name === calmCapitals(it.rawName)) it.name = calmCapitals(clean);
      it.rawName = clean;
    });
  }

  const totalNormalPrice = roundMoney(items.reduce((sum, it) => sum + it.totalNormalPrice, 0));
  const totalFinalPrice = roundMoney(items.reduce((sum, it) => sum + it.totalFinalPrice, 0));
  const totalSavings = roundMoney(items.reduce((sum, it) => sum + it.totalSavings, 0));

  return {
    storeId: storeInfo.storeId,
    storeName: storeInfo.storeName,
    storeMatchedInList: storeInfo.storeMatchedInList,
    date: dateInfo.date,
    dateDetected: dateInfo.dateDetected,
    items,
    basketDiscounts: spreadDiscounts,
    depositReturn,
    totalNormalPrice,
    totalFinalPrice,
    totalSavings,
    receiptTotal,
    totalDoubt,
    rawText: text
  };
}

// --- 4. Komplette lokale Kassenbon-Scan-Pipeline ---

const READ_ATTEMPTS = [
  { mode: 'gentle' },
  { mode: 'grayscale' },
  { mode: 'gentle', maxPixels: 2.2e6, wholeImage: true },
  { mode: 'gentle', pageMode: '4' }
];

/**
 * Kein Versuch ging allein auf: Setzt aus allen Versuchen das zusammen, was genau die Summe ergibt.
 * Höchstens zwei Änderungen, und nur wenn es genau eine Möglichkeit gibt.
 */
export function combineReadings(readings) {
  const alike = (a, b) => {
    const [x, y] = [a, b].map((it) => normalizeTextForMatch(it.rawName).replace(/ /g, ''));
    return letterDistance(x, y) <= Math.max(1, Math.floor(Math.max(x.length, y.length) * 0.35));
  };
  const totals = readings.map((r) => r.receiptTotal).filter((v) => v !== null);
  const often = (v) => totals.filter((x) => x === v).length;
  const wanted = [...new Set(totals)].sort((a, b) => often(b) - often(a));
  for (const base of [...readings].sort((a, b) => b.rating - a.rating)) {
    if (!base.items.length) continue;
    const others = readings.filter((r) => r !== base && r.items.length);
    // Gleiche Artikel in gleicher Reihenfolge einander zuordnen
    const pairs = others.map((r) => {
      let from = 0;
      return base.items.map((it) => {
        const at = r.items.findIndex((o, i) => i >= from && alike(it, o));
        if (at >= 0) from = at + 1;
        return at;
      });
    });
    const moves = [];
    const add = (move) => {
      if (move.by && !moves.some((m) => m.by === move.by && m.at === move.at && m.kind === move.kind)) moves.push(move);
    };
    others.forEach((r, k) => {
      base.items.forEach((item, at) => {
        const other = r.items[pairs[k][at]];
        const price = other && cents(other.totalNormalPrice);
        if (other && price >= cents(item.totalSavings)) add({ kind: 'preis', at, price, by: price - cents(item.totalNormalPrice) });
      });
      r.items.forEach((item, i) => {
        if (pairs[k].includes(i)) return;
        const before = pairs[k].reduce((last, p, at) => (p >= 0 && p < i ? at : last), -1);
        add({ kind: 'dazu', at: before, item, by: cents(item.totalFinalPrice) });
      });
    });
    base.items.forEach((item, at) => {
      if (pairs.filter((p) => p[at] < 0).length > others.length / 2) add({ kind: 'weg', at, by: -cents(item.totalFinalPrice) });
    });
    for (const total of wanted) {
      const diff = cents(total) - cents(base.totalFinalPrice - base.depositReturn);
      let found = diff ? moves.filter((m) => m.by === diff).map((m) => [m]) : [[]];
      if (!found.length) {
        found = moves.flatMap((m, i) => moves.slice(i + 1)
          .filter((n) => m.by + n.by === diff && !(m.at === n.at && m.kind !== 'dazu' && n.kind !== 'dazu')).map((n) => [m, n]));
      }
      if (found.length !== 1) continue;
      const items = base.items.map((it) => ({ ...it, priceDoubt: false }));
      for (const m of found[0]) if (m.kind === 'preis') { correctPrice(items[m.at], m.price); delete items[m.at].priceReadAs; }
      for (const m of found[0].filter((x) => x.kind !== 'preis').sort((a, b) => b.at - a.at)) {
        if (m.kind === 'weg') items.splice(m.at, 1);
        else items.splice(m.at + 1, 0, { ...m.item, priceDoubt: false });
      }
      const sum = (field) => roundMoney(items.reduce((acc, it) => acc + it[field], 0));
      return {
        ...base,
        items,
        receiptTotal: total,
        totalNormalPrice: sum('totalNormalPrice'),
        totalFinalPrice: sum('totalFinalPrice'),
        totalSavings: sum('totalSavings')
      };
    }
  }
  return null;
}

/** Wie gut passt das Gelesene zusammen? `fits`: Artikel minus Rabatte und Pfand ergeben genau die Summe. */
function rateReading(parsed) {
  const count = parsed.items.length;
  if (!count) return { fits: false, rating: parsed.receiptTotal === null ? 0 : 1 };
  if (parsed.receiptTotal === null) return { fits: false, rating: 2 + Math.min(count, 50) / 100 };
  const off = Math.abs(parsed.totalFinalPrice - parsed.depositReturn - parsed.receiptTotal);
  const fits = off < 0.021 && !parsed.items.some((it) => it.priceDoubt);
  if (fits && parsed.totalDoubt) return { fits: false, rating: 9 };
  return { fits, rating: fits ? 10 : 3 + 5 * Math.max(0, 1 - off / parsed.receiptTotal) };
}

/**
 * Verarbeitet ein Kassenbon-Foto 100 % lokal auf dem Gerät:
 * 1. Bild auf Canvas für Thermopapier optimieren
 * 2. Deutsch-OCR (lazy-geladenes Tesseract.js v5 bzw. natives Capacitor-Plugin)
 * 3. Deutschen Kassenbon parsen inkl. Geschäft, Datum, Rabatten, Aliasen & Kategorien
 *
 * @param {File|Blob|HTMLImageElement|HTMLCanvasElement|ImageBitmap} file
 * @param {{
 *   onProgress?: (info: { status: string, label: string, progress: number, phaseProgress: number }) => void,
 *   stores?: Array<{id: string, name: string, custom?: boolean}>,
 *   maxDimension?: number,
 *   preprocessMode?: 'gentle'|'grayscale'|'otsu'
 * }} [options]
 */
export async function scanReceiptImage(file, options = {}) {
  const { onProgress, stores, maxDimension, preprocessMode } = options;
  const emit = createProgressEmitter(onProgress);

  const keep = {};
  const readings = [];
  let best = null;
  try {
    // Ergeben Artikel und Summe nicht dasselbe, wird das Foto noch einmal anders aufbereitet und gelesen.
    // Jede Aufbereitung verliest sich an anderen Stellen, und an der Summe merkt man, welche stimmt.
    const attempts = preprocessMode || maxDimension ? [{ mode: preprocessMode }] : READ_ATTEMPTS;
    for (const attempt of attempts) {
      if (readings.length) emit('again');
      emit('preprocess', 0.1);
      const canvas = await preprocessReceiptImage(file, { maxDimension, ...attempt });
      try {
        emit('preprocess', 1);
        const ocr = await recognizeTextFromCanvas(canvas, { onProgress, lang: 'deu', pageMode: attempt.pageMode, keep, _emit: emit });
        emit('parsing', 0.5);
        const parsed = parseGermanReceiptText(ocr.text, { stores });
        const found = { ...parsed, confidence: ocr.confidence, engine: ocr.engine, ...rateReading(parsed) };
        readings.push(found);
        if (!best || found.rating > best.rating) best = found;
      } finally {
        // Canvas-Speicher sofort freigeben (wichtig für iOS Safari RAM-Budget)
        canvas.width = 0;
        canvas.height = 0;
      }
      // Kein Kassenbon auf dem Bild: weitere Versuche bringen nichts
      if (best.fits || !/\d[.,]\s?\d\d/.test(best.rawText)) break;
    }
    if (best.rating < 9 && readings.length > 1) {
      const combined = combineReadings(readings);
      if (combined) best = { ...combined, ...rateReading(combined) };
    }
    emit('done', 1);
    if (options.debug) best.readings = readings.map((r) => r.rawText);
    return best;
  } finally {
    try {
      await keep.worker?.terminate();
    } catch {
      // Ignorieren
    }
  }
}
