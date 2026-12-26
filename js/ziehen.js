/**
 * Oben nach unten ziehen lädt die App neu: neueste Version, neuer Hinweis, wartende Artikel.
 * Danach steht man wieder auf derselben Seite, und ein angefangener Zettel-Eintrag bleibt stehen.
 */
const KEY = 'skontio_ziehen';
const START = 8;
const TRIGGER = 64;
const HOLD = 56;

/** Je weiter gezogen wird, desto schwerer geht es. */
const damped = (dy) => (dy * 0.55 * 260) / (260 + dy * 0.55);

export function initPullToReload({ getTab, setTab }) {
  const input = document.getElementById('shopping-input');
  try {
    const before = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    sessionStorage.removeItem(KEY);
    if (before) {
      if (before.tab && before.tab !== getTab()) setTab(before.tab);
      input.value = before.text || '';
    }
  } catch { /* noop */ }

  const pane = document.querySelector('.main-pane');
  const screen = document.getElementById('app-main');
  const sign = document.getElementById('ziehen');
  let touch = null;
  let pull = 0;
  let loading = false;

  const show = (px) => {
    pull = px;
    pane.style.setProperty('--ziehen', `${px}px`);
    pane.style.setProperty('--ziehen-anteil', Math.min(1, px / TRIGGER));
    pane.classList.toggle('wird-gezogen', px > 0);
    sign.classList.toggle('ist-bereit', px >= TRIGGER);
  };

  const release = () => {
    pane.classList.add('laesst-los');
    setTimeout(() => pane.classList.remove('laesst-los'), 260);
  };

  screen.addEventListener('touchstart', (e) => {
    const typing = document.activeElement?.matches('input, textarea, select');
    touch = !loading && !typing && e.touches.length === 1 && screen.scrollTop <= 0
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false }
      : null;
  }, { passive: true });

  screen.addEventListener('touchmove', (e) => {
    if (!touch) return;
    const dx = e.touches[0].clientX - touch.x;
    const dy = e.touches[0].clientY - touch.y;
    if (!touch.on) {
      // Erst die Richtung abwarten: seitlich gehört dem Wischen, nach oben dem Scrollen
      if (e.touches.length > 1 || dy < -2 || Math.abs(dx) > Math.max(START, dy)) { touch = null; return; }
      if (dy > 0 && e.cancelable) e.preventDefault();
      if (dy < START) return;
      touch.on = true;
    }
    if (e.cancelable) e.preventDefault();
    show(damped(Math.max(0, dy - START)));
  }, { passive: false });

  const end = (e) => {
    const wasOn = touch?.on;
    touch = null;
    if (!wasOn) return;
    release();
    if (e.type === 'touchcancel' || pull < TRIGGER) { show(0); return; }
    loading = true;
    show(HOLD);
    sign.classList.add('laedt');
    sign.querySelector('[role="status"]').textContent = 'Lädt …';
    sessionStorage.setItem(KEY, JSON.stringify({ tab: getTab(), text: input.value }));
    // Kurz zeigen, dass etwas passiert, dann wirklich neu laden
    setTimeout(() => location.reload(), 600);
  };
  screen.addEventListener('touchend', end);
  screen.addEventListener('touchcancel', end);
}
