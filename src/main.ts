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
mountTouchControlsOverlay(document.body, touchState, (slot) => {
  engine.selectHotbarSlot(slot);
});

function applyViewportSize(): void {
  const width = Math.max(320, window.innerWidth);
  const height = Math.max(240, window.innerHeight);
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  engine.resize(width, height);
}

window.addEventListener('resize', applyViewportSize);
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
