/**
 * Skontio Cinematic Motion Engine (Apple Zoom / Container-Transform FLIP).
 *
 * Stufen (in Einstellungen wählbar):
 * - 'off'    (Aus):   Sofortige Übergänge ohne Animationen (auch bei OS prefers-reduced-motion)
 * - 'normal' (An):    Elegante Container-Morphs & ruhige Apple-Kurven
 * - 'strong' (Stark): Volle Container-Transform-Physik (Button wächst physisch zum Fenster
 *                     & schrumpft mit Re-Dock-Bounce zurück), 3D-Hintergrund-Tiefe,
 *                     richtungsabhängige Tab-/Datums-Slides, Stagger-Kaskaden & Sparkle-Bursts.
 */

const modalTriggers = new WeakMap();
const activeShells = new WeakMap();
const activeAnims = new WeakMap();
const modalGenerations = new WeakMap();
const modalReturnFocus = new WeakMap();
const swipeDismissBindings = new WeakMap();
const swipeDismissState = new WeakMap();

const openModalStack = [];
let focusTrapInstalled = false;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

export function resolveMotionLevel(settingLevel = 'normal') {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return 'off';
  }
  if (settingLevel === 'reduced' || settingLevel === 'off') return 'off';
  return 'strong';
}

function bumpModalGeneration(modalEl) {
  const next = (modalGenerations.get(modalEl) || 0) + 1;
  modalGenerations.set(modalEl, next);
  return next;
}

function cancelElAnims(el) {
  const list = activeAnims.get(el);
  if (list) {
    list.forEach((a) => {
      try { a.cancel(); } catch { /* noop */ }
    });
    activeAnims.delete(el);
  }
}

function trackAnim(el, anim) {
  const list = activeAnims.get(el) || [];
  list.push(anim);
  activeAnims.set(el, list);
  const cleanup = () => {
    const cur = activeAnims.get(el);
    if (!cur) return;
    const next = cur.filter((x) => x !== anim);
    if (next.length) activeAnims.set(el, next);
    else activeAnims.delete(el);
  };
  anim.onfinish = cleanup;
  anim.oncancel = cleanup;
  return anim;
}

function cleanupMorphShell(modalEl) {
  const entry = activeShells.get(modalEl);
  if (entry) {
    try { entry.shell.remove(); } catch { /* noop */ }
    if (entry.hiddenTrigger) {
      entry.hiddenTrigger.style.visibility = '';
    }
    activeShells.delete(modalEl);
  }
}

function setAppDepth(active, level) {
  const frame = document.querySelector('.app-frame');
  if (!frame) return;
  if (level === 'off') {
    frame.classList.remove('is-receded');
    return;
  }
  frame.classList.toggle('is-receded', active);
}

function setAppInert(isInert) {
  const frame = document.querySelector('.app-frame');
  if (!frame) return;
  frame.inert = Boolean(isInert);
}

function parseColorOrFallback(colorStr, fallback) {
  if (!colorStr || colorStr === 'transparent' || colorStr === 'rgba(0, 0, 0, 0)') {
    return fallback;
  }
  return colorStr;
}

function isElementFocusableVisible(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('.hidden, [hidden], [aria-hidden="true"]')) return false;
  const closedDetails = el.closest('details:not([open])');
  if (closedDetails) {
    const summary = closedDetails.querySelector(':scope > summary');
    if (el !== summary && !summary?.contains(el)) return false;
  }
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementFocusableVisible);
}

function getTopmostOpenModal() {
  for (let i = openModalStack.length - 1; i >= 0; i -= 1) {
    const m = openModalStack[i];
    if (m && m.isConnected && !m.classList.contains('hidden') && m.dataset.closing !== 'true') {
      return m;
    }
  }
  const visible = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'))
    .filter((m) => m.dataset.closing !== 'true');
  return visible[visible.length - 1] || null;
}

function ensureFocusTrapListener() {
  if (focusTrapInstalled || typeof document === 'undefined') return;
  focusTrapInstalled = true;

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const topModal = getTopmostOpenModal();
    if (!topModal) return;

    const focusables = getFocusableElements(topModal);
    if (!focusables.length) {
      const sheet = topModal.querySelector('.sheet');
      if (sheet instanceof HTMLElement) {
        if (!sheet.hasAttribute('tabindex')) sheet.setAttribute('tabindex', '-1');
        e.preventDefault();
        sheet.focus({ preventScroll: true });
      }
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !topModal.contains(active)) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (active === last || !topModal.contains(active)) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  });
}

function focusInitialInModal(modalEl) {
  if (!modalEl || modalEl.classList.contains('hidden') || modalEl.dataset.closing === 'true') return;
  if (modalEl.contains(document.activeElement)) return;

  const sheet = modalEl.querySelector('.sheet');
  const root = sheet || modalEl;

  const primaryInput = Array.from(
    root.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([disabled]), textarea:not([disabled])')
  ).find(isElementFocusableVisible);

  if (primaryInput) {
    try { primaryInput.focus({ preventScroll: true }); } catch { /* noop */ }
    return;
  }

  const closeBtn = Array.from(
    root.querySelectorAll('.modal-x-btn, [data-close-modal]')
  ).find(isElementFocusableVisible);

  if (closeBtn) {
    try { closeBtn.focus({ preventScroll: true }); } catch { /* noop */ }
    return;
  }

  if (sheet instanceof HTMLElement) {
    if (!sheet.hasAttribute('tabindex')) sheet.setAttribute('tabindex', '-1');
    try { sheet.focus({ preventScroll: true }); } catch { /* noop */ }
  }
}

function pushModalStack(modalEl) {
  const idx = openModalStack.indexOf(modalEl);
  if (idx !== -1) openModalStack.splice(idx, 1);
  openModalStack.push(modalEl);
}

function removeModalStack(modalEl) {
  const idx = openModalStack.indexOf(modalEl);
  if (idx !== -1) openModalStack.splice(idx, 1);
}

function areScrollableAncestorsAtTop(target, sheet) {
  let el = target instanceof Element ? target : target?.parentElement;
  while (el && el !== sheet) {
    if (el.scrollTop > 1) return false;
    el = el.parentElement;
  }
  return sheet.scrollTop <= 1;
}

/**
 * Aktiviert natives Wischen nach unten zum Schließen für Bottom-Sheet-Modals
 * (Touch auf iOS/Android & Mauszeiger auf macOS/Desktop).
 *
 * - Ziehen am .sheet-grabber, an .sheet-nav oder im oberen Bereich von .sheet
 *   (wenn scrollbare Bereiche ganz oben sind)
 * - Respektiert data-close-only-x="true" (z. B. Kaffee-/Feedback-Popups)
 * - 1:1 Finger-Tracking, leichtes Gummiband nach oben (0.18), sanfter Backdrop-Fade
 * - Schließt ab > 95px oder schneller Abwärts-Geste (> 0.45 px/ms), sonst sanftes Zurückgleiten
 * - Bei data-motion="off": schließt sauber & sofort ohne Animation
 */
export function enableSheetSwipeDismiss(modalEl, { onClose, getMotionSetting } = {}) {
  if (!modalEl || !(modalEl instanceof Element)) return () => {};
  if (modalEl.dataset.closeOnlyX === 'true') return () => {};

  const sheet = modalEl.querySelector('.sheet');
  if (!sheet) return () => {};

  const existing = swipeDismissBindings.get(modalEl);
  if (existing) {
    if (typeof onClose === 'function') existing.config.onClose = onClose;
    if (typeof getMotionSetting === 'function') existing.config.getMotionSetting = getMotionSetting;
    return existing.destroy;
  }

  const config = {
    onClose: typeof onClose === 'function' ? onClose : null,
    getMotionSetting: typeof getMotionSetting === 'function' ? getMotionSetting : null
  };

  const resolveSetting = () => {
    if (config.getMotionSetting) return config.getMotionSetting();
    return document.documentElement.dataset.motion || 'normal';
  };

  const invokeClose = (setting) => {
    if (config.onClose) {
      config.onClose(modalEl);
      return;
    }
    const closeBtn = modalEl.querySelector('[data-close-modal]');
    if (closeBtn instanceof HTMLElement) {
      closeBtn.click();
      return;
    }
    closeModalToOrigin(modalEl, setting);
  };

  let drag = null;
  let suppressClickUntil = 0;

  const onPointerDown = (e) => {
    if (modalEl.classList.contains('hidden') || modalEl.dataset.closing === 'true') return;
    if (modalEl.dataset.closeOnlyX === 'true') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select, option, [contenteditable="true"]')) return;

    const fromGrabber = Boolean(target?.closest('.sheet-grabber, [data-sheet-grabber]'));
    const fromNav = Boolean(target?.closest('.sheet-nav'));
    const sheetRect = sheet.getBoundingClientRect();
    const fromTopZone = (e.clientY - sheetRect.top) <= 96;
    const atTop = areScrollableAncestorsAtTop(target, sheet);

    const eligible = fromGrabber || fromNav || (atTop && (e.pointerType !== 'mouse' || fromTopZone));
    if (!eligible) return;

    const now = performance.now();
    drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      velocity: 0,
      currentDy: 0,
      currentOffsetY: 0,
      currentOpacity: 1,
      sheetHeight: Math.max(240, sheetRect.height),
      fromGrabber,
      fromNav,
      startTarget: target,
      locked: false,
      captured: false
    };
  };

  const onPointerMove = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.locked) {
      const lockDist = drag.fromGrabber ? 4 : 8;
      if (!drag.fromGrabber && Math.abs(dx) > Math.abs(dy) * 1.15 && Math.abs(dx) > 8) {
        drag = null;
        return;
      }
      if (!drag.fromGrabber && dy < -6) {
        drag = null;
        return;
      }
      if ((drag.fromGrabber && Math.abs(dy) >= lockDist) || (!drag.fromGrabber && dy >= lockDist)) {
        if (!drag.fromGrabber && !areScrollableAncestorsAtTop(drag.startTarget, sheet)) {
          drag = null;
          return;
        }
        drag.locked = true;
        cleanupMorphShell(modalEl);
        cancelElAnims(modalEl);
        cancelElAnims(sheet);
        sheet.classList.add('is-sheet-dragging');
        try {
          sheet.setPointerCapture(e.pointerId);
          drag.captured = true;
        } catch { /* noop */ }
      } else {
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    const instantV = (e.clientY - drag.lastY) / dt;
    drag.velocity = drag.velocity * 0.4 + instantV * 0.6;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    const offsetY = dy >= 0 ? dy : dy * 0.18;
    drag.currentDy = dy;
    drag.currentOffsetY = offsetY;

    sheet.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;

    const level = resolveMotionLevel(resolveSetting());
    if (level !== 'off') {
      const progress = Math.min(1, Math.max(0, offsetY / Math.max(260, drag.sheetHeight * 0.55)));
      drag.currentOpacity = Number((1 - progress * 0.55).toFixed(3));
      modalEl.style.opacity = String(drag.currentOpacity);
    } else {
      drag.currentOpacity = 1;
      modalEl.style.opacity = '';
    }
  };

  const onTouchMove = (e) => {
    if (drag && drag.locked && e.cancelable) {
      e.preventDefault();
    }
  };

  const finishDrag = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const state = drag;
    drag = null;

    if (state.captured) {
      try { sheet.releasePointerCapture(e.pointerId); } catch { /* noop */ }
    }
    sheet.classList.remove('is-sheet-dragging');

    if (!state.locked) return;

    if (Math.abs(state.currentDy) > 8) {
      suppressClickUntil = performance.now() + 200;
    }

    const setting = resolveSetting();
    const level = resolveMotionLevel(setting);
    const shouldDismiss =
      e.type !== 'pointercancel' &&
      (state.currentOffsetY > 95 || (state.currentOffsetY > 24 && state.velocity > 0.45));

    if (shouldDismiss) {
      if (level === 'off') {
        sheet.style.transform = '';
        modalEl.style.opacity = '';
        swipeDismissState.delete(modalEl);
      } else {
        swipeDismissState.set(modalEl, {
          dy: state.currentOffsetY,
          opacity: state.currentOpacity
        });
      }
      invokeClose(setting);
      return;
    }

    // Sanft zurück an die Ausgangsposition gleiten
    if (level === 'off') {
      sheet.style.transform = '';
      modalEl.style.opacity = '';
      return;
    }

    const fromY = state.currentOffsetY;
    const fromOpacity = state.currentOpacity;
    sheet.style.transform = '';
    modalEl.style.opacity = '';

    trackAnim(
      sheet,
      sheet.animate(
        [
          { transform: `translate3d(0, ${fromY.toFixed(1)}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' }
        ],
        {
          duration: 420,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'none'
        }
      )
    );

    if (fromOpacity < 0.999) {
      trackAnim(
        modalEl,
        modalEl.animate(
          [{ opacity: fromOpacity }, { opacity: 1 }],
          {
            duration: 320,
            easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
            fill: 'none'
          }
        )
      );
    }
  };

  const onSheetClickCapture = (e) => {
    if (performance.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // Tastatur-Aktivierung auf dem Grabber-Button schließt das Sheet barrierefrei
    const grabber = e.target instanceof Element ? e.target.closest('.sheet-grabber, [data-sheet-grabber]') : null;
    if (grabber && e.detail === 0) {
      invokeClose(resolveSetting());
    }
  };

  sheet.addEventListener('pointerdown', onPointerDown);
  sheet.addEventListener('pointermove', onPointerMove);
  sheet.addEventListener('pointerup', finishDrag);
  sheet.addEventListener('pointercancel', finishDrag);
  sheet.addEventListener('touchmove', onTouchMove, { passive: false });
  sheet.addEventListener('click', onSheetClickCapture, true);

  const destroy = () => {
    sheet.removeEventListener('pointerdown', onPointerDown);
    sheet.removeEventListener('pointermove', onPointerMove);
    sheet.removeEventListener('pointerup', finishDrag);
    sheet.removeEventListener('pointercancel', finishDrag);
    sheet.removeEventListener('touchmove', onTouchMove);
    sheet.removeEventListener('click', onSheetClickCapture, true);
    swipeDismissBindings.delete(modalEl);
  };

  swipeDismissBindings.set(modalEl, { config, destroy });
  return destroy;
}

/**
 * Echter Container-Transform-Morph:
 * Das angetippte Feld / der Button hebt sich ab, wächst physisch zum vollen Fenster
 * und lässt den Inhalt ruhig hineingleiten.
 */
export function openModalWithOrigin(modalEl, triggerEl, settingLevel = 'strong') {
  if (!modalEl) return;

  const level = resolveMotionLevel(settingLevel);
  const sheet = modalEl.querySelector('.sheet');

  bumpModalGeneration(modalEl);
  delete modalEl.dataset.closing;
  modalEl.style.pointerEvents = '';
  modalEl.style.opacity = '';
  swipeDismissState.delete(modalEl);

  cleanupMorphShell(modalEl);
  cancelElAnims(modalEl);
  if (sheet) {
    cancelElAnims(sheet);
    sheet.style.transform = '';
    sheet.classList.remove('is-sheet-dragging');
    if (!sheet.hasAttribute('tabindex')) {
      sheet.setAttribute('tabindex', '-1');
    }
  }

  // Sicherstellen, dass Wischen nach unten auch ohne explizite Vorab-Bindung aktiv ist
  if (modalEl.dataset.closeOnlyX !== 'true' && !swipeDismissBindings.has(modalEl)) {
    enableSheetSwipeDismiss(modalEl);
  }

  const validTrigger = triggerEl && triggerEl instanceof Element && triggerEl.isConnected
    ? triggerEl
    : null;

  const prevFocused = document.activeElement instanceof HTMLElement && !modalEl.contains(document.activeElement)
    ? document.activeElement
    : null;
  if (!modalReturnFocus.has(modalEl)) {
    modalReturnFocus.set(modalEl, prevFocused || (validTrigger instanceof HTMLElement ? validTrigger : null));
  }

  if (validTrigger) {
    modalTriggers.set(modalEl, validTrigger);
  } else {
    modalTriggers.delete(modalEl);
  }

  // Trigger-Maße vor dem Öffnen sichern
  const triggerRect = validTrigger ? validTrigger.getBoundingClientRect() : null;
  const triggerCS = validTrigger ? getComputedStyle(validTrigger) : null;

  modalEl.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  pushModalStack(modalEl);
  ensureFocusTrapListener();
  setAppInert(true);

  queueMicrotask(() => focusInitialInModal(modalEl));

  if (!sheet || level === 'off') {
    setAppDepth(false, 'off');
    return;
  }

  setAppDepth(true, level);

  const sheetRect = sheet.getBoundingClientRect();
  const sheetCS = getComputedStyle(sheet);
  const sheetBg = sheetCS.backgroundColor || '#ffffff';
  const sheetRadius = sheetCS.borderRadius || '22px';

  const isStrong = level === 'strong';

  // Backdrop weich aufblenden (fill: 'backwards' blockiert spätere Drag-Opacity nicht)
  trackAnim(
    modalEl,
    modalEl.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      {
        duration: isStrong ? 460 : 320,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'backwards'
      }
    )
  );

  // Container-Morph direkt aus dem Button
  if (triggerRect && triggerRect.width > 0 && triggerRect.height > 0 && sheetRect.width > 0) {
    const triggerBg = parseColorOrFallback(triggerCS?.backgroundColor, sheetBg);
    const triggerRadius = triggerCS?.borderRadius || '24px';

    // Original-Button kurz ausblenden -> er verwandelt sich physisch in das Fenster
    validTrigger.style.visibility = 'hidden';

    const shell = document.createElement('div');
    shell.className = 'morph-shell';
    shell.style.left = `${triggerRect.left}px`;
    shell.style.top = `${triggerRect.top}px`;
    shell.style.width = `${triggerRect.width}px`;
    shell.style.height = `${triggerRect.height}px`;
    shell.style.borderRadius = triggerRadius;
    shell.style.backgroundColor = triggerBg;
    document.body.appendChild(shell);

    activeShells.set(modalEl, { shell, hiddenTrigger: validTrigger });

    const morphDur = isStrong ? 560 : 380;

    // 1. Physisches Herauswachsen der Fenster-Hülle aus dem angetippten Element
    const shellKeyframes = isStrong
      ? [
          {
            left: `${triggerRect.left}px`,
            top: `${triggerRect.top}px`,
            width: `${triggerRect.width}px`,
            height: `${triggerRect.height}px`,
            borderRadius: triggerRadius,
            backgroundColor: triggerBg,
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.14)',
            opacity: 1
          },
          {
            left: `${sheetRect.left - 4}px`,
            top: `${sheetRect.top - 4}px`,
            width: `${sheetRect.width + 8}px`,
            height: `${sheetRect.height + 8}px`,
            borderRadius: sheetRadius,
            backgroundColor: sheetBg,
            boxShadow: '0 28px 80px rgba(0, 0, 0, 0.30)',
            opacity: 1,
            offset: 0.66
          },
          {
            left: `${sheetRect.left}px`,
            top: `${sheetRect.top}px`,
            width: `${sheetRect.width}px`,
            height: `${sheetRect.height}px`,
            borderRadius: sheetRadius,
            backgroundColor: sheetBg,
            boxShadow: '0 24px 72px rgba(0, 0, 0, 0.24)',
            opacity: 0
          }
        ]
      : [
          {
            left: `${triggerRect.left}px`,
            top: `${triggerRect.top}px`,
            width: `${triggerRect.width}px`,
            height: `${triggerRect.height}px`,
            borderRadius: triggerRadius,
            backgroundColor: triggerBg,
            opacity: 1
          },
          {
            left: `${sheetRect.left}px`,
            top: `${sheetRect.top}px`,
            width: `${sheetRect.width}px`,
            height: `${sheetRect.height}px`,
            borderRadius: sheetRadius,
            backgroundColor: sheetBg,
            opacity: 0
          }
        ];

    const shellAnim = shell.animate(shellKeyframes, {
      duration: morphDur,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards'
    });

    shellAnim.onfinish = () => {
      if (activeShells.get(modalEl)?.shell === shell) {
        shell.remove();
        validTrigger.style.visibility = '';
        activeShells.delete(modalEl);
      }
    };

    // 2. Echtes Sheet übernimmt nahtlos im letzten Drittel (fill: 'backwards' -> kein Transform-Lock!)
    const dx = (triggerRect.left + triggerRect.width / 2) - (sheetRect.left + sheetRect.width / 2);
    const dy = (triggerRect.top + triggerRect.height / 2) - (sheetRect.top + sheetRect.height / 2);

    trackAnim(
      sheet,
      sheet.animate(
        isStrong
          ? [
              {
                opacity: 0,
                transform: `translate3d(${dx * 0.12}px, ${dy * 0.12}px, 0) scale(0.95)`
              },
              {
                opacity: 0,
                transform: `translate3d(${dx * 0.05}px, ${dy * 0.05}px, 0) scale(0.975)`,
                offset: 0.36
              },
              {
                opacity: 1,
                transform: 'translate3d(0, 0, 0) scale(1)'
              }
            ]
          : [
              { opacity: 0, transform: 'scale(0.96)' },
              { opacity: 0, transform: 'scale(0.98)', offset: 0.35 },
              { opacity: 1, transform: 'scale(1)' }
            ],
        {
          duration: isStrong ? 600 : 400,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'backwards'
        }
      )
    );

    // 3. Innere Elemente im Fenster gleiten ruhig herein
    if (isStrong) {
      const innerItems = sheet.querySelectorAll(
        '.sheet-nav, .product-compact-head, .price-box, .form-actions, .scanner-viewport-wrap, .scanner-tools, .demo-barcodes, .budget-form > *, .receipt-hero-card, .receipt-upload-actions'
      );
      Array.from(innerItems).forEach((el, idx) => {
        el.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 10px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' }
          ],
          {
            duration: 440,
            delay: 200 + idx * 50,
            easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
            fill: 'backwards'
          }
        );
      });
    }
    return;
  }

  // Drop-in von oben (für Kaffee- & Feedback-Popups)
  if (modalEl.dataset.dropTop === 'true') {
    trackAnim(
      sheet,
      sheet.animate(
        [
          { transform: 'translate3d(0, -100px, 0) scale(0.96)', opacity: 0 },
          { transform: 'translate3d(0, 4px, 0) scale(1.004)', opacity: 1, offset: 0.74 },
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
        ],
        {
          duration: 600,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'backwards'
        }
      )
    );
    return;
  }

  // Fallback ohne Trigger: ruhiger, flüssiger Aufstieg
  trackAnim(
    sheet,
    sheet.animate(
      isStrong
        ? [
            { transform: 'translate3d(0, 40px, 0) scale(0.97)', opacity: 0 },
            { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
          ]
        : [
            { transform: 'translate3d(0, 28px, 0)', opacity: 0 },
            { transform: 'translate3d(0, 0, 0)', opacity: 1 }
          ],
      {
        duration: isStrong ? 520 : 360,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'backwards'
      }
    )
  );
}

/**
 * Schließt das Fenster sauber (Race-Condition-sicher via Generation-Counter)
 * und stellt Hintergrund-Interaktion sowie Tastaturfokus wieder her.
 */
export async function closeModalToOrigin(modalEl, settingLevel = 'strong') {
  if (!modalEl || modalEl.classList.contains('hidden') || modalEl.dataset.closing === 'true') {
    return;
  }

  const gen = bumpModalGeneration(modalEl);
  const isCurrent = () => modalGenerations.get(modalEl) === gen;

  modalEl.dataset.closing = 'true';
  modalEl.style.pointerEvents = 'none';

  const level = resolveMotionLevel(settingLevel);
  const sheet = modalEl.querySelector('.sheet');
  const swipeState = swipeDismissState.get(modalEl);
  swipeDismissState.delete(modalEl);

  cleanupMorphShell(modalEl);
  cancelElAnims(modalEl);
  if (sheet) {
    cancelElAnims(sheet);
    sheet.classList.remove('is-sheet-dragging');
  }

  const finishClose = () => {
    if (!isCurrent()) return;

    delete modalEl.dataset.closing;
    modalEl.style.pointerEvents = '';
    modalEl.style.opacity = '';
    if (sheet) {
      sheet.style.transform = '';
      sheet.classList.remove('is-sheet-dragging');
    }

    modalEl.classList.add('hidden');
    removeModalStack(modalEl);

    const returnTarget = modalReturnFocus.get(modalEl);
    modalReturnFocus.delete(modalEl);

    const remainingOpen = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'));
    if (!remainingOpen.length) {
      document.body.style.overflow = '';
      setAppDepth(false, level);
      setAppInert(false);
      if (returnTarget && returnTarget.isConnected && typeof returnTarget.focus === 'function') {
        try { returnTarget.focus({ preventScroll: true }); } catch { /* noop */ }
      }
    } else {
      const topRemaining = getTopmostOpenModal();
      if (topRemaining && !topRemaining.contains(document.activeElement)) {
        focusInitialInModal(topRemaining);
      }
    }
  };

  if (!sheet || level === 'off') {
    finishClose();
    return;
  }

  const isStrong = level === 'strong';
  const anyOtherOpen = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'))
    .some((m) => m !== modalEl && m.dataset.closing !== 'true');
  if (!anyOtherOpen) {
    setAppDepth(false, level);
  }

  const sheetRect = sheet.getBoundingClientRect();
  const triggerEl = modalTriggers.get(modalEl);
  const validTrigger = triggerEl && triggerEl.isConnected ? triggerEl : null;
  const triggerRect = validTrigger ? validTrigger.getBoundingClientRect() : null;
  const hasVisibleTrigger = Boolean(
    triggerRect && triggerRect.width > 0 && triggerRect.height > 0 && sheetRect.width > 0
  );

  // Wurde per Wischen nach unten ausgelöst und es gibt KEINEN Ursprungs-Button -> weich ausgleiten
  if (swipeState && !hasVisibleTrigger) {
    const startY = swipeState.dy || 0;
    const startOpacity = typeof swipeState.opacity === 'number' ? swipeState.opacity : 1;
    const endY = Math.max(sheetRect.height + 48, 360);

    sheet.style.transform = '';
    modalEl.style.opacity = '';

    trackAnim(
      modalEl,
      modalEl.animate(
        [{ opacity: startOpacity }, { opacity: 0 }],
        { duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
      )
    );

    const swipeOutAnim = trackAnim(
      sheet,
      sheet.animate(
        [
          { transform: `translate3d(0, ${startY.toFixed(1)}px, 0)`, opacity: 1 },
          { transform: `translate3d(0, ${endY.toFixed(0)}px, 0)`, opacity: 0.92 }
        ],
        { duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
      )
    );

    try { await swipeOutAnim.finished; } catch { /* noop */ }
    if (!isCurrent()) return;
    cancelElAnims(modalEl);
    cancelElAnims(sheet);
    finishClose();
    return;
  }

  const sheetCS = getComputedStyle(sheet);
  const sheetBg = sheetCS.backgroundColor || '#ffffff';
  const sheetRadius = sheetCS.borderRadius || '22px';
  const triggerCS = validTrigger ? getComputedStyle(validTrigger) : null;

  const startBackdropOpacity = swipeState && typeof swipeState.opacity === 'number' ? swipeState.opacity : 1;
  const dur = swipeState ? 340 : (isStrong ? 460 : 320);

  if (swipeState) {
    sheet.style.transform = '';
    modalEl.style.opacity = '';
  }

  trackAnim(
    modalEl,
    modalEl.animate(
      [{ opacity: startBackdropOpacity }, { opacity: 0 }],
      { duration: dur, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
    )
  );

  if (hasVisibleTrigger) {
    const triggerBg = parseColorOrFallback(triggerCS?.backgroundColor, sheetBg);
    const triggerRadius = triggerCS?.borderRadius || '24px';

    validTrigger.style.visibility = 'hidden';

    // Sheet schnell ausblenden, während die Morph-Hülle übernimmt
    trackAnim(
      sheet,
      sheet.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(0.96)' }
        ],
        { duration: 110, easing: 'ease-out', fill: 'forwards' }
      )
    );

    const shell = document.createElement('div');
    shell.className = 'morph-shell';
    shell.style.left = `${sheetRect.left}px`;
    shell.style.top = `${sheetRect.top}px`;
    shell.style.width = `${sheetRect.width}px`;
    shell.style.height = `${sheetRect.height}px`;
    shell.style.borderRadius = sheetRadius;
    shell.style.backgroundColor = sheetBg;
    document.body.appendChild(shell);

    activeShells.set(modalEl, { shell, hiddenTrigger: validTrigger });

    const shellAnim = shell.animate(
      [
        {
          left: `${sheetRect.left}px`,
          top: `${sheetRect.top}px`,
          width: `${sheetRect.width}px`,
          height: `${sheetRect.height}px`,
          borderRadius: sheetRadius,
          backgroundColor: sheetBg,
          boxShadow: '0 24px 70px rgba(0, 0, 0, 0.24)',
          opacity: 1
        },
        {
          left: `${triggerRect.left}px`,
          top: `${triggerRect.top}px`,
          width: `${triggerRect.width}px`,
          height: `${triggerRect.height}px`,
          borderRadius: triggerRadius,
          backgroundColor: triggerBg,
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)',
          opacity: 0.96
        }
      ],
      {
        duration: dur,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        fill: 'forwards'
      }
    );

    try {
      await shellAnim.finished;
    } catch {
      // Abgebrochen
    }

    if (!isCurrent()) return;

    cleanupMorphShell(modalEl);
    cancelElAnims(modalEl);
    cancelElAnims(sheet);
    finishClose();

    // Sanftes Re-Dock-Settle auf dem Ursprungs-Button
    if (isStrong && validTrigger.isConnected) {
      validTrigger.animate(
        [
          { transform: 'scale(0.95)' },
          { transform: 'scale(1.03)', offset: 0.54 },
          { transform: 'scale(1)' }
        ],
        {
          duration: 440,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
        }
      );
    }
    return;
  }

  // Fallback ohne Trigger (Drop-Top fährt weich nach oben wieder raus)
  const closeEndTransform = modalEl.dataset.dropTop === 'true'
    ? 'translate3d(0, -84px, 0) scale(0.96)'
    : 'translate3d(0, 48px, 0) scale(0.96)';

  const fallAnim = trackAnim(
    sheet,
    sheet.animate(
      [
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
        { transform: closeEndTransform, opacity: 0 }
      ],
      { duration: dur, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
    )
  );

  try { await fallAnim.finished; } catch { /* noop */ }
  if (!isCurrent()) return;
  cancelElAnims(modalEl);
  cancelElAnims(sheet);
  finishClose();
}

/**
 * Richtungsabhängige Ansichts- oder Datums-Transition (links / rechts).
 */
export function directionalSlide(el, direction = 1, settingLevel = 'strong') {
  const level = resolveMotionLevel(settingLevel);
  if (level === 'off' || !el) return;

  const isStrong = level === 'strong';
  const offset = (isStrong ? 20 : 12) * (direction >= 0 ? 1 : -1);

  el.animate(
    [
      { opacity: 0, transform: `translate3d(${offset}px, 0, 0)` },
      { opacity: 1, transform: 'translate3d(0, 0, 0)' }
    ],
    {
      duration: isStrong ? 520 : 340,
      easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
      fill: 'backwards'
    }
  );
}

/**
 * Sanfter, ruhiger Text-Wechsel für die Datumsanzeige (Tag / Woche / Monat & < / >).
 * Alter Text gleitet weich aus, neuer Text gleitet ruhig ein – ohne dass Pfeile springen.
 */
export function swapDateLabel(labelEl, newText, { axis = 'y', direction = 1, settingLevel = 'normal' } = {}) {
  const prevText = labelEl.textContent || '';
  if (prevText === newText) return;

  const level = resolveMotionLevel(settingLevel);
  const parent = labelEl.parentElement;

  if (level === 'off' || !parent) {
    labelEl.textContent = newText;
    return;
  }

  // Vorherige Ghost-Labels entfernen, falls schnell geklickt wird
  parent.querySelectorAll('.date-label-ghost').forEach((g) => g.remove());
  cancelElAnims(labelEl);

  const dir = direction >= 0 ? 1 : -1;
  const dist = axis === 'x' ? 22 : 14;
  const outTransform = axis === 'x'
    ? `translate3d(calc(-50% + ${-dir * dist}px), -50%, 0)`
    : `translate3d(-50%, calc(-50% + ${-dir * dist}px), 0)`;
  const inStartTransform = axis === 'x'
    ? `translate3d(${dir * dist}px, 0, 0)`
    : `translate3d(0, ${dir * dist}px, 0)`;

  // Alter Text als ruhiger Ghost, der weich ausgleitet
  const ghost = document.createElement('span');
  ghost.className = 'date-label-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.textContent = prevText;
  parent.appendChild(ghost);

  const ghostAnim = ghost.animate(
    [
      { opacity: 1, transform: 'translate3d(-50%, -50%, 0)', filter: 'blur(0px)' },
      { opacity: 0, transform: outTransform, filter: 'blur(2px)' }
    ],
    {
      duration: 460,
      easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
      fill: 'forwards'
    }
  );
  ghostAnim.onfinish = () => ghost.remove();

  // Neuer Text gleitet ruhig und gleichmäßig ein
  labelEl.textContent = newText;
  trackAnim(
    labelEl,
    labelEl.animate(
      [
        { opacity: 0, transform: inStartTransform, filter: 'blur(2px)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)', filter: 'blur(0px)' }
      ],
      {
        duration: 520,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'backwards'
      }
    )
  );
}

/**
 * Ruhige, sanfte Einblend-Kaskade für Listen & Karten beim Zeitraum- oder Tab-Wechsel
 * (bewusst ohne aggressives Aufploppen).
 */
export function staggerReveal(elements, settingLevel = 'normal', { gentle = false } = {}) {
  const level = resolveMotionLevel(settingLevel);
  if (level === 'off' || !elements || !elements.length) return;

  const stepMs = gentle ? 60 : 55;
  const dur = gentle ? 560 : 520;
  const yStart = gentle ? 8 : 12;

  Array.from(elements).slice(0, 14).forEach((el, i) => {
    if (!(el instanceof Element)) return;
    el.animate(
      [
        { opacity: 0, transform: `translate3d(0, ${yStart}px, 0)` },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ],
      {
        duration: dur,
        delay: i * stepMs,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'backwards'
      }
    );
  });
}

/**
 * Sanfter Impuls (z. B. beim Speichern, Akzentwechsel oder Mengen-Klick).
 */
export function pulsePop(el, settingLevel = 'strong') {
  const level = resolveMotionLevel(settingLevel);
  if (level === 'off' || !el) return;
  const peak = level === 'strong' ? 1.038 : 1.02;
  el.animate(
    [
      { transform: 'scale(1)' },
      { transform: `scale(${peak})`, offset: 0.46 },
      { transform: 'scale(1)' }
    ],
    {
      duration: level === 'strong' ? 460 : 320,
      easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
    }
  );
}

/**
 * Sanfter Funken-Ring (für ★ Favorit & Akzentfarb-Wechsel).
 */
export function burstRing(anchorEl, color = 'var(--accent)', settingLevel = 'strong') {
  const level = resolveMotionLevel(settingLevel);
  if (level !== 'strong' || !anchorEl || !anchorEl.isConnected) return;

  const rect = anchorEl.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const ring = document.createElement('div');
  ring.className = 'motion-burst-ring';
  ring.style.left = `${rect.left + rect.width / 2 - size / 2}px`;
  ring.style.top = `${rect.top + rect.height / 2 - size / 2}px`;
  ring.style.width = `${size}px`;
  ring.style.height = `${size}px`;
  ring.style.borderColor = color;
  document.body.appendChild(ring);

  const anim = ring.animate(
    [
      { transform: 'scale(0.84)', opacity: 0.72, borderWidth: '2.5px' },
      { transform: 'scale(1.9)', opacity: 0, borderWidth: '1px' }
    ],
    {
      duration: 660,
      easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
      fill: 'forwards'
    }
  );
  anim.onfinish = () => ring.remove();
}

/**
 * Elastische "Stretch-Bubble"-Animation für Tab-Bar, Sidebar & Segmented Controls:
 * Die Bubble dehnt sich erst über Start- UND Ziel-Button aus (beide kurz gemeinsam in der Bubble)
 * und zieht sich dann sauber auf den Ziel-Button zusammen.
 */
export function animateStretchBubble(
  indicatorEl,
  fromBtn,
  toBtn,
  settingLevel = 'normal',
  { axis = 'x' } = {}
) {
  if (!indicatorEl || !toBtn) return;
  const level = resolveMotionLevel(settingLevel);

  const toLeft = toBtn.offsetLeft;
  const toTop = toBtn.offsetTop;
  const toWidth = toBtn.offsetWidth;
  const toHeight = toBtn.offsetHeight;

  if (toWidth <= 0 || toHeight <= 0) return;

  cancelElAnims(indicatorEl);

  const setFinalBox = () => {
    indicatorEl.style.left = `${toLeft}px`;
    indicatorEl.style.top = `${toTop}px`;
    indicatorEl.style.width = `${toWidth}px`;
    indicatorEl.style.height = `${toHeight}px`;
    indicatorEl.style.transform = 'none';
  };

  if (level === 'off' || !fromBtn || fromBtn === toBtn) {
    setFinalBox();
    return;
  }

  const fromLeft = fromBtn.offsetLeft;
  const fromTop = fromBtn.offsetTop;
  const fromWidth = fromBtn.offsetWidth;
  const fromHeight = fromBtn.offsetHeight;

  if (fromWidth <= 0 || fromHeight <= 0) {
    setFinalBox();
    return;
  }

  if (axis === 'y') {
    const minTop = Math.min(fromTop, toTop);
    const maxBottom = Math.max(fromTop + fromHeight, toTop + toHeight);
    const spanHeight = maxBottom - minTop;

    setFinalBox();
    trackAnim(
      indicatorEl,
      indicatorEl.animate(
        [
          {
            top: `${fromTop}px`,
            height: `${fromHeight}px`,
            left: `${fromLeft}px`,
            width: `${fromWidth}px`,
            transform: 'scaleX(1)'
          },
          {
            top: `${minTop}px`,
            height: `${spanHeight}px`,
            left: `${toLeft}px`,
            width: `${toWidth}px`,
            transform: 'scaleX(0.975)',
            offset: 0.46
          },
          {
            top: `${toTop}px`,
            height: `${toHeight}px`,
            left: `${toLeft}px`,
            width: `${toWidth}px`,
            transform: 'scaleX(1)'
          }
        ],
        {
          duration: 600,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'none'
        }
      )
    );
    return;
  }

  // Horizontal (Tab-Bar & Segmented Controls)
  const minLeft = Math.min(fromLeft, toLeft);
  const maxRight = Math.max(fromLeft + fromWidth, toLeft + toWidth);
  const spanWidth = maxRight - minLeft;

  setFinalBox();
  trackAnim(
    indicatorEl,
    indicatorEl.animate(
      [
        {
          left: `${fromLeft}px`,
          width: `${fromWidth}px`,
          top: `${fromTop}px`,
          height: `${fromHeight}px`,
          transform: 'scaleY(1)'
        },
        {
          left: `${minLeft}px`,
          width: `${spanWidth}px`,
          top: `${toTop}px`,
          height: `${toHeight}px`,
          transform: 'scaleY(0.965)',
          offset: 0.46
        },
        {
          left: `${toLeft}px`,
          width: `${toWidth}px`,
          top: `${toTop}px`,
          height: `${toHeight}px`,
          transform: 'scaleY(1)'
        }
      ],
      {
        duration: 600,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'none'
      }
    )
  );
}

/**
 * Animiert das jeweilige Navigations-Icon ruhig & flüssig beim Aktivieren
 * (Balken wachsen, Preisschild neigt sich weich, Zahnrad dreht sich glatt).
 */
export function animateNavIcon(navBtn, tabKey, settingLevel = 'normal') {
  const level = resolveMotionLevel(settingLevel);
  if (level === 'off' || !navBtn) return;
  const svg = navBtn.querySelector('svg');
  if (!svg) return;

  if (tabKey === 'dashboard') {
    const bars = svg.querySelectorAll('rect');
    bars.forEach((bar, i) => {
      bar.style.transformBox = 'fill-box';
      bar.style.transformOrigin = 'center bottom';
      bar.animate(
        [
          { transform: 'scaleY(0.5)' },
          { transform: 'scaleY(1.05)', offset: 0.62 },
          { transform: 'scaleY(1)' }
        ],
        {
          duration: 600,
          delay: i * 85,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
        }
      );
    });
    return;
  }

  if (tabKey === 'products') {
    svg.animate(
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(-8deg) scale(1.06)', offset: 0.4 },
        { transform: 'rotate(3deg) scale(1.02)', offset: 0.72 },
        { transform: 'rotate(0deg) scale(1)' }
      ],
      {
        duration: 640,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
      }
    );
    return;
  }

  if (tabKey === 'settings') {
    svg.animate(
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(92deg) scale(1.04)', offset: 0.72 },
        { transform: 'rotate(90deg) scale(1)' }
      ],
      {
        duration: 640,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
      }
    );
  }
}

/**
 * Animiert sichtbare Icons in der aktiven Ansicht ruhig & flüssig ohne Hektik.
 */
export function animateViewIcons(viewEl, settingLevel = 'normal') {
  const level = resolveMotionLevel(settingLevel);
  if (level === 'off') return;

  const plusSvg = document.querySelector('#btn-quick-manual svg');
  if (plusSvg) {
    plusSvg.animate(
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(90deg) scale(1.05)', offset: 0.68 },
        { transform: 'rotate(90deg) scale(1)' }
      ],
      { duration: 600, delay: 60, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' }
    );
  }

  document.querySelectorAll('#btn-header-scan svg, #btn-open-scanner svg').forEach((scanSvg) => {
    scanSvg.animate(
      [
        { transform: 'scale(0.94)' },
        { transform: 'scale(1.06)', offset: 0.54 },
        { transform: 'scale(1)' }
      ],
      { duration: 600, delay: 100, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' }
    );
  });

  if (!viewEl) return;

  const icons = viewEl.querySelectorAll(
    '.empty-icon-wrap svg, .cat-icon-badge svg, .product-db-thumb svg, .btn-instant-rebuy svg, .search-field svg, .support-emblem svg, .kofi-featured-badge svg, .btn-icon-circle svg'
  );
  Array.from(icons).slice(0, 18).forEach((svg, idx) => {
    svg.animate(
      [
        { transform: 'scale(0.92)', opacity: 0.72 },
        { transform: 'scale(1.03)', opacity: 1, offset: 0.62 },
        { transform: 'scale(1)', opacity: 1 }
      ],
      {
        duration: 580,
        delay: 90 + idx * 50,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'backwards'
      }
    );
  });
}
