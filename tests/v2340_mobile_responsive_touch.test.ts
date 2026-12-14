import { describe, expect, it } from 'vitest';
import {
  computeTouchLayoutMetrics,
  createEmptyTouchInputState,
} from '../src/ui/TouchControls';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const packageFiles: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);
const indexFiles: Record<string, string> = import.meta.glob(
  '../index.html',
  { query: '?raw', import: 'default', eager: true },
);
const touchSourceFiles: Record<string, string> = import.meta.glob(
  '../src/ui/TouchControls.ts',
  { query: '?raw', import: 'default', eager: true },
);
const hudSourceFiles: Record<string, string> = import.meta.glob(
  '../src/ui/HudOverlay.ts',
  { query: '?raw', import: 'default', eager: true },
);
const mainSourceFiles: Record<string, string> = import.meta.glob(
  '../src/main.ts',
  { query: '?raw', import: 'default', eager: true },
);
const engineSourceFiles: Record<string, string> = import.meta.glob(
  '../src/core/GameEngine.ts',
  { query: '?raw', import: 'default', eager: true },
);

function readRaw(files: Record<string, string>): string {
  return files[Object.keys(files)[0]] ?? '';
}

function hotbarTotalWidth(slotSize: number, gap: number): number {
  return slotSize * 9 + gap * 8;
}

describe('v2.34.0 mobile viewport & orientation plumbing', () => {
  it('ships a 2.x package version', () => {
    const parsed = JSON.parse(readRaw(packageFiles)) as { version: string };
    expect(parsed.version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('locks mobile zoom/scroll and uses the dynamic viewport height', () => {
    const html = readRaw(indexFiles);
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('user-scalable=no');
    expect(html).toContain('maximum-scale=1.0');
    expect(html).toContain('100dvh');
    expect(html).toContain('overscroll-behavior: none');
    expect(html).toContain('touch-action: none');
  });

  it('recomputes the canvas on orientationchange and visualViewport resize', () => {
    const main = readRaw(mainSourceFiles);
    expect(main).toContain('orientationchange');
    expect(main).toContain('window.visualViewport');
    expect(main).toContain('requestFullscreen');
    expect(main).toContain("lock('landscape')");
    expect(main).toContain('tr-force-landscape');
  });
});

describe('v2.34.0 touch layout keeps controls clear of the native hotbar', () => {
  it('marks phone portrait 390x844 as compact and portrait', () => {
    const metrics = computeTouchLayoutMetrics(390, 844);
    expect(metrics.isPortrait).toBe(true);
    expect(metrics.isCompactMobile).toBe(true);
  });

  it('marks phone landscape 844x390 as compact landscape', () => {
    const metrics = computeTouchLayoutMetrics(844, 390);
    expect(metrics.isPortrait).toBe(false);
    expect(metrics.isCompactMobile).toBe(true);
  });

  function expectControlsClearOfHotbar(width: number, height: number): void {
    const metrics = computeTouchLayoutMetrics(width, height);
    expect(metrics.joystickBottomPx).toBeGreaterThan(
      metrics.hotbarSlotSizePx + 20,
    );
    expect(metrics.actionBottomPx).toBeGreaterThan(
      metrics.hotbarSlotSizePx + 20,
    );
    expect(metrics.hotbarSlotSizePx).toBeGreaterThanOrEqual(34);
    expect(metrics.hotbarSlotSizePx).toBeLessThanOrEqual(38);
    // 9 slots + 8 gaps must fit a 390px portrait viewport without clipping.
    expect(hotbarTotalWidth(metrics.hotbarSlotSizePx, 3)).toBeLessThanOrEqual(
      390,
    );
  }

  it('places both control clusters strictly above the hotbar in portrait', () => {
    expectControlsClearOfHotbar(390, 844);
  });

  it('places both control clusters strictly above the hotbar in landscape', () => {
    expectControlsClearOfHotbar(844, 390);
  });

  it('keeps the optional landscape flag backward compatible', () => {
    const state = createEmptyTouchInputState();
    expect(state.landscapeLocked).toBe(false);
    expect(state.actionHold).toBe(false);
    expect(state.quickHeal).toBe(false);
  });
});

describe('v2.34.3 mobile joystick inset', () => {
  it('moves the joystick away from the screen edge in landscape', () => {
    expect(computeTouchLayoutMetrics(844, 390).joystickLeftPx).toBeGreaterThanOrEqual(
      50,
    );
  });

  it('moves the joystick away from the screen edge in portrait', () => {
    expect(computeTouchLayoutMetrics(390, 844).joystickLeftPx).toBeGreaterThanOrEqual(
      32,
    );
  });
});

describe('v2.34.0 touch overlay & HUD source contracts', () => {
  it('no longer renders a duplicate 1..9 hotbar strip', () => {
    const source = readRaw(touchSourceFiles);
    expect(source).toContain('computeTouchLayoutMetrics');
    expect(source).not.toContain('// Touch hotbar strip');
    expect(source).not.toMatch(/textContent\s*=\s*String\(i \+ 1\)/);
    expect(source).not.toMatch(/slotBtn/);
    // Native canvas hotbar taps still map to selectHotbarSlot without art.
    expect(source).toContain('handleHotbarPointerDown');
    expect(source).toContain('onSelectHotbar');
  });

  it('exposes the orientation toggle callback and landscape lock flag', () => {
    const source = readRaw(touchSourceFiles);
    expect(source).toContain('landscapeLocked');
    expect(source).toContain('onToggleOrientation');
    expect(source).toContain('⟳ 横屏');
  });

  it('ships responsive anti-overlap HUD styles for narrow and short screens', () => {
    const css = readRaw(hudSourceFiles);
    expect(css).toContain('@media (max-width: 768px)');
    expect(css).toContain('@media (max-height: 500px)');
    expect(css).toMatch(
      /@media \(max-width: 768px\)[\s\S]*?\.tr-toolbar\s*\{[\s\S]*?top:\s*calc\(/,
    );
    expect(css).toMatch(
      /@media \(max-width: 768px\)[\s\S]*?\.tr-toolbar\s*\{[\s\S]*?overflow-x:\s*auto/,
    );
    expect(css).toContain('.tr-top-left');
    expect(css).toContain('.tr-status-card');
    expect(css).toContain('.tr-hotbar');
  });

  it('wires joystick drop-through, quick heal and auto-aim attack', () => {
    const engine = readRaw(engineSourceFiles);
    expect(engine).toContain('dropThroughTimer = Math.max');
    expect(engine).toContain('ts.quickHeal');
    expect(engine).toContain('handleTouchPrimaryAction');
    expect(engine).toContain('findTouchCombatTarget');
    expect(engine).toContain('ts.actionHold');
  });

  it('invalidates renderer chunk and lighting/fog caches when loading a world', () => {
    const engine = readRaw(engineSourceFiles);
    const start = engine.indexOf('public loadCharacterAndWorld');
    const end = engine.indexOf('public syncActiveCharacterProfile', start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const body = engine.slice(start, end);
    expect(body).toContain('this.lastLightCameraX = Number.NaN');
    expect(body).toContain('this.lastLightCameraY = Number.NaN');
    expect(body).toContain('this.refreshLighting(true)');
    expect(body).toContain('this.renderer.resetChunkCache(this.state.world)');
    expect(body).toContain('this.refreshFogReveal(true)');
  });
});

describe('v2.34.2 mobile joystick emergency hotfix', () => {
  it('ships a 2.x hotfix version', () => {
    const parsed = JSON.parse(readRaw(packageFiles)) as { version: string };
    expect(parsed.version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('tracks the held joystick finger by pointerId, not buttons/pressure', () => {
    const source = readRaw(touchSourceFiles);
    expect(source).toContain('let activePointerId: number | null = null;');
    expect(source).toContain('e.pointerId !== activePointerId');
    expect(source).toContain('getBoundingClientRect');
    expect(source).toContain("window.addEventListener('pointermove'");
    expect(source).toContain("joyBase.addEventListener('lostpointercapture'");
    expect(source).not.toContain('e.buttons === 0 && e.pressure === 0');
  });

  it('merges this.touchState into updatePlayer horizontal movement and jump', () => {
    const engine = readRaw(engineSourceFiles);
    const start = engine.indexOf('private updatePlayer(dt: number): void {');
    const end = engine.indexOf(
      'private updateActions(dt: number): void {',
      start,
    );
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const body = engine.slice(start, end);
    // The joystick must be read inside updatePlayer, where the physics pass
    // consumes vx/vy; the old pre-physics touch block zeroed it every frame.
    expect(body).toContain('this.touchState');
    expect(body).toContain('const touchMoveX');
    expect(body).toContain('player.vx = touchMoveX * moveSpeed');
    expect(body).toContain('const touchJumpHeld');
    expect(body).toContain('this.prevTouchJumpHeld = touchJumpHeld');
    expect(body).not.toContain('this.touchState.moveX * 165');
  });
});
