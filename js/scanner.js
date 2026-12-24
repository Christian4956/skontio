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

const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
const PONYFILL_URL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3/dist/es/ponyfill.min.js';

let activeStream = null;
let activeTrack = null;
let activeVideoEl = null;
let scanTimerId = null;
let isRunning = false;
let torchEnabled = false;
let scanSessionId = 0;
let cachedDetectorPromise = null;

function stopStreamTracks(stream) {
  if (!stream) return;
  stream.getTracks().forEach((t) => {
    try { t.stop(); } catch { /* noop */ }
  });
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
 * 2. Native Browser BarcodeDetector API (Fallback, z. B. komplett offline)
 */
async function getDetector() {
  if (cachedDetectorPromise) return cachedDetectorPromise;

  cachedDetectorPromise = (async () => {
    try {
      const mod = await import(PONYFILL_URL);
      if (mod && mod.BarcodeDetector) {
        return {
          engine: 'zxing-wasm',
          detector: new mod.BarcodeDetector({ formats: BARCODE_FORMATS })
        };
      }
    } catch {
      // Offline oder CDN blockiert -> Fallback auf native API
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
function drawFrameToCanvas(source, srcWidth, srcHeight, canvas, rotate90 = false) {
  const maxDim = 960;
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

function extractValidBarcode(results) {
  if (!Array.isArray(results)) return null;
  for (const r of results) {
    const val = String(r?.rawValue || '').trim();
    if (val.length >= 6) return val;
  }
  return null;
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

export async function startScanner({ elementId, onDetected, onStatusChange, onTorchSupport }) {
  await stopScanner();
  const sessionId = ++scanSessionId;
  isRunning = true;
  torchEnabled = false;
  onTorchSupport?.(false);

  const hasMedia = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  if (!hasMedia) {
    onStatusChange?.('Kamera im aktuellen Browser-Kontext nicht verfügbar. Nutze „Foto scannen“ oder tippe den EAN-Code unten ein.', false);
    isRunning = false;
    return;
  }

  // Detector parallel zur Kamera vorladen
  const detectorPromise = getDetector();

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
  } catch (err) {
    if (sessionId !== scanSessionId) return;
    const msg = String(err || '').toLowerCase();
    if (msg.includes('permission') || msg.includes('notallowed')) {
      onStatusChange?.('Kamerazugriff wurde verweigert. Erlaube die Kamera in den Browser-Einstellungen oder nutze Foto / EAN-Eingabe.', false);
    } else {
      onStatusChange?.('Kamera konnte nicht gestartet werden. Scanne ein Foto oder gib den Barcode unten manuell ein.', false);
    }
    isRunning = false;
    return;
  }

  // Falls Scanner inzwischen gestoppt oder neu gestartet wurde: Stream sofort freigeben!
  if (sessionId !== scanSessionId || !isRunning) {
    stopStreamTracks(stream);
    return;
  }

  activeStream = stream;
  activeTrack = activeStream.getVideoTracks()[0] || null;
  try {
    const caps = activeTrack?.getCapabilities?.();
    if (caps?.torch) onTorchSupport?.(true);
    // Kontinuierlicher Autofokus aktivieren, falls vom Gerät unterstützt
    if (caps?.focusMode && caps.focusMode.includes('continuous')) {
      activeTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    }
  } catch {
    // Capabilities optional
  }

  const container = document.getElementById(elementId);
  if (!container) {
    await stopScanner();
    return;
  }
  container.innerHTML = '';

  const video = document.createElement('video');
  video.srcObject = activeStream;
  video.setAttribute('playsinline', 'true');
  video.muted = true;
  video.autoplay = true;
  activeVideoEl = video;
  container.appendChild(video);

  try {
    await video.play();
  } catch {
    if (sessionId === scanSessionId) {
      onStatusChange?.('Kamera-Vorschau konnte nicht gestartet werden. Bitte nutze Foto oder EAN-Eingabe.', false);
      await stopScanner();
    }
    return;
  }

  if (sessionId !== scanSessionId || !isRunning) {
    await stopScanner();
    return;
  }

  const engineObj = await detectorPromise;
  if (sessionId !== scanSessionId || !isRunning) {
    await stopScanner();
    return;
  }

  onStatusChange?.('', true);

  const canvas = document.createElement('canvas');
  let frameIndex = 0;
  let busy = false;
  let handled = false;

  const scanLoop = async () => {
    if (sessionId !== scanSessionId || !isRunning || handled) return;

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
          code = extractValidBarcode(detected);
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

/**
 * Scannt einen Barcode aus einer Foto-Datei – prüft automatisch 0° UND 90° gedreht!
 */
export async function scanBarcodeFromFile(file, elementId) {
  if (!file) throw new Error('Keine Datei gewählt');

  const loaded = await loadImageFileForScan(file);
  const canvas = document.createElement('canvas');
  const engineObj = await getDetector();

  try {
    // 1. Original-Ausrichtung (0°), 2. Hochkant/Quer gedreht (90°)
    for (const rotate90 of [false, true]) {
      drawFrameToCanvas(loaded.source, loaded.width, loaded.height, canvas, rotate90);

      if (engineObj?.detector) {
        try {
          const detected = await engineObj.detector.detect(canvas);
          const code = extractValidBarcode(detected);
          if (code) {
            playScanFeedback();
            return code;
          }
        } catch {
          // Weiter mit nächstem Winkel
        }
      } else {
        const code = await detectWithHtml5Fallback(canvas, elementId);
        if (code) {
          playScanFeedback();
          return code;
        }
      }
    }
  } finally {
    loaded.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }

  throw new Error('Kein Barcode im Bild erkannt. Achte auf scharfes Licht oder gib den Code manuell ein.');
}
