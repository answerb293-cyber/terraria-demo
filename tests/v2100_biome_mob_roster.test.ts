import { describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, TILE_SIZE } from '../src/constants';
import {
  type BiomeId,
  type EnemyEntity,
  type EnemyKind,
  type GameState,
  type ItemId,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  BIOME_MOB_STATS,
  dropBiomeMobLoot,
  isBiomeMobKind,
  pickBiomeMobForLocation,
  updateBiomeMobAI,
  type BiomeMobKind,
} from '../src/systems/BiomeMobsSystem';
import { ENEMY_STATS } from '../src/systems/CombatSystem';
import { drawBiomeMob } from '../src/render/BiomeMobsVisuals';

// Vite exposes `?raw` imports through `import.meta.glob`. Declared locally so
// this test does not depend on the project's ambient Vite client typings.
declare global {
  interface ImportMeta {
    readonly glob: (
      pattern: string,
      options: { query: string; import: string; eager: true },
    ) => Record<string, string>;
  }
}

interface PackageManifest {
  readonly version: string;
}

const packageModules: Record<string, string> = import.meta.glob(
  '../package.json',
  { query: '?raw', import: 'default', eager: true },
);

function readPackageManifest(): PackageManifest {
  const raw =
    packageModules['../package.json'] ?? Object.values(packageModules)[0];
  if (typeof raw !== 'string') {
    throw new Error('Unable to read package.json through import.meta.glob');
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('package.json did not parse to an object');
  }
  const version = (parsed as Record<string, unknown>).version;
  if (typeof version !== 'string') {
    throw new Error('package.json is missing a string version field');
  }
  return { version };
}

/** The twelve mobs introduced by the v2.10.0 biome roster expansion. */
const NEW_BIOME_MOBS = [
  'antlion_swarmer',
  'tomb_crawler',
  'desert_spirit',
  'spiked_ice_slime',
  'undead_viking',
  'ice_tortoise',
  'snatcher',
  'moss_hornet',
  'giant_tortoise',
  'world_feeder',
  'cursed_hammer',
  'dark_caster',
] as const satisfies readonly BiomeMobKind[];

type NewBiomeMobKind = (typeof NEW_BIOME_MOBS)[number];

const PRE_HARDMODE_DESERT: readonly EnemyKind[] = [
  'antlion_charger',
  'antlion_swarmer',
  'dune_splicer',
  'tomb_crawler',
  'antlion',
];

const PRE_HARDMODE_SNOW: readonly EnemyKind[] = [
  'ice_elemental',
  'spiked_ice_slime',
  'undead_viking',
  'ice_bat',
  'snow_flinx',
];

const PRE_HARDMODE_JUNGLE: readonly EnemyKind[] = [
  'jungle_bat',
  'snatcher',
  'spiked_jungle_slime',
  'man_eater',
  'hornet',
];

const RANGED_NEW_MOBS: readonly NewBiomeMobKind[] = [
  'dark_caster',
  'desert_spirit',
  'spiked_ice_slime',
  'moss_hornet',
];

const DESERT_BLOCK_DROPS: readonly ItemId[] = [
  'sand_block',
  'sandstone_block',
  'hardened_sandstone',
];

const JUNGLE_BLOCK_DROPS: readonly ItemId[] = ['mud_block', 'hive_block'];

const GROUND_TY = 60;

function makeWorld(width = 140, height = 90): WorldData {
  return {
    width,
    height,
    seed: 2100,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(8),
    chests: [],
    mushroomZones: [],
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  const base: PlayerState = {
    x: 60 * TILE_SIZE,
    y: 40 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 60 * TILE_SIZE,
    spawnY: 40 * TILE_SIZE,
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
    spelunkerTimer: 0,
  };
  return { ...base, ...overrides };
}

function makeState(
  world: WorldData,
  player: PlayerState = makePlayer(),
): GameState {
  return {
    world,
    player,
    drops: [],
    enemies: [],
    boss: {
      active: false,
      name: '测试首领',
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
      width: 960,
      height: 540,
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

/** Solid stone floor below ty=60 so ground mobs can patrol and leap. */
function makeBattleWorld(): WorldData {
  const world = makeWorld();
  for (let ty = GROUND_TY; ty < world.height; ty += 1) {
    for (let tx = 0; tx < world.width; tx += 1) {
      world.tiles[ty * world.width + tx] = 1;
    }
  }
  return world;
}

function makeBattleState(playerY = 40 * TILE_SIZE): GameState {
  const world = makeBattleWorld();
  return makeState(
    world,
    makePlayer({
      x: 70 * TILE_SIZE,
      y: playerY,
      onGround: false,
    }),
  );
}

function groundTopY(): number {
  return GROUND_TY * TILE_SIZE;
}

function makeEnemy(
  kind: BiomeMobKind,
  x: number,
  y: number,
  aiTimer = 0,
  onGround = true,
): EnemyEntity {
  const stats = BIOME_MOB_STATS[kind];
  return {
    id: 1,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: stats.width,
    height: stats.height,
    hp: stats.hp,
    maxHp: stats.hp,
    damage: stats.damage,
    facing: 1,
    onGround,
    aiTimer,
    invulnTimer: 0,
  };
}

function expectFiniteEnemy(enemy: EnemyEntity): void {
  expect(Number.isFinite(enemy.x)).toBe(true);
  expect(Number.isFinite(enemy.y)).toBe(true);
  expect(Number.isFinite(enemy.vx)).toBe(true);
  expect(Number.isFinite(enemy.vy)).toBe(true);
}

function collectSpawnKinds(
  biome: BiomeId,
  hardmode: boolean,
): Set<EnemyKind> {
  const world = makeWorld();
  world.hardmodeCorruptionUnlocked = hardmode;
  const state = makeState(world);
  state.hardmodeUnlocked = hardmode;

  const kinds = new Set<EnemyKind>();
  for (let step = 0; step < 200; step += 1) {
    const kind = pickBiomeMobForLocation(
      state,
      20,
      20,
      biome,
      true,
      step / 200,
    );
    if (kind !== null) {
      kinds.add(kind);
    }
  }
  return kinds;
}

function expectKindsPresent(
  kinds: ReadonlySet<EnemyKind>,
  expected: readonly EnemyKind[],
): void {
  for (const kind of expected) {
    expect(kinds.has(kind), `expected spawn table to yield ${kind}`).toBe(true);
  }
}

function expectKindsAbsent(
  kinds: ReadonlySet<EnemyKind>,
  excluded: readonly EnemyKind[],
): void {
  for (const kind of excluded) {
    expect(kinds.has(kind), `expected spawn table to exclude ${kind}`).toBe(
      false,
    );
  }
}

/** Collects every item a mob can drop across representative random rolls. */
function collectLoot(kind: BiomeMobKind): Set<ItemId> {
  const randomValues = [0.001, 0.2, 0.4, 0.6, 0.8, 0.999];
  const items = new Set<ItemId>();

  for (const randomValue of randomValues) {
    const state = makeState(makeWorld());
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(randomValue);
    try {
      dropBiomeMobLoot(state, makeEnemy(kind, 100, 100));
      for (const drop of state.drops) {
        items.add(drop.itemId);
      }
    } finally {
      randomSpy.mockRestore();
    }
  }
  return items;
}

function hasAny(items: ReadonlySet<ItemId>, allowed: readonly ItemId[]): boolean {
  return allowed.some((itemId) => items.has(itemId));
}

function createMockContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: (): void => undefined };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(object, property) {
      if (property === 'measureText') {
        return () => ({ width: 132 });
      }
      if (
        property === 'createLinearGradient' ||
        property === 'createRadialGradient'
      ) {
        return () => gradient;
      }
      const existing = Reflect.get(object, property);
      if (existing !== undefined) {
        return existing;
      }
      return () => undefined;
    },
    set(object, property, value) {
      return Reflect.set(object, property, value);
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('v2.10.0 biome roster manifest & registration', () => {
  it('advertises a 2.x semver version in package.json', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers all twelve mobs with Chinese names and positive stats', () => {
    for (const kind of NEW_BIOME_MOBS) {
      expect(Object.hasOwn(BIOME_MOB_STATS, kind)).toBe(true);
      const stats = BIOME_MOB_STATS[kind];
      expect(stats.name).toMatch(/[\u3400-\u9fff]/);
      expect(stats.hp).toBeGreaterThan(0);
      expect(stats.damage).toBeGreaterThan(0);
      expect(stats.width).toBeGreaterThan(0);
      expect(stats.height).toBeGreaterThan(0);
    }
  });

  it('projects every new mob into ENEMY_STATS and recognises it as a biome mob', () => {
    for (const kind of NEW_BIOME_MOBS) {
      expect(isBiomeMobKind(kind)).toBe(true);
      const enemyStats = ENEMY_STATS[kind];
      const biomeStats = BIOME_MOB_STATS[kind];
      expect(enemyStats.hp).toBe(biomeStats.hp);
      expect(enemyStats.damage).toBe(biomeStats.damage);
      expect(enemyStats.width).toBe(biomeStats.width);
      expect(enemyStats.height).toBe(biomeStats.height);
    }
  });
});

describe('v2.10.0 underground biome spawn tables', () => {
  it('spawns the five pre-Hardmode desert mobs and gates the desert spirit', () => {
    const preHardmode = collectSpawnKinds('underground_desert', false);
    expectKindsPresent(preHardmode, PRE_HARDMODE_DESERT);
    expectKindsAbsent(preHardmode, ['desert_spirit']);

    const hardmode = collectSpawnKinds('underground_desert', true);
    expectKindsPresent(hardmode, ['desert_spirit']);
  });

  it('spawns the five pre-Hardmode snow mobs and gates the ice tortoise', () => {
    const preHardmode = collectSpawnKinds('underground_snow', false);
    expectKindsPresent(preHardmode, PRE_HARDMODE_SNOW);
    expectKindsAbsent(preHardmode, ['ice_tortoise']);

    const hardmode = collectSpawnKinds('underground_snow', true);
    expectKindsPresent(hardmode, ['ice_tortoise']);
  });

  it('spawns the five pre-Hardmode jungle mobs and gates the moss hornet and giant tortoise', () => {
    const preHardmode = collectSpawnKinds('underground_jungle', false);
    expectKindsPresent(preHardmode, PRE_HARDMODE_JUNGLE);
    expectKindsAbsent(preHardmode, ['moss_hornet', 'giant_tortoise']);

    const hardmode = collectSpawnKinds('underground_jungle', true);
    expectKindsPresent(hardmode, ['moss_hornet', 'giant_tortoise']);
  });

  it('keeps pre-Hardmode corruption to eaters and devourers, unlocking four Hardmode mobs', () => {
    const preHardmode = collectSpawnKinds('underground_corruption', false);
    for (const kind of preHardmode) {
      expect(['eater', 'devourer']).toContain(kind);
    }
    expectKindsPresent(preHardmode, ['eater', 'devourer']);
    expectKindsAbsent(preHardmode, [
      'corruptor',
      'world_feeder',
      'cursed_hammer',
      'clinger',
    ]);

    const hardmode = collectSpawnKinds('underground_corruption', true);
    expectKindsPresent(hardmode, [
      'corruptor',
      'world_feeder',
      'cursed_hammer',
      'clinger',
    ]);
  });

  it('populates dungeon spawns with angry bones and dark casters', () => {
    const preHardmode = collectSpawnKinds('dungeon', false);
    const hardmode = collectSpawnKinds('dungeon', true);
    const all = new Set<EnemyKind>([...preHardmode, ...hardmode]);

    expectKindsPresent(all, ['angry_bones', 'dark_caster']);
  });
});

describe('v2.10.0 distinct biome mob AI', () => {
  it('updates all twelve new mobs without returning false or producing NaN', () => {
    for (const kind of NEW_BIOME_MOBS) {
      const state = makeBattleState();
      const stats = BIOME_MOB_STATS[kind];
      const enemy = makeEnemy(
        kind,
        60 * TILE_SIZE,
        groundTopY() - stats.height,
      );
      const startX = enemy.x;
      const startY = enemy.y;

      for (let step = 0; step < 180; step += 1) {
        expect(updateBiomeMobAI(state, enemy, 1 / 60)).toBe(true);
        expectFiniteEnemy(enemy);
      }

      const displacement =
        Math.abs(enemy.x - startX) + Math.abs(enemy.y - startY);
      expect(displacement).toBeGreaterThan(1);
    }
  });

  it('fires hostile projectiles from dark casters, desert spirits, spiked ice slimes and moss hornets', () => {
    for (const kind of RANGED_NEW_MOBS) {
      const state = makeBattleState(58 * TILE_SIZE);
      const stats = BIOME_MOB_STATS[kind];
      const enemy = makeEnemy(
        kind,
        68 * TILE_SIZE,
        58 * TILE_SIZE - stats.height / 2,
        0,
        false,
      );
      state.enemies.push(enemy);

      for (
        let step = 0;
        step < 600 && state.projectiles.length === 0;
        step += 1
      ) {
        expect(updateBiomeMobAI(state, enemy, 1 / 60)).toBe(true);
      }

      expectFiniteEnemy(enemy);
      expect(state.projectiles.length).toBeGreaterThan(0);
      for (const projectile of state.projectiles) {
        expect(projectile.fromPlayer).toBe(false);
        expect(projectile.damage).toBeGreaterThan(0);
        expect(Number.isFinite(projectile.vx)).toBe(true);
        expect(Number.isFinite(projectile.vy)).toBe(true);
      }
    }
  });

  it('launches tortoise shell leaps and cursed hammer dashes toward the player', () => {
    for (const kind of ['giant_tortoise', 'ice_tortoise'] as const) {
      const state = makeBattleState(58 * TILE_SIZE);
      const stats = BIOME_MOB_STATS[kind];
      const enemy = makeEnemy(
        kind,
        66 * TILE_SIZE,
        groundTopY() - stats.height,
      );
      const startX = enemy.x;
      const startDistance = Math.abs(state.player.x - enemy.x);
      let minVy = 0;
      let closest = startDistance;

      for (let step = 0; step < 300; step += 1) {
        expect(updateBiomeMobAI(state, enemy, 1 / 60)).toBe(true);
        minVy = Math.min(minVy, enemy.vy);
        closest = Math.min(closest, Math.abs(state.player.x - enemy.x));
        expectFiniteEnemy(enemy);
      }

      expect(minVy).toBeLessThan(-100);
      expect(enemy.x).toBeGreaterThan(startX);
      expect(closest).toBeLessThan(startDistance - 24);
    }

    const state = makeBattleState(58 * TILE_SIZE);
    const hammer = makeEnemy(
      'cursed_hammer',
      60 * TILE_SIZE,
      56 * TILE_SIZE,
      0,
      false,
    );
    let maxSpeed = 0;
    let closest = Math.abs(state.player.x - hammer.x);

    for (let step = 0; step < 360; step += 1) {
      expect(updateBiomeMobAI(state, hammer, 1 / 60)).toBe(true);
      maxSpeed = Math.max(maxSpeed, Math.hypot(hammer.vx, hammer.vy));
      closest = Math.min(closest, Math.abs(state.player.x - hammer.x));
      expectFiniteEnemy(hammer);
    }

    expect(maxSpeed).toBeGreaterThan(200);
    expect(closest).toBeLessThan(96);
  });
});

describe('v2.10.0 themed biome mob loot', () => {
  it('drops souls of night from desert spirits, world feeders and cursed hammers', () => {
    for (const kind of [
      'desert_spirit',
      'world_feeder',
      'cursed_hammer',
    ] as const) {
      expect(collectLoot(kind).has('soul_of_night')).toBe(true);
    }
    expect(collectLoot('world_feeder').has('cursed_flame')).toBe(true);
  });

  it('drops frozen ice bricks and frost cores from ice tortoises', () => {
    const loot = collectLoot('ice_tortoise');
    expect(loot.has('frozen_ice_brick')).toBe(true);
    expect(loot.has('frost_core')).toBe(true);
  });

  it('drops bones from dark casters', () => {
    expect(collectLoot('dark_caster').has('bone')).toBe(true);
  });

  it('drops desert blocks from antlion swarmers and tomb crawlers', () => {
    for (const kind of ['antlion_swarmer', 'tomb_crawler'] as const) {
      expect(hasAny(collectLoot(kind), DESERT_BLOCK_DROPS)).toBe(true);
    }
  });

  it('drops jungle and hive blocks from snatchers, moss hornets and giant tortoises', () => {
    for (const kind of [
      'snatcher',
      'moss_hornet',
      'giant_tortoise',
    ] as const) {
      expect(hasAny(collectLoot(kind), JUNGLE_BLOCK_DROPS)).toBe(true);
    }
  });
});

describe('v2.10.0 16-bit pixel visuals', () => {
  it('renders all twelve new mobs, including airborne tortoises, without throwing', () => {
    const ctx = createMockContext();

    NEW_BIOME_MOBS.forEach((kind, index) => {
      const airborne = kind === 'giant_tortoise' || kind === 'ice_tortoise';
      const enemy = makeEnemy(kind, 200, 200, 0.7, !airborne);
      if (airborne) {
        enemy.vy = -220;
      }

      const nowMs = 5000 + index * 17;
      expect(() => drawBiomeMob(ctx, enemy, nowMs)).not.toThrow();
      expect(drawBiomeMob(ctx, enemy, nowMs)).toBe(true);
    });
  });
});
