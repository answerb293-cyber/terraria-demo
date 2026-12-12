/**
 * v2.30.0 Mobile / Tablet Touch Controls:
 * - Virtual Left Joystick (move left/right, tilt up to jump, tilt down to drop)
 * - Right Action Buttons (Jump, Auto-Aim/Mine, Quick Heal, Inventory)
 * - Direct Hotbar Slot Touch Selection (0..8)
 *
 * Pure math helpers are exported separately from DOM mounting so Vitest can
 * verify joystick deadzones, clamping, and button states without a browser.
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

/**
 * Mounts lightweight mobile touch controls onto `container` (only when DOM exists
 * and device is touch-capable or `forceShow` is true). Returns a cleanup callback.
 */
export function mountTouchControlsOverlay(
  container: HTMLElement | null,
  state: TouchInputState,
  onSelectHotbar: (slot: number) => void,
  forceShow = false,
): () => void {
  if (
    typeof document === 'undefined' ||
    !container ||
    (!forceShow && !isTouchCapableDevice())
  ) {
    return () => {};
  }

  const root = document.createElement('div');
  root.className = 'tr-touch-overlay';
  root.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:60;user-select:none;touch-action:none;';

  // Left virtual joystick pad
  const joyBase = document.createElement('div');
  joyBase.style.cssText =
    'position:absolute;left:20px;bottom:28px;width:112px;height:112px;border-radius:50%;background:rgba(15,23,42,0.48);border:2px solid rgba(148,163,184,0.6);pointer-events:auto;';
  const joyKnob = document.createElement('div');
  joyKnob.style.cssText =
    'position:absolute;left:36px;top:36px;width:40px;height:40px;border-radius:50%;background:rgba(248,250,252,0.78);pointer-events:none;';
  joyBase.appendChild(joyKnob);
  root.appendChild(joyBase);

  let joyOriginX = 0;
  let joyOriginY = 0;
  const resetJoy = () => {
    state.moveX = 0;
    state.moveY = 0;
    joyKnob.style.transform = 'translate(0px,0px)';
  };
  joyBase.addEventListener('pointerdown', (e) => {
    joyOriginX = e.clientX;
    joyOriginY = e.clientY;
    joyBase.setPointerCapture?.(e.pointerId);
  });
  joyBase.addEventListener('pointermove', (e) => {
    if (e.buttons === 0 && e.pressure === 0) return;
    const dx = e.clientX - joyOriginX;
    const dy = e.clientY - joyOriginY;
    const axes = computeTouchJoystickAxes(dx, dy, 48);
    state.moveX = axes.x;
    state.moveY = axes.y;
    joyKnob.style.transform = `translate(${Math.round(axes.x * 34)}px,${Math.round(axes.y * 34)}px)`;
  });
  joyBase.addEventListener('pointerup', resetJoy);
  joyBase.addEventListener('pointercancel', resetJoy);

  // Right action cluster
  const actions = document.createElement('div');
  actions.style.cssText =
    'position:absolute;right:18px;bottom:28px;display:grid;grid-template-columns:repeat(2,56px);gap:10px;pointer-events:auto;';

  const makeBtn = (
    label: string,
    bg: string,
    onDown: () => void,
    onUp?: () => void,
  ) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = `width:56px;height:56px;border-radius:50%;border:2px solid rgba(255,255,255,0.45);background:${bg};color:#fff;font-weight:700;font-size:13px;`;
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

  // Touch hotbar strip
  const hotbar = document.createElement('div');
  hotbar.style.cssText =
    'position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;gap:4px;pointer-events:auto;';
  for (let i = 0; i < 9; i += 1) {
    const slotBtn = document.createElement('button');
    slotBtn.type = 'button';
    slotBtn.textContent = String(i + 1);
    slotBtn.style.cssText =
      'width:30px;height:30px;border-radius:6px;border:1px solid rgba(255,255,255,0.4);background:rgba(15,23,42,0.72);color:#e2e8f0;font-size:12px;';
    slotBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.selectedHotbarSlot = i;
      onSelectHotbar(i);
    });
    hotbar.appendChild(slotBtn);
  }
  root.appendChild(hotbar);

  container.appendChild(root);
  return () => {
    root.remove();
  };
}
