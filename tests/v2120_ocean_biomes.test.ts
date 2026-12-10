import { describe, expect, it, vi } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  SURFACE_MAX_Y,
  SURFACE_MIN_Y,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import {
  TileType,
  type EnemyEntity,
  type GameState,
  type ItemId,
  type OceanWorldData,
  type PlayerState,
  type WorldData,
} from '../src/types';
import { BGM_TRACK_LABELS, selectBgmTrack } from '../src/audio/SoundEngine';
import { generateWorld, getTile, SPAWN_CENTER } from '../src/world/WorldGen';
import {
  computeParallaxWeights,
  getBiomeAtTile,
  getBiomeLabel,
} from '../src/render/parallax';
import { computeWaterTileAppearance } from '../src/render/WaterVisuals';
import {
  BIOME_MOB_STATS,
  isBiomeMobKind,
  pickBiomeMobForLocation,
  updateBiomeMobAI,
  type BiomeMobKind,
} from '../src/systems/BiomeMobsSystem';
import { ENEMY_STATS } from '../src/systems/CombatSystem';
import { drawBiomeMob } from '../src/render/BiomeMobsVisuals';
import { castOrReelFishingRod } from '../src/systems/FishingSystem';
import { teleportWithMagicConch } from '../src/core/GameEngine';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';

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

const SEED = 2026;
const oceanWorld = generateWorld(SEED);

const OCEAN_ITEMS = [
  'coral',
  'seashell',
  'palm_wood',
  'shark_fin',
  'magic_conch',
  'ocean_crate',
  'reaver_shark',
] as const satisfies readonly ItemId[];

const OCEAN_MOBS = [
  'crab',
  'pink_jellyfish',
  'shark',
  'sea_snail',
] as const satisfies readonly BiomeMobKind[];

type OceanSide = 'west' | 'east';

interface OceanTileContract {
  readonly type: TileType;
  readonly name: string;
  readonly dropItem: ItemId;
}

const OCEAN_TILE_CONTRACTS: readonly OceanTileContract[] = [
  { type: TileType.Coral, name: '珊瑚', dropItem: 'coral' },
  { type: TileType.Seashell, name: '海贝壳', dropItem: 'seashell' },
  { type: TileType.PalmTrunk, name: '棕榈树干', dropItem: 'palm_wood' },
  { type: TileType.PalmLeaves, name: '棕榈叶', dropItem: 'palm_wood' },
];

interface OceanSideStats {
  readonly waterTiles: number;
  readonly maxDepth: number;
  readonly deepColumns: number;
  readonly sandSealViolations: number;
}

function requireOceanData(world: WorldData): OceanWorldData {
  const data = world.oceanData;
  if (!data) {
    throw new Error('expected generated world to expose oceanData');
  }
  return data;
}

function oceanBand(world: WorldData, side: OceanSide): readonly [number, number] {
  return side === 'west'
    ? [0, world.westOceanEndX ?? -1]
    : [world.eastOceanStartX ?? world.width, world.width - 1];
}

function countTileInBand(
  world: WorldData,
  tile: TileType,
  side: OceanSide,
): number {
  const [startX, endX] = oceanBand(world, side);
  let count = 0;
  for (let y = 0; y < world.height; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      if (getTile(world, x, y) === tile) {
        count += 1;
      }
    }
  }
  return count;
}

function findTileInBand(
  world: WorldData,
  tile: TileType,
  side: OceanSide,
): { tx: number; ty: number } | null {
  const [startX, endX] = oceanBand(world, side);
  for (let y = 0; y < world.height; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      if (getTile(world, x, y) === tile) {
        return { tx: x, ty: y };
      }
    }
  }
  return null;
}

/**
 * Measures the ocean's water column depth and verifies the seabed is sealed by
 * a thick sand layer. A decorative coral may replace the lowest water tile, so
 * it is skipped before checking the six sand tiles underneath.
 */
function measureOceanSide(world: WorldData, side: OceanSide): OceanSideStats {
  const [startX, endX] = oceanBand(world, side);
  let waterTiles = 0;
  let maxDepth = 0;
  let deepColumns = 0;
  let sandSealViolations = 0;

  for (let x = startX; x <= endX; x += 1) {
    let topY = -1;
    for (let y = 0; y < world.height; y += 1) {
      if (getTile(world, x, y) === TileType.WaterTile) {
        topY = y;
        break;
      }
    }
    if (topY < 0) {
      continue;
    }

    let depth = 0;
    while (
      topY + depth < world.height &&
      getTile(world, x, topY + depth) === TileType.WaterTile
    ) {
      depth += 1;
    }
    waterTiles += depth;
    maxDepth = Math.max(maxDepth, depth);

    if (depth >= 25) {
      deepColumns += 1;
      let sealTop = topY + depth;
      let coralGuard = 0;
      while (
        sealTop < world.height &&
        getTile(world, x, sealTop) === TileType.Coral &&
        coralGuard < 3
      ) {
        sealTop += 1;
        coralGuard += 1;
      }
      for (let offset = 0; offset < 6; offset += 1) {
        if (getTile(world, x, sealTop + offset) !== TileType.SandBlock) {
          sandSealViolations += 1;
        }
      }
    }
  }

  return { waterTiles, maxDepth, deepColumns, sandSealViolations };
}

function countWaterInvariantViolations(world: WorldData): number {
  let violations = 0;
  for (let y = 0; y < world.height; y += 1) {
    for (let x = 0; x < world.width; x += 1) {
      if (getTile(world, x, y) !== TileType.WaterTile) {
        continue;
      }
      const above = getTile(world, x, y - 1);
      if (above !== TileType.Air && above !== TileType.WaterTile) {
        violations += 1;
      }
    }
  }
  return violations;
}

function hashTiles(tiles: Uint8Array): number {
  let hash = 2166136261;
  for (let index = 0; index < tiles.length; index += 1) {
    hash ^= tiles[index];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function expectDryBeach(world: WorldData, tx: number): void {
  const surfaceY = world.surfaceHeights[tx];
  expect(getTile(world, tx, surfaceY)).toBe(TileType.SandBlock);
  expect(getTile(world, tx, surfaceY - 1)).toBe(TileType.Air);
  expect(getTile(world, tx, surfaceY - 2)).toBe(TileType.Air);
}

function makeFlatWorld(
  width = 80,
  height = 60,
  groundY = 20,
): WorldData {
  const tiles = new Uint8Array(width * height);
  for (let x = 0; x < width; x += 1) {
    tiles[groundY * width + x] = TileType.Grass;
    for (let y = groundY + 1; y < height; y += 1) {
      tiles[y * width + x] = TileType.Dirt;
    }
  }
  return {
    width,
    height,
    seed: 2120,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(groundY),
    corruptionStartX: Math.floor(width * 0.75),
    underworldStartY: 1000,
  };
}

function makeAquaticBattleWorld(): WorldData {
  const world = makeFlatWorld(120, 80, 60);
  for (let y = 30; y < 60; y += 1) {
    for (let x = 10; x <= 109; x += 1) {
      world.tiles[y * world.width + x] = TileType.WaterTile;
    }
  }
  return world;
}

function makePlayerAtTile(tx: number, ty: number): PlayerState {
  const x = tx * TILE_SIZE + (TILE_SIZE - 12) / 2;
  const y = ty * TILE_SIZE - 28;
  return {
    x,
    y,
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
    spawnX: x,
    spawnY: y,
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

function makeState(
  world: WorldData,
  player: PlayerState = makePlayerAtTile(10, 20),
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
    fishingBobber: null,
  };
}

function makeEnemy(
  kind: BiomeMobKind,
  x: number,
  y: number,
): EnemyEntity {
  const stats = BIOME_MOB_STATS[kind];
  return {
    id: 1200,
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
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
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

function parseRgb(fill: string): readonly [number, number, number] {
  const match = /rgba\((\d+), (\d+), (\d+)/.exec(fill);
  if (!match) {
    throw new Error(`expected an rgba fill, got ${fill}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function findWaterTile(
  world: WorldData,
  side: OceanSide,
): { tx: number; ty: number } {
  const [startX, endX] = oceanBand(world, side);
  for (let x = startX; x <= endX; x += 1) {
    const surfaceY = world.surfaceHeights[x];
    for (let y = surfaceY; y < Math.min(world.height, surfaceY + 60); y += 1) {
      if (getTile(world, x, y) === TileType.WaterTile) {
        return { tx: x, ty: y };
      }
    }
  }
  throw new Error(`expected water in the ${side} ocean`);
}

function makeFishingWorld(): WorldData {
  const world = makeFlatWorld(120, 80, 20);
  world.corruptionStartX = 100;
  world.westOceanEndX = 40;
  world.eastOceanStartX = 80;
  for (let y = 20; y <= 40; y += 1) {
    for (let x = 0; x <= 40; x += 1) {
      world.tiles[y * world.width + x] = TileType.WaterTile;
    }
  }
  for (let y = 20; y <= 24; y += 1) {
    for (let x = 50; x <= 70; x += 1) {
      world.tiles[y * world.width + x] = TileType.WaterTile;
    }
  }
  return world;
}

function catchWithRoll(
  world: WorldData,
  bobberTx: number,
  roll: number,
): ItemId {
  const state = makeState(world, makePlayerAtTile(10, 20));
  state.fishingBobber = {
    active: true,
    x: bobberTx * TILE_SIZE + 8,
    y: 21 * TILE_SIZE + 8,
    vx: 0,
    vy: 0,
    inWater: true,
    biteTimer: 0,
    biting: true,
    biteWindow: 2,
    bobPhase: 0,
  };

  let caught: ItemId | undefined;
  const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(roll);
  try {
    const result = castOrReelFishingRod(
      state,
      bobberTx * TILE_SIZE,
      21 * TILE_SIZE,
      {
        onCatch: (itemId) => {
          caught = itemId;
        },
      },
    );
    expect(result).toBe('caught');
  } finally {
    randomSpy.mockRestore();
  }

  if (caught === undefined) {
    throw new Error('expected castOrReelFishingRod to report a catch');
  }
  return caught;
}

function playerTileX(state: GameState): number {
  return Math.floor((state.player.x + state.player.width / 2) / TILE_SIZE);
}

const fishingWorld = makeFishingWorld();

describe('v2.12.0 ocean manifest, tiles, items and recipes', () => {
  it('advertises version 2.12.0 in package.json', () => {
    const version = readPackageManifest().version;
    expect(version).toBe('2.12.0');
    expect(version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers the four ocean tiles as non-solid decorations with their drops', () => {
    for (const contract of OCEAN_TILE_CONTRACTS) {
      expect(Object.hasOwn(TILE_DEFS, contract.type)).toBe(true);
      expect(TILE_DEFS[contract.type]).toMatchObject({
        type: contract.type,
        name: contract.name,
        solid: false,
        platform: false,
        opaque: false,
        minPickaxePower: 1,
        dropItem: contract.dropItem,
      });
    }

    expect(TILE_DEFS[TileType.Coral].lightEmit).toBeGreaterThan(0);
    expect(TILE_DEFS[TileType.Seashell].lightEmit).toBe(0);
  });

  it('registers all seven ocean items with their item contracts', () => {
    for (const itemId of OCEAN_ITEMS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      expect(ITEMS[itemId].id).toBe(itemId);
      expect(ITEMS[itemId].name).toMatch(/[\u3400-\u9fff]/);
      expect(ITEMS[itemId].maxStack).toBeGreaterThan(0);
    }

    expect(ITEMS.coral).toMatchObject({
      category: 'block',
      tileType: TileType.Coral,
    });
    expect(ITEMS.seashell).toMatchObject({
      category: 'block',
      tileType: TileType.Seashell,
    });
    expect(ITEMS.palm_wood).toMatchObject({
      category: 'block',
      tileType: TileType.PalmTrunk,
    });
    expect(ITEMS.shark_fin).toMatchObject({
      category: 'material',
      maxStack: 99,
    });
    expect(ITEMS.magic_conch).toMatchObject({
      category: 'tool',
      maxStack: 1,
    });
    expect(ITEMS.ocean_crate).toMatchObject({
      category: 'consumable',
      maxStack: 30,
    });
    expect(ITEMS.reaver_shark).toMatchObject({
      category: 'pickaxe',
      maxStack: 1,
      miningPower: 4,
      damage: 22,
    });
  });

  it('registers the magic conch and palm wood recipes', () => {
    expect(RECIPES.find((entry) => entry.id === 'craft_magic_conch')).toEqual({
      id: 'craft_magic_conch',
      result: { itemId: 'magic_conch', count: 1 },
      ingredients: [
        { itemId: 'coral', count: 3 },
        { itemId: 'seashell', count: 3 },
        { itemId: 'sand_block', count: 5 },
      ],
      requiresWorkbench: true,
    });
    expect(RECIPES.find((entry) => entry.id === 'craft_palm_to_wood')).toEqual({
      id: 'craft_palm_to_wood',
      result: { itemId: 'wood', count: 2 },
      ingredients: [{ itemId: 'palm_wood', count: 1 }],
      requiresWorkbench: false,
    });
  });
});

describe('v2.12.0 west and east ocean terrain', () => {
  it('carves both ocean bounds and exposes complete ocean metadata', () => {
    expect(oceanWorld.westOceanEndX).toBe(314);
    expect(oceanWorld.eastOceanStartX).toBe(3885);

    const data = requireOceanData(oceanWorld);
    expect([...Object.keys(data)].sort()).toEqual([
      'eastBeachTx',
      'eastDeepFloorY',
      'eastOceanStartX',
      'eastSeaLevelY',
      'eastShoreX',
      'westBeachTx',
      'westDeepFloorY',
      'westOceanEndX',
      'westSeaLevelY',
      'westShoreX',
    ]);
    const dataValues: readonly number[] = [
      data.westOceanEndX,
      data.eastOceanStartX,
      data.westShoreX,
      data.westSeaLevelY,
      data.westBeachTx,
      data.westDeepFloorY,
      data.eastShoreX,
      data.eastSeaLevelY,
      data.eastBeachTx,
      data.eastDeepFloorY,
    ];
    for (const value of dataValues) {
      expect(Number.isFinite(value)).toBe(true);
      expect(Number.isInteger(value)).toBe(true);
    }

    expect(data.westOceanEndX).toBe(oceanWorld.westOceanEndX);
    expect(data.eastOceanStartX).toBe(oceanWorld.eastOceanStartX);
    expect(data.westShoreX).toBeLessThanOrEqual(data.westOceanEndX);
    expect(data.eastShoreX).toBeGreaterThanOrEqual(data.eastOceanStartX);
    expect(data.westBeachTx).toBeGreaterThanOrEqual(0);
    expect(data.westBeachTx).toBeLessThanOrEqual(data.westOceanEndX);
    expect(data.eastBeachTx).toBeGreaterThanOrEqual(data.eastOceanStartX);
    expect(data.eastBeachTx).toBeLessThan(oceanWorld.width);
    expect(data.westSeaLevelY).toBeGreaterThanOrEqual(SURFACE_MIN_Y + 6);
    expect(data.westSeaLevelY).toBeLessThanOrEqual(SURFACE_MAX_Y - 10);
    expect(data.eastSeaLevelY).toBeGreaterThanOrEqual(SURFACE_MIN_Y + 6);
    expect(data.eastSeaLevelY).toBeLessThanOrEqual(SURFACE_MAX_Y - 10);
    expect(data.westDeepFloorY).toBeGreaterThan(data.westSeaLevelY + 20);
    expect(data.eastDeepFloorY).toBeGreaterThan(data.eastSeaLevelY + 20);
  });

  it('generates the exact same world for the same seed', () => {
    const second = generateWorld(SEED);

    expect(second.seed).toBe(oceanWorld.seed);
    expect(second.width).toBe(oceanWorld.width);
    expect(second.height).toBe(oceanWorld.height);
    expect(second.westOceanEndX).toBe(oceanWorld.westOceanEndX);
    expect(second.eastOceanStartX).toBe(oceanWorld.eastOceanStartX);
    expect(second.oceanData).toEqual(oceanWorld.oceanData);
    expect(Array.from(second.surfaceHeights)).toEqual(
      Array.from(oceanWorld.surfaceHeights),
    );
    expect(hashTiles(second.tiles)).toBe(hashTiles(oceanWorld.tiles));
  });

  it('fills both coasts with wide, deep ocean basins', () => {
    for (const side of ['west', 'east'] as const) {
      const stats = measureOceanSide(oceanWorld, side);
      expect(stats.waterTiles, `${side} ocean water tiles`).toBeGreaterThan(1000);
      expect(stats.maxDepth, `${side} ocean maximum depth`).toBeGreaterThanOrEqual(
        25,
      );
      expect(stats.deepColumns, `${side} deep water columns`).toBeGreaterThan(50);
    }
  });

  it('keeps golden sand beaches dry and seals the deep seabed with thick sand', () => {
    const data = requireOceanData(oceanWorld);

    expectDryBeach(oceanWorld, data.westBeachTx);
    expectDryBeach(oceanWorld, data.eastBeachTx);

    for (const side of ['west', 'east'] as const) {
      const stats = measureOceanSide(oceanWorld, side);
      expect(stats.sandSealViolations, `${side} seabed sand seal`).toBe(0);
      expect(
        countTileInBand(oceanWorld, TileType.SandBlock, side),
        `${side} golden sand tiles`,
      ).toBeGreaterThan(1000);
    }
  });

  it('keeps every water tile under open air or more water across the whole map', () => {
    expect(countWaterInvariantViolations(oceanWorld)).toBe(0);
  });

  it('grows tropical palms and scatters seashells on both beaches', () => {
    for (const side of ['west', 'east'] as const) {
      expect(countTileInBand(oceanWorld, TileType.PalmTrunk, side)).toBeGreaterThan(
        0,
      );
      expect(countTileInBand(oceanWorld, TileType.PalmLeaves, side)).toBeGreaterThan(
        0,
      );
      expect(countTileInBand(oceanWorld, TileType.Seashell, side)).toBeGreaterThan(
        0,
      );
    }
  });

  it('grows coral reefs on both deep seabeds', () => {
    for (const side of ['west', 'east'] as const) {
      expect(countTileInBand(oceanWorld, TileType.Coral, side)).toBeGreaterThan(0);
      const coral = findTileInBand(oceanWorld, TileType.Coral, side);
      if (!coral) {
        throw new Error(`expected coral in the ${side} ocean`);
      }
      expect(getTile(oceanWorld, coral.tx, coral.ty + 1)).toBe(
        TileType.SandBlock,
      );
      expect(getTile(oceanWorld, coral.tx, coral.ty - 1)).toBe(
        TileType.WaterTile,
      );
    }
  });

  it('clears all corrupt grass and near-surface ebonstone from the east ocean', () => {
    const eastStart = oceanWorld.eastOceanStartX ?? oceanWorld.width;
    let corruptGrass = 0;
    let ebonstoneNearSurface = 0;

    for (let x = eastStart; x < oceanWorld.width; x += 1) {
      const surfaceY = oceanWorld.surfaceHeights[x];
      // The ocean pass replaces the original corrupt surface layer with sand
      // and water; deeper legacy ebonstone may remain far below the seabed.
      const nearSurfaceBottom = Math.min(
        oceanWorld.height - 1,
        surfaceY + 10,
      );
      for (let y = 0; y < oceanWorld.height; y += 1) {
        if (getTile(oceanWorld, x, y) === TileType.CorruptGrass) {
          corruptGrass += 1;
        }
      }
      for (let y = 0; y <= nearSurfaceBottom; y += 1) {
        if (getTile(oceanWorld, x, y) === TileType.Ebonstone) {
          ebonstoneNearSurface += 1;
        }
      }
    }

    expect(corruptGrass).toBe(0);
    expect(ebonstoneNearSurface).toBe(0);
  });

  it('keeps the inland corruption band fully intact', () => {
    const corruptionStart = oceanWorld.corruptionStartX ?? 0;
    const eastStart = oceanWorld.eastOceanStartX ?? oceanWorld.width;
    let corruptGrass = 0;
    let ebonstone = 0;

    for (let x = corruptionStart; x < eastStart; x += 1) {
      const surfaceY = oceanWorld.surfaceHeights[x];
      if (getTile(oceanWorld, x, surfaceY) === TileType.CorruptGrass) {
        corruptGrass += 1;
      }
      const nearSurfaceBottom = Math.min(oceanWorld.height - 1, surfaceY + 40);
      for (let y = surfaceY; y <= nearSurfaceBottom; y += 1) {
        if (getTile(oceanWorld, x, y) === TileType.Ebonstone) {
          ebonstone += 1;
        }
      }
    }

    expect(corruptGrass).toBeGreaterThan(500);
    expect(ebonstone).toBeGreaterThan(500);
    expect(
      getTile(
        oceanWorld,
        corruptionStart,
        oceanWorld.surfaceHeights[corruptionStart],
      ),
    ).toBe(TileType.CorruptGrass);
  });
});

describe('v2.12.0 ocean biome classification, parallax and audio', () => {
  const data = requireOceanData(oceanWorld);
  const westTx = Math.floor(data.westOceanEndX / 2);
  const eastTx = data.eastOceanStartX + 100;

  it('classifies both coasts as ocean and localizes the biome label', () => {
    expect(
      getBiomeAtTile(
        oceanWorld,
        westTx,
        oceanWorld.surfaceHeights[westTx] + 2,
      ),
    ).toBe('ocean');
    expect(
      getBiomeAtTile(
        oceanWorld,
        eastTx,
        oceanWorld.surfaceHeights[eastTx] + 2,
      ),
    ).toBe('ocean');
    expect(getBiomeLabel('ocean')).toBe('海洋');
  });

  it('gives the underworld priority over both ocean coasts', () => {
    const underworldY = (oceanWorld.underworldStartY ?? 1000) - 4;
    expect(getBiomeAtTile(oceanWorld, westTx, underworldY)).toBe('underworld');
    expect(getBiomeAtTile(oceanWorld, eastTx, underworldY)).toBe('underworld');
  });

  it('never misclassifies a legacy world without ocean bounds and reports zero ocean weight', () => {
    const legacy = makeFlatWorld();
    expect(getBiomeAtTile(legacy, 0, 20)).not.toBe('ocean');
    expect(getBiomeAtTile(legacy, legacy.width - 1, 20)).not.toBe('ocean');

    const state = makeState(legacy, makePlayerAtTile(0, 20));
    state.camera.x = -state.camera.width / 2;
    expect(computeParallaxWeights(state).oceanWeight).toBe(0);
  });

  it('drives full ocean parallax on both coasts and suppresses east corruption tint', () => {
    const westState = makeState(
      oceanWorld,
      makePlayerAtTile(westTx, oceanWorld.surfaceHeights[westTx]),
    );
    westState.camera.x = westTx * TILE_SIZE - westState.camera.width / 2;
    expect(computeParallaxWeights(westState).oceanWeight).toBe(1);

    const eastState = makeState(
      oceanWorld,
      makePlayerAtTile(eastTx, oceanWorld.surfaceHeights[eastTx]),
    );
    eastState.camera.x = eastTx * TILE_SIZE - eastState.camera.width / 2;
    const eastWeights = computeParallaxWeights(eastState);
    expect(eastWeights.oceanWeight).toBe(1);
    expect(eastWeights.corruptionWeight).toBe(0);
  });

  it('renders ocean water with a distinct bright turquoise palette', () => {
    const ocean = computeWaterTileAppearance('ocean', 1, 0, true);
    const forest = computeWaterTileAppearance('forest', 1, 0, true);
    const corruption = computeWaterTileAppearance('corruption', 1, 0, true);

    expect(ocean.bodyFill).not.toBe(forest.bodyFill);
    expect(ocean.bodyFill).not.toBe(corruption.bodyFill);
    expect(ocean.topBandFill).not.toBe(forest.topBandFill);

    const [red, green, blue] = parseRgb(ocean.bodyFill);
    const [forestRed, forestGreen] = parseRgb(forest.bodyFill);
    const [corruptionRed] = parseRgb(corruption.bodyFill);
    expect(green).toBeGreaterThan(forestGreen);
    expect(blue).toBeGreaterThan(180);
    expect(red).toBeLessThan(forestRed);
    expect(red).toBeLessThan(corruptionRed);
  });

  it('plays the ocean BGM on both coasts and exposes its Chinese label', () => {
    const westState = makeState(
      oceanWorld,
      makePlayerAtTile(westTx, oceanWorld.surfaceHeights[westTx]),
    );
    expect(selectBgmTrack(westState)).toBe('ocean');

    const eastState = makeState(
      oceanWorld,
      makePlayerAtTile(eastTx, oceanWorld.surfaceHeights[eastTx]),
    );
    expect(selectBgmTrack(eastState)).toBe('ocean');
    expect(BGM_TRACK_LABELS.ocean).toBe('碧海潮声');
  });
});

describe('v2.12.0 ocean mob roster', () => {
  it('spawns all four ocean mobs in west and east seawater', () => {
    for (const side of ['west', 'east'] as const) {
      const spot = findWaterTile(oceanWorld, side);
      const state = makeState(oceanWorld);
      const spawns = new Set<BiomeMobKind>();
      for (const roll of [0.01, 0.3, 0.55, 0.75, 0.95]) {
        const kind = pickBiomeMobForLocation(
          state,
          spot.tx,
          spot.ty,
          'ocean',
          false,
          roll,
        );
        if (kind !== null && isBiomeMobKind(kind)) {
          spawns.add(kind);
        }
      }
      expect([...spawns].sort()).toEqual([...OCEAN_MOBS].sort());
    }
  });

  it('spawns crabs, sea snails and pink jellyfish on the dry beach', () => {
    const data = requireOceanData(oceanWorld);
    const beachTx = data.eastBeachTx;
    const beachY = oceanWorld.surfaceHeights[beachTx];
    const state = makeState(oceanWorld);

    expect(getTile(oceanWorld, beachTx, beachY)).toBe(TileType.SandBlock);
    expect(
      pickBiomeMobForLocation(state, beachTx, beachY, 'ocean', false, 0.1),
    ).toBe('crab');
    expect(
      pickBiomeMobForLocation(state, beachTx, beachY, 'ocean', false, 0.7),
    ).toBe('sea_snail');
    expect(
      pickBiomeMobForLocation(state, beachTx, beachY, 'ocean', false, 0.9),
    ).toBe('pink_jellyfish');
  });

  it('projects every ocean mob into BIOME_MOB_STATS and ENEMY_STATS', () => {
    for (const kind of OCEAN_MOBS) {
      expect(Object.hasOwn(BIOME_MOB_STATS, kind)).toBe(true);
      expect(isBiomeMobKind(kind)).toBe(true);
      const biomeStats = BIOME_MOB_STATS[kind];
      const enemyStats = ENEMY_STATS[kind];
      expect(biomeStats.hp).toBeGreaterThan(0);
      expect(biomeStats.damage).toBeGreaterThan(0);
      expect(biomeStats.width).toBeGreaterThan(0);
      expect(biomeStats.height).toBeGreaterThan(0);
      expect(enemyStats).toMatchObject({
        hp: biomeStats.hp,
        damage: biomeStats.damage,
        width: biomeStats.width,
        height: biomeStats.height,
      });
    }
  });

  it('updates all four ocean mob AIs without NaNs or stalls', () => {
    const world = makeAquaticBattleWorld();

    for (const kind of OCEAN_MOBS) {
      const stats = BIOME_MOB_STATS[kind];
      const state = makeState(world, makePlayerAtTile(60, 40));
      const grounded = kind === 'crab' || kind === 'sea_snail';
      const startX = 40 * TILE_SIZE;
      const startY = grounded
        ? 60 * TILE_SIZE - stats.height
        : 40 * TILE_SIZE;
      const enemy = makeEnemy(kind, startX, startY);
      let handled = true;

      for (let step = 0; step < 180; step += 1) {
        handled = updateBiomeMobAI(state, enemy, 1 / 60) && handled;
      }

      expect(handled, `${kind} AI handled`).toBe(true);
      expect(Number.isFinite(enemy.x), `${kind} finite x`).toBe(true);
      expect(Number.isFinite(enemy.y), `${kind} finite y`).toBe(true);
      expect(Number.isFinite(enemy.vx), `${kind} finite vx`).toBe(true);
      expect(Number.isFinite(enemy.vy), `${kind} finite vy`).toBe(true);
      expect(
        Math.abs(enemy.x - startX) + Math.abs(enemy.y - startY),
        `${kind} displacement`,
      ).toBeGreaterThan(1);
      if (grounded) {
        expect(enemy.x, `${kind} scuttles toward the player`).toBeGreaterThan(
          startX,
        );
      }
    }
  });

  it('renders all four ocean mobs through a lightweight Canvas2D mock', () => {
    const ctx = createMockContext();
    OCEAN_MOBS.forEach((kind, index) => {
      const enemy = makeEnemy(kind, 200, 180);
      const nowMs = 6000 + index * 23;
      expect(() => drawBiomeMob(ctx, enemy, nowMs)).not.toThrow();
      expect(drawBiomeMob(ctx, enemy, nowMs)).toBe(true);
    });
  });
});

describe('v2.12.0 ocean fishing, magic conch and save data', () => {
  it('catches an ocean crate from ocean water', () => {
    expect(catchWithRoll(fishingWorld, 20, 0.5)).toBe('ocean_crate');
  });

  it('catches coral from ocean water', () => {
    expect(catchWithRoll(fishingWorld, 20, 0.7)).toBe('coral');
  });

  it('catches the reaver shark from ocean water', () => {
    expect(catchWithRoll(fishingWorld, 20, 0.95)).toBe('reaver_shark');
  });

  it('keeps the original fishing table outside ocean water', () => {
    expect(catchWithRoll(fishingWorld, 60, 0.4)).toBe('bass');
    expect(catchWithRoll(fishingWorld, 60, 0.7)).toBe('wooden_crate');
    expect(catchWithRoll(fishingWorld, 60, 0.95)).toBe('golden_carp');
  });

  it('teleports the magic conch between both dry beaches without consuming it', () => {
    const data = requireOceanData(oceanWorld);
    const spawnTx = SPAWN_CENTER;
    const spawnY = oceanWorld.surfaceHeights[spawnTx];
    const state = makeState(
      oceanWorld,
      makePlayerAtTile(spawnTx, spawnY),
    );
    state.player.inventory[0] = { itemId: 'magic_conch', count: 1 };

    expect(teleportWithMagicConch(state)).toBe('east');
    expect(playerTileX(state)).toBe(data.eastBeachTx);
    expectDryBeach(oceanWorld, data.eastBeachTx);
    expect(state.statusMessage).toContain('东海海滩');

    expect(teleportWithMagicConch(state)).toBe('west');
    expect(playerTileX(state)).toBe(data.westBeachTx);
    expectDryBeach(oceanWorld, data.westBeachTx);
    expect(state.statusMessage).toContain('西海海滩');

    expect(teleportWithMagicConch(state)).toBe('east');
    expect(playerTileX(state)).toBe(data.eastBeachTx);
    expect(state.player.inventory[0]).toMatchObject({
      itemId: 'magic_conch',
      count: 1,
    });
  });

  it('round-trips ocean bounds and metadata through SaveSystem', () => {
    const state = makeState(
      oceanWorld,
      makePlayerAtTile(SPAWN_CENTER, oceanWorld.surfaceHeights[SPAWN_CENTER]),
    );
    const json = serializeGameState(state);
    const restored = makeState(makeFlatWorld());
    const data = requireOceanData(oceanWorld);

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.westOceanEndX).toBe(oceanWorld.westOceanEndX);
    expect(restored.world.eastOceanStartX).toBe(oceanWorld.eastOceanStartX);
    expect(restored.world.oceanData).toEqual(data);
    expect(restored.world.oceanData?.westBeachTx).toBe(data.westBeachTx);
    expect(restored.world.oceanData?.eastBeachTx).toBe(data.eastBeachTx);
  });

  it('loads legacy saves that predate the ocean metadata', () => {
    const state = makeState(
      oceanWorld,
      makePlayerAtTile(SPAWN_CENTER, oceanWorld.surfaceHeights[SPAWN_CENTER]),
    );
    const legacy = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    delete legacy.westOceanEndX;
    delete legacy.eastOceanStartX;
    delete legacy.oceanData;

    const restored = makeState(makeFlatWorld());
    expect(deserializeGameState(JSON.stringify(legacy), restored)).toBe(true);
    expect(restored.world.westOceanEndX).toBeUndefined();
    expect(restored.world.eastOceanStartX).toBeUndefined();
    expect(restored.world.oceanData).toBeUndefined();
  });
});
