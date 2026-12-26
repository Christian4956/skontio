/**
 * Post-its: kleine gelbe Zettel für alles, was man einstellt.
 * Unten stehen beide Ecken hoch. Der Zettel lässt sich an der ganzen Unterkante abziehen, oben klebt er fest.
 * Beim Loslassen fliegt er so weg, wie er gerade abgezogen ist. Auch das X darunter schließt ihn.
 */
import { closeModalToOrigin, openModalWithOrigin, resolveMotionLevel } from './motion.js?v=77';

const CORNER = 34; // so weit steht die rechte Ecke in Ruhe hoch
const CORNER_LEFT = 24;
const notes = new WeakMap();
const NS = 'http://www.w3.org/2000/svg';

const lerp = (a, b, t) => a + (b - a) * t;
const points = (list) => list.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ');
const pose = (x, y, turn = 0, scale = 1) => `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${turn.toFixed(2)}deg) scale(${scale})`;

/** Klappt das Blatt so um, dass der Punkt (gx, gy) danach auf (fx, fy) liegt. */
function fold(sheet, [gx, gy], [fx, fy]) {
  const nx = fx - gx;
  const ny = fy - gy;
  const len2 = nx * nx + ny * ny;
  if (len2 < 1) return { stay: sheet, flap: [] };
  const side = ([x, y]) => (x - (gx + fx) / 2) * nx + (y - (gy + fy) / 2) * ny;
  const stay = [];
  const flap = [];
  sheet.forEach((p, i) => {
    const q = sheet[(i + 1) % sheet.length];
    const a = side(p);
    const b = side(q);
    (a >= 0 ? stay : flap).push(p);
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b);
      const cut = [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
      stay.push(cut);
      flap.push(cut);
    }
  });
  return { stay, flap: flap.map((p) => { const k = (2 * side(p)) / len2; return [p[0] - k * nx, p[1] - k * ny]; }) };
}

function setup(modal) {
  if (notes.has(modal)) return notes.get(modal);
  const holder = modal.querySelector('.postit-halter');
  const sheet = modal.querySelector('.postit');
  const scroller = modal.querySelector('.postit-inhalt');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'postit-umschlag');
  svg.setAttribute('aria-hidden', 'true');
  const shade = `umschlag-${modal.id}`;
  // Drei Umschläge: der, an dem man zieht, und die beiden Ecken in Ruhe
  svg.innerHTML = [0, 1, 2].map((n) => `<linearGradient id="${shade}-${n}" gradientUnits="userSpaceOnUse"><stop offset="0" class="umschlag-knick"/><stop offset="0.35" class="umschlag-hell"/><stop offset="1" class="umschlag-ecke"/></linearGradient><polygon fill="url(#${shade}-${n})"/>`).join('');
  const edge = document.createElement('div');
  edge.className = 'postit-rand';
  edge.setAttribute('aria-hidden', 'true');
  holder.append(svg, edge);

  const note = {
    modal, holder, sheet, scroller, edge, svg,
    shapes: [...svg.querySelectorAll('polygon')],
    lights: [...svg.querySelectorAll('linearGradient')],
    grip: 1, // wo an der Unterkante gezogen wird: 0 ist links, 1 ist rechts
    pull: [CORNER, CORNER], // wie weit diese Stelle weg ist, nach links und oben
    run: 0,
    still: () => true
  };
  notes.set(modal, note);
  new ResizeObserver(() => {
    if (modal.classList.contains('hidden')) return;
    draw(note, note.pull);
  }).observe(sheet);
  wirePeel(note);
  return note;
}

/** In Ruhe: rechts und links steht eine Ecke hoch, in der Mitte liegt der Zettel flach. */
const restAt = (grip) => (grip === 1 ? [CORNER, CORNER] : grip === 0 ? [-CORNER_LEFT, CORNER_LEFT] : [0, 0]);

function draw(note, [left, up]) {
  const w = note.sheet.offsetWidth;
  const h = note.sheet.offsetHeight;
  if (!w || !h) return;
  const { grip } = note;
  const from = [w * grip, h];
  let x = from[0] - left;
  let y = Math.min(h, h - up);
  // Oben klebt der Zettel: Weiter als bis zur Klebekante lässt er sich nicht umschlagen
  for (const ax of [w, 0, w, 0]) {
    const max = Math.hypot(from[0] - ax, h) - 2;
    const d = Math.hypot(x - ax, y);
    if (d > max) {
      x = ax + ((x - ax) * max) / d;
      y = (y * max) / d;
    }
  }
  // Die anderen Ecken legen sich hin, sobald man zieht
  const rest = restAt(grip);
  const calm = Math.max(0, Math.min(1, 1 - (Math.hypot(left, up) - Math.hypot(...rest)) / 70));
  const folds = [[from, [x, y]]];
  if (grip !== 1) folds.push([[w, h], [w - CORNER * calm, h - CORNER * calm]]);
  if (grip !== 0) folds.push([[0, h], [CORNER_LEFT * calm, h - CORNER_LEFT * calm]]);
  let sheet = [[0, 0], [w, 0], [w, h], [0, h]];
  note.shapes.forEach((shape, n) => {
    const [a, b] = folds[n] || [];
    const { stay, flap } = a && sheet.length ? fold(sheet, a, b) : { stay: sheet, flap: [] };
    sheet = stay;
    shape.setAttribute('points', flap.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' '));
    if (!flap.length) return;
    const light = note.lights[n];
    light.setAttribute('x1', (a[0] + b[0]) / 2);
    light.setAttribute('y1', (a[1] + b[1]) / 2);
    light.setAttribute('x2', b[0]);
    light.setAttribute('y2', b[1]);
  });
  note.sheet.style.clipPath = `polygon(${points(sheet)})`;
}

/** Bewegt die abgezogene Stelle weich zu einem neuen Platz. Ein neuer Griff bricht es ab. */
function movePull(note, to, ms) {
  const run = ++note.run;
  const from = [...note.pull];
  const start = performance.now();
  return new Promise((resolve) => {
    const step = (now) => {
      if (run !== note.run) return resolve(false);
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      const k = 1 - (1 - t) ** 3;
      note.pull = [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
      draw(note, note.pull);
      if (t < 1) requestAnimationFrame(step);
      else resolve(true);
    };
    requestAnimationFrame(step);
  });
}

/** Misst, wie schnell der Finger zuletzt war (Pixel pro Millisekunde). */
function tracker(e) {
  let trail = [[e.timeStamp, e.clientX, e.clientY]];
  return {
    add(ev) {
      trail.push([ev.timeStamp, ev.clientX, ev.clientY]);
      trail = trail.filter(([t]) => ev.timeStamp - t < 90);
    },
    speed(ev) {
      const [t, x, y] = trail[0];
      const dt = Math.max(16, ev.timeStamp - t);
      return trail.length > 1 ? [(ev.clientX - x) / dt, (ev.clientY - y) / dt] : [0, 0];
    }
  };
}

const busy = (note) => note.modal.dataset.closing === 'true';

function wirePeel(note) {
  const { edge, sheet } = note;
  let grab = null;
  edge.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || busy(note)) return;
    e.preventDefault();
    edge.setPointerCapture(e.pointerId);
    note.run += 1;
    const box = sheet.getBoundingClientRect();
    const at = e.clientX - box.left;
    const near = Math.min(72, box.width * 0.22);
    const grip = at > box.width - near ? 1 : at < near ? 0 : at / box.width;
    if (grip !== note.grip) {
      note.grip = grip;
      note.pull = restAt(grip);
    }
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, pull: [...note.pull], track: tracker(e), moved: false };
  });
  edge.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grab?.id) return;
    grab.track.add(e);
    const dx = grab.x - e.clientX;
    const dy = grab.y - e.clientY;
    if (!grab.moved && Math.hypot(dx, dy) < 6) return;
    grab.moved = true;
    note.pull = [grab.pull[0] + dx, Math.max(4, grab.pull[1] + dy)];
    draw(note, note.pull);
  });
  const release = async (e) => {
    if (e.pointerId !== grab?.id) return;
    const { moved, track } = grab;
    grab = null;
    const [vx, vy] = track.speed(e);
    const lifted = Math.hypot(...note.pull);
    const tapped = !moved && (note.grip === 0 || note.grip === 1);
    if (e.type === 'pointerup' && (tapped || (moved && vy < 0.3 && (lifted > 110 || (lifted > 50 && vy < -0.5))))) {
      note.throwAway = moved ? { v: [vx, vy] } : null;
      note.close();
      return;
    }
    // Nicht weit genug gezogen: Der Zettel legt sich wieder hin
    if (note.still()) note.pull = restAt(note.grip);
    else if (!await movePull(note, restAt(note.grip), 280)) return;
    note.grip = 1;
    note.pull = restAt(1);
    draw(note, note.pull);
  };
  edge.addEventListener('pointerup', release);
  edge.addEventListener('pointercancel', release);
}

export function openPostit(modal, trigger, setting, onClose) {
  const note = setup(modal);
  note.close = () => onClose(modal);
  note.still = () => resolveMotionLevel(document.documentElement.dataset.motion) === 'off';
  note.run += 1;
  note.throwAway = null;
  note.grip = 1;
  note.pull = restAt(1);
  note.holder.style.transform = '';
  openModalWithOrigin(modal, trigger, 'off');
  note.scroller.scrollTop = 0;
  draw(note, note.pull);
  if (resolveMotionLevel(setting) === 'off') return;
  modal.animate([{ backgroundColor: 'transparent' }, {}], { duration: 220, easing: 'ease-out' });
  // Wird aufs Papier geklebt: oben zuerst, dann legt er sich an
  note.holder.animate([
    { transform: pose(0, -26, -4, 1.07), opacity: 0 },
    { transform: pose(0, 3, 0.6, 0.995), opacity: 1, offset: 0.7 },
    { transform: pose(0, 0), opacity: 1 }
  ], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

export async function closePostit(modal, setting) {
  const note = notes.get(modal);
  if (!note || modal.classList.contains('hidden') || busy(note)) return;
  const thrown = note.throwAway;
  const finish = () => {
    delete modal.dataset.closing;
    note.throwAway = null;
    return closeModalToOrigin(modal, 'off');
  };
  if (resolveMotionLevel(setting) === 'off') {
    await finish();
    note.holder.style.transform = '';
    return;
  }

  modal.dataset.closing = 'true';
  modal.style.pointerEvents = 'none';
  const { holder, sheet } = note;
  const w = sheet.offsetWidth;
  const h = sheet.offsetHeight;
  // Ohne Ziehen löst sich die Ecke erst von selbst, dann fliegt der Zettel
  if (!thrown) await movePull(note, [w * (note.grip === 0 ? -0.55 : 0.55), Math.min(h * 0.6, w * 0.7)], 190);
  else note.run += 1;

  // Der Zettel bleibt so umgeschlagen, wie er ist, und fliegt in die Richtung, in die man gezogen hat
  let [vx, vy] = thrown?.v || [0, 0];
  if (Math.hypot(vx, vy) < 0.25 || vy > 0) [vx, vy] = [-note.pull[0], -note.pull[1]];
  const speed = Math.hypot(vx, vy) || 1;
  const far = Math.max(window.innerWidth, window.innerHeight) * 0.62 + Math.max(w, h) * 0.6;
  const tx = (vx / speed) * far;
  const ty = (vy / speed) * far;
  const spin = (Math.abs(vx) > 0.05 * speed ? Math.sign(vx) : 1) * 34;
  const options = { duration: 480, fill: 'forwards' };
  modal.classList.add('fliegt');
  modal.animate([{}, { backgroundColor: 'transparent' }], { ...options, easing: 'ease-in' });
  // Papier trudelt: Es dreht sich unterwegs einmal zurück, bevor es weg ist
  const flight = holder.animate([
    { transform: pose(0, 0), easing: 'cubic-bezier(0.3, 0, 0.7, 0.8)' },
    { transform: pose(tx * 0.42 + ty * 0.06, ty * 0.42 - tx * 0.06, spin * 0.7, 0.93), offset: 0.55, easing: 'cubic-bezier(0.3, 0.3, 0.7, 1)' },
    { transform: pose(tx, ty, spin * 0.35, 0.8) }
  ], options);
  try { await flight.finished; } catch { /* abgebrochen */ }
  await finish();
  modal.classList.remove('fliegt');
  holder.style.transform = '';
  modal.getAnimations().forEach((a) => a.cancel());
  holder.getAnimations().forEach((a) => a.cancel());
}
