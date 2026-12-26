/**
 * Omnidirektionaler Barcode-Scanner (quer, hochkant, über Kopf – Ausrichtung egal).
 *
 * Nutzt bevorzugt zxing-cpp WebAssembly (via barcode-detector Ponyfill) für
 * rotationsunabhängige Erkennung von EAN-13, EAN-8, UPC & Code 128 auf iOS Safari,
 * macOS Safari, Chrome, Android und Firefox.
 * Zusätzlich dreht die Scan-Pipeline Frames automatisch um 0° und 90°, sodass
 * auch native BarcodeDetector-Implementierungen und Foto-Uploads hochkant
 * genauso zuverlässig erkennen wie quer.
 */

import { isProductCode, looksLikeReceipt } from './recognize.js?v=73';

const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
const PONYFILL_URL = new URL('../vendor/barcode/ponyfill.min.js', import.meta.url).href;
const ZXING_WASM_URL = new URL('../vendor/barcode/zxing_reader.wasm', import.meta.url).href;

let activeStream = null;
let activeTrack = null;
let activeVideoEl = null;
let scanTimerId = null;
let isRunning = false;
let torchEnabled = false;
let scanSessionId = 0;
let cachedDetectorPromise = null;

// Kassenbon muss so oft hintereinander ruhig im Bild sein, bevor die App selbst auslöst
const RECEIPT_HOLD_CHECKS = 4;
const RECEIPT_CHECK_MS = 260;

function stopStreamTracks(stream) {
  if (!stream) return;
  stream.getTracks().forEach((t) => {
    try { t.stop(); } catch { /* noop */ }
  });
}

function releaseCamera() {
  if (activeVideoEl) {
    try {
      activeVideoEl.pause();
      activeVideoEl.srcObject = null;
    } catch { /* noop */ }
    activeVideoEl = null;
  }

  if (activeStream) {
    stopStreamTracks(activeStream);
    activeStream = null;
  }
  activeTrack = null;
}

function playScanFeedback() {
  if (navigator.vibrate) {
    try {
      navigator.vibrate(55);
    } catch {
      // Ignorieren
    }
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1180;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    setTimeout(() => {
      try { ctx.close()?.catch?.(() => {}); } catch { /* noop */ }
    }, 200);
  } catch {
    // Audio optional
  }
}

/**
 * Lädt einmalig den besten verfügbaren Barcode-Detector:
 * 1. zxing-cpp WASM (erkennt 0°, 90°, 180°, 270° & schräge Barcodes auf allen Browsern)
 * 2. Native Browser BarcodeDetector API (Fallback)
 */
async function getDetector() {
  if (cachedDetectorPromise) return cachedDetectorPromise;

  cachedDetectorPromise = (async () => {
    try {
      const mod = await import(PONYFILL_URL);
      if (mod && mod.BarcodeDetector) {
        // WASM-Datei aus der App laden statt aus dem Internet
        mod.setZXingModuleOverrides({
          locateFile: (path, prefix) => (path.endsWith('.wasm') ? ZXING_WASM_URL : prefix + path)
        });
        return {
          engine: 'zxing-wasm',
          detector: new mod.BarcodeDetector({ formats: BARCODE_FORMATS })
        };
      }
    } catch {
      // WASM nicht ladbar -> Fallback auf native API
    }

    if ('BarcodeDetector' in window) {
      try {
        return {
          engine: 'native',
          detector: new window.BarcodeDetector({ formats: BARCODE_FORMATS })
        };
      } catch {
        // Native API unterstützt Formate nicht
      }
    }

    return null;
  })();

  const resolved = await cachedDetectorPromise;
  if (!resolved) cachedDetectorPromise = null;
  return resolved;
}

/**
 * Zeichnet eine Quelle (Video oder Bild) auf ein Canvas – optional um 90° gedreht.
 * Dadurch werden hochkant gehaltene Barcodes zuverlässig wie querliegende dekodiert.
 */
function drawFrameToCanvas(source, srcWidth, srcHeight, canvas, rotate90 = false, maxDim = 960) {
  const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  if (rotate90) {
    canvas.width = h;
    canvas.height = w;
    ctx.save();
    ctx.translate(h / 2, w / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(source, -w / 2, -h / 2, w, h);
    ctx.restore();
  } else {
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(source, 0, 0, w, h);
  }
  return canvas;
}

/**
 * Nimmt nur Codes, die auf Produkten stehen. Code 128 steht auch auf Kassenbons
 * und zählt deshalb nur, wenn das Bild nicht nach einem Bon aussieht.
 */
function pickProductBarcode(results, isReceipt) {
  if (!Array.isArray(results)) return null;
  const codes = results.map((r) => ({ value: String(r?.rawValue || '').trim(), format: r?.format || '' }));
  const product = codes.find((c) => isProductCode(c.value) || c.format === 'upc_e');
  if (product) return product.value;
  const other = codes.find((c) => c.value.length >= 6);
  return other && !isReceipt() ? other.value : null;
}

let receiptCanvas = null;
function readSmallFrame(source, width, height) {
  receiptCanvas ||= document.createElement('canvas');
  drawFrameToCanvas(source, width, height, receiptCanvas, false, 480);
  return receiptCanvas
    .getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, receiptCanvas.width, receiptCanvas.height);
}

function frameLooksLikeReceipt(source, width, height) {
  return looksLikeReceipt(readSmallFrame(source, width, height));
}

/** Mittlere Helligkeitsänderung zwischen zwei Bildern: klein = Handy wird ruhig gehalten. */
function frameMotion(prev, next) {
  if (!prev || prev.data.length !== next.data.length) return Infinity;
  let sum = 0;
  let n = 0;
  for (let i = 1; i < next.data.length; i += 4 * 37) {
    sum += Math.abs(next.data[i] - prev.data[i]);
    n += 1;
  }
  return sum / n;
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
}

/**
 * Versucht, einen Barcode auf einem Canvas über html5-qrcode zu erkennen (Notfall-Fallback).
 */
async function detectWithHtml5Fallback(canvas, elementId) {
  if (typeof window.Html5Qrcode === 'undefined') return null;
  const blob = await canvasToBlob(canvas);
  if (!blob) return null;
  const file = new File([blob], 'frame.jpg', { type: 'image/jpeg' });
  const tempId = `${elementId}-fallback`;
  let tempEl = document.getElementById(tempId);
  if (!tempEl) {
    tempEl = document.createElement('div');
    tempEl.id = tempId;
    tempEl.style.display = 'none';
    document.body.appendChild(tempEl);
  }
  const scanner = new window.Html5Qrcode(tempId, { verbose: false });
  try {
    const decoded = await scanner.scanFile(file, false);
    scanner.clear();
    return String(decoded || '').trim() || null;
  } catch {
    try { scanner.clear(); } catch { /* noop */ }
    return null;
  }
}

async function loadImageFileForScan(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try { bitmap.close?.(); } catch { /* noop */ }
        }
      };
    } catch {
      // Fallback auf HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Bild konnte nicht geladen werden.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        try { URL.revokeObjectURL(objectUrl); } catch { /* noop */ }
      }
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function toggleTorch() {
  if (!activeTrack || !isRunning) return false;
  try {
    const caps = activeTrack.getCapabilities?.();
    if (!caps || !caps.torch) return false;
    const next = !torchEnabled;
    await activeTrack.applyConstraints({ advanced: [{ torch: next }] });
    torchEnabled = next;
    return torchEnabled;
  } catch {
    torchEnabled = false;
    return false;
  }
}

/** Aktuelles Kamerabild in voller Auflösung (für den Auslöser und den Kassenbon). */
export function captureFrame() {
  const video = activeVideoEl;
  if (!video?.videoWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  return canvas;
}

const FIRST_FRAME_TIMEOUT_MS = 3000;
const FROZEN_AFTER_MS = 2500;
const RETRY_DELAYS_MS = [0, 350, 900];

let cameraQueue = Promise.resolve();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isPermissionError(err) {
  return err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
}

/** Wartet, bis wirklich ein Bild ankommt. iPhones liefern nach dem Wiederöffnen manchmal nur Schwarz. */
async function waitForFirstFrame(video, track, isCurrent) {
  video.play().catch(() => {});
  const deadline = performance.now() + FIRST_FRAME_TIMEOUT_MS;
  while (isCurrent() && performance.now() < deadline) {
    if (!track || track.readyState === 'ended') return false;
    if (video.readyState >= 2 && video.videoWidth > 0 && !track.muted && !video.paused) return true;
    await wait(60);
  }
  return false;
}

/** Öffnet die Kamera und versucht es bei Fehlern erneut. Liefert null, wenn inzwischen geschlossen wurde. */
async function openCamera(container, isCurrent) {
  let lastError = null;
  for (const delay of RETRY_DELAYS_MS) {
    if (delay) await wait(delay);
    if (!isCurrent()) return null;

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      });
    } catch (err) {
      if (isPermissionError(err)) throw err;
      lastError = err;
      continue;
    }

    if (!isCurrent()) {
      stopStreamTracks(stream);
      return null;
    }

    const track = stream.getVideoTracks()[0] || null;
    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.muted = true;
    video.autoplay = true;
    video.srcObject = stream;
    container.replaceChildren(video);
    activeStream = stream;
    activeTrack = track;
    activeVideoEl = video;

    if (await waitForFirstFrame(video, track, isCurrent)) return { video, track };
    // Wurde inzwischen geschlossen, hat stopScanner die Kamera schon freigegeben
    if (!isCurrent()) return null;
    releaseCamera();
    lastError = new Error('Kein Kamerabild');
  }
  throw lastError || new Error('Kein Kamerabild');
}

export async function startScanner(options) {
  await stopScanner();
  const sessionId = ++scanSessionId;
  isRunning = true;

  // Erst wenn der vorige Start ganz beendet ist: Zwei Kamerastarts gleichzeitig stören sich gegenseitig
  const previous = cameraQueue;
  let done;
  cameraQueue = new Promise((resolve) => { done = resolve; });
  try {
    await previous;
    if (sessionId === scanSessionId) await runScanner(options, sessionId);
  } finally {
    done();
  }
}

async function runScanner(options, sessionId) {
  const { elementId, onDetected, onStatusChange, onTorchSupport, onReceiptProgress, onReceipt } = options;
  const isCurrent = () => sessionId === scanSessionId && isRunning;
  onTorchSupport?.(false);

  const container = document.getElementById(elementId);
  if (!container || !navigator.mediaDevices?.getUserMedia) {
    onStatusChange?.('Hier gibt es keine Kamera. Wähle unten links ein Foto aus.', false);
    isRunning = false;
    return;
  }

  // Detector parallel zur Kamera vorladen
  const detectorPromise = getDetector();

  let camera = null;
  try {
    camera = await openCamera(container, isCurrent);
  } catch (err) {
    if (!isCurrent()) return;
    onStatusChange?.(isPermissionError(err)
      ? 'Skontio darf die Kamera nicht benutzen. Erlaube sie in den Einstellungen deines Geräts oder wähle unten links ein Foto aus.'
      : 'Die Kamera startet nicht. Schließe das Fenster und öffne es noch einmal oder wähle unten links ein Foto aus.', false);
    await stopScanner();
    return;
  }
  if (!camera) return;
  const { video, track } = camera;

  try {
    const caps = track.getCapabilities?.();
    if (caps?.torch) onTorchSupport?.(true);
    // Kontinuierlicher Autofokus aktivieren, falls vom Gerät unterstützt
    if (caps?.focusMode?.includes('continuous')) {
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    }
  } catch {
    // Capabilities optional
  }

  const engineObj = await detectorPromise;
  // Nur beenden, nicht stoppen: Die laufende Kamera gehört dann schon dem nächsten Start
  if (!isCurrent()) return;

  onStatusChange?.('', true);

  const canvas = document.createElement('canvas');
  let frameIndex = 0;
  let busy = false;
  let handled = false;
  let receiptHold = 0;
  let lastReceiptCheck = 0;
  let lastSmallFrame = null;

  // Läuft neben der Barcode-Suche: Ein Barcode gewinnt immer, solange der Bon noch nicht ausgelöst hat
  const checkForReceipt = () => {
    if (!onReceipt || performance.now() - lastReceiptCheck < RECEIPT_CHECK_MS) return null;
    lastReceiptCheck = performance.now();
    const small = readSmallFrame(video, video.videoWidth, video.videoHeight);
    const steady = frameMotion(lastSmallFrame, small) < 12;
    lastSmallFrame = small;
    // Ein einzelnes schlechtes Bild wirft nicht alles zurück
    if (!looksLikeReceipt(small)) receiptHold = Math.max(0, receiptHold - 1);
    else if (steady) receiptHold += 1;
    onReceiptProgress?.(Math.min(1, receiptHold / RECEIPT_HOLD_CHECKS));
    return receiptHold >= RECEIPT_HOLD_CHECKS ? captureFrame() : null;
  };

  let lastVideoTime = -1;
  let lastVideoChange = performance.now();

  // Bleibt das Bild stehen (Anruf, App-Wechsel), startet die Kamera von selbst neu
  const isFrozen = () => {
    const now = performance.now();
    if (document.hidden || video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      lastVideoChange = now;
    }
    return track.readyState === 'ended' || now - lastVideoChange > FROZEN_AFTER_MS;
  };

  const scanLoop = async () => {
    if (sessionId !== scanSessionId || !isRunning || handled) return;
    if (isFrozen()) {
      startScanner(options);
      return;
    }

    if (!busy && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      busy = true;
      try {
        // Abwechselnd 0° (quer) und 90° (hochkant) scannen –
        // zxing-wasm erkennt ohnehin alle Winkel, und die 90°-Drehung sichert
        // zusätzlich 100 % Hochkant-Erkennung bei allen Fallback-Engines!
        const rotate90 = frameIndex % 2 === 1;
        frameIndex += 1;

        drawFrameToCanvas(video, video.videoWidth, video.videoHeight, canvas, rotate90);

        let code = null;
        if (engineObj?.detector) {
          const detected = await engineObj.detector.detect(canvas);
          code = pickProductBarcode(detected, () => frameLooksLikeReceipt(video, video.videoWidth, video.videoHeight));
        } else {
          code = await detectWithHtml5Fallback(canvas, elementId);
        }

        if (code && sessionId === scanSessionId && isRunning && !handled) {
          handled = true;
          playScanFeedback();
          await stopScanner();
          onDetected(code);
          return;
        }

        if (sessionId === scanSessionId && isRunning && !handled) {
          const still = checkForReceipt();
          if (still) {
            handled = true;
            playScanFeedback();
            await stopScanner();
            onReceipt(still);
            return;
          }
        }
      } catch {
        // Einzelnen Frame überspringen
      } finally {
        busy = false;
      }
    }

    if (sessionId === scanSessionId && isRunning && !handled) {
      scanTimerId = setTimeout(scanLoop, engineObj?.detector ? 110 : 280);
    }
  };

  scanTimerId = setTimeout(scanLoop, 140);
}

export async function stopScanner() {
  scanSessionId += 1;
  isRunning = false;
  torchEnabled = false;

  if (scanTimerId) {
    clearTimeout(scanTimerId);
    scanTimerId = null;
  }

  releaseCamera();
}

/** Lädt ein Foto als Canvas, damit Barcode-Suche und Bon-Erkennung dasselbe Bild nutzen. */
export async function photoToCanvas(file) {
  const loaded = await loadImageFileForScan(file);
  try {
    const canvas = document.createElement('canvas');
    return drawFrameToCanvas(loaded.source, loaded.width, loaded.height, canvas, false, 2400);
  } finally {
    loaded.cleanup();
  }
}

/** Sucht einen Produkt-Barcode in einem Standbild. Liefert null, wenn keiner da ist. */
export async function findBarcodeInCanvas(source, elementId) {
  const canvas = document.createElement('canvas');
  const engineObj = await getDetector();

  for (const maxDim of [960, 1800]) {
    for (const rotate90 of [false, true]) {
      drawFrameToCanvas(source, source.width, source.height, canvas, rotate90, maxDim);
      let code = null;
      try {
        code = engineObj?.detector
          ? pickProductBarcode(await engineObj.detector.detect(canvas), () => frameLooksLikeReceipt(source, source.width, source.height))
          : await detectWithHtml5Fallback(canvas, elementId);
      } catch {
        // Weiter mit dem nächsten Winkel
      }
      if (code) {
        playScanFeedback();
        return code;
      }
    }
  }
  return null;
}
