import { GameEngine } from './core/GameEngine';
import { TitleScreenOverlay } from './ui/TitleScreenOverlay';
import {
  createEmptyTouchInputState,
  mountTouchControlsOverlay,
} from './ui/TouchControls';

const canvasElement = document.getElementById('game-canvas');
if (!(canvasElement instanceof HTMLCanvasElement)) {
  throw new Error('Missing #game-canvas element');
}
const canvas: HTMLCanvasElement = canvasElement;

const engine = new GameEngine(canvas);
(window as unknown as { __GAME__?: GameEngine }).__GAME__ = engine;

// v2.32.0: Auto-mount mobile/tablet virtual joystick & action buttons on touch devices
const touchState = createEmptyTouchInputState();
engine.bindTouchControls(touchState);
mountTouchControlsOverlay(
  document.body,
  touchState,
  (slot) => {
    engine.selectHotbarSlot(slot);
  },
  false,
  () => {
    void toggleOrientationMode();
  },
);

const FORCE_LANDSCAPE_CLASS = 'tr-force-landscape';

interface LockableScreenOrientation {
  lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
  unlock?: () => void;
}

let orientationHintTimer = 0;

function showOrientationHint(message: string): void {
  let hint = document.getElementById('tr-orientation-hint');
  if (!(hint instanceof HTMLDivElement)) {
    hint = document.createElement('div');
    hint.id = 'tr-orientation-hint';
    hint.style.cssText =
      'position:fixed;left:50%;top:calc(16px + env(safe-area-inset-top, 0px));transform:translateX(-50%);z-index:120;max-width:min(92vw,520px);padding:8px 14px;border:1px solid rgba(148,163,184,0.5);border-radius:999px;background:rgba(8,13,24,0.94);color:#e2e8f0;font-size:12px;line-height:1.4;text-align:center;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,0.42);transition:opacity 220ms ease;';
    document.body.appendChild(hint);
  }
  hint.textContent = message;
  hint.style.opacity = '1';
  window.clearTimeout(orientationHintTimer);
  orientationHintTimer = window.setTimeout(() => {
    if (hint instanceof HTMLDivElement) {
      hint.style.opacity = '0';
    }
  }, 3200);
}

/**
 * v2.34.0 one-tap orientation switch:
 * 1) Try native fullscreen + Screen Orientation lock('landscape').
 * 2) WeChat / iOS Safari reject that; fall back to the CSS software-landscape
 *    class so the game is still playable after rotating the phone.
 */
async function toggleOrientationMode(): Promise<void> {
  const root = document.documentElement;
  const currentlyLandscape =
    document.fullscreenElement !== null ||
    root.classList.contains(FORCE_LANDSCAPE_CLASS);

  if (currentlyLandscape) {
    const orientation = screen.orientation as unknown as
      | LockableScreenOrientation
      | undefined;
    try {
      orientation?.unlock?.();
    } catch {
      // Some browsers throw when unlocking an unlocked orientation.
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Fullscreen may already have been exited by the OS.
      }
    }
    root.classList.remove(FORCE_LANDSCAPE_CLASS);
    touchState.landscapeLocked = false;
    showOrientationHint('已退出横屏模式');
    applyViewportSize();
    window.setTimeout(applyViewportSize, 160);
    return;
  }

  try {
    if (!document.fullscreenElement && root.requestFullscreen) {
      await root.requestFullscreen();
    }
    const orientation = screen.orientation as unknown as
      | LockableScreenOrientation
      | undefined;
    if (!orientation?.lock) {
      throw new Error('Screen Orientation lock API unavailable');
    }
    await orientation.lock('landscape');
    root.classList.remove(FORCE_LANDSCAPE_CLASS);
    touchState.landscapeLocked = true;
    showOrientationHint('已进入全屏横屏模式');
  } catch {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore browsers that reject exit while a lock is pending.
      }
    }
    root.classList.add(FORCE_LANDSCAPE_CLASS);
    touchState.landscapeLocked = true;
    showOrientationHint(
      '当前浏览器不支持原生锁横屏，已启用软件横屏；若画面方向不对请旋转手机',
    );
  }
  applyViewportSize();
  window.setTimeout(applyViewportSize, 160);
}

function applyViewportSize(): void {
  // visualViewport tracks the Safari / WeChat address-bar collapse, while
  // innerWidth/innerHeight remain the safe fallback on desktop browsers.
  const measuredWidth = Math.round(
    window.visualViewport?.width ?? window.innerWidth,
  );
  const measuredHeight = Math.round(
    window.visualViewport?.height ?? window.innerHeight,
  );
  const forcedLandscape = document.documentElement.classList.contains(
    FORCE_LANDSCAPE_CLASS,
  );
  const width = Math.max(320, forcedLandscape ? measuredHeight : measuredWidth);
  const height = Math.max(240, forcedLandscape ? measuredWidth : measuredHeight);
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  engine.resize(width, height);
}

window.addEventListener('resize', applyViewportSize);
window.addEventListener('orientationchange', () => {
  applyViewportSize();
  // iOS reports stale visualViewport dimensions for a couple of frames after
  // rotation; re-measure once the animation settles.
  window.setTimeout(applyViewportSize, 120);
  window.setTimeout(applyViewportSize, 420);
});
window.visualViewport?.addEventListener('resize', applyViewportSize);
window.visualViewport?.addEventListener('scroll', applyViewportSize);
window.addEventListener('beforeunload', () => {
  engine.syncActiveCharacterProfile();
});
applyViewportSize();
engine.start();

// v2.31.0 Classic Terraria Title Screen (separate Character & World profiles)
const titleScreen = new TitleScreenOverlay(({ character, world }) => {
  engine.loadCharacterAndWorld(character, world);
});
(window as unknown as { __TITLE_SCREEN__?: TitleScreenOverlay }).__TITLE_SCREEN__ =
  titleScreen;
