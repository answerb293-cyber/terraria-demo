import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../src/constants';
import type { GameState, PlayerState, WorldData } from '../src/types';
import {
  computeLayerOffset,
  computeParallaxWeights,
} from '../src/render/parallax';

const WORLD_WIDTH = 400;
const WORLD_HEIGHT = 210;
const SURFACE_Y = 60;
const CORRUPTION_START_X = 240;
const DUNGEON_ENTRANCE_X = 70;
const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 320;

function makeWorld(): WorldData {
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  surfaceHeights.fill(SURFACE_Y);
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 404,
    tiles: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    walls: new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT),
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT),
    surfaceHeights,
    corruptionStartX: CORRUPTION_START_X,
    underworldStartY: UNDERWORLD_START_Y,
    dungeonEntranceX: DUNGEON_ENTRANCE_X,
    dungeonEntranceY: SURFACE_Y + 8,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 100 * TILE_SIZE,
    y: SURFACE_Y * TILE_SIZE,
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
    spawnX: 100 * TILE_SIZE,
    spawnY: SURFACE_Y * TILE_SIZE,
    equippedArmor: null,
    accessories: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    mountedSlime: false,
  };
}

function makeState(): GameState {
  return {
    world: makeWorld(),
    player: makePlayer(),
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '暗夜之眼',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 30,
      hp: 0,
      maxHp: 0,
      damage: 0,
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
    time: {
      dayTime: 0.25,
      dayCount: 1,
      ambientLight: 1,
    },
    camera: {
      x: 0,
      y: 0,
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      shakeTimer: 0,
      shakeIntensity: 0,
    },
    inventoryOpen: false,
    victoryShown: false,
    nextEntityId: 1,
    statusMessage: '',
    statusMessageTimer: 0,
  };
}

/** Centers the camera exactly on the requested tile column/row. */
function placeCamera(state: GameState, tx: number, ty: number): void {
  state.camera.x =
    tx * TILE_SIZE + TILE_SIZE / 2 - state.camera.width / 2;
  state.camera.y =
    ty * TILE_SIZE + TILE_SIZE / 2 - state.camera.height / 2;
  state.player.x = tx * TILE_SIZE;
  state.player.y = ty * TILE_SIZE;
}

function placePlayerOnly(state: GameState, tx: number, ty: number): void {
  state.player.x = tx * TILE_SIZE;
  state.player.y = ty * TILE_SIZE;
}

describe('computeParallaxWeights', () => {
  it('returns a clean forest surface reading with no biome bleed', () => {
    const state = makeState();
    placeCamera(state, 120, SURFACE_Y);
    const weights = computeParallaxWeights(state);
    expect(weights.surfaceVisibility).toBe(1);
    expect(weights.corruptionWeight).toBe(0);
    expect(weights.dungeonWeight).toBe(0);
    expect(weights.underworldWeight).toBe(0);
    expect(weights.duskFactor).toBe(0);
    expect(weights.nightFactor).toBe(0);
  });

  it('fades surface visibility linearly between four and twenty-two rows deep', () => {
    const state = makeState();
    placeCamera(state, 120, SURFACE_Y + 4);
    expect(computeParallaxWeights(state).surfaceVisibility).toBe(1);
    placeCamera(state, 120, SURFACE_Y + 13);
    expect(computeParallaxWeights(state).surfaceVisibility).toBeCloseTo(0.5, 5);
    placeCamera(state, 120, SURFACE_Y + 22);
    expect(computeParallaxWeights(state).surfaceVisibility).toBe(0);
    placeCamera(state, 120, SURFACE_Y + 60);
    expect(computeParallaxWeights(state).surfaceVisibility).toBe(0);
  });

  it('ramps the corruption weight across the 36-tile transition band', () => {
    const state = makeState();
    placeCamera(state, CORRUPTION_START_X - 30, SURFACE_Y);
    expect(computeParallaxWeights(state).corruptionWeight).toBe(0);
    placeCamera(state, CORRUPTION_START_X, SURFACE_Y);
    expect(computeParallaxWeights(state).corruptionWeight).toBeCloseTo(0.5, 5);
    placeCamera(state, CORRUPTION_START_X + 30, SURFACE_Y);
    expect(computeParallaxWeights(state).corruptionWeight).toBe(1);
  });

  it('keeps the dungeon weight at one within 16 tiles and off past 32', () => {
    const state = makeState();
    placeCamera(state, DUNGEON_ENTRANCE_X, SURFACE_Y);
    expect(computeParallaxWeights(state).dungeonWeight).toBe(1);
    placeCamera(state, DUNGEON_ENTRANCE_X + 16, SURFACE_Y);
    expect(computeParallaxWeights(state).dungeonWeight).toBe(1);
    placeCamera(state, DUNGEON_ENTRANCE_X + 24, SURFACE_Y);
    expect(computeParallaxWeights(state).dungeonWeight).toBeCloseTo(0.5, 5);
    placeCamera(state, DUNGEON_ENTRANCE_X + 40, SURFACE_Y);
    expect(computeParallaxWeights(state).dungeonWeight).toBe(0);
  });

  it('reports no surface or underworld dominance in the deep ordinary caves', () => {
    const state = makeState();
    placeCamera(state, 120, SURFACE_Y + 55);
    const weights = computeParallaxWeights(state);
    expect(weights.surfaceVisibility).toBe(0);
    expect(weights.underworldWeight).toBe(0);
  });

  it('smoothly approaches full underworld dominance at the hell ceiling', () => {
    const state = makeState();
    placeCamera(state, 120, UNDERWORLD_START_Y - 20);
    expect(computeParallaxWeights(state).underworldWeight).toBe(0);
    placeCamera(state, 120, UNDERWORLD_START_Y - 8);
    expect(computeParallaxWeights(state).underworldWeight).toBeCloseTo(0.5, 5);
    placeCamera(state, 120, UNDERWORLD_START_Y - 2);
    expect(computeParallaxWeights(state).underworldWeight).toBe(1);
    placeCamera(state, 120, UNDERWORLD_START_Y + 6);
    expect(computeParallaxWeights(state).underworldWeight).toBe(1);
  });

  it('falls back to the player tile when the camera has no size', () => {
    const state = makeState();
    state.camera.width = 0;
    state.camera.height = 0;
    placePlayerOnly(state, CORRUPTION_START_X + 30, SURFACE_Y + 40);
    const weights = computeParallaxWeights(state);
    expect(weights.corruptionWeight).toBe(1);
    expect(weights.surfaceVisibility).toBe(0);
  });
});

describe('day / dusk / night factors', () => {
  it('keeps dusk and night at zero during bright daytime', () => {
    const state = makeState();
    for (const dayTime of [0, 0.1, 0.25, 0.45]) {
      state.time.dayTime = dayTime;
      const weights = computeParallaxWeights(state);
      expect(weights.duskFactor).toBe(0);
      expect(weights.nightFactor).toBe(0);
    }
  });

  it('peaks the dusk warmth at 0.6 and eases night in afterwards', () => {
    const state = makeState();
    state.time.dayTime = 0.6;
    let weights = computeParallaxWeights(state);
    expect(weights.duskFactor).toBe(1);
    expect(weights.nightFactor).toBe(0);

    state.time.dayTime = 0.65;
    weights = computeParallaxWeights(state);
    expect(weights.duskFactor).toBeGreaterThan(0);
    expect(weights.duskFactor).toBeLessThan(1);
    expect(weights.nightFactor).toBeGreaterThan(0);
    expect(weights.nightFactor).toBeLessThan(1);

    state.time.dayTime = 0.8;
    weights = computeParallaxWeights(state);
    expect(weights.nightFactor).toBe(1);
    expect(weights.duskFactor).toBe(0);
  });

  it('fades night out and brings dawn warmth back near the cycle wrap', () => {
    const state = makeState();
    state.time.dayTime = 0.95;
    let weights = computeParallaxWeights(state);
    expect(weights.nightFactor).toBe(1);
    expect(weights.duskFactor).toBeGreaterThan(0);

    state.time.dayTime = 0.99;
    weights = computeParallaxWeights(state);
    expect(weights.nightFactor).toBeGreaterThan(0);
    expect(weights.nightFactor).toBeLessThan(1);
    expect(weights.duskFactor).toBeGreaterThan(0.5);
  });

  it('keeps every time-derived factor clipped to 0..1 for wrapped times', () => {
    const state = makeState();
    for (const dayTime of [-0.4, -1.1, 0, 1, 1.6, 42.25]) {
      state.time.dayTime = dayTime;
      const weights = computeParallaxWeights(state);
      for (const value of [
        weights.surfaceVisibility,
        weights.corruptionWeight,
        weights.dungeonWeight,
        weights.underworldWeight,
        weights.duskFactor,
        weights.nightFactor,
      ]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('computeLayerOffset', () => {
  it('wraps positive camera coordinates into [0, period)', () => {
    const offset = computeLayerOffset(123.4, 0.12, 780);
    expect(offset).toBeGreaterThanOrEqual(0);
    expect(offset).toBeLessThan(780);
    expect(offset).toBeCloseTo(14.808, 5);
  });

  it('keeps negative camera coordinates positive and seamless', () => {
    const offset = computeLayerOffset(-123.4, 0.12, 780);
    expect(offset).toBeGreaterThanOrEqual(0);
    expect(offset).toBeLessThan(780);
    expect(offset).toBeCloseTo(765.192, 5);
  });

  it('handles extremely large camera coordinates without escaping the period', () => {
    for (const cameraX of [1e9, -1e9, Number.MAX_SAFE_INTEGER, -987654321]) {
      const offset = computeLayerOffset(cameraX, 0.38, 520);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(520);
      expect(Number.isFinite(offset)).toBe(true);
    }
  });

  it('moves continuously across the wrap point without visible jumps', () => {
    const period = 520;
    const factor = 0.38;
    const step = 7;
    let previous = computeLayerOffset(-2500, factor, period);
    for (let x = -2500 + step; x <= 2500; x += step) {
      const current = computeLayerOffset(x, factor, period);
      const forward = (current - previous + period) % period;
      expect(forward).toBeCloseTo((step * factor) % period, 6);
      previous = current;
    }
  });

  it('returns exactly zero on period multiples and guards invalid periods', () => {
    expect(computeLayerOffset(780, 1, 780)).toBe(0);
    expect(computeLayerOffset(-1560, 1, 780)).toBe(0);
    expect(computeLayerOffset(100, 0.12, 0)).toBe(0);
    expect(computeLayerOffset(Number.POSITIVE_INFINITY, 0.12, 780)).toBe(0);
  });
});
