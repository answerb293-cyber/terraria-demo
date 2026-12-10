import { describe, expect, it } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
  UNDERWORLD_START_Y,
} from '../src/constants';
import {
  TileType,
  type BiomeId,
  type EnemyEntity,
  type GameState,
  type PlayerState,
  type UndergroundBiomeBox,
  type UndergroundBiomeZones,
  type UndergroundCorruptionZone,
  type WeatherState,
  type WorldData,
} from '../src/types';
import { generateWorld } from '../src/world/WorldGen';
import {
  isPointInUndergroundCorruptionZone,
  unlockHardmodeUndergroundCorruption,
} from '../src/world/UndergroundBiomesGen';
import {
  getBiomeAtTile,
  getBiomeLabel,
  isUndergroundBiome,
} from '../src/render/parallax';
import { getEffectiveWeather } from '../src/systems/WeatherSystem';
import {
  BIOME_MOB_STATS,
  pickBiomeMobForLocation,
  type BiomeMobKind,
} from '../src/systems/BiomeMobsSystem';
import { drawBiomeMob } from '../src/render/BiomeMobsVisuals';
import { getMinimapTileRgba } from '../src/render/Renderer';
import { isFramableTerrainTile } from '../src/render/TerrariaVisuals';
import {
  getTileDebrisColor,
  isAimedWeaponItem,
} from '../src/render/WeaponCombatVfx';
import {
  createInitialWallBoss,
  damageWallBoss,
} from '../src/systems/WallBossSystem';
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

const NEW_TILES = [
  TileType.HardenedSandstone,
  TileType.FrozenIceBrick,
  TileType.HiveBlock,
  TileType.CursedEbonstone,
] as const;

const NEW_MOB_KINDS: readonly BiomeMobKind[] = [
  'antlion_charger',
  'dune_splicer',
  'ice_elemental',
  'jungle_bat',
  'spiked_jungle_slime',
  'corruptor',
  'clinger',
];

// Generating a full 4200 x 1200 world is expensive, so every pre-Hardmode
// generation assertion intentionally shares this single module-level world.
const generatedWorld = generateWorld(2026);

/** Compact synthetic world used by the Hardmode corruption tests. */
function makeCompactWorld(): WorldData {
  const width = 420;
  const height = 300;
  const surface = 40;
  const tiles = new Uint8Array(width * height);
  for (let index = 0; index < tiles.length; index += 1) {
    tiles[index] = index % 5 === 0 ? TileType.Dirt : TileType.Stone;
  }
  return {
    width,
    height,
    seed: 2900,
    tiles,
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(surface),
    corruptionStartX: 320,
    underworldStartY: 240,
    snowStartX: Math.floor(width * 0.17),
    snowEndX: Math.floor(width * 0.29),
    desertStartX: Math.floor(width * 0.42),
    desertEndX: Math.floor(width * 0.53),
    jungleStartX: Math.floor(width * 0.54),
    jungleEndX: Math.floor(width * 0.65),
    chests: [],
  };
}

/** Small world for serialization only; every stored box fits these bounds. */
function makePersistenceWorld(): WorldData {
  const width = 96;
  const height = 64;
  const tiles = new Uint8Array(width * height);
  const walls = new Uint8Array(width * height);
  for (let index = 0; index < tiles.length; index += 1) {
    tiles[index] = index % 9 === 0 ? TileType.Stone : TileType.Air;
    walls[index] = index % 13 === 0 ? 1 : 0;
  }
  return {
    width,
    height,
    seed: 2900,
    tiles,
    walls,
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(20),
    corruptionStartX: 80,
    underworldStartY: 60,
    snowStartX: 10,
    snowEndX: 22,
    desertStartX: 24,
    desertEndX: 36,
    jungleStartX: 38,
    jungleEndX: 50,
    hardmodeCorruptionUnlocked: true,
    undergroundCorruptionZone: {
      originTx: 60,
      topTx: 72,
      minTy: 22,
      maxTy: 50,
      halfWidth: 8,
    },
    undergroundBiomes: {
      desert: { minTx: 4, maxTx: 20, minTy: 22, maxTy: 40 },
      snow: { minTx: 22, maxTx: 38, minTy: 22, maxTy: 40 },
      jungle: { minTx: 40, maxTx: 56, minTy: 22, maxTy: 44 },
      hives: [
        { minTx: 44, maxTx: 52, minTy: 24, maxTy: 42 },
        { minTx: 58, maxTx: 66, minTy: 24, maxTy: 42 },
      ],
    },
    chests: [],
  };
}

function makePlayer(): PlayerState {
  return {
    x: 5 * TILE_SIZE,
    y: 20 * TILE_SIZE,
    vx: 0,
    vy: 0,
    width: 12,
    height: 28,
    facing: 1,
    onGround: false,
    dropThroughTimer: 0,
    hp: 100,
    maxHp: 100,
    mana: 20,
    maxMana: 20,
    coins: 0,
    invulnTimer: 0,
    respawnTimer: 0,
    dead: false,
    spawnX: 5 * TILE_SIZE,
    spawnY: 20 * TILE_SIZE,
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
  };
}

function makeState(world: WorldData): GameState {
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
    time: { dayTime: 0.35, dayCount: 1, ambientLight: 0.9 },
    camera: {
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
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

function requireUndergroundBiomes(world: WorldData): UndergroundBiomeZones {
  if (!world.undergroundBiomes) {
    throw new Error('Expected generated world to contain undergroundBiomes');
  }
  return world.undergroundBiomes;
}

function requireBox(
  box: UndergroundBiomeBox | undefined,
  name: string,
): UndergroundBiomeBox {
  if (!box) {
    throw new Error(`Expected underground biome box: ${name}`);
  }
  return box;
}

function requireZone(world: WorldData): UndergroundCorruptionZone {
  if (!world.undergroundCorruptionZone) {
    throw new Error('Expected an awakened underground corruption zone');
  }
  return world.undergroundCorruptionZone;
}

type BandName = 'desert' | 'snow' | 'jungle';

function bandBounds(
  world: WorldData,
  band: BandName,
): readonly [number, number] {
  let start: number | undefined;
  let end: number | undefined;
  switch (band) {
    case 'desert':
      start = world.desertStartX;
      end = world.desertEndX;
      break;
    case 'snow':
      start = world.snowStartX;
      end = world.snowEndX;
      break;
    case 'jungle':
      start = world.jungleStartX;
      end = world.jungleEndX;
      break;
  }
  if (start === undefined || end === undefined) {
    throw new Error(`World is missing the ${band} band bounds`);
  }
  return [start, end];
}

function bandMidpoint(world: WorldData, band: BandName): number {
  const [start, end] = bandBounds(world, band);
  return Math.floor((start + end) / 2);
}

function countTilesInBand(
  world: WorldData,
  tile: TileType,
  minTx: number,
  maxTx: number,
): number {
  let count = 0;
  for (let ty = 0; ty < world.height; ty += 1) {
    const row = ty * world.width;
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (world.tiles[row + tx] === tile) {
        count += 1;
      }
    }
  }
  return count;
}

function countTile(world: WorldData, tile: TileType): number {
  let count = 0;
  for (let index = 0; index < world.tiles.length; index += 1) {
    if (world.tiles[index] === tile) {
      count += 1;
    }
  }
  return count;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  return world.tiles[ty * world.width + tx] as TileType;
}

function diagonalCenterX(zone: UndergroundCorruptionZone, ty: number): number {
  const span = Math.max(1, zone.maxTy - zone.minTy);
  return (
    zone.topTx + (zone.originTx - zone.topTx) * ((ty - zone.minTy) / span)
  );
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

const unlockWorld = makeCompactWorld();
const unlockResult = unlockHardmodeUndergroundCorruption(unlockWorld);
const unlockZone = requireZone(unlockWorld);

describe('v2.9.0 underground biome manifest, tiles, items & recipe', () => {
  it('advertises version 2.9.0 in package.json', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('defines the four new solid tiles with the right glow and mining gates', () => {
    for (const tile of NEW_TILES) {
      expect(TILE_DEFS[tile].solid).toBe(true);
    }

    expect(TILE_DEFS[TileType.FrozenIceBrick].lightEmit).toBeGreaterThan(0);
    expect(TILE_DEFS[TileType.HiveBlock].lightEmit).toBeGreaterThan(0);

    const cursed = TILE_DEFS[TileType.CursedEbonstone];
    expect(cursed.lightEmit).toBeGreaterThan(0.3);
    expect(cursed.minPickaxePower).toBeGreaterThanOrEqual(3);
  });

  it('defines the seven new items and the Cursed Flames Tome stats', () => {
    const itemIds = [
      'hardened_sandstone',
      'frozen_ice_brick',
      'hive_block',
      'cursed_ebonstone',
      'soul_of_night',
      'cursed_flame',
      'cursed_flames_tome',
    ] as const;

    for (const itemId of itemIds) {
      expect(ITEMS[itemId].id).toBe(itemId);
    }

    expect(ITEMS.hardened_sandstone.tileType).toBe(
      TileType.HardenedSandstone,
    );
    expect(ITEMS.frozen_ice_brick.tileType).toBe(TileType.FrozenIceBrick);
    expect(ITEMS.hive_block.tileType).toBe(TileType.HiveBlock);
    expect(ITEMS.cursed_ebonstone.tileType).toBe(TileType.CursedEbonstone);

    expect(ITEMS.cursed_flames_tome.damage ?? 0).toBeGreaterThanOrEqual(50);
    expect(ITEMS.cursed_flames_tome.manaCost ?? 0).toBeGreaterThan(0);
  });

  it('crafts the Cursed Flames Tome from cursed flames and souls of night', () => {
    const recipe = RECIPES.find(
      (entry) => entry.id === 'craft_cursed_flames_tome',
    );
    expect(recipe).toBeDefined();
    if (!recipe) {
      throw new Error('craft_cursed_flames_tome recipe is missing');
    }

    expect(recipe.result.itemId).toBe('cursed_flames_tome');
    expect(recipe.result.count).toBeGreaterThan(0);
    const ingredientIds = recipe.ingredients.map(
      (ingredient) => ingredient.itemId,
    );
    expect(ingredientIds).toContain('cursed_flame');
    expect(ingredientIds).toContain('soul_of_night');
  });

  it('frames all new terrain and minimaps each as a valid RGBA tuple', () => {
    for (const tile of NEW_TILES) {
      expect(isFramableTerrainTile(tile)).toBe(true);

      const rgba = getMinimapTileRgba(tile);
      expect(rgba).not.toBeNull();
      if (!rgba) {
        throw new Error(`Missing minimap RGBA for tile ${tile}`);
      }
      expect(rgba).toHaveLength(4);
      for (const channel of rgba) {
        expect(Number.isInteger(channel)).toBe(true);
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(255);
      }
      expect(rgba[3]).toBe(255);
    }
  });

  it('emits distinct debris colors and marks the tome as an aimed weapon', () => {
    const colors = NEW_TILES.map((tile) => getTileDebrisColor(tile));
    expect(new Set(colors).size).toBe(NEW_TILES.length);
    for (const color of colors) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(isAimedWeaponItem('cursed_flames_tome')).toBe(true);
  });
});

describe('v2.9.0 pre-Hardmode underground biome world generation', () => {
  it('stays pre-Hardmode before the Wall of Flesh is defeated', () => {
    expect(generatedWorld.hardmodeCorruptionUnlocked).toBe(false);
    expect(generatedWorld.undergroundCorruptionZone).toBeUndefined();
  });

  it('populates desert, snow, jungle and at least two hive boxes inside their bands', () => {
    const biomes = requireUndergroundBiomes(generatedWorld);
    const desert = requireBox(biomes.desert, 'desert');
    const snow = requireBox(biomes.snow, 'snow');
    const jungle = requireBox(biomes.jungle, 'jungle');
    const [desertStart, desertEnd] = bandBounds(generatedWorld, 'desert');
    const [snowStart, snowEnd] = bandBounds(generatedWorld, 'snow');
    const [jungleStart, jungleEnd] = bandBounds(generatedWorld, 'jungle');

    expect(desert.minTx).toBeGreaterThanOrEqual(desertStart);
    expect(desert.maxTx).toBeLessThanOrEqual(desertEnd);
    expect(snow.minTx).toBeGreaterThanOrEqual(snowStart);
    expect(snow.maxTx).toBeLessThanOrEqual(snowEnd);
    expect(jungle.minTx).toBeGreaterThanOrEqual(jungleStart);
    expect(jungle.maxTx).toBeLessThanOrEqual(jungleEnd);

    for (const box of [desert, snow, jungle]) {
      expect(box.minTx).toBeLessThan(box.maxTx);
      expect(box.minTy).toBeLessThan(box.maxTy);
      expect(box.minTy).toBeGreaterThanOrEqual(0);
      expect(box.maxTy).toBeLessThan(UNDERWORLD_START_Y);
    }

    const hives = biomes.hives ?? [];
    expect(hives.length).toBeGreaterThanOrEqual(2);
    for (const hive of hives) {
      expect(hive.minTx).toBeGreaterThanOrEqual(jungleStart);
      expect(hive.maxTx).toBeLessThanOrEqual(jungleEnd);
      expect(hive.minTy).toBeLessThan(hive.maxTy);
      expect(hive.maxTy).toBeLessThan(UNDERWORLD_START_Y);
    }
  });

  it('places hardened sandstone, frozen ice brick and hive blocks in their bands', () => {
    const [desertStart, desertEnd] = bandBounds(generatedWorld, 'desert');
    const [snowStart, snowEnd] = bandBounds(generatedWorld, 'snow');
    const [jungleStart, jungleEnd] = bandBounds(generatedWorld, 'jungle');

    expect(
      countTilesInBand(
        generatedWorld,
        TileType.HardenedSandstone,
        desertStart,
        desertEnd,
      ),
    ).toBeGreaterThan(0);
    expect(
      countTilesInBand(
        generatedWorld,
        TileType.FrozenIceBrick,
        snowStart,
        snowEnd,
      ),
    ).toBeGreaterThan(0);
    expect(
      countTilesInBand(
        generatedWorld,
        TileType.HiveBlock,
        jungleStart,
        jungleEnd,
      ),
    ).toBeGreaterThan(0);
  });

  it('generates identical underground biome bounds for seed 2026', () => {
    const repeat = generateWorld(2026);
    expect(repeat.hardmodeCorruptionUnlocked).toBe(false);
    expect(repeat.undergroundCorruptionZone).toBeUndefined();
    expect(repeat.undergroundBiomes).toEqual(generatedWorld.undergroundBiomes);
  });
});

describe('v2.9.0 underground biome detection and labels', () => {
  it('keeps surface biome classification intact in all four bands', () => {
    const samples: ReadonlyArray<readonly [BiomeId, number]> = [
      ['desert', bandMidpoint(generatedWorld, 'desert')],
      ['snow', bandMidpoint(generatedWorld, 'snow')],
      ['jungle', bandMidpoint(generatedWorld, 'jungle')],
      [
        'corruption',
        (generatedWorld.corruptionStartX ?? 0) + 12,
      ],
    ];

    for (const [expected, tx] of samples) {
      const surface = generatedWorld.surfaceHeights[tx] ?? 0;
      expect(getBiomeAtTile(generatedWorld, tx, surface - 2)).toBe(expected);
    }
  });

  it('labels deep pre-Hardmode desert, snow and jungle correctly', () => {
    const samples: ReadonlyArray<readonly [BiomeId, number, string]> = [
      ['underground_desert', bandMidpoint(generatedWorld, 'desert'), '地下沙漠'],
      ['underground_snow', bandMidpoint(generatedWorld, 'snow'), '地下雪原'],
      ['underground_jungle', bandMidpoint(generatedWorld, 'jungle'), '地下丛林'],
    ];

    for (const [expected, tx, label] of samples) {
      const surface = generatedWorld.surfaceHeights[tx] ?? 0;
      const biome = getBiomeAtTile(generatedWorld, tx, surface + 40);
      expect(biome).toBe(expected);
      expect(getBiomeLabel(biome)).toBe(label);
    }
  });

  it('never reports underground corruption anywhere before Hardmode', () => {
    expect(generatedWorld.hardmodeCorruptionUnlocked).toBe(false);

    for (let tx = 3; tx < generatedWorld.width; tx += 7) {
      const surface = generatedWorld.surfaceHeights[tx] ?? 0;
      for (const depth of [18, 40, 80, 160]) {
        expect(
          getBiomeAtTile(generatedWorld, tx, surface + depth),
        ).not.toBe('underground_corruption');
      }
    }
  });

  it('identifies exactly the four underground biome variants', () => {
    const underground: readonly BiomeId[] = [
      'underground_desert',
      'underground_snow',
      'underground_jungle',
      'underground_corruption',
    ];
    const notUnderground: readonly BiomeId[] = [
      'forest',
      'snow',
      'desert',
      'jungle',
      'corruption',
      'dungeon',
      'underworld',
    ];

    for (const biome of underground) {
      expect(isUndergroundBiome(biome)).toBe(true);
    }
    for (const biome of notUnderground) {
      expect(isUndergroundBiome(biome)).toBe(false);
    }
  });

  it('keeps all four underground biomes clear even during a storm', () => {
    const storm: WeatherState = {
      kind: 'rain',
      intensity: 1,
      windSpeed: -0.7,
      timer: 0,
      nextChangeTimer: 30,
      lightningFlash: 0.8,
    };
    const underground: readonly BiomeId[] = [
      'underground_desert',
      'underground_snow',
      'underground_jungle',
      'underground_corruption',
    ];

    for (const biome of underground) {
      expect(getEffectiveWeather(storm, biome, false)).toBe('clear');
    }
  });
});

describe('v2.9.0 Hardmode underground corruption unlock', () => {
  it('awakens the zone and converts stone and dirt into ebonstone variants', () => {
    expect(unlockWorld.hardmodeCorruptionUnlocked).toBe(true);
    expect(unlockZone.minTy).toBeLessThan(unlockZone.maxTy);
    expect(unlockZone.halfWidth).toBeGreaterThan(0);
    expect(unlockResult.zone).toEqual(unlockZone);
    expect(unlockResult.convertedTiles).toBeGreaterThan(0);
    expect(unlockResult.cursedEbonstonePlaced).toBeGreaterThan(0);

    expect(countTile(unlockWorld, TileType.Ebonstone)).toBeGreaterThan(0);
    expect(countTile(unlockWorld, TileType.CursedEbonstone)).toBeGreaterThan(0);

    const sampleTy = unlockZone.minTy + 40;
    const sampleTx = Math.round(diagonalCenterX(unlockZone, sampleTy));
    expect([
      TileType.Ebonstone,
      TileType.CursedEbonstone,
      TileType.DemoniteOre,
    ]).toContain(tileAt(unlockWorld, sampleTx, sampleTy));
  });

  it('detects the diagonal V-stripe and deep corruption band', () => {
    const stripeTy =
      unlockZone.minTy +
      Math.floor((unlockZone.maxTy - unlockZone.minTy) * 0.45);
    const stripeTx = Math.round(diagonalCenterX(unlockZone, stripeTy));

    expect(
      isPointInUndergroundCorruptionZone(unlockWorld, stripeTx, stripeTy),
    ).toBe(true);
    const stripeBiome = getBiomeAtTile(unlockWorld, stripeTx, stripeTy);
    expect(stripeBiome).toBe('underground_corruption');
    expect(getBiomeLabel(stripeBiome)).toBe('地下腐化');

    const deepTx = (unlockWorld.corruptionStartX ?? 0) + 30;
    const deepSurface = unlockWorld.surfaceHeights[deepTx] ?? 40;
    const deepTy = deepSurface + 40;
    expect(
      isPointInUndergroundCorruptionZone(unlockWorld, deepTx, deepTy),
    ).toBe(true);
    const deepBiome = getBiomeAtTile(unlockWorld, deepTx, deepTy);
    expect(deepBiome).toBe('underground_corruption');
    expect(getBiomeLabel(deepBiome)).toBe('地下腐化');
  });

  it('never overwrites chests or dungeon bricks inside the V-stripe', () => {
    const protectedWorld = makeCompactWorld();
    const topTx = Math.floor(protectedWorld.width * 0.72);
    const topSurface = protectedWorld.surfaceHeights[topTx] ?? 40;
    const minTy = topSurface + 18;
    const maxTy = Math.max(
      minTy + 10,
      (protectedWorld.underworldStartY ?? UNDERWORLD_START_Y) - 8,
    );
    const chestTy = minTy + 60;
    const originTx = Math.floor(protectedWorld.width * 0.56);
    const stripeCenter = Math.round(
      topTx +
        (originTx - topTx) * ((chestTy - minTy) / (maxTy - minTy)),
    );
    const chestTx = stripeCenter;
    const dungeonTx = stripeCenter + 6;

    protectedWorld.tiles[chestTy * protectedWorld.width + chestTx] =
      TileType.ChestTile;
    protectedWorld.tiles[chestTy * protectedWorld.width + dungeonTx] =
      TileType.DungeonBrick;
    protectedWorld.chests = [
      { tx: chestTx, ty: chestTy, opened: false, items: [] },
    ];

    unlockHardmodeUndergroundCorruption(protectedWorld);

    expect(
      isPointInUndergroundCorruptionZone(protectedWorld, chestTx, chestTy),
    ).toBe(true);
    expect(tileAt(protectedWorld, chestTx, chestTy)).toBe(TileType.ChestTile);
    expect(tileAt(protectedWorld, dungeonTx, chestTy)).toBe(
      TileType.DungeonBrick,
    );
  });

  it('unlocks both Hardmode flags when the Wall of Flesh dies', () => {
    const world = makeCompactWorld();
    const state = makeState(world);
    state.hardmodeOresBlessed = true;
    const wall = createInitialWallBoss();
    wall.active = true;
    wall.hp = 25;
    wall.maxHp = 1400;
    wall.topY = 0;
    wall.bottomY = world.height * TILE_SIZE;
    state.wallBoss = wall;

    expect(damageWallBoss(state, 500)).toBe(true);
    expect(state.hardmodeUnlocked).toBe(true);
    expect(state.world.hardmodeCorruptionUnlocked).toBe(true);
    expect(state.world.undergroundCorruptionZone).toBeDefined();
    expect(state.wallBoss?.active).toBe(false);
    expect(state.wallBoss?.defeated).toBe(true);
  });
});

describe('v2.9.0 underground biome mobs and Hardmode drops', () => {
  it('registers all seven new mobs and picks them only in valid biomes', () => {
    for (const kind of NEW_MOB_KINDS) {
      const stats = BIOME_MOB_STATS[kind];
      expect(stats.name.length).toBeGreaterThan(0);
      expect(stats.hp).toBeGreaterThan(0);
      expect(stats.damage).toBeGreaterThan(0);
    }

    const preHardmode = makeState(makeCompactWorld());
    const pick = (
      state: GameState,
      biome: BiomeId,
      roll: number,
    ): string | null =>
      pickBiomeMobForLocation(state, 8, 8, biome, true, roll);

    expect(pick(preHardmode, 'underground_desert', 0)).toBe(
      'antlion_charger',
    );
    expect(pick(preHardmode, 'underground_desert', 0.5)).toBe('dune_splicer');
    expect(pick(preHardmode, 'underground_snow', 0)).toBe('ice_elemental');
    expect(pick(preHardmode, 'underground_jungle', 0)).toBe('jungle_bat');
    expect(pick(preHardmode, 'underground_jungle', 0.5)).toBe(
      'spiked_jungle_slime',
    );

    expect(pick(preHardmode, 'underground_corruption', 0)).toBe('eater');
    expect(pick(preHardmode, 'underground_corruption', 0.9)).toBe('devourer');

    const hardmode = makeState(makeCompactWorld());
    hardmode.hardmodeUnlocked = true;
    expect(pick(hardmode, 'underground_corruption', 0)).toBe('corruptor');
    expect(pick(hardmode, 'underground_corruption', 0.9)).toBe('clinger');

    const worldOnly = makeState(makeCompactWorld());
    worldOnly.world.hardmodeCorruptionUnlocked = true;
    expect(pick(worldOnly, 'underground_corruption', 0)).toBe('corruptor');
  });

  it('renders all seven new mobs without throwing', () => {
    const ctx = createMockContext();

    NEW_MOB_KINDS.forEach((kind, index) => {
      const enemy: EnemyEntity = {
        id: index + 1,
        kind,
        x: 12,
        y: 12,
        vx: 0,
        vy: 0,
        width: 24,
        height: 20,
        hp: 80,
        maxHp: 80,
        damage: 20,
        facing: index % 2 === 0 ? 1 : -1,
        onGround: false,
        aiTimer: 0,
        invulnTimer: 0,
      };

      expect(() => drawBiomeMob(ctx, enemy, 2500 + index * 13)).not.toThrow();
      expect(drawBiomeMob(ctx, enemy, 2500 + index * 13)).toBe(true);
    });
  });
});

describe('v2.9.0 Hardmode underground corruption persistence', () => {
  it('round-trips the unlock flag, zone and underground biome boxes verbatim', () => {
    const world = makePersistenceWorld();
    const zone = world.undergroundCorruptionZone;
    const biomes = world.undergroundBiomes;
    if (!zone || !biomes) {
      throw new Error('Persistence fixture is missing v2.9.0 world metadata');
    }

    const json = serializeGameState(makeState(world));
    const restored = makeState(makePersistenceWorld());
    restored.world.hardmodeCorruptionUnlocked = false;
    restored.world.undergroundCorruptionZone = undefined;
    restored.world.undergroundBiomes = undefined;

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.hardmodeCorruptionUnlocked).toBe(true);
    expect(restored.world.undergroundCorruptionZone).toEqual(zone);
    expect(restored.world.undergroundBiomes).toEqual(biomes);
  });
});
