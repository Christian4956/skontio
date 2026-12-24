/**
 * Skontio Cinematic Motion Engine (Apple Zoom / Container-Transform FLIP).
 *
 * Stufen (in Einstellungen wählbar):
 * - 'off'    (Aus):   Sofortige Übergänge ohne Animationen (auch bei OS prefers-reduced-motion)
 * - 'normal' (An):    Elegante Container-Morphs & saubere Apple-Kurven
 * - 'strong' (Stark): Volle Container-Transform-Physik (Button wächst physisch zum Fenster
 *                     & schrumpft mit Re-Dock-Bounce zurück), 3D-Hintergrund-Tiefe,
 *                     richtungsabhängige Tab-/Datums-Slides, Stagger-Kaskaden & Sparkle-Bursts.
 */

const modalTriggers = new WeakMap();
const activeShells = new WeakMap();
const activeAnims = new WeakMap();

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
  anim.onfinish = () => {
    const cur = activeAnims.get(el);
    if (!cur) return;
    const next = cur.filter((x) => x !== anim);
    if (next.length) activeAnims.set(el, next);
    else activeAnims.delete(el);
  };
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

function parseColorOrFallback(colorStr, fallback) {
  if (!colorStr || colorStr === 'transparent' || colorStr === 'rgba(0, 0, 0, 0)') {
    return fallback;
  }
  return colorStr;
}

/**
 * Echter Container-Transform-Morph:
 * Das angetippte Feld / der Button hebt sich ab, wächst physisch zum vollen Fenster
 * und lässt den Inhalt federnd hineingleiten.
 */
export function openModalWithOrigin(modalEl, triggerEl, settingLevel = 'strong') {
  const level = resolveMotionLevel(settingLevel);
  const sheet = modalEl.querySelector('.sheet');

  cleanupMorphShell(modalEl);
  cancelElAnims(modalEl);
  if (sheet) cancelElAnims(sheet);

  const validTrigger = triggerEl && triggerEl instanceof Element && triggerEl.isConnected
    ? triggerEl
    : null;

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

  // Backdrop weich aufblenden
  trackAnim(
    modalEl,
    modalEl.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      {
        duration: isStrong ? 520 : 360,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'both'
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

    const morphDur = isStrong ? 640 : 420;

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
            left: `${sheetRect.left - 5}px`,
            top: `${sheetRect.top - 6}px`,
            width: `${sheetRect.width + 10}px`,
            height: `${sheetRect.height + 10}px`,
            borderRadius: sheetRadius,
            backgroundColor: sheetBg,
            boxShadow: '0 32px 90px rgba(0, 0, 0, 0.34)',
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
            boxShadow: '0 28px 80px rgba(0, 0, 0, 0.28)',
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

    // 2. Echtes Sheet übernimmt nahtlos im letzten Drittel mit elastischem Settle
    const dx = (triggerRect.left + triggerRect.width / 2) - (sheetRect.left + sheetRect.width / 2);
    const dy = (triggerRect.top + triggerRect.height / 2) - (sheetRect.top + sheetRect.height / 2);

    trackAnim(
      sheet,
      sheet.animate(
        isStrong
          ? [
              {
                opacity: 0,
                transform: `translate3d(${dx * 0.14}px, ${dy * 0.14}px, 0) scale(0.94)`
              },
              {
                opacity: 0,
                transform: `translate3d(${dx * 0.06}px, ${dy * 0.06}px, 0) scale(0.97)`,
                offset: 0.36
              },
              {
                opacity: 1,
                transform: 'translate3d(0, -1px, 0) scale(1.006)',
                offset: 0.78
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
          duration: isStrong ? 680 : 440,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'both'
        }
      )
    );

    // 3. Innere Elemente im Fenster gleiten ruhig herein
    if (isStrong) {
      const innerItems = sheet.querySelectorAll(
        '.sheet-nav, .product-compact-head, .price-box, .form-actions, .scanner-viewport-wrap, .scanner-tools, .demo-barcodes, .budget-form > *'
      );
      Array.from(innerItems).forEach((el, idx) => {
        el.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 12px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' }
          ],
          {
            duration: 500,
            delay: 240 + idx * 60,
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
          { transform: 'translate3d(0, -120px, 0) scale(0.95)', opacity: 0 },
          { transform: 'translate3d(0, 8px, 0) scale(1.008)', opacity: 1, offset: 0.72 },
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
        ],
        {
          duration: 660,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'both'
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
            { transform: 'translate3d(0, 48px, 0) scale(0.95)', opacity: 0 },
            { transform: 'translate3d(0, -2px, 0) scale(1.006)', opacity: 1, offset: 0.76 },
            { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
          ]
        : [
            { transform: 'translate3d(0, 32px, 0)', opacity: 0 },
            { transform: 'translate3d(0, 0, 0)', opacity: 1 }
          ],
      {
        duration: isStrong ? 620 : 400,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'both'
      }
    )
  );
}

/**
 * Schließt das Fenster und lässt es physisch zurück in den Ursprungs-Button schrumpfen,
 * gefolgt von einem knackigen Re-Dock-Bounce auf dem Button!
 */
export async function closeModalToOrigin(modalEl, settingLevel = 'strong') {
  if (modalEl.classList.contains('hidden')) return;

  const level = resolveMotionLevel(settingLevel);
  const sheet = modalEl.querySelector('.sheet');

  cleanupMorphShell(modalEl);
  cancelElAnims(modalEl);
  if (sheet) cancelElAnims(sheet);

  const finishClose = () => {
    modalEl.classList.add('hidden');
    const anyOpen = document.querySelector('.modal-overlay:not(.hidden)');
    if (!anyOpen) {
      document.body.style.overflow = '';
      setAppDepth(false, level);
    }
  };

  if (!sheet || level === 'off') {
    finishClose();
    return;
  }

  const isStrong = level === 'strong';
  const triggerEl = modalTriggers.get(modalEl);
  const validTrigger = triggerEl && triggerEl.isConnected ? triggerEl : null;

  const anyOtherOpen = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'))
    .some((m) => m !== modalEl);
  if (!anyOtherOpen) {
    setAppDepth(false, level);
  }

  const sheetRect = sheet.getBoundingClientRect();
  const sheetCS = getComputedStyle(sheet);
  const sheetBg = sheetCS.backgroundColor || '#ffffff';
  const sheetRadius = sheetCS.borderRadius || '22px';

  const triggerRect = validTrigger ? validTrigger.getBoundingClientRect() : null;
  const triggerCS = validTrigger ? getComputedStyle(validTrigger) : null;

  const dur = isStrong ? 520 : 340;

  trackAnim(
    modalEl,
    modalEl.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: dur, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
    )
  );

  if (triggerRect && triggerRect.width > 0 && triggerRect.height > 0 && sheetRect.width > 0) {
    const triggerBg = parseColorOrFallback(triggerCS?.backgroundColor, sheetBg);
    const triggerRadius = triggerCS?.borderRadius || '24px';

    validTrigger.style.visibility = 'hidden';

    // Sheet schnell ausblenden, während die Morph-Hülle übernimmt
    trackAnim(
      sheet,
      sheet.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(0.95)' }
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
          boxShadow: '0 24px 70px rgba(0, 0, 0, 0.26)',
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

    cleanupMorphShell(modalEl);
    cancelElAnims(modalEl);
    cancelElAnims(sheet);
    finishClose();

    // Sanftes Re-Dock-Settle auf dem Ursprungs-Button
    if (isStrong && validTrigger.isConnected) {
      validTrigger.animate(
        [
          { transform: 'scale(0.94)' },
          { transform: 'scale(1.04)', offset: 0.52 },
          { transform: 'scale(1)' }
        ],
        {
          duration: 500,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
        }
      );
    }
    return;
  }

  // Fallback ohne Trigger (Drop-Top fährt weich nach oben wieder raus)
  const closeEndTransform = modalEl.dataset.dropTop === 'true'
    ? 'translate3d(0, -90px, 0) scale(0.95)'
    : 'translate3d(0, 44px, 0) scale(0.94)';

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
  const offset = (isStrong ? 24 : 14) * (direction >= 0 ? 1 : -1);

  el.animate(
    [
      { opacity: 0, transform: `translate3d(${offset}px, 0, 0)` },
      { opacity: 1, transform: 'translate3d(0, 0, 0)' }
    ],
    {
      duration: isStrong ? 580 : 360,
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
  const dist = axis === 'x' ? 24 : 16;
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
      duration: 500,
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
        duration: 580,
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

  const stepMs = gentle ? 75 : 65;
  const dur = gentle ? 660 : 600;
  const yStart = gentle ? 10 : 14;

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
  const peak = level === 'strong' ? 1.045 : 1.02;
  el.animate(
    [
      { transform: 'scale(1)' },
      { transform: `scale(${peak})`, offset: 0.46 },
      { transform: 'scale(1)' }
    ],
    {
      duration: level === 'strong' ? 520 : 340,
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
      { transform: 'scale(0.8)', opacity: 0.78, borderWidth: '3px' },
      { transform: 'scale(2.0)', opacity: 0, borderWidth: '1px' }
    ],
    {
      duration: 720,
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
            transform: 'scaleX(0.97)',
            offset: 0.48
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
          duration: 680,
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
          transform: 'scaleY(0.96)',
          offset: 0.48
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
        duration: 680,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'none'
      }
    )
  );
}

/**
 * Animiert das jeweilige Navigations-Icon ruhig & flüssig beim Aktivieren
 * (Balken wachsen, Preisschild schwingt weich, Zahnrad dreht sich glatt).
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
          { transform: 'scaleY(0.45)' },
          { transform: 'scaleY(1.08)', offset: 0.6 },
          { transform: 'scaleY(1)' }
        ],
        {
          duration: 660,
          delay: i * 95,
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
        { transform: 'rotate(-10deg) scale(1.08)', offset: 0.36 },
        { transform: 'rotate(6deg) scale(1.03)', offset: 0.7 },
        { transform: 'rotate(0deg) scale(1)' }
      ],
      {
        duration: 740,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
      }
    );
    return;
  }

  if (tabKey === 'settings') {
    svg.animate(
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(94deg) scale(1.06)', offset: 0.72 },
        { transform: 'rotate(90deg) scale(1)' }
      ],
      {
        duration: 740,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)'
      }
    );
  }
}

/**
 * Animiert alle sichtbaren Icons in der aktiven Ansicht & Toolbar ruhig & flüssig
 * (Kassenzettel, Scan-Symbol, Ohne-Code-Plus, Kategorien, Produkte, Ko-fi-Tasse).
 */
export function animateViewIcons(viewEl, settingLevel = 'normal') {
  const level = resolveMotionLevel(settingLevel);
  if (level === 'off') return;

  // 1. Toolbar-Icons (+ dreht sich ruhig, Scan atmet weich)
  const plusSvg = document.querySelector('#btn-quick-manual svg');
  if (plusSvg) {
    plusSvg.animate(
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(90deg) scale(1.08)', offset: 0.68 },
        { transform: 'rotate(90deg) scale(1)' }
      ],
      { duration: 680, delay: 70, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' }
    );
  }

  document.querySelectorAll('#btn-header-scan svg, #btn-open-scanner svg').forEach((scanSvg) => {
    scanSvg.animate(
      [
        { transform: 'scale(0.92)' },
        { transform: 'scale(1.1)', offset: 0.54 },
        { transform: 'scale(1)' }
      ],
      { duration: 680, delay: 120, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' }
    );
  });

  if (!viewEl) return;

  // 2. Alle Inhalts-Icons der neuen Ansicht ruhig und wellenartig einblenden
  const icons = viewEl.querySelectorAll(
    '.empty-icon-wrap svg, .cat-icon-badge svg, .product-db-thumb svg, .btn-instant-rebuy svg, .search-field svg, .support-emblem svg, .kofi-featured-badge svg, .btn-icon-circle svg'
  );
  Array.from(icons).slice(0, 18).forEach((svg, idx) => {
    svg.animate(
      [
        { transform: 'scale(0.86) rotate(-4deg)', opacity: 0.65 },
        { transform: 'scale(1.07) rotate(2deg)', opacity: 1, offset: 0.6 },
        { transform: 'scale(1) rotate(0deg)', opacity: 1 }
      ],
      {
        duration: 700,
        delay: 110 + idx * 60,
        easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        fill: 'backwards'
      }
    );
  });
}
