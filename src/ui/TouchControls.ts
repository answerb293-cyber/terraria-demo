/**
 * v2.34.0 Mobile / Tablet Touch Controls:
 * - Virtual Left Joystick (move left/right, tilt up to jump, tilt down to drop)
 * - Right Action Buttons (Auto-Aim/Mine, Jump, Quick Heal, Inventory)
 * - One-tap orientation / fullscreen toggle
 * - Transparent hit-testing over the renderer's native 9-slot hotbar
 *
 * The overlay no longer draws its own 1..9 strip: the canvas already renders
 * the native hotbar, so a duplicate DOM bar only covered it on phones.
 *
 * Pure math helpers are exported separately from DOM mounting so Vitest can
 * verify joystick deadzones, clamping, layout clearance and button states
 * without a browser.
 */

export interface TouchInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1
  jump: boolean;
  actionHold: boolean; // auto-aim / attack / mine
  autoAim: boolean;
  quickHeal: boolean;
  toggleInventory: boolean;
  selectedHotbarSlot: number | null;
  /** v2.34.0 true while the software/native landscape mode is engaged. */
  landscapeLocked?: boolean;
}

export interface TouchLayoutMetrics {
  isPortrait: boolean;
  isCompactMobile: boolean;
  joystickBottomPx: number;
  actionBottomPx: number;
  /** v2.34.3 left inset of the virtual joystick, safe-area aware at mount. */
  joystickLeftPx: number;
  /** v2.34.3 right inset of the 2x2 action cluster. */
  actionRightPx: number;
  joystickSizePx: number;
  buttonSizePx: number;
  hotbarSlotSizePx: number;
}

export function createEmptyTouchInputState(): TouchInputState {
  return {
    moveX: 0,
    moveY: 0,
    jump: false,
    actionHold: false,
    autoAim: true,
    quickHeal: false,
    toggleInventory: false,
    selectedHotbarSlot: null,
    landscapeLocked: false,
  };
}

/**
 * Resolves touch control sizing/clearance from a viewport. Both phone portrait
 * (390x844) and phone landscape (844x390) are compact mobile: the joystick and
 * action cluster always sit well above the native hotbar.
 */
export function computeTouchLayoutMetrics(
  viewportWidth: number,
  viewportHeight: number,
): TouchLayoutMetrics {
  const width = Math.max(1, viewportWidth);
  const height = Math.max(1, viewportHeight);
  const isPortrait = height >= width;
  const isCompactMobile = Math.min(width, height) <= 768;
  const hotbarSlotSizePx = isCompactMobile ? (isPortrait ? 36 : 34) : 38;
  const joystickSizePx = isCompactMobile ? 96 : 112;
  const buttonSizePx = isCompactMobile ? 50 : 56;
  // 76px clears the renderer hotbar (34-38px tall + bottom margin) by a wide
  // margin, leaving room for fingers without covering any slot.
  const controlBottomPx = isCompactMobile ? 76 : 84;
  // v2.34.3: push the joystick away from the screen edge on phones so the left
  // thumb has room to push left, and respect notch/rounded-corner clearance.
  // Landscape phones need the widest inset because the home indicator and
  // camera cutout sit on the short edge.
  const joystickLeftPx = isCompactMobile
    ? isPortrait
      ? 36
      : 58
    : 42;
  const actionRightPx = isCompactMobile
    ? isPortrait
      ? 22
      : 42
    : 28;
  return {
    isPortrait,
    isCompactMobile,
    joystickBottomPx: controlBottomPx,
    actionBottomPx: controlBottomPx,
    joystickLeftPx,
    actionRightPx,
    joystickSizePx,
    buttonSizePx,
    hotbarSlotSizePx,
  };
}

/**
 * Converts a virtual joystick drag delta `(dx, dy)` into normalized `(-1..1)`
 * axes with a 15% deadzone and circular clamping.
 */
export function computeTouchJoystickAxes(
  dx: number,
  dy: number,
  maxRadius = 48,
  deadzone = 0.15,
): { x: number; y: number } {
  const radius = Math.max(1, maxRadius);
  const dist = Math.hypot(dx, dy);
  const norm = Math.min(1, dist / radius);
  if (norm < deadzone || dist === 0) {
    return { x: 0, y: 0 };
  }
  const scaled = (norm - deadzone) / (1 - deadzone);
  return {
    x: Number(((dx / dist) * scaled).toFixed(3)),
    y: Number(((dy / dist) * scaled).toFixed(3)),
  };
}

/** Detects whether the current runtime has touch screen capabilities. */
export function isTouchCapableDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
}

function currentViewport(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 390, height: 844 };
  }
  const canvas = document.getElementById('game-canvas');
  if (canvas instanceof HTMLCanvasElement && canvas.clientWidth > 0) {
    return { width: canvas.clientWidth, height: canvas.clientHeight };
  }
  return {
    width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight,
  };
}

/**
 * Mounts lightweight mobile touch controls onto `container` (only when DOM exists
 * and device is touch-capable or `forceShow` is true). Returns a cleanup callback.
 *
 * `onToggleOrientation` is optional so older callers keep working unchanged.
 */
export function mountTouchControlsOverlay(
  container: HTMLElement | null,
  state: TouchInputState,
  onSelectHotbar: (slot: number) => void,
  forceShow = false,
  onToggleOrientation?: () => void,
): () => void {
  if (
    typeof document === 'undefined' ||
    !container ||
    (!forceShow && !isTouchCapableDevice())
  ) {
    return () => {};
  }

  const viewport = currentViewport();
  const metrics = computeTouchLayoutMetrics(viewport.width, viewport.height);
  const joystickSize = metrics.joystickSizePx;
  const buttonSize = metrics.buttonSizePx;
  const knobSize = 34;
  const actionGap = 8;

  const root = document.createElement('div');
  root.className = 'tr-touch-overlay';
  root.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:60;user-select:none;touch-action:none;';

  // Left virtual joystick pad, lifted above the native hotbar.
  const joyBase = document.createElement('div');
  joyBase.style.cssText = `position:absolute;left:calc(${metrics.joystickLeftPx}px + env(safe-area-inset-left, 0px));bottom:calc(${metrics.joystickBottomPx}px + env(safe-area-inset-bottom, 0px));width:${joystickSize}px;height:${joystickSize}px;border-radius:50%;background:rgba(15,23,42,0.40);border:2px solid rgba(148,163,184,0.56);pointer-events:auto;touch-action:none;`;
  const joyKnob = document.createElement('div');
  const knobOffset = (joystickSize - knobSize) / 2;
  joyKnob.style.cssText = `position:absolute;left:${knobOffset}px;top:${knobOffset}px;width:${knobSize}px;height:${knobSize}px;border-radius:50%;background:rgba(248,250,252,0.78);pointer-events:none;`;
  joyBase.appendChild(joyKnob);
  root.appendChild(joyBase);

  let activePointerId: number | null = null;
  const resetJoy = () => {
    state.moveX = 0;
    state.moveY = 0;
    joyKnob.style.transform = 'translate(0px,0px)';
  };
  /**
   * v2.34.2: the joystick origin is the disc center (not the touch-down point)
   * and the active finger is tracked by pointerId. Mobile browsers (iOS
   * Safari, WeChat, Quark, Android Chrome) frequently report buttons=0 /
   * pressure=0 during a touch drag, so the old early-return froze moveX.
   */
  const applyPointerToJoystick = (clientX: number, clientY: number) => {
    const rect = joyBase.getBoundingClientRect();
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    // The software-landscape fallback rotates the whole overlay 90deg, so the
    // physical finger delta must be rotated into the overlay's local axes.
    if (document.documentElement.classList.contains('tr-force-landscape')) {
      const rotatedDx = dy;
      const rotatedDy = -dx;
      dx = rotatedDx;
      dy = rotatedDy;
    }
    const maxRadius = Math.max(24, rect.width * 0.42);
    const axes = computeTouchJoystickAxes(dx, dy, maxRadius);
    state.moveX = axes.x;
    state.moveY = axes.y;
    joyKnob.style.transform = `translate(${Math.round(axes.x * 34)}px,${Math.round(axes.y * 34)}px)`;
  };
  const handleJoyPointerDown = (e: PointerEvent) => {
    e.preventDefault();
    activePointerId = e.pointerId;
    try {
      joyBase.setPointerCapture?.(e.pointerId);
    } catch {
      // Some mobile browsers reject pointer capture; window listeners below
      // keep the drag alive when the finger leaves the disc.
    }
    // React immediately to where the finger landed: tap the left half to walk
    // left, the right half to walk right, no extra drag required.
    applyPointerToJoystick(e.clientX, e.clientY);
  };
  const handleJoyPointerMove = (e: PointerEvent) => {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    e.preventDefault();
    applyPointerToJoystick(e.clientX, e.clientY);
  };
  const handleJoyPointerEnd = (e: PointerEvent) => {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    activePointerId = null;
    resetJoy();
  };
  joyBase.addEventListener('pointerdown', handleJoyPointerDown);
  joyBase.addEventListener('pointermove', handleJoyPointerMove);
  joyBase.addEventListener('pointerup', handleJoyPointerEnd);
  joyBase.addEventListener('pointercancel', handleJoyPointerEnd);
  joyBase.addEventListener('lostpointercapture', handleJoyPointerEnd);
  // Fallback for browsers without reliable setPointerCapture: keep tracking
  // the same pointer even after it leaves the joystick disc.
  window.addEventListener('pointermove', handleJoyPointerMove, {
    passive: false,
  });
  window.addEventListener('pointerup', handleJoyPointerEnd);
  window.addEventListener('pointercancel', handleJoyPointerEnd);

  // Right action cluster, 2x2 and lifted above the hotbar.
  const actions = document.createElement('div');
  actions.style.cssText = `position:absolute;right:calc(${metrics.actionRightPx}px + env(safe-area-inset-right, 0px));bottom:calc(${metrics.actionBottomPx}px + env(safe-area-inset-bottom, 0px));display:grid;grid-template-columns:repeat(2,${buttonSize}px);gap:${actionGap}px;pointer-events:auto;`;

  const makeBtn = (
    label: string,
    bg: string,
    onDown: () => void,
    onUp?: () => void,
  ) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = `width:${buttonSize}px;height:${buttonSize}px;border-radius:50%;border:2px solid rgba(255,255,255,0.45);background:${bg};color:#fff;font-weight:700;font-size:13px;touch-action:none;`;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onDown();
    });
    if (onUp) {
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
    }
    return btn;
  };

  actions.appendChild(
    makeBtn(
      '攻/挖',
      'rgba(239,68,68,0.72)',
      () => {
        state.actionHold = true;
      },
      () => {
        state.actionHold = false;
      },
    ),
  );
  actions.appendChild(
    makeBtn(
      '跳',
      'rgba(34,197,94,0.72)',
      () => {
        state.jump = true;
      },
      () => {
        state.jump = false;
      },
    ),
  );
  actions.appendChild(
    makeBtn('喝红', 'rgba(244,63,94,0.68)', () => {
      state.quickHeal = true;
    }),
  );
  actions.appendChild(
    makeBtn('背包', 'rgba(59,130,246,0.68)', () => {
      state.toggleInventory = true;
    }),
  );
  root.appendChild(actions);

  // One-tap orientation / fullscreen toggle, directly above the left joystick.
  // The right side is reserved for the minimap and action cluster; the space
  // above the joystick is open on phones even at a 390px landscape height.
  const orientationBtn = document.createElement('button');
  orientationBtn.type = 'button';
  orientationBtn.textContent = state.landscapeLocked
    ? '⟳ 竖屏'
    : '⟳ 横屏';
  orientationBtn.title = '切换横屏 / 全屏模式（微信或 iOS 不支持原生锁屏时使用软件横屏）';
  orientationBtn.style.cssText = `position:absolute;left:calc(${metrics.joystickLeftPx}px + env(safe-area-inset-left, 0px));bottom:calc(${metrics.joystickBottomPx + metrics.joystickSizePx + 12}px + env(safe-area-inset-bottom, 0px));min-width:74px;height:30px;padding:0 9px;border-radius:999px;border:1px solid rgba(148,163,184,0.6);background:rgba(15,23,42,0.78);color:#e2e8f0;font-size:11px;font-weight:700;letter-spacing:0.03em;pointer-events:auto;touch-action:none;`;
  orientationBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    state.landscapeLocked = !state.landscapeLocked;
    orientationBtn.textContent = state.landscapeLocked
      ? '⟳ 竖屏'
      : '⟳ 横屏';
    onToggleOrientation?.();
  });
  root.appendChild(orientationBtn);

  // v2.34.3: keep the joystick / action cluster / orientation toggle anchored
  // to the correct safe edges when the device rotates or the viewport resizes.
  const applyViewportLayout = () => {
    const next = currentViewport();
    const nextMetrics = computeTouchLayoutMetrics(next.width, next.height);
    joyBase.style.left = `calc(${nextMetrics.joystickLeftPx}px + env(safe-area-inset-left, 0px))`;
    joyBase.style.bottom = `calc(${nextMetrics.joystickBottomPx}px + env(safe-area-inset-bottom, 0px))`;
    actions.style.right = `calc(${nextMetrics.actionRightPx}px + env(safe-area-inset-right, 0px))`;
    actions.style.bottom = `calc(${nextMetrics.actionBottomPx}px + env(safe-area-inset-bottom, 0px))`;
    orientationBtn.style.left = `calc(${nextMetrics.joystickLeftPx}px + env(safe-area-inset-left, 0px))`;
    orientationBtn.style.bottom = `calc(${nextMetrics.joystickBottomPx + nextMetrics.joystickSizePx + 12}px + env(safe-area-inset-bottom, 0px))`;
  };
  window.addEventListener('resize', applyViewportLayout);
  window.addEventListener('orientationchange', applyViewportLayout);

  // Transparent hit-testing over the renderer's native hotbar. Nothing is
  // drawn, so the real 9-slot bar stays fully visible; a finger tap just maps
  // to the matching slot.
  const handleHotbarPointerDown = (event: PointerEvent) => {
    const { width, height } = currentViewport();
    const compact = width < 720;
    const slotSize = width < 360 ? 30 : compact ? 34 : 38;
    const gap = compact ? 3 : 4;
    const totalWidth = 9 * slotSize + 8 * gap;
    const hotbarX = (width - totalWidth) / 2;
    const hotbarY = height - slotSize - (compact ? 8 : 16);
    if (
      event.clientX < hotbarX - gap ||
      event.clientX > hotbarX + totalWidth + gap ||
      event.clientY < hotbarY - 6 ||
      event.clientY > hotbarY + slotSize + 6
    ) {
      return;
    }
    const slot = Math.floor((event.clientX - hotbarX) / (slotSize + gap));
    if (slot >= 0 && slot < 9) {
      state.selectedHotbarSlot = slot;
      onSelectHotbar(slot);
    }
  };
  container.addEventListener('pointerdown', handleHotbarPointerDown, {
    passive: true,
  });

  container.appendChild(root);
  return () => {
    activePointerId = null;
    resetJoy();
    window.removeEventListener('pointermove', handleJoyPointerMove);
    window.removeEventListener('pointerup', handleJoyPointerEnd);
    window.removeEventListener('pointercancel', handleJoyPointerEnd);
    window.removeEventListener('resize', applyViewportLayout);
    window.removeEventListener('orientationchange', applyViewportLayout);
    joyBase.removeEventListener('pointerdown', handleJoyPointerDown);
    joyBase.removeEventListener('pointermove', handleJoyPointerMove);
    joyBase.removeEventListener('pointerup', handleJoyPointerEnd);
    joyBase.removeEventListener('pointercancel', handleJoyPointerEnd);
    joyBase.removeEventListener('lostpointercapture', handleJoyPointerEnd);
    container.removeEventListener('pointerdown', handleHotbarPointerDown);
    root.remove();
  };
}
