/**
 * Probelauf beim ersten Öffnen: Man scannt eine gezeichnete Milch, speichert, sieht die Summe und hakt ab.
 * Nichts davon wird gespeichert. „Überspringen“ geht in jedem Schritt, in den Einstellungen kann man sie wiederholen.
 */
const INK = '#1b1a17';
const BARS = [[0, 4], [8, 2], [14, 6], [24, 2], [30, 4], [38, 7], [49, 2], [55, 4], [63, 2], [69, 7], [80, 2], [86, 5], [95, 5]];
const SCAN_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M3 5h1.6v14H3zM6 5h.9v14H6zM8.3 5h2v14h-2zM11.7 5h.9v14h-.9zM14 5h1.6v14H14zM17 5h.9v14H17zM19.3 5H21v14h-1.7z"/></svg>';

const barcode = (x, y, w, h) => BARS.map(([bx, bw]) => `<rect x="${x + (bx * w) / 100}" y="${y}" width="${(bw * w) / 100}" height="${h}" fill="${INK}"/>`).join('');

const picture = (inner) => `<svg class="probe-bild" viewBox="0 0 402 428" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${inner}</svg><div class="probe-tisch"></div>`;

const STEPS = [
  {
    title: 'Scann die Milch',
    text: 'Tipp unten auf den gelben Knopf. Das ist nur zum Üben.',
    button: 'Scannen',
    icon: true,
    scene: picture(`
      <g stroke="${INK}" stroke-width="3" stroke-linejoin="round">
        <path d="M73 72 116-22h170L329 72z" fill="#f6f4ef"/><path d="M73 72h256v358H73z" fill="#fff"/>
        <rect x="99" y="186" width="204" height="192" rx="10" fill="#fff"/>
      </g>
      <text x="98" y="150" font-size="60" font-weight="700" fill="${INK}">Milch</text>
      ${barcode(117, 204, 168, 112)}
      <text x="201" y="352" font-size="17" text-anchor="middle" fill="${INK}" textLength="164">4 006381 333931</text>
      <rect class="probe-strahl" x="92" y="200" width="218" height="6" rx="3" fill="#d92d20"/>
      <path class="probe-sucher" d="M20 64V34a12 12 0 0 1 12-12h32M338 22h32a12 12 0 0 1 12 12v30M382 366v30a12 12 0 0 1-12 12h-32M64 408H32a12 12 0 0 1-12-12v-30" fill="none" stroke="${INK}" stroke-width="5"/>`)
  },
  {
    title: 'Stimmt der Preis?',
    text: 'Skontio kennt die Milch jetzt. Heute ist sie im Angebot.',
    button: 'Speichern',
    scene: picture(`
      <g class="probe-milch"><g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round">
        <path d="M42 252h68v10H42z" fill="#fff"/><path d="M25 294 42 262h68l17 32z" fill="#f6f4ef"/><path d="M25 294h102v136H25z" fill="#fff"/>
        <rect x="38" y="344" width="76" height="52" rx="6" fill="#fff"/></g>
        <text x="38" y="328" font-size="23" font-weight="700" fill="${INK}">Milch</text>${barcode(47, 353, 58, 34)}</g>
      <g transform="rotate(-5 270 300)"><g class="probe-schild">
        <path d="M184 196c-6-20 16-32 8-54" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
        <rect x="154" y="196" width="224" height="206" rx="10" fill="#fff" stroke="${INK}" stroke-width="3"/>
        <circle cx="190" cy="222" r="9" fill="#ffe48a" stroke="${INK}" stroke-width="3"/>
        <text x="176" y="270" font-size="28" font-weight="700" fill="${INK}">Milch</text>
        <text x="176" y="308" font-size="24" fill="#5c5951">1,49 €</text><path d="M172 300h76" stroke="#5c5951" stroke-width="2.4"/>
        <text x="176" y="372" font-size="58" font-weight="700" letter-spacing="-1" fill="${INK}">1,19 €</text>
      </g></g>`)
  },
  {
    title: 'Schon mitgezählt',
    text: 'So siehst du, was du ausgibst und was du sparst. Alles bleibt auf deinem Handy.',
    button: 'Weiter',
    scene: `<div class="probe-summe">
        <span>Ausgegeben</span>
        <b data-zaehlt>1,19 €</b>
        <span class="probe-gespart"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#ffe48a" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><rect width="24" height="24" rx="6" fill="${INK}" stroke="none"/><circle cx="8" cy="8" r="2.3"/><circle cx="16" cy="16" r="2.3"/><path d="M17 6.5 7 17.5"/></svg>0,30 € gespart</span>
        <span class="probe-zeile"><span>Lebensmittel</span><span>1,19 €</span></span>
      </div>`
  },
  {
    title: 'Hak die Milch ab',
    text: 'Auf dem Zettel steht, was noch fehlt. Tipp auf das Kästchen.',
    button: 'Ersten Einkauf scannen',
    icon: true,
    scene: `<div class="probe-zettel">${['Milch', 'Brot', 'Eier'].map((name) => `
        <button type="button" role="checkbox" aria-checked="false"><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><span>${name}</span></button>`).join('')}
      </div><div class="probe-tisch"></div>`
  }
];

/**
 * @param {{ onEnd: (scan: boolean) => void, still: boolean }} options
 *   onEnd: true, wenn danach gleich die Kamera aufgehen soll. still: ohne Bewegung.
 */
export function startTutorial({ onEnd, still = false }) {
  if (document.getElementById('anleitung')) return;
  const page = document.createElement('div');
  page.id = 'anleitung';
  page.className = 'anleitung';
  page.setAttribute('role', 'dialog');
  page.setAttribute('aria-modal', 'true');
  page.setAttribute('aria-labelledby', 'anleitung-titel');
  page.innerHTML = `
    <div class="probe-oben"><span data-zahl></span><button type="button" class="text-btn" data-weg>Überspringen</button></div>
    <div class="probe-text" aria-live="polite"><h2 id="anleitung-titel" tabindex="-1"></h2><p></p></div>
    <div class="probe-szene"></div>
    <div class="probe-unten"><button type="button" class="dock-scan-btn"></button></div>`;
  const find = (selector) => page.querySelector(selector);
  const next = find('.probe-unten button');
  const scene = find('.probe-szene');
  const behind = [...document.querySelectorAll('.app-frame, .floating-dock')];
  let step = 0;
  let busy = false;

  // Der gelbe Knopf liegt genau dort, wo er auch in der App ist
  const placeButton = () => {
    const real = document.getElementById('btn-open-scanner').getBoundingClientRect();
    find('.probe-unten').style.paddingBottom = real.height ? `${window.innerHeight - real.bottom}px` : '';
  };

  const show = () => {
    const now = STEPS[step];
    busy = false;
    page.dataset.schritt = step + 1;
    page.classList.remove('scannt');
    find('[data-zahl]').textContent = `Schritt ${step + 1} von ${STEPS.length}`;
    find('h2').textContent = now.title;
    find('.probe-text p').textContent = now.text;
    scene.innerHTML = now.scene;
    next.innerHTML = `${now.icon ? SCAN_ICON : ''}<span class="dock-scan-label">${now.button}</span>`;
    find('h2').focus({ preventScroll: true });
    const sum = find('[data-zaehlt]');
    if (sum && !still) countUp(sum, 119);
  };

  const end = (scan = false) => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', placeButton);
    behind.forEach((el) => { el.inert = false; });
    onEnd(scan);
    if (still) return page.remove();
    page.classList.add('geht');
    setTimeout(() => page.remove(), 240);
  };

  const onKey = (e) => { if (e.key === 'Escape') end(); };

  next.addEventListener('click', () => {
    if (busy) return;
    if (step === STEPS.length - 1) return end(true);
    busy = true;
    const go = () => { step += 1; if (page.isConnected) show(); };
    if (step || still) return go();
    page.classList.add('scannt');
    setTimeout(go, 900);
  });
  find('[data-weg]').addEventListener('click', () => end());
  scene.addEventListener('click', (e) => {
    const row = e.target.closest('[role="checkbox"]');
    if (!row) return;
    const on = row.getAttribute('aria-checked') !== 'true';
    row.setAttribute('aria-checked', String(on));
    if (!on) return;
    find('h2').textContent = 'Das war’s schon';
    find('.probe-text p').textContent = 'Jetzt du: Scann ein Produkt oder gleich den ganzen Kassenbon.';
    find('[data-weg]').textContent = 'Schließen';
  });

  document.body.append(page);
  behind.forEach((el) => { el.inert = true; });
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', placeButton);
  placeButton();
  show();
}

function countUp(el, target) {
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / 600));
    el.textContent = `${((target * (1 - (1 - t) ** 3)) / 100).toFixed(2).replace('.', ',')} €`;
    if (t < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
