/**
 * Post-its: kleine gelbe Zettel für alles, was man einstellt.
 * Unten rechts steht eine Ecke hoch. Zieht man daran, löst sich der Zettel, und beim Loslassen fliegt er weg.
 * Man kann ihn auch als Ganzes wegwischen, auf das X darunter oder daneben tippen.
 */
import { closeModalToOrigin, openModalWithOrigin, resolveMotionLevel } from './motion.js?v=63';

const CORNER = 34; // so weit steht die Ecke in Ruhe hoch
const notes = new WeakMap();
const NS = 'http://www.w3.org/2000/svg';

const lerp = (a, b, t) => a + (b - a) * t;
const points = (list) => list.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ');
const pose = (x, y, turn = 0, scale = 1) => `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${turn.toFixed(2)}deg) scale(${scale})`;

/** Teilt das Blatt an der Faltlinie. Die Ecke unten rechts liegt danach auf (fx, fy). */
function fold(w, h, fx, fy) {
  const nx = fx - w;
  const ny = fy - h;
  const len2 = nx * nx + ny * ny;
  const side = ([x, y]) => (x - (w + fx) / 2) * nx + (y - (h + fy) / 2) * ny;
  const rect = [[0, 0], [w, 0], [w, h], [0, h]];
  const stay = [];
  const flap = [];
  rect.forEach((p, i) => {
    const q = rect[(i + 1) % 4];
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
  svg.innerHTML = `<defs><linearGradient id="${shade}" gradientUnits="userSpaceOnUse"><stop offset="0" class="umschlag-knick"/><stop offset="0.35" class="umschlag-hell"/><stop offset="1" class="umschlag-ecke"/></linearGradient></defs><polygon fill="url(#${shade})"/>`;
  const corner = document.createElement('div');
  corner.className = 'postit-ecke';
  corner.setAttribute('aria-hidden', 'true');
  holder.append(svg, corner);

  const note = {
    modal, holder, sheet, scroller, corner, svg,
    shape: svg.querySelector('polygon'),
    light: svg.querySelector('linearGradient'),
    pull: [CORNER, CORNER], // Abstand der Ecke von ihrem Platz, nach links und oben
    run: 0,
    still: () => true
  };
  notes.set(modal, note);
  new ResizeObserver(() => {
    if (modal.classList.contains('hidden')) return;
    draw(note, note.pull);
    // Passt alles drauf, darf man überall wischen. Sonst scrollt der Finger.
    scroller.classList.toggle('passt', scroller.scrollHeight <= scroller.clientHeight + 1);
  }).observe(sheet);
  wirePeel(note);
  wireSwipe(note);
  return note;
}

function draw(note, [left, up]) {
  const w = note.sheet.offsetWidth;
  const h = note.sheet.offsetHeight;
  if (!w || !h) return;
  let x = w - left;
  let y = h - up;
  // Oben klebt der Zettel: weiter als bis zur Klebekante lässt er sich nicht umschlagen
  for (const [ax, reach] of [[w, h], [0, Math.hypot(w, h)]]) {
    const d = Math.hypot(x - ax, y);
    const max = reach - 2;
    if (d > max) {
      x = ax + ((x - ax) * max) / d;
      y = (y * max) / d;
    }
  }
  const { stay, flap } = fold(w, h, x, y);
  note.sheet.style.clipPath = `polygon(${points(stay)})`;
  note.shape.setAttribute('points', flap.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' '));
  const { light } = note;
  light.setAttribute('x1', (w + x) / 2);
  light.setAttribute('y1', (h + y) / 2);
  light.setAttribute('x2', x);
  light.setAttribute('y2', y);
}

/** Bewegt die Ecke weich zu einem neuen Platz. Ein neuer Griff bricht es ab. */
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
  const { corner } = note;
  let grab = null;
  corner.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || busy(note)) return;
    e.preventDefault();
    corner.setPointerCapture(e.pointerId);
    note.run += 1;
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, pull: [...note.pull], track: tracker(e), moved: false };
  });
  corner.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grab?.id) return;
    grab.track.add(e);
    const dx = grab.x - e.clientX;
    const dy = grab.y - e.clientY;
    if (Math.hypot(dx, dy) > 6) grab.moved = true;
    note.pull = [Math.max(8, grab.pull[0] + dx), Math.max(8, grab.pull[1] + dy)];
    draw(note, note.pull);
  });
  const release = (e) => {
    if (e.pointerId !== grab?.id) return;
    const { moved, track } = grab;
    grab = null;
    const [vx, vy] = track.speed(e);
    const lifted = Math.hypot(note.pull[0], note.pull[1]);
    if (e.type === 'pointerup' && (!moved || lifted > 110 || (lifted > 60 && vx + vy < -0.6))) {
      note.throwAway = moved ? { v: [vx, vy], peeled: true } : null;
      note.close();
    } else if (note.still()) {
      note.pull = [CORNER, CORNER];
      draw(note, note.pull);
    } else movePull(note, [CORNER, CORNER], 280);
  };
  corner.addEventListener('pointerup', release);
  corner.addEventListener('pointercancel', release);
}

function wireSwipe(note) {
  const { sheet, holder, scroller } = note;
  let grab = null;
  sheet.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || busy(note) || e.target.closest('input, select, textarea')) return;
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, inside: scroller.contains(e.target), track: tracker(e), on: false };
  });
  sheet.addEventListener('pointermove', (e) => {
    if (e.pointerId !== grab?.id) return;
    grab.track.add(e);
    const dx = e.clientX - grab.x;
    const dy = e.clientY - grab.y;
    if (!grab.on) {
      if (Math.hypot(dx, dy) < 10) return;
      const scrolls = grab.inside && !scroller.classList.contains('passt');
      if (scrolls && Math.abs(dy) > Math.abs(dx)) { grab = null; return; }
      grab.on = true;
      grab.x = e.clientX;
      grab.y = e.clientY;
      sheet.setPointerCapture(e.pointerId);
      holder.getAnimations().forEach((a) => a.cancel());
      return;
    }
    note.shift = [dx, dy];
    holder.style.transform = pose(dx, dy, dx / 26);
  });
  const release = (e) => {
    if (e.pointerId !== grab?.id) return;
    const { on, track } = grab;
    grab = null;
    if (!on) return;
    // Das Loslassen über einem Knopf darf nicht als Tippen zählen
    const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    sheet.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => sheet.removeEventListener('click', stop, { capture: true }), 60);
    const [dx, dy] = note.shift || [0, 0];
    const v = track.speed(e);
    if (e.type === 'pointerup' && Math.hypot(dx + v[0] * 160, dy + v[1] * 160) > 120) {
      note.throwAway = { v, peeled: false };
      note.close();
      return;
    }
    note.shift = null;
    const from = holder.style.transform;
    holder.style.transform = '';
    if (!note.still()) holder.animate([{ transform: from }, { transform: pose(0, 0) }], { duration: 320, easing: 'cubic-bezier(0.22, 1.2, 0.36, 1)' });
  };
  sheet.addEventListener('pointerup', release);
  sheet.addEventListener('pointercancel', release);
}

export function openPostit(modal, trigger, setting, onClose) {
  const note = setup(modal);
  note.close = () => onClose(modal);
  note.still = () => resolveMotionLevel(document.documentElement.dataset.motion) === 'off';
  note.run += 1;
  note.throwAway = null;
  note.shift = null;
  note.pull = [CORNER, CORNER];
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
  if (!thrown) await movePull(note, [w * 0.55, Math.min(h * 0.6, w * 0.7)], 190);
  else note.run += 1;

  const [x, y] = note.shift || [0, 0];
  let [vx, vy] = thrown?.v || [0, 0];
  if (Math.hypot(vx, vy) < 0.25) [vx, vy] = thrown && !thrown.peeled ? [x, y] : [-0.7, -1];
  const speed = Math.hypot(vx, vy) || 1;
  const far = Math.max(window.innerWidth, window.innerHeight) * 0.62 + Math.max(w, h) * 0.6;
  const tx = (vx / speed) * far;
  const ty = (vy / speed) * far;
  const spin = (Math.abs(vx) > 0.05 * speed ? Math.sign(vx) : 1) * 34;
  const start = pose(x, y, x / 26);
  const options = { duration: 480, fill: 'forwards' };
  modal.classList.add('fliegt');
  modal.animate([{}, { backgroundColor: 'transparent' }], { ...options, easing: 'ease-in' });
  // Papier trudelt: Es dreht sich unterwegs einmal zurück, bevor es weg ist
  const flight = holder.animate([
    { transform: start, easing: 'cubic-bezier(0.3, 0, 0.7, 0.8)' },
    { transform: pose(x + tx * 0.42 + ty * 0.06, y + ty * 0.42 - tx * 0.06, spin * 0.7, 0.93), offset: 0.55, easing: 'cubic-bezier(0.3, 0.3, 0.7, 1)' },
    { transform: pose(x + tx, y + ty, spin * 0.35, 0.8) }
  ], options);
  try { await flight.finished; } catch { /* abgebrochen */ }
  await finish();
  modal.classList.remove('fliegt');
  holder.style.transform = '';
  modal.getAnimations().forEach((a) => a.cancel());
  holder.getAnimations().forEach((a) => a.cancel());
}
