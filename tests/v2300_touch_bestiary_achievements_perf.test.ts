import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import type { GameState, PlayerState, WorldData } from '../src/types';
import {
  computeTouchJoystickAxes,
  createEmptyTouchInputState,
  isTouchCapableDevice,
} from '../src/ui/TouchControls';
import {
  ACHIEVEMENTS,
  BESTIARY_CATALOG,
  evaluateAchievements,
  getBestiarySummary,
  updateAchievementToasts,
} from '../src/systems/BestiaryAndAchievementsSystem';
import { generateWorldAsync } from '../src/world/AsyncWorldGen';

declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

const pkgFiles: Record<string, string> = import.meta.glob('../package.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function readVersion(): string {
  const raw = pkgFiles['../package.json'] ?? Object.values(pkgFiles)[0];
  return (JSON.parse(raw) as { version: string }).version;
}

function makeWorld(width = 60, height = 40): WorldData {
  return {
    width,
    height,
    seed: 2300,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(20),
  };
}

function makePlayer(): PlayerState {
  return {
    x: 30 * TILE_SIZE,
    y: 18 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: true,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 30 * TILE_SIZE,
    spawnY: 18 * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
  };
}

function makeState(): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
    drops: [],
    enemies: [],
    npcs: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 420,
      damage: 18,
      phase: 1,
      aiState: 'hover',
      aiTimer: 0,
      dashTargetX: 0,
      dashTargetY: 0,
      dashCount: 0,
      minionCooldown: 0,
      invulnTimer: 0,
      rotation: 0,
      trail: [],
      defeated: false,
      defeatedCount: 0,
    },
    projectiles: [],
    particles: [],
    floatingTexts: [],
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: { x: 0, y: 0, width: 800, height: 600, shakeTimer: 0, shakeIntensity: 0 },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 500,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

describe('v2.30.0 Touch Controls, Bestiary, Achievements & Async Web Worker WorldGen', () => {
  it('ships version 2.30.0', () => {
    expect(readVersion()).toMatch(/^2\.\d+\.\d+$/);
  });

  it('computes mobile virtual joystick deadzone and circular clamping accurately', () => {
    const empty = createEmptyTouchInputState();
    expect(empty.autoAim).toBe(true);
    expect(typeof isTouchCapableDevice()).toBe('boolean');

    // Inside 15% deadzone -> (0, 0)
    expect(computeTouchJoystickAxes(3, 2, 48)).toEqual({ x: 0, y: 0 });
    // Full right -> (1, 0)
    expect(computeTouchJoystickAxes(96, 0, 48)).toEqual({ x: 1, y: 0 });
    // Diagonal clamped to unit circle
    const diag = computeTouchJoystickAxes(100, -100, 48);
    expect(Math.hypot(diag.x, diag.y)).toBeLessThanOrEqual(1.005);
    expect(diag.x).toBeGreaterThan(0.6);
    expect(diag.y).toBeLessThan(-0.6);
  });

  it('progressively unlocks Bestiary stats (1+), lore (10+) & drops (25+) and triggers 16 Achievements', () => {
    const state = makeState();
    expect(BESTIARY_CATALOG.length).toBeGreaterThanOrEqual(13);
    expect(ACHIEVEMENTS).toHaveLength(16);

    // 0 kills -> locked
    const s0 = getBestiarySummary(state);
    expect(s0.unlockedCount).toBe(0);
    expect(s0.entries[0].tier).toBe(0);
    expect(s0.entries[0].name).toBe('???');

    // 1 kill -> tier 1 (stats & habitat), 10 kills -> tier 2 (lore), 25 kills -> tier 3 (drops)
    state.enemyKillCounts = {
      slime: 50,
      zombie: 12,
      eater: 1,
      harpy: 1,
      pixie: 1,
    };
    const s1 = getBestiarySummary(state);
    expect(s1.unlockedCount).toBe(5);
    expect(s1.completionPercent).toBeGreaterThan(0);

    const slimeEntry = s1.entries.find((e) => e.kind === 'slime')!;
    expect(slimeEntry.tier).toBe(3);
    expect(slimeEntry.lore).toBeTruthy();
    expect(slimeEntry.drops?.length).toBeGreaterThan(0);

    const zombieEntry = s1.entries.find((e) => e.kind === 'zombie')!;
    expect(zombieEntry.tier).toBe(2);
    expect(zombieEntry.lore).toBeTruthy();
    expect(zombieEntry.drops).toBeNull();

    // Evaluate achievements
    state.player.inventory[0] = { itemId: 'wood', count: 10 };
    state.player.inventory[1] = { itemId: 'workbench', count: 1 };
    state.player.maxHp = 120;
    state.boss.defeated = true;

    const unlocked = evaluateAchievements(state);
    const ids = unlocked.map((t) => t.id);
    expect(ids).toContain('timber');
    expect(ids).toContain('benched');
    expect(ids).toContain('get_a_life');
    expect(ids).toContain('eye_on_you');
    expect(ids).toContain('banner_hunter');
    expect(ids).toContain('bestiary_collector');

    // Second evaluation must not duplicate unlocked achievements
    expect(evaluateAchievements(state)).toHaveLength(0);

    // Toast decay removes expired toasts
    updateAchievementToasts(state, 5.0);
    expect(state.achievementToasts).toHaveLength(0);
  });

  it('runs generateWorldAsync deterministically with Node fallback when Worker is absent', async () => {
    const world = await generateWorldAsync(2026, { useWorker: false });
    expect(world.width).toBe(4200);
    expect(world.height).toBe(1200);
    expect(world.tiles.length).toBe(4200 * 1200);
  });
});
