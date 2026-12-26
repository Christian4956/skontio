/**
 * Nach links wischen löscht: ein Stück zeigt „Löschen“, weit oder schnell löscht sofort.
 * Aufbau je Zeile: <… class="zettel-zug"><button class="zettel-weg" data-weg="id"> + die Zeile als letztes Kind.
 */
const OPEN = 112;

export const motionOff = () => document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initSwipeDelete(listEl, onDelete) {
  let drag = null;
  let openRow = null;
  let justDragged = false;

  const place = (box, x) => {
    box.style.setProperty('--zug', `${x}px`);
    box.classList.toggle('ist-offen', x < 0);
    box.classList.toggle('ist-weit', x <= -box.offsetWidth * 0.45);
  };
  const shut = (except = null) => {
    if (openRow && openRow !== except) { place(openRow, 0); openRow = null; }
  };

  async function remove(box) {
    openRow = null;
    if (!motionOff()) {
      const row = box.lastElementChild;
      await row.animate([{ transform: getComputedStyle(row).transform }, { transform: 'translateX(-105%)' }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    }
    onDelete(box.querySelector('[data-weg]').dataset.weg);
  }

  listEl.addEventListener('pointerdown', (e) => {
    justDragged = false;
    const box = e.target.closest('.zettel-zug');
    if (e.button !== 0 || !box || e.target.closest('[data-weg]')) return;
    drag = { box, id: e.pointerId, startX: e.clientX, startY: e.clientY, from: box === openRow ? -OPEN : 0, x: 0, moved: false, lastX: e.clientX, lastT: e.timeStamp, speed: 0 };
  });
  listEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < 10) return;
      drag.moved = true;
      drag.startX = e.clientX;
      shut(drag.box);
      drag.box.classList.add('wird-gezogen');
      listEl.setPointerCapture(e.pointerId);
      return;
    }
    drag.speed = (e.clientX - drag.lastX) / Math.max(1, e.timeStamp - drag.lastT);
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;
    drag.x = Math.min(0, drag.from + dx);
    place(drag.box, drag.x);
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { box, x, moved, speed } = drag;
    drag = null;
    if (!moved) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 160);
    box.classList.remove('wird-gezogen');
    if (e.type === 'pointerup' && (box.classList.contains('ist-weit') || (x < -60 && speed < -0.6))) {
      remove(box);
      return;
    }
    const stay = e.type === 'pointerup' && x < -48 && speed < 0.4;
    place(box, stay ? -OPEN : 0);
    openRow = stay ? box : null;
  };
  listEl.addEventListener('pointerup', release);
  listEl.addEventListener('pointercancel', release);

  // Vor den eigenen Klicks der Liste: nach dem Wischen kein Antippen, und ein offenes „Löschen“ geht erst einmal zu
  listEl.addEventListener('click', (e) => {
    const weg = e.target.closest('[data-weg]');
    if (openRow && !openRow.isConnected) openRow = null;
    if (!justDragged && !weg && !openRow) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (justDragged) return;
    if (weg) remove(weg.closest('.zettel-zug'));
    else shut();
  }, true);
}
