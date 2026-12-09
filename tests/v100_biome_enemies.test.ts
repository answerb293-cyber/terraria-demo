import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  TileType,
  type EnemyEntity,
  type EnemyKind,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  performMeleeAttack,
  stompEnemy,
  updateEnemies,
  updateProjectiles,
} from '../src/systems/CombatSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import { createInitialWeather } from '../src/systems/WeatherSystem';

const WORLD_WIDTH = 60;
const WORLD_HEIGHT = 24;
const GROUND_ROW = 22;
const GROUND_TOP = GROUND_ROW * TILE_SIZE;

function makeWorld(overrides: Partial<WorldData> = {}): WorldData {
  const tiles = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  for (let x = 0; x < WORLD_WIDTH; x += 1) {
    tiles[GROUND_ROW * WORLD_WIDTH + x] = TileType.Grass;
  }
  const surfaceHeights = new Int16Array(WORLD_WIDTH);
  surfaceHeights.fill(GROUND_ROW);
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: 2026,
    tiles,
    light: new Float32Array(WORLD_WIDTH * WORLD_HEIGHT).fill(1),
    surfaceHeights,
    ...overrides,
  };
}

function makePlayer(): PlayerState {
  return {
    x: 5 * TILE_SIZE,
    y: GROUND_TOP - 28,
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
    spawnX: 5 * TILE_SIZE,
    spawnY: GROUND_TOP - 28,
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

function makeState(world: WorldData = makeWorld()): GameState {
  return {
    world,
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
    time: { dayTime: 0.25, dayCount: 1, ambientLight: 1 },
    camera: {
      x: 0,
      y: 0,
      width: 320,
      height: 320,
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

function makeEnemy(
  kind: EnemyKind,
  x: number,
  y: number,
  overrides: Partial<EnemyEntity> = {},
): EnemyEntity {
  return {
    id: 500,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 12,
    hp: 50,
    maxHp: 50,
    damage: 10,
    facing: 1,
    onGround: true,
    aiTimer: 0,
    invulnTimer: 0,
    ...overrides,
  };
}

function playerCenter(state: GameState): { x: number; y: number } {
  return {
    x: state.player.x + state.player.width / 2,
    y: state.player.y + state.player.height / 2,
  };
}

function holdItem(state: GameState, itemId: 'ice_blade' | 'blade_of_grass' | 'mandible_blade'): void {
  state.player.inventory[0] = { itemId, count: 1 };
  state.player.selectedSlot = 0;
  state.player.useCooldown = 0;
}

function dropCount(state: GameState, itemId: string): number {
  return state.drops
    .filter((drop) => drop.itemId === itemId)
    .reduce((total, drop) => total + drop.count, 0);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v1.0.0 ice blade projectile', () => {
  it('fires an ice_bolt with the documented stats and no gravity', () => {
    const state = makeState();
    holdItem(state, 'ice_blade');
    const center = playerCenter(state);

    expect(performMeleeAttack(state, center.x + 120, center.y - 120)).toBe(true);
    expect(state.projectiles).toHaveLength(1);

    const bolt = state.projectiles[0];
    expect(bolt.kind).toBe('ice_bolt');
    expect(bolt.damage).toBe(30);
    expect(bolt.fromPlayer).toBe(true);
    expect(bolt.life).toBeCloseTo(1.45, 6);
    expect(bolt.color).toBe('#38bdf8');
    expect(Math.hypot(bolt.vx, bolt.vy)).toBeCloseTo(450, 4);
    const initialVy = bolt.vy;
    expect(initialVy).toBeLessThan(0);

    updateProjectiles(state, 0.01);

    // Magic projectiles fly straight: gravity must not touch ice_bolt.
    expect(bolt.vy).toBeCloseTo(initialVy, 6);
    expect(Math.hypot(bolt.vx, bolt.vy)).toBeCloseTo(450, 4);
  });

  it('hits and damages an enemy in its flight path', () => {
    const state = makeState();
    holdItem(state, 'ice_blade');
    const center = playerCenter(state);
    const enemy = makeEnemy('ice_slime', 300, center.y - 6, {
      hp: 46,
      maxHp: 46,
    });
    state.enemies.push(enemy);

    expect(performMeleeAttack(state, enemy.x + enemy.width / 2, center.y)).toBe(true);

    for (let step = 0; step < 40; step += 1) {
      updateProjectiles(state, 0.02);
    }

    expect(enemy.hp).toBe(16);
    expect(state.projectiles.some((projectile) => projectile.kind === 'ice_bolt')).toBe(false);
  });

  it('emits the themed slash particles for all three biome blades', () => {
    const state = makeState();
    const colors: string[] = [];
    const callbacks = {
      onSpawnParticle: (_x: number, _y: number, color: string) => {
        colors.push(color);
      },
    };
    const center = playerCenter(state);

    const cases = [
      { itemId: 'ice_blade' as const, expected: ['#38bdf8', '#e0f2fe'] },
      { itemId: 'blade_of_grass' as const, expected: ['#22c55e', '#bef264'] },
      { itemId: 'mandible_blade' as const, expected: ['#f59e0b', '#fef08a'] },
    ];

    for (const entry of cases) {
      holdItem(state, entry.itemId);
      colors.length = 0;
      expect(
        performMeleeAttack(state, center.x + 40, center.y, callbacks),
      ).toBe(true);
      for (const color of entry.expected) {
        expect(colors).toContain(color);
      }
    }
  });
});

describe('v1.0.0 biome enemy AI', () => {
  it('hornet weaves toward the player and fires bee_stinger volleys', () => {
    const state = makeState();
    const center = playerCenter(state);
    const hornet = makeEnemy('hornet', 25 * TILE_SIZE, center.y - 64, {
      hp: 62,
      maxHp: 62,
      damage: 19,
      width: 18,
      height: 16,
      onGround: false,
      aiTimer: 0,
    });
    state.enemies.push(hornet);

    const initialDistance = Math.hypot(
      hornet.x + hornet.width / 2 - center.x,
      hornet.y + hornet.height / 2 - center.y,
    );
    const vxSamples: number[] = [];
    for (let step = 0; step < 25; step += 1) {
      updateEnemies(state, 0.1);
      if (step % 4 === 0) {
        vxSamples.push(hornet.vx);
      }
    }

    const finalDistance = Math.hypot(
      hornet.x + hornet.width / 2 - center.x,
      hornet.y + hornet.height / 2 - center.y,
    );
    expect(finalDistance).toBeLessThan(initialDistance - 100);
    expect(Math.hypot(hornet.vx, hornet.vy)).toBeCloseTo(118, 3);
    expect(new Set(vxSamples.map((vx) => vx.toFixed(1))).size).toBeGreaterThan(1);
    expect(hornet.aiTimer).toBeGreaterThan(2.2);

    const stingers = state.projectiles.filter(
      (projectile) => projectile.kind === 'bee_stinger',
    );
    expect(stingers).toHaveLength(1);
    expect(stingers[0].damage).toBe(15);
    expect(stingers[0].fromPlayer).toBe(false);
    expect(stingers[0].color).toBe('#facc15');
    expect(Math.hypot(stingers[0].vx, stingers[0].vy)).toBeCloseTo(290, 3);
  });

  it('ice_slime and antlion hop with their biome-specific cadence', () => {
    const state = makeState();
    const iceSlime = makeEnemy('ice_slime', 300, GROUND_TOP - 12, {
      hp: 46,
      maxHp: 46,
      damage: 14,
      width: 16,
      height: 12,
      aiTimer: 0,
      onGround: true,
    });
    const antlion = makeEnemy('antlion', 500, GROUND_TOP - 16, {
      hp: 56,
      maxHp: 56,
      damage: 17,
      width: 18,
      height: 16,
      aiTimer: 0,
      onGround: true,
    });
    state.enemies.push(iceSlime, antlion);

    updateEnemies(state, 0.016);

    expect(iceSlime.vx).toBe(-115);
    expect(iceSlime.vy).toBe(-275);
    expect(iceSlime.onGround).toBe(false);
    expect(iceSlime.aiTimer).toBeGreaterThanOrEqual(1.1);
    expect(iceSlime.aiTimer).toBeLessThanOrEqual(1.8);

    expect(antlion.vx).toBe(-120);
    expect(antlion.vy).toBe(-290);
    expect(antlion.onGround).toBe(false);
    expect(antlion.aiTimer).toBeGreaterThanOrEqual(1.0);
    expect(antlion.aiTimer).toBeLessThanOrEqual(1.6);
  });

  it('spawns the matching biome enemy after the spawn timer elapses', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const cases: { bounds: Partial<WorldData>; kind: EnemyKind }[] = [
      { bounds: { snowStartX: 2, snowEndX: 10 }, kind: 'ice_slime' },
      { bounds: { desertStartX: 2, desertEndX: 10 }, kind: 'antlion' },
      { bounds: { jungleStartX: 2, jungleEndX: 10 }, kind: 'hornet' },
      { bounds: { corruptionStartX: 0 }, kind: 'eater' },
    ];

    for (const entry of cases) {
      const state = makeState(makeWorld(entry.bounds));
      updateEnemies(state, 9);
      expect(state.enemies.some((enemy) => enemy.kind === entry.kind)).toBe(true);
    }
  });
});

describe('v1.0.0 biome enemy loot', () => {
  it('ice_slime and antlion always drop their biome block plus a bonus roll', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const iceState = makeState();
    const iceSlime = makeEnemy('ice_slime', 300, GROUND_TOP - 12, {
      hp: 46,
      maxHp: 46,
    });
    iceState.enemies.push(iceSlime);
    stompEnemy(iceState, iceSlime, 999);
    expect(dropCount(iceState, 'snow_block')).toBe(2);
    expect(dropCount(iceState, 'frost_core')).toBe(1);
    expect(dropCount(iceState, 'ice_block')).toBe(0);

    const antlionState = makeState();
    const antlion = makeEnemy('antlion', 300, GROUND_TOP - 16, {
      hp: 56,
      maxHp: 56,
    });
    antlionState.enemies.push(antlion);
    stompEnemy(antlionState, antlion, 999);
    expect(dropCount(antlionState, 'sand_block')).toBe(2);
    expect(dropCount(antlionState, 'mandible_blade')).toBe(1);
    expect(dropCount(antlionState, 'sandstone_block')).toBe(0);

    random.mockReturnValue(0.9);

    const missState = makeState();
    const missAntlion = makeEnemy('antlion', 300, GROUND_TOP - 16, {
      hp: 56,
      maxHp: 56,
    });
    missState.enemies.push(missAntlion);
    stompEnemy(missState, missAntlion, 999);
    expect(dropCount(missState, 'sand_block')).toBe(2);
    expect(dropCount(missState, 'sandstone_block')).toBe(2);
    expect(dropCount(missState, 'mandible_blade')).toBe(0);
  });

  it('hornet drops mud and rolls gel on kill', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const hornetState = makeState();
    const hornet = makeEnemy('hornet', 300, GROUND_TOP - 16, {
      hp: 62,
      maxHp: 62,
    });
    hornetState.enemies.push(hornet);
    stompEnemy(hornetState, hornet, 999);
    expect(dropCount(hornetState, 'mud_block')).toBe(2);
    expect(dropCount(hornetState, 'gel')).toBe(2);

    random.mockReturnValue(0.9);

    const missState = makeState();
    const missHornet = makeEnemy('hornet', 300, GROUND_TOP - 16, {
      hp: 62,
      maxHp: 62,
    });
    missState.enemies.push(missHornet);
    stompEnemy(missState, missHornet, 999);
    expect(dropCount(missState, 'mud_block')).toBe(2);
    expect(dropCount(missState, 'gel')).toBe(0);
  });
});

describe('v1.0.0 save persistence for biomes and weather', () => {
  it('round-trips all six biome bounds and a blizzard weather state', () => {
    const state = makeState(
      makeWorld({
        snowStartX: 96,
        snowEndX: 162,
        desertStartX: 233,
        desertEndX: 298,
        jungleStartX: 299,
        jungleEndX: 365,
      }),
    );
    state.weather = {
      kind: 'blizzard',
      intensity: 0.88,
      windSpeed: -0.74,
      timer: 12.5,
      nextChangeTimer: 40.25,
      lightningFlash: 0.35,
    };

    const json = serializeGameState(state);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.snowStartX).toBe(96);
    expect(parsed.jungleEndX).toBe(365);
    expect(parsed.weather).toEqual({
      kind: 'blizzard',
      intensity: 0.88,
      windSpeed: -0.74,
      timer: 12.5,
      nextChangeTimer: 40.25,
      lightningFlash: 0.35,
    });

    const restored = makeState(makeWorld());
    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.snowStartX).toBe(96);
    expect(restored.world.snowEndX).toBe(162);
    expect(restored.world.desertStartX).toBe(233);
    expect(restored.world.desertEndX).toBe(298);
    expect(restored.world.jungleStartX).toBe(299);
    expect(restored.world.jungleEndX).toBe(365);
    expect(restored.weather).toEqual(state.weather);
  });

  it('falls back to no biome bounds and clear weather for legacy saves', () => {
    const state = makeState(
      makeWorld({
        snowStartX: 96,
        snowEndX: 162,
        desertStartX: 233,
        desertEndX: 298,
        jungleStartX: 299,
        jungleEndX: 365,
      }),
    );
    state.weather = {
      kind: 'sandstorm',
      intensity: 1,
      windSpeed: 0.9,
      timer: 4,
      nextChangeTimer: 30,
      lightningFlash: 0,
    };

    const parsed = JSON.parse(serializeGameState(state)) as Record<string, unknown>;
    delete parsed.snowStartX;
    delete parsed.snowEndX;
    delete parsed.desertStartX;
    delete parsed.desertEndX;
    delete parsed.jungleStartX;
    delete parsed.jungleEndX;
    delete parsed.weather;

    const restored = makeState(
      makeWorld({
        snowStartX: 1,
        snowEndX: 2,
        desertStartX: 3,
        desertEndX: 4,
        jungleStartX: 5,
        jungleEndX: 6,
      }),
    );
    restored.weather = {
      kind: 'rain',
      intensity: 1,
      windSpeed: -1,
      timer: 9,
      nextChangeTimer: 9,
      lightningFlash: 1,
    };

    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);
    expect(restored.world.snowStartX).toBeUndefined();
    expect(restored.world.snowEndX).toBeUndefined();
    expect(restored.world.desertStartX).toBeUndefined();
    expect(restored.world.desertEndX).toBeUndefined();
    expect(restored.world.jungleStartX).toBeUndefined();
    expect(restored.world.jungleEndX).toBeUndefined();
    expect(restored.weather).toEqual(createInitialWeather());
  });

  it('rejects malformed biome bounds and unknown weather kinds', () => {
    const state = makeState(makeWorld({ snowStartX: 96, snowEndX: 162 }));
    const parsed = JSON.parse(serializeGameState(state)) as Record<string, unknown>;

    const badBounds = { ...parsed, snowStartX: 12.5 };
    expect(deserializeGameState(JSON.stringify(badBounds), state)).toBe(false);

    const badWeather = {
      ...parsed,
      weather: {
        kind: 'tornado',
        intensity: 0.5,
        windSpeed: 0,
        timer: 0,
        nextChangeTimer: 10,
        lightningFlash: 0,
      },
    };
    expect(deserializeGameState(JSON.stringify(badWeather), state)).toBe(false);

    const nanWeather = {
      ...parsed,
      weather: {
        kind: 'rain',
        intensity: Number.NaN,
        windSpeed: 0,
        timer: 0,
        nextChangeTimer: 10,
        lightningFlash: 0,
      },
    };
    expect(deserializeGameState(JSON.stringify(nanWeather), state)).toBe(false);
  });
});
