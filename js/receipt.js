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

import { detectCategory } from './categories.js?v=69';
import { getAllStores, getEntries, findReceiptAlias, getProductByBarcode } from './db.js?v=69';
import { splitDiscount } from './calculator.js?v=69';
import { checkedText } from './ziffern.js?v=69';
import { DEFAULT_STORES } from './stores.js?v=69';

// Alle OCR-Dateien liegen in vendor/ (siehe scripts/build-vendor.mjs) – kein Internet nötig
const TESSERACT_DIR = new URL('../vendor/tesseract', import.meta.url).href;
const TESSERACT_ESM_URL = `${TESSERACT_DIR}/tesseract.esm.min.js`;
const DEFAULT_MAX_DIMENSION = 2000;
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

/**
 * Bereitet ein Kassenbon-Foto auf einem 2D-Canvas für optimale Tesseract-Erkennung vor:
 * - sicheres Herunterskalieren für iOS Safari (Standard max. 1600 px) bzw. leichtes Hochskalieren winziger Ausschnitte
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
  const maxDimension = Math.max(600, Math.min(2000, Number(options.maxDimension) || DEFAULT_MAX_DIMENSION));
  const mode = options.mode || 'gentle';

  const loaded = await loadImageSource(fileOrBlob);
  try {
    const srcW = Math.max(1, loaded.width);
    const srcH = Math.max(1, loaded.height);
    const maxSide = Math.max(srcW, srcH);

    // Große Smartphone-Fotos herunter-, sehr kleine Ausschnitte bis max. 2x hochskalieren
    let scale = 1;
    if (maxSide > maxDimension) {
      scale = maxDimension / maxSide;
    } else if (srcW < MIN_UPSCALE_WIDTH) {
      scale = Math.min(2, maxDimension / maxSide, MIN_UPSCALE_WIDTH / srcW);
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
    ctx.drawImage(loaded.source, 0, 0, w, h);

    const imageData = ctx.getImageData(0, 0, w, h);
    const rgba = imageData.data;
    const count = w * h;

    // 1. BT.601-Luminanz + Histogramm in einem Durchlauf
    const gray = new Uint8Array(count);
    const hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < count; i += 1, p += 4) {
      const y = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
      gray[i] = y;
      hist[y] += 1;
    }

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
  return (status, phaseProgress = 0) => {
    if (typeof onProgress !== 'function') return;
    const clampedPhase = Math.max(0, Math.min(1, Number(phaseProgress) || 0));
    const { label, range } = mapProgressStatus(status);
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

  let worker = null;
  try {
    worker = await tesseract.createWorker(lang, 1, {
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

    let best = await read('6');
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
    if (worker) {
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
  { id: 'rewe', name: 'REWE', patterns: [/\brewe\s*(?:markt|city|center|to\s*go|group|digital)?\b/i] },
  { id: 'edeka', name: 'EDEKA', patterns: [/\bedeka\b/i, /\be[\s-]?center\b/i, /\be[\s-]?neukauf\b/i, /\bmarktkauf\b/i] },
  { id: 'lidl', name: 'Lidl', patterns: [/\blidl\b/i] },
  { id: 'aldi-sued', name: 'ALDI Süd', patterns: [/\baldi\s*s[uü]d\b/i, /\baldi\s*sued\b/i] },
  { id: 'aldi-nord', name: 'ALDI Nord', patterns: [/\baldi\s*nord\b/i, /\baldi\s*einkauf\b/i] },
  { id: 'aldi-sued', name: 'ALDI', patterns: [/\baldi\b/i] },
  { id: 'kaufland', name: 'Kaufland', patterns: [/\bkaufland\b/i] },
  { id: 'netto', name: 'Netto', patterns: [/\bnetto\s*marken[\s-]?discount\b/i, /\bnetto\b/i] },
  { id: 'penny', name: 'Penny', patterns: [/\bpenny[\s-]?markt\b/i, /\bpenny\b/i] },
  {
    id: 'dm',
    name: 'dm',
    patterns: [/\bdm[\s-]?drogerie\b/i, /\bdm\.de\b/i],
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

  const headerLines = lines.slice(0, 10);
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
  /^\s*(?:(?:ec[\s-]?karte|girocard|kartenzahlung|kreditkarte|debitkarte|mastercard|maestro|v[\s-]?pay|amex|apple\s*pay|google\s*pay|kontaktlos|barzahlung|gegeben|erhalten|r[uü]ckgeld|wechselgeld|restgeld|zahlung|bezahlt|gutschein\s*einl[oö]sung?)\b|(?:bar|karte|visa)(?:\s*(?:eur|€))?(?:\s*[:=]?\s*\d|\s*$))/i;

// Zwischensumme (überspringen, aber Artikelliste NICHT beenden!)
const SUBTOTAL_LINE_RE = /^\s*(?:zwischensumme|subtotal|teilsumme|posten|anzahl\s*artikel)\b/i;

// Allgemeine Rausch-, Kopf-, Steuer- und TSE-Zeilen
const NOISE_LINE_RE =
  /(?:https?:\/\/|\bwww\.|\S+@\S+\.\S+|\b(?:mwst|mehrwertsteuer|ust[\s-]?id|ust\.|steuer(?:satz|nr|nummer)?|netto(?:\s*betrag)?|brutto(?:\s*betrag)?|tse(?:[\s-]?(?:signatur|serien|transaktion|start|ende|nr|id|pr[uü]f))?|transaktions[\s-]?nr|signatur(?:z[aä]hler)?|seriennummer|pr[uü]fwert|kasse(?:n[\s-]?nr)?|bediener|kassierer|datum|uhrzeit|bon[\s-]?nr|beleg[\s-]?nr|quittung|filiale|markt[\s-]?nr|tel(?:efon)?\.?|fax|vielen\s+dank|danke\s+f[uü]r|auf\s+wiedersehen|sch[oö]nen\s+tag|payback|deutschlandcard|treuepunkte|punkte(?:stand)?|sammelpunkte|kundenkarte|iban|bic|karten[\s-]?pan|aid[\s:]+[a-f0-9]{6,}|vu[\s-]?nummer|terminal[\s-]?id|trace[\s-]?nr|autorisierung|genehmigungs[\s-]?nr|kundenbeleg|h[aä]ndlerbeleg|e[\s-]?bon|[oö]ffnungszeiten|art\.?[\s-]?nr\.?|artikel[\s-]?nr|plu[\s-]?nr|ean[\s-]?nr|gtin|preisvorteil\s*gesamt|sie\s+haben\s+.*gespart|ihre\s+ersparnis|ersparnis\s+gesamt|gespart\s+gesamt)\b)/i;

const COMPANY_OR_ADDRESS_RE =
  /\b(?:gmbh|ohg|co\.?\s*kg|mbh|kgaa|e\.?\s*k\.?|se\s*&\s*co|str\.|stra[sß]e|platz|allee|weg\s+\d|d-\d{5})\b|^\s*\d{5}\s+[a-zäöüß]/i;

const VAT_TABLE_ROW_RE =
  /^\s*(?:[a-z12]\s+)?\d{1,2}[.,]\d{1,2}\s*%/i;

const DISCOUNT_LABEL_RE =
  /\b(?:rabatt|aktion(?:s[\s-]?rabatt|s[\s-]?preis)?|coupon|preisnachlass|nachlass|sonderpreis|sparpreis|sofortrabatt|app[\s-]?rabatt|kundenrabatt|mitarbeiterrabatt|mhd[\s-]?rabatt|reduziert|einsparung|vorteil|angebot|bonus|lidl\s*plus|rewe\s*bonus|penny\s*app|kaufland\s*card|aldi\s*aktion|rossmann\s*app|dm[\s-]?coupon|%\s*rabatt|%\s*nachlass)\b/i;

// Steht so ein Wort in der Zeile, ist es ein Abzug, auch wenn das Minus auf dem Foto nicht lesbar war
const SURE_DISCOUNT_RE = /(?:rabatt|nachlass|coupon|preisvorteil|app[\s-]?(?:vorteil|gutschein)|plus[\s-]?(?:vorteil|gutschein))\b/i;

// Gilt für den ganzen Einkauf, nicht für den Artikel darüber
const BASKET_DISCOUNT_RE = /gutschein|einkauf|warenkorb|gesamt/i;

// „Gesamter Preisvorteil 2,97“, „Sie haben 2,97 EUR gespart“: sagt nur, wie viel alle Rabatte zusammen sind
const SAVED_SUM_RE = /gesamt\w*\s*(?:preis)?(?:vorteil|rabatt|ersparnis)|(?:preisvorteil|ersparnis|rabatte?)\s*(?:ins)?gesamt|gespart|ihre\s+ersparnis/i;

// Nach Gutscheinen steht unter der Summe oft noch einmal, was wirklich zu zahlen war
const FINAL_TOTAL_RE = /^\s*(?:zu\s*zahlen|endbetrag|endpreis|endsumme|rechnungsbetrag|restbetrag|noch\s*zu\s*zahlen)/i;

const DEPOSIT_RETURN_RE =
  /\b(?:leergut|pfandbon|pfandr[uü]ckgabe|pfand\s*r[uü]ck|einweg\s*r[uü]ck|mehrweg\s*r[uü]ck|flaschenr[uü]ck|automat)\b/i;

const PFAND_ITEM_RE = /^\s*(?:einweg|mehrweg|kasten|flaschen|dpg)?\s*pfand\b/i;

const STORNO_RE = /\b(?:storno|storniert|korrektur)\b/i;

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

/**
 * Extrahiert einen Preis am Zeilenende (inkl. optionalem führendem/nachgestelltem Minus, EUR/€ und Steuerkennzeichen A/B/1/2).
 */
function extractTrailingPrice(line) {
  // Kein Preis, wenn die Zeile mit einem Prozentwert oder einer Gewichtseinheit endet
  const trimmed = String(line || '').trim();
  if (!trimmed) return null;

  // Preis am Zeilenende: optionales Minus, Ziffern mit , oder . und genau 2 Nachkommastellen,
  // optional nachgestelltes Minus (z. B. "0,50-"), optional EUR/€, optional Steuerflag (A/B/C/1/2/*)
  const re =
    /^(.*?)(?:^|\s)([-−–—]?\s*(?:\d{1,3}(?:\.\d{3})+|\d{1,5})\s*[.,]\s*\d{2}\s*[-−–—]?)(?:\s*(?:EUR|€))?(?:\s+([A-Da-d12]\*?|\*))?\s*$/;
  const m = trimmed.match(re);
  if (!m) return null;

  const prefix = m[1].trim();
  const rawPrice = m[2];
  const taxFlag = (m[3] || '').replace(/\*/g, '').toUpperCase();

  // Datum (z. B. 24.12.26) oder Uhrzeit am Ende nicht als Preis missverstehen
  if (/\d\.$/.test(prefix) || /\d[.:]\d{1,2}$/.test(prefix) && /^\d{2}$/.test(rawPrice.trim())) {
    return null;
  }
  // Prozentwert (z. B. "19,00%") wurde schon ausgeschlossen, weil % nicht im Suffix erlaubt ist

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
    /^(\d{1,2})\s*(?:stk\.?|st\.?|st[uü]ck)?\s*(?:x|×|\*|à|a|je)\s*(\d{1,4}\s*[.,]\s*\d{2})(?:\s*(?:EUR|€)(?:\/stk\.?)?)?\s*$/i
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

  // Führendes/nachgestelltes Rauschen entfernen
  text = text
    .replace(/^[*•·_|:;,+\-–—\s]+/, '')
    .replace(/[*•·_|:;,+\-–—\s]+$/, '')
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
  if (!diff) return true;
  // Bei mehreren Stück passt Stückpreis mal Menge schon zusammen
  const open = items.filter((it) => it.quantity === 1);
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
    .map((l) => l.replace(/\t+/g, '  ').trim())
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

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Deko-/Trennlinien ignorieren
    if (/^[-=*_~.#•·\s]+$/.test(line)) {
      pendingNameLine = '';
      continue;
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
    if (RECEIPT_TOTAL_LINE_RE.test(line)) {
      const trailing = extractTrailingPrice(line);
      if (trailing && trailing.price > 0 && receiptTotal === null) {
        receiptTotal = roundMoney(trailing.price);
      }
      if (items.length > 0) {
        reachedFooter = true;
      }
      pendingQuantity = null;
      pendingNameLine = '';
      continue;
    }

    // Zahlungszeilen (EC-Karte, Bar, Rückgeld...) markieren den Footer nach erkannten Artikeln
    if (PAYMENT_LINE_RE.test(line)) {
      if (receiptTotal === null && !/r[uü]ckgeld|wechselgeld|gegeben|erhalten/i.test(line)) {
        const trailing = extractTrailingPrice(line);
        if (trailing && trailing.price > 0) {
          receiptTotal = roundMoney(trailing.price);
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
    if (SUBTOTAL_LINE_RE.test(line)) {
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

    // Mengenzeile MIT Gesamtpreis direkt nach Namenszeile (z. B. "BARILLA SPAGHETTI\n 2 Stk x 1,49   2,98 B")
    if (pendingNameLine) {
      const qtyWithTotal = parseQuantityWithTotalLine(line);
      if (qtyWithTotal) {
        const { text: cleanName, inlineBarcode } = cleanReceiptItemName(pendingNameLine);
        if (cleanName) {
          items.push(
            buildParsedItem({
              rawName: cleanName,
              quantity: qtyWithTotal.quantity,
              unitNormalPrice: qtyWithTotal.unitPrice,
              totalNormalPrice: qtyWithTotal.totalPrice,
              taxFlag: qtyWithTotal.taxFlag,
              inlineBarcode,
              findAliasFn,
              getProductFn
            })
          );
        }
        pendingNameLine = '';
        pendingQuantity = null;
        continue;
      }

      const weightWithTotal = parseWeightWithTotalLine(line);
      if (weightWithTotal) {
        const { text: cleanName, inlineBarcode } = cleanReceiptItemName(pendingNameLine);
        if (cleanName) {
          items.push(
            buildParsedItem({
              rawName: cleanName,
              quantity: 1,
              unitNormalPrice: weightWithTotal.totalPrice,
              totalNormalPrice: weightWithTotal.totalPrice,
              taxFlag: weightWithTotal.taxFlag,
              inlineBarcode,
              findAliasFn,
              getProductFn
            })
          );
        }
        pendingNameLine = '';
        pendingQuantity = null;
        continue;
      }
    }

    // Standardzeile mit Preis am Ende prüfen
    const trailing = extractTrailingPrice(line);
    if (!trailing) {
      // Eventuell eine Namenszeile für einen zweizeiligen Mengen-/Gewichtsartikel
      pendingNameLine = isLikelyCandidateNameLine(line) ? line : '';
      continue;
    }

    pendingNameLine = '';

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
  }

  // Passen Artikel und Rabatte nicht zur Summe, erst falsch gelesene Ziffern suchen
  const sumOf = (field) => items.reduce((acc, it) => acc + it[field], 0);
  const basket = roundMoney(basketDiscounts.reduce((acc, d) => acc + d.amount, 0));
  // Nennt der Bon mehr Rabatt, als in den Zeilen zu lesen war, fehlt eine Zeile
  const unreadDiscount = Math.max(0, roundMoney(savedSum - sumOf('totalSavings') - basket));
  if (receiptTotal !== null && items.length) {
    const wrongBy = roundMoney(sumOf('totalFinalPrice') - basket - depositReturn - receiptTotal);
    const missing = unreadDiscount > 0.004 && wrongBy > unreadDiscount - 0.02 ? unreadDiscount : 0;
    if (Math.abs(wrongBy - missing) > 0.02) repairPrices(items, roundMoney(wrongBy - missing), lastPriceFn);
    if (missing) basketDiscounts.push({ label: 'Rabatt', amount: missing });
  }

  // Coupons auf den ganzen Einkauf: nur verteilen, wenn die Summe danach besser zum Bon passt
  const spreadDiscounts = [];
  for (const discount of basketDiscounts) {
    const sum = sumOf('totalFinalPrice') - depositReturn;
    const fits = receiptTotal === null || Math.abs(sum - discount.amount - receiptTotal) < Math.abs(sum - receiptTotal);
    if (fits && spreadBasketDiscount(items, discount.amount, discount.label)) spreadDiscounts.push(discount);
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
    rawText: text
  };
}

// --- 4. Komplette lokale Kassenbon-Scan-Pipeline ---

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

  let canvas = null;
  try {
    emit('preprocess', 0.1);
    canvas = await preprocessReceiptImage(file, {
      maxDimension,
      mode: preprocessMode
    });
    emit('preprocess', 1);

    const ocr = await recognizeTextFromCanvas(canvas, {
      onProgress,
      lang: 'deu',
      _emit: emit
    });

    emit('parsing', 0.5);
    const parsed = parseGermanReceiptText(ocr.text, { stores });
    emit('done', 1);

    return {
      ...parsed,
      confidence: ocr.confidence,
      engine: ocr.engine
    };
  } finally {
    // Canvas-Speicher sofort freigeben (wichtig für iOS Safari RAM-Budget)
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
