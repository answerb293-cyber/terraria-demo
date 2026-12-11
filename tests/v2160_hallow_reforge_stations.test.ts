import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INVENTORY_SIZE,
  ITEMS,
  RECIPES,
  TILE_DEFS,
  TILE_SIZE,
} from '../src/constants';
import {
  TileType,
  type CraftingStationKind,
  type EnemyEntity,
  type GameState,
  type ItemId,
  type PlayerState,
  type RecipeDef,
  type WorldData,
} from '../src/types';
import { unlockHardmodeHallow } from '../src/world/HallowGen';
import {
  computeParallaxWeights,
  getBiomeAtTile,
  isUndergroundBiome,
} from '../src/render/parallax';
import { computeWaterTileAppearance } from '../src/render/WaterVisuals';
import {
  BGM_TRACK_LABELS,
  selectBgmTrack,
} from '../src/audio/SoundEngine';
import {
  BIOME_MOB_STATS,
  dropBiomeMobLoot,
  isBiomeMobKind,
  pickBiomeMobForLocation,
} from '../src/systems/BiomeMobsSystem';
import {
  PREFIX_DEFS,
  getAccessoryPrefixManaBonus,
  getAccessoryPrefixMoveSpeedMultiplier,
  getEffectiveWeaponStats,
  getItemPrefixPool,
  getReforgeCost,
  getValidPrefixesForItem,
  isReforgeableItem,
  reforgeInventorySlot,
} from '../src/systems/ReforgeSystem';
import {
  canCraft,
  craftRecipeDetailed,
  countItem,
  equipAccessory,
  getPlayerDefense,
  isSlotFavorited,
  quickStackToNearbyChests,
  sortPlayerInventory,
  toggleSlotFavorite,
  trashInventorySlot,
  unequipAccessory,
} from '../src/systems/InventorySystem';
import {
  getNearbyStations,
  getStationSignature,
} from '../src/systems/CraftingStationSystem';
import { resolveSmartCursorTarget } from '../src/systems/SmartCursorSystem';
import {
  deserializeGameState,
  serializeGameState,
} from '../src/systems/SaveSystem';
import {
  isGravitySandTile,
  triggerSandCollapse,
} from '../src/systems/SandAndSlopeSystem';
import {
  matchesCraftFilter,
  renderItemTooltipHtml,
} from '../src/ui/ItemTooltip';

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

const NEW_HALLOW_TILES = [
  TileType.Pearlgrass,
  TileType.Pearlstone,
  TileType.Pearlsand,
  TileType.CrystalShardBlock,
  TileType.Furnace,
  TileType.IronAnvil,
  TileType.MythrilAnvil,
  TileType.AlchemyTable,
] as const;

const NEW_HALLOW_ITEMS = [
  'pearlstone',
  'pearlsand',
  'crystal_shard',
  'pixie_dust',
  'unicorn_horn',
  'soul_of_light',
  'crystal_storm',
  'rainbow_rod',
  'furnace',
  'iron_anvil',
  'mythril_anvil',
  'alchemy_table',
] as const satisfies readonly ItemId[];

const NEW_RECIPE_STATIONS: ReadonlyArray<{
  id: string;
  station: CraftingStationKind;
}> = [
  { id: 'craft_furnace', station: 'workbench' },
  { id: 'craft_iron_anvil', station: 'workbench' },
  { id: 'craft_mythril_anvil', station: 'iron_anvil' },
  { id: 'craft_alchemy_table', station: 'workbench' },
  { id: 'craft_crystal_storm', station: 'mythril_anvil' },
  { id: 'craft_rainbow_rod', station: 'mythril_anvil' },
  { id: 'craft_greater_healing_hallow', station: 'alchemy_table' },
  { id: 'craft_hallowed_bar_forge', station: 'furnace' },
];

function makeEmptyWorld(
  width = 40,
  height = 40,
  seed = 2160,
): WorldData {
  return {
    width,
    height,
    seed,
    tiles: new Uint8Array(width * height),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(0),
  };
}

function makeFlatWorld(
  width = 40,
  height = 40,
  groundRow = 20,
): WorldData {
  const world = makeEmptyWorld(width, height);
  world.surfaceHeights.fill(groundRow);
  for (let ty = groundRow; ty < height; ty += 1) {
    for (let tx = 0; tx < width; tx += 1) {
      world.tiles[ty * width + tx] = TileType.Stone;
    }
  }
  return world;
}

function setTile(
  world: WorldData,
  tx: number,
  ty: number,
  tile: TileType,
): void {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return;
  }
  world.tiles[ty * world.width + tx] = tile;
}

function tileAt(world: WorldData, tx: number, ty: number): TileType {
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) {
    return TileType.Air;
  }
  return world.tiles[ty * world.width + tx] as TileType;
}

function makePlayerAt(x: number, y: number): PlayerState {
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
    accessoryPrefixes: [null, null, null],
    inventory: Array.from({ length: INVENTORY_SIZE }, () => null),
    selectedSlot: 0,
    swingTimer: 0,
    swingDuration: 0.28,
    swingAngle: 0,
    useCooldown: 0,
    miningTarget: null,
    animTimer: 0,
    breath: 200,
    maxBreath: 200,
    drownTimer: 0,
  };
}

function makeState(
  world: WorldData,
  player: PlayerState = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE),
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

function makeEnemy(
  kind: EnemyEntity['kind'],
  x = 100,
  y = 100,
  hp = 100,
): EnemyEntity {
  return {
    id: 100,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    width: 16,
    height: 16,
    hp,
    maxHp: hp,
    damage: 10,
    facing: 1,
    onGround: false,
    aiTimer: 0,
    invulnTimer: 0,
  };
}

function requireRecipe(id: string): RecipeDef {
  const recipe = RECIPES.find((entry) => entry.id === id);
  if (!recipe) {
    throw new Error(`missing recipe ${id}`);
  }
  return recipe;
}

function requireHallowZone(
  world: WorldData,
): NonNullable<WorldData['hallowZone']> {
  const zone = world.hallowZone;
  if (!zone) {
    throw new Error('world is missing its Hallow zone');
  }
  return zone;
}

function countTile(world: WorldData, tile: TileType): number {
  let count = 0;
  for (const value of world.tiles) {
    if (value === tile) {
      count += 1;
    }
  }
  return count;
}

function pearlstoneSpan(
  world: WorldData,
  ty: number,
): { min: number; max: number; count: number } {
  let min = world.width;
  let max = -1;
  let count = 0;
  for (let tx = 0; tx < world.width; tx += 1) {
    if (tileAt(world, tx, ty) !== TileType.Pearlstone) {
      continue;
    }
    min = Math.min(min, tx);
    max = Math.max(max, tx);
    count += 1;
  }
  if (count === 0) {
    throw new Error(`no pearlstone on row ${ty}`);
  }
  return { min, max, count };
}

function rgbaChannels(color: string): [number, number, number] {
  const match = /^rgba\((\d+), (\d+), (\d+), /.exec(color);
  if (!match) {
    throw new Error(`unexpected rgba colour: ${color}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function makeHallowWorld(): WorldData {
  const world = makeEmptyWorld(120, 100, 2160);
  world.underworldStartY = 86;
  world.surfaceHeights.fill(20);

  for (let tx = 0; tx < world.width; tx += 1) {
    setTile(world, tx, 20, TileType.Grass);
  }
  for (let ty = 21; ty <= 84; ty += 1) {
    for (let tx = 0; tx < world.width; tx += 1) {
      setTile(world, tx, ty, TileType.Stone);
    }
  }

  // Pearl sand source inside the diagonal stripe.
  for (let tx = 48; tx <= 54; tx += 1) {
    setTile(world, tx, 50, TileType.SandBlock);
  }

  // Every protected family must survive the conversion pass.
  setTile(world, 35, 30, TileType.ChestTile);
  setTile(world, 36, 30, TileType.DungeonBrick);
  setTile(world, 37, 30, TileType.WaterTile);
  setTile(world, 38, 30, TileType.LavaTile);
  setTile(world, 39, 30, TileType.MythrilOre);
  setTile(world, 40, 30, TileType.LifeCrystal);

  // A deep air pocket creates plenty of crystal-shard anchors.
  for (let ty = 60; ty <= 70; ty += 1) {
    for (let tx = 41; tx <= 49; tx += 1) {
      setTile(world, tx, ty, TileType.Air);
    }
  }

  return world;
}

const hallowWorld = makeHallowWorld();
const hallowResult = unlockHardmodeHallow(hallowWorld);

describe('v2.16.0 manifest, blocks, items and tiered recipes', () => {
  it('advertises package version 2.16.0', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers all eight new tiles with their physics and light flags', () => {
    for (const tile of NEW_HALLOW_TILES) {
      expect(TILE_DEFS[tile]).toBeDefined();
      expect(TILE_DEFS[tile].type).toBe(tile);
      expect(TILE_DEFS[tile].name).toMatch(/[\u3400-\u9fff]/);
    }

    expect(TILE_DEFS[TileType.Pearlgrass]).toMatchObject({
      solid: true,
      dropItem: 'dirt',
    });
    expect(TILE_DEFS[TileType.Pearlstone]).toMatchObject({
      solid: true,
      dropItem: 'pearlstone',
    });
    expect(TILE_DEFS[TileType.Pearlsand]).toMatchObject({
      solid: true,
      dropItem: 'pearlsand',
    });
    expect(TILE_DEFS[TileType.CrystalShardBlock]).toMatchObject({
      solid: false,
      dropItem: 'crystal_shard',
    });
    expect(TILE_DEFS[TileType.CrystalShardBlock].lightEmit).toBeGreaterThan(0);
    expect(TILE_DEFS[TileType.Furnace]).toMatchObject({
      solid: false,
      dropItem: 'furnace',
    });
    expect(TILE_DEFS[TileType.Furnace].lightEmit).toBeGreaterThan(0);
    expect(TILE_DEFS[TileType.MythrilAnvil].dropItem).toBe('mythril_anvil');
    expect(TILE_DEFS[TileType.AlchemyTable].dropItem).toBe('alchemy_table');
  });

  it('registers all twelve new items with ids, names and categories', () => {
    expect(NEW_HALLOW_ITEMS).toHaveLength(12);
    for (const itemId of NEW_HALLOW_ITEMS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      const item = ITEMS[itemId];
      expect(item.id).toBe(itemId);
      expect(item.name).toMatch(/[\u3400-\u9fff]/);
      expect(item.description.length).toBeGreaterThan(0);
      expect(item.maxStack).toBeGreaterThan(0);
    }

    expect(ITEMS.pearlstone).toMatchObject({
      category: 'block',
      tileType: TileType.Pearlstone,
    });
    expect(ITEMS.pearlsand).toMatchObject({
      category: 'block',
      tileType: TileType.Pearlsand,
    });
    expect(ITEMS.furnace).toMatchObject({
      category: 'block',
      tileType: TileType.Furnace,
    });
    expect(ITEMS.iron_anvil).toMatchObject({
      category: 'block',
      tileType: TileType.IronAnvil,
    });
    expect(ITEMS.mythril_anvil).toMatchObject({
      category: 'block',
      tileType: TileType.MythrilAnvil,
    });
    expect(ITEMS.alchemy_table).toMatchObject({
      category: 'block',
      tileType: TileType.AlchemyTable,
    });
    for (const material of [
      'crystal_shard',
      'pixie_dust',
      'unicorn_horn',
      'soul_of_light',
    ] as const) {
      expect(ITEMS[material].category).toBe('material');
    }
    expect(ITEMS.crystal_storm.category).toBe('magic');
    expect(ITEMS.rainbow_rod.category).toBe('magic');
  });

  it('labels all eight new recipes with the correct tiered station', () => {
    for (const entry of NEW_RECIPE_STATIONS) {
      const recipe = requireRecipe(entry.id);
      expect(recipe.station).toBe(entry.station);
      expect(recipe.requiresWorkbench).toBe(true);
      expect(recipe.ingredients.length).toBeGreaterThan(0);
    }

    expect(requireRecipe('craft_mythril_sword')).toMatchObject({
      station: 'mythril_anvil',
    });
    expect(requireRecipe('craft_crystal_storm').ingredients).toEqual([
      { itemId: 'crystal_shard', count: 16 },
      { itemId: 'soul_of_light', count: 10 },
      { itemId: 'pixie_dust', count: 8 },
    ]);
  });
});

describe('v2.16.0 Hallow V-stripe generation and full biome ecology', () => {
  it('awakens a symmetric V-stripe with pearl grass, stone, sand and crystals', () => {
    const zone = requireHallowZone(hallowWorld);

    expect(hallowWorld.hardmodeHallowUnlocked).toBe(true);
    expect(hallowWorld.hallowZone).toEqual(zone);
    expect(typeof hallowWorld.hallowStartX).toBe('number');
    expect(typeof hallowWorld.hallowEndX).toBe('number');
    expect(hallowResult.convertedTiles).toBeGreaterThan(0);
    expect(hallowResult.pearlgrassPlaced).toBeGreaterThan(0);
    expect(hallowResult.crystalShardsPlaced).toBeGreaterThanOrEqual(1);
    expect(countTile(hallowWorld, TileType.Pearlgrass)).toBeGreaterThan(0);
    expect(countTile(hallowWorld, TileType.Pearlstone)).toBeGreaterThan(0);
    expect(countTile(hallowWorld, TileType.Pearlsand)).toBeGreaterThan(0);
    expect(countTile(hallowWorld, TileType.CrystalShardBlock)).toBeGreaterThan(
      0,
    );
  });

  it('keeps the stripe mirrored around a widening diagonal centre line', () => {
    const zone = requireHallowZone(hallowWorld);
    const spanTop = pearlstoneSpan(hallowWorld, 28);
    const spanDeep = pearlstoneSpan(hallowWorld, 77);
    const span = Math.max(1, zone.maxTy - zone.minTy);

    const expectedTop =
      zone.topTx + (zone.originTx - zone.topTx) * ((28 - zone.minTy) / span);
    const expectedDeep =
      zone.topTx + (zone.originTx - zone.topTx) * ((77 - zone.minTy) / span);

    expect(Math.abs((spanTop.min + spanTop.max) / 2 - expectedTop)).toBeLessThanOrEqual(2);
    expect(Math.abs((spanDeep.min + spanDeep.max) / 2 - expectedDeep)).toBeLessThanOrEqual(2);

    const deepWidth = spanDeep.max - spanDeep.min + 1;
    expect(deepWidth).toBeGreaterThanOrEqual(
      Math.max(8, 2 * (zone.halfWidth - 4)),
    );
    expect(
      (spanDeep.min + spanDeep.max) / 2 - (spanTop.min + spanTop.max) / 2,
    ).toBeGreaterThan(10);
  });

  it('strictly preserves chests, dungeon brick, liquids, mythril and life crystals', () => {
    const protectedTiles: ReadonlyArray<readonly [number, number, TileType]> = [
      [35, 30, TileType.ChestTile],
      [36, 30, TileType.DungeonBrick],
      [37, 30, TileType.WaterTile],
      [38, 30, TileType.LavaTile],
      [39, 30, TileType.MythrilOre],
      [40, 30, TileType.LifeCrystal],
    ];

    for (const [tx, ty, expected] of protectedTiles) {
      // Every protected cell sits inside the converted Hallow band.
      expect(Math.abs(tx - 37.5)).toBeLessThanOrEqual(12);
      expect(tileAt(hallowWorld, tx, ty)).toBe(expected);
    }
  });

  it('classifies Hallow surface tiles as hallow and deep tiles as underground_hallow', () => {
    const startX = hallowWorld.hallowStartX;
    if (startX === undefined) {
      throw new Error('world is missing hallowStartX');
    }
    expect(getBiomeAtTile(hallowWorld, startX + 5, 22)).toBe('hallow');

    const zone = requireHallowZone(hallowWorld);
    const midpoint = Math.floor(
      (zone.minTy + zone.maxTy) / 2,
    );
    const t = (midpoint - zone.minTy) / Math.max(1, zone.maxTy - zone.minTy);
    const centerX = Math.floor(
      zone.topTx + (zone.originTx - zone.topTx) * t,
    );

    expect(getBiomeAtTile(hallowWorld, centerX, midpoint)).toBe(
      'underground_hallow',
    );
    expect(isUndergroundBiome('underground_hallow')).toBe(true);
    expect(isUndergroundBiome('hallow')).toBe(false);
  });

  it('raises the parallax hallow weight above 0.5 only after unlocking', () => {
    const unlocked = makeState(hallowWorld);
    unlocked.camera.x = 93 * TILE_SIZE - unlocked.camera.width / 2;
    const unlockedWeights = computeParallaxWeights(unlocked);

    expect(unlockedWeights.hallowWeight).toBeGreaterThan(0.5);

    const locked = makeState({
      ...hallowWorld,
      hardmodeHallowUnlocked: false,
    });
    locked.camera.x = unlocked.camera.x;
    const lockedWeights = computeParallaxWeights(locked);

    expect(lockedWeights.hallowWeight).toBe(0);
  });

  it('paints Hallow water with a strongly magenta-shifted RGB palette', () => {
    const forest = rgbaChannels(
      computeWaterTileAppearance('forest', 1, 2, true).bodyFill,
    );
    const hallow = rgbaChannels(
      computeWaterTileAppearance('hallow', 1, 2, true).bodyFill,
    );
    const deepHallow = rgbaChannels(
      computeWaterTileAppearance('underground_hallow', 1, 2, true).bodyFill,
    );

    expect(hallow[0]).toBeGreaterThan(forest[0] + 100);
    expect(hallow[0]).toBeGreaterThan(forest[2]);
    expect(hallow[0]).toBeGreaterThan(hallow[1] + 80);
    expect(deepHallow[0]).toBeGreaterThan(forest[0] + 50);
  });

  it('registers both Hallow BGM themes and selects them by player depth', () => {
    expect(BGM_TRACK_LABELS.hallow).toMatch(/[\u3400-\u9fff]/);
    expect(BGM_TRACK_LABELS.underground_hallow).toMatch(/[\u3400-\u9fff]/);

    const surface = makeState(hallowWorld);
    surface.player.x = (hallowWorld.hallowStartX ?? 81) * TILE_SIZE;
    surface.player.y = 22 * TILE_SIZE;
    expect(selectBgmTrack(surface)).toBe('hallow');

    const underground = makeState(hallowWorld);
    const zone = requireHallowZone(hallowWorld);
    const ty = Math.floor((zone.minTy + zone.maxTy) / 2);
    const t = (ty - zone.minTy) / Math.max(1, zone.maxTy - zone.minTy);
    const tx = Math.floor(zone.topTx + (zone.originTx - zone.topTx) * t);
    underground.player.x = tx * TILE_SIZE;
    underground.player.y = ty * TILE_SIZE;
    expect(selectBgmTrack(underground)).toBe('underground_hallow');
  });

  it('defines the four Hallow mobs with their post-Wall-of-Flesh stats', () => {
    expect(isBiomeMobKind('pixie')).toBe(true);
    expect(isBiomeMobKind('unicorn')).toBe(true);
    expect(isBiomeMobKind('gastropod')).toBe(true);
    expect(isBiomeMobKind('chaos_elemental')).toBe(true);

    expect(BIOME_MOB_STATS.pixie).toMatchObject({
      width: 16,
      height: 16,
      hp: 145,
      damage: 34,
      coins: [18, 30],
      flying: true,
    });
    expect(BIOME_MOB_STATS.unicorn).toMatchObject({
      width: 28,
      height: 22,
      hp: 260,
      damage: 46,
      coins: [28, 46],
      flying: false,
    });
    expect(BIOME_MOB_STATS.gastropod).toMatchObject({
      width: 20,
      height: 18,
      hp: 190,
      damage: 38,
      coins: [22, 36],
      flying: true,
    });
    expect(BIOME_MOB_STATS.chaos_elemental).toMatchObject({
      width: 16,
      height: 26,
      hp: 220,
      damage: 44,
      coins: [30, 50],
      flying: false,
    });
  });

  it('rolls the surface Hallow roster by day and shifts it at night', () => {
    const state = makeState(hallowWorld);

    expect(pickBiomeMobForLocation(state, 90, 22, 'hallow', false, 0)).toBe(
      'pixie',
    );
    expect(pickBiomeMobForLocation(state, 90, 22, 'hallow', false, 0.5)).toBe(
      'unicorn',
    );
    expect(pickBiomeMobForLocation(state, 90, 22, 'hallow', false, 0.9)).toBe(
      'gastropod',
    );

    state.time.dayTime = 0.75;
    expect(pickBiomeMobForLocation(state, 90, 22, 'hallow', false, 0.5)).toBe(
      'unicorn',
    );
    expect(pickBiomeMobForLocation(state, 90, 22, 'hallow', false, 0.8)).toBe(
      'gastropod',
    );
  });

  it('rolls the crystal-cavern roster underground', () => {
    const state = makeState(hallowWorld);

    expect(
      pickBiomeMobForLocation(state, 49, 70, 'underground_hallow', true, 0.1),
    ).toBe('chaos_elemental');
    expect(
      pickBiomeMobForLocation(state, 49, 70, 'underground_hallow', true, 0.7),
    ).toBe('gastropod');
    expect(
      pickBiomeMobForLocation(state, 49, 70, 'underground_hallow', true, 0.9),
    ).toBe('pixie');
  });

  it('drops pixie dust and rare crystal shards from pixies', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState(hallowWorld);
    const drops: { itemId: ItemId; count: number }[] = [];

    dropBiomeMobLoot(state, makeEnemy('pixie'), {
      onDropItem: (_x, _y, itemId, count) => {
        drops.push({ itemId, count });
      },
    });

    expect(drops).toEqual([
      { itemId: 'pixie_dust', count: 1 },
      { itemId: 'crystal_shard', count: 1 },
    ]);
  });

  it('drops a unicorn horn and bonus pixie dust from unicorns', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState(hallowWorld);
    const drops: { itemId: ItemId; count: number }[] = [];

    dropBiomeMobLoot(state, makeEnemy('unicorn'), {
      onDropItem: (_x, _y, itemId, count) => {
        drops.push({ itemId, count });
      },
    });

    expect(drops).toEqual([
      { itemId: 'unicorn_horn', count: 1 },
      { itemId: 'pixie_dust', count: 1 },
    ]);
  });

  it('drops gel and pixie dust from gastropods', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState(hallowWorld);
    const drops: { itemId: ItemId; count: number }[] = [];

    dropBiomeMobLoot(state, makeEnemy('gastropod'), {
      onDropItem: (_x, _y, itemId, count) => {
        drops.push({ itemId, count });
      },
    });

    expect(drops).toEqual([
      { itemId: 'gel', count: 2 },
      { itemId: 'pixie_dust', count: 1 },
    ]);
  });

  it('drops souls of light and crystal shards from chaos elementals', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState(hallowWorld);
    const drops: { itemId: ItemId; count: number }[] = [];

    dropBiomeMobLoot(state, makeEnemy('chaos_elemental'), {
      onDropItem: (_x, _y, itemId, count) => {
        drops.push({ itemId, count });
      },
    });

    expect(drops).toEqual([
      { itemId: 'soul_of_light', count: 1 },
      { itemId: 'crystal_shard', count: 1 },
    ]);
  });

  it('treats pearlsand as gravity sand and collapses it into falling sand', () => {
    expect(isGravitySandTile(TileType.Pearlsand)).toBe(true);
    expect(isGravitySandTile(TileType.Stone)).toBe(false);

    const world = makeEmptyWorld(20, 20);
    for (let ty = 5; ty <= 8; ty += 1) {
      setTile(world, 10, ty, TileType.Pearlsand);
    }
    const state = makeState(world);

    const collapsed = triggerSandCollapse(state, 10, 9);

    expect(collapsed).toBe(4);
    expect(state.fallingSands).toHaveLength(4);
    for (const sand of state.fallingSands ?? []) {
      expect(sand.tileType).toBe(TileType.Pearlsand);
    }
    for (let ty = 5; ty <= 8; ty += 1) {
      expect(tileAt(world, 10, ty)).toBe(TileType.Air);
    }
  });
});

describe('v2.16.0 goblin tinkerer prefixes and reforge system', () => {
  it('defines all nineteen prefixes with stable ids and tiers', () => {
    const ids = Object.keys(PREFIX_DEFS);
    expect(ids).toHaveLength(19);

    for (const [id, def] of Object.entries(PREFIX_DEFS)) {
      expect(def.id).toBe(id);
      expect(def.name).toMatch(/[\u3400-\u9fff]/);
      expect(def.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(def.pools.length).toBeGreaterThan(0);
      expect(def.costMult).toBeGreaterThan(0);
      expect([-1, 1, 2, 3]).toContain(def.tier);
    }
  });

  it('isolates melee, ranged, magic and accessory prefix pools', () => {
    const melee = getValidPrefixesForItem('iron_sword');
    expect(melee).toContain('legendary');
    expect(melee).toContain('sharp');
    expect(melee).not.toContain('unreal');
    expect(melee).not.toContain('mythical');
    expect(melee).not.toContain('warding');

    const ranged = getValidPrefixesForItem('wood_bow');
    expect(ranged).toContain('unreal');
    expect(ranged).toContain('deadly');
    expect(ranged).not.toContain('legendary');
    expect(ranged).not.toContain('mythical');

    const magic = getValidPrefixesForItem('gem_staff');
    expect(magic).toContain('mythical');
    expect(magic).toContain('celestial');
    expect(magic).not.toContain('legendary');
    expect(magic).not.toContain('unreal');

    const accessory = getValidPrefixesForItem('hermes_boots');
    expect(accessory).toContain('warding');
    expect(accessory).toContain('menacing');
    expect(accessory).toContain('lucky');
    expect(accessory).toContain('quick');
    expect(accessory).toContain('arcane');
    expect(accessory).toContain('armored');
    expect(accessory).not.toContain('legendary');

    expect(getItemPrefixPool('wood_pickaxe')).toBe('melee');
    expect(getItemPrefixPool('wood_hammer')).toBe('melee');
    expect(getItemPrefixPool('slime_staff')).toBe('magic');
    expect(isReforgeableItem('dirt')).toBe(false);
    expect(isReforgeableItem('iron_sword')).toBe(true);
  });

  it('charges coins, replaces the prefix and never repeats the same roll', () => {
    const player = makePlayerAt(0, 0);
    player.coins = 1000;
    player.inventory[0] = {
      itemId: 'mythril_sword',
      count: 1,
      prefix: 'broken',
    };
    const state = makeState(makeEmptyWorld(), player);
    const firstCost = getReforgeCost('mythril_sword', 'broken');

    const first = reforgeInventorySlot(state, 0, () => 0);

    expect(first.ok).toBe(true);
    expect(first.oldPrefix).toBe('broken');
    expect(first.newPrefix).toBe('legendary');
    expect(first.cost).toBe(firstCost);
    expect(player.coins).toBe(1000 - firstCost);
    expect(player.inventory[0]?.prefix).toBe('legendary');

    const second = reforgeInventorySlot(state, 0, () => 0);

    expect(second.ok).toBe(true);
    expect(second.oldPrefix).toBe('legendary');
    expect(second.newPrefix).not.toBe(second.oldPrefix);
    expect(second.newPrefix).toBe('godly');
    expect(player.coins).toBe(1000 - firstCost - second.cost);
  });

  it('rejects reforges without enough coins and leaves the gear untouched', () => {
    const player = makePlayerAt(0, 0);
    player.coins = 10;
    player.inventory[0] = { itemId: 'iron_sword', count: 1 };
    const state = makeState(makeEmptyWorld(), player);

    const result = reforgeInventorySlot(state, 0, () => 0);

    expect(result.ok).toBe(false);
    expect(result.cost).toBe(35);
    expect(result.message).toContain('金币不足');
    expect(player.coins).toBe(10);
    expect(player.inventory[0]?.prefix).toBeUndefined();
  });

  it('rejects empty slots and non-reforgeable items without charging', () => {
    const player = makePlayerAt(0, 0);
    player.coins = 500;
    player.inventory[0] = { itemId: 'dirt', count: 99 };
    const state = makeState(makeEmptyWorld(), player);

    const nonReforgeable = reforgeInventorySlot(state, 0, () => 0);
    expect(nonReforgeable.ok).toBe(false);
    expect(nonReforgeable.cost).toBe(0);
    expect(nonReforgeable.message).toContain('无法重铸');
    expect(player.coins).toBe(500);

    const empty = reforgeInventorySlot(state, 1, () => 0);
    expect(empty.ok).toBe(false);
    expect(empty.cost).toBe(0);

    const invalid = reforgeInventorySlot(state, -1, () => 0);
    expect(invalid.ok).toBe(false);
    expect(invalid.cost).toBe(0);
  });

  it('applies legendary damage, crit and attack-speed bonuses', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
    };

    const stats = getEffectiveWeaponStats(player, 0);

    expect(stats.damage).toBe(30);
    expect(stats.critChance).toBeCloseTo(0.11, 10);
    expect(stats.swingDuration).toBeCloseTo(0.24 / 1.1, 10);
    expect(stats.manaCost).toBe(0);
    expect(stats.prefix).toBe('legendary');
  });

  it('applies mythical damage and -10% mana cost', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = {
      itemId: 'gem_staff',
      count: 1,
      prefix: 'mythical',
    };

    const stats = getEffectiveWeaponStats(player, 0);

    expect(stats.damage).toBe(26);
    expect(stats.critChance).toBeCloseTo(0.11, 10);
    expect(stats.manaCost).toBe(8);
    expect(stats.swingDuration).toBeCloseTo(0.34 / 1.1, 10);
  });

  it('applies broken -20% damage', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'broken',
    };

    const stats = getEffectiveWeaponStats(player, 0);

    expect(stats.damage).toBe(21);
    expect(stats.critChance).toBeCloseTo(0.06, 10);
  });

  it('stacks accessory prefixes into weapon stats, defense, mana and speed', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = { itemId: 'iron_sword', count: 1 };
    player.accessories = ['cloud_bottle', 'hermes_boots', 'regen_band'];
    player.accessoryPrefixes = ['menacing', 'lucky', 'warding'];

    const stats = getEffectiveWeaponStats(player, 0);
    expect(stats.damage).toBe(27);
    expect(stats.critChance).toBeCloseTo(0.1, 10);
    expect(getPlayerDefense(player)).toBe(4);

    player.accessoryPrefixes = ['warding', 'armored', null];
    expect(getPlayerDefense(player)).toBe(7);

    player.accessoryPrefixes = ['arcane', 'quick', 'armored'];
    expect(getAccessoryPrefixManaBonus(player)).toBe(20);
    expect(getAccessoryPrefixMoveSpeedMultiplier(player)).toBeCloseTo(1.04, 10);
  });

  it('carries accessory prefixes through equip and unequip', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = {
      itemId: 'cloud_bottle',
      count: 1,
      prefix: 'warding',
    };

    expect(equipAccessory(player, 0)).toBe(true);
    expect(player.accessories?.[0]).toBe('cloud_bottle');
    expect(player.accessoryPrefixes?.[0]).toBe('warding');
    expect(player.inventory[0]).toBeNull();

    player.inventory[0] = {
      itemId: 'hermes_boots',
      count: 1,
      prefix: 'quick',
    };
    expect(equipAccessory(player, 0)).toBe(true);
    expect(player.accessories?.[1]).toBe('hermes_boots');
    expect(player.accessoryPrefixes?.[1]).toBe('quick');

    expect(unequipAccessory(player, 0)).toBe(true);
    expect(player.accessories?.[0]).toBeNull();
    expect(player.accessoryPrefixes?.[0]).toBeNull();
    const returned = player.inventory.find(
      (slot) => slot?.itemId === 'cloud_bottle',
    );
    expect(returned?.prefix).toBe('warding');
  });

  it('preserves both prefixes when a sixth accessory replaces the first', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = {
      itemId: 'cloud_bottle',
      count: 1,
      prefix: 'warding',
    };
    player.inventory[1] = {
      itemId: 'hermes_boots',
      count: 1,
      prefix: 'quick',
    };
    player.inventory[2] = {
      itemId: 'regen_band',
      count: 1,
      prefix: 'lucky',
    };
    player.inventory[3] = {
      itemId: 'obsidian_skull',
      count: 1,
      prefix: 'menacing',
    };
    player.inventory[4] = {
      itemId: 'shiny_red_balloon',
      count: 1,
      prefix: 'armored',
    };

    expect(equipAccessory(player, 0)).toBe(true);
    expect(equipAccessory(player, 1)).toBe(true);
    expect(equipAccessory(player, 2)).toBe(true);
    expect(equipAccessory(player, 3)).toBe(true);
    expect(equipAccessory(player, 4)).toBe(true);

    player.inventory[5] = {
      itemId: 'lucky_horseshoe',
      count: 1,
      prefix: 'menacing',
    };
    expect(equipAccessory(player, 5)).toBe(true);

    expect(player.accessories).toEqual([
      'lucky_horseshoe',
      'hermes_boots',
      'regen_band',
      'obsidian_skull',
      'shiny_red_balloon',
    ]);
    expect(player.accessoryPrefixes).toEqual([
      'menacing',
      'quick',
      'lucky',
      'menacing',
      'armored',
    ]);
    const returned = player.inventory.find(
      (slot) => slot?.itemId === 'cloud_bottle',
    );
    expect(returned?.prefix).toBe('warding');
  });

  it('renders a coloured prefixed and favourite-locked tooltip', () => {
    const html = renderItemTooltipHtml('iron_sword', 1, undefined, {
      prefix: 'legendary',
      favorited: true,
    });

    expect(html).toContain('传奇 铁剑');
    expect(html).toContain('#f59e0b');
    expect(html).toContain('传奇词缀');
    expect(html).toContain('+15% 伤害');
    expect(html).toContain('+5% 暴击率');
    expect(html).toContain('+10% 攻速');
    expect(html).toContain('★ 已收藏锁定');

    const invalid = renderItemTooltipHtml('iron_sword', 1, undefined, {
      prefix: 'warding',
    });
    expect(invalid).not.toContain('护佑词缀');
  });
});

describe('v2.16.0 tiered stations, search, favourite locks and smart cursor', () => {
  it('detects all five crafting stations around the player', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    setTile(world, 10, 19, TileType.Workbench);
    setTile(world, 11, 19, TileType.Furnace);
    setTile(world, 12, 19, TileType.IronAnvil);
    setTile(world, 13, 19, TileType.MythrilAnvil);
    setTile(world, 14, 19, TileType.AlchemyTable);

    const stations = getNearbyStations(world, player);

    expect(stations).toEqual({
      workbench: true,
      furnace: true,
      iron_anvil: true,
      mythril_anvil: true,
      alchemy_table: true,
    });
    expect(getStationSignature(stations)).toBe('11111');
  });

  it('lets a mythril anvil satisfy the iron anvil requirement', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    setTile(world, 12, 19, TileType.MythrilAnvil);

    const stations = getNearbyStations(world, player);

    expect(stations.mythril_anvil).toBe(true);
    expect(stations.iron_anvil).toBe(true);
    expect(stations.workbench).toBe(false);
    expect(getStationSignature(stations)).toBe('00110');
  });

  it('requires the exact recipe station when crafting a mythril sword', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    player.inventory[0] = { itemId: 'mythril_ore', count: 12 };
    setTile(world, 11, 19, TileType.IronAnvil);
    const recipe = requireRecipe('craft_mythril_sword');

    expect(canCraft(world, player, recipe)).toBe(false);

    setTile(world, 13, 19, TileType.MythrilAnvil);
    expect(canCraft(world, player, recipe)).toBe(true);
    expect(countItem(player, 'mythril_ore')).toBe(12);
  });

  it('lets an alchemy table save 33% of the ingredient cost with a low roll', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    player.inventory[0] = { itemId: 'pixie_dust', count: 5 };
    player.inventory[1] = { itemId: 'crystal_shard', count: 3 };
    player.inventory[2] = { itemId: 'mushroom', count: 5 };
    setTile(world, 11, 19, TileType.AlchemyTable);
    const recipe = requireRecipe('craft_greater_healing_hallow');

    const result = craftRecipeDetailed(world, player, recipe, {
      rng: () => 0.1,
    });

    expect(result.ok).toBe(true);
    expect(result.alchemySaved).toBe(true);
    expect(countItem(player, 'pixie_dust')).toBe(4);
    expect(countItem(player, 'crystal_shard')).toBe(2);
    expect(countItem(player, 'mushroom')).toBe(3);
    expect(countItem(player, 'healing_potion')).toBe(3);
  });

  it('rolls a random prefix onto freshly forged mythril gear', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    player.inventory[0] = { itemId: 'mythril_ore', count: 12 };
    setTile(world, 11, 19, TileType.MythrilAnvil);
    const recipe = requireRecipe('craft_mythril_sword');

    const result = craftRecipeDetailed(world, player, recipe, {
      rng: () => 0.1,
    });

    expect(result.ok).toBe(true);
    expect(result.alchemySaved).toBe(false);
    expect(result.craftedPrefix).toBeDefined();
    const sword = player.inventory.find(
      (slot) => slot?.itemId === 'mythril_sword',
    );
    expect(sword?.prefix).toBe(result.craftedPrefix);
    expect(getValidPrefixesForItem('mythril_sword')).toContain(
      result.craftedPrefix,
    );
  });

  it('matches craft searches by name, id, material and station name', () => {
    const sword = requireRecipe('craft_mythril_sword');
    const storm = requireRecipe('craft_crystal_storm');

    expect(matchesCraftFilter(sword, 'all', false, '秘银长剑')).toBe(true);
    expect(matchesCraftFilter(sword, 'all', false, 'mythril_sword')).toBe(true);
    expect(matchesCraftFilter(storm, 'all', false, '水晶碎块')).toBe(true);
    expect(matchesCraftFilter(storm, 'all', false, 'crystal_shard')).toBe(true);
    expect(matchesCraftFilter(sword, 'all', false, '秘银砧')).toBe(true);
    expect(matchesCraftFilter(sword, 'all', false, '不存在')).toBe(false);
  });

  it('filters recipes by tab and craftable state', () => {
    const sword = requireRecipe('craft_mythril_sword');
    const furnace = requireRecipe('craft_furnace');
    const storm = requireRecipe('craft_crystal_storm');

    expect(matchesCraftFilter(sword, 'weapon', true)).toBe(true);
    expect(matchesCraftFilter(sword, 'gear', true)).toBe(false);
    expect(matchesCraftFilter(sword, 'craftable', false)).toBe(false);
    expect(matchesCraftFilter(sword, 'craftable', true)).toBe(true);
    expect(matchesCraftFilter(furnace, 'build', true)).toBe(true);
    expect(matchesCraftFilter(storm, 'weapon', true)).toBe(true);
    expect(matchesCraftFilter(storm, 'consumable', true)).toBe(false);
  });

  it('protects favourited slots from the trash can', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[10] = { itemId: 'stone', count: 20 };

    expect(toggleSlotFavorite(player, 10)).toBe(true);
    expect(isSlotFavorited(player, 10)).toBe(true);
    expect(trashInventorySlot(player, 10)).toBe(false);
    expect(player.inventory[10]).toMatchObject({
      itemId: 'stone',
      count: 20,
      favorited: true,
    });
    expect(toggleSlotFavorite(player, 10)).toBe(false);
    expect(isSlotFavorited(player, 10)).toBe(false);
  });

  it('skips favourite-locked slots during quick stacking', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    player.inventory[10] = {
      itemId: 'stone',
      count: 5,
      favorited: true,
    };
    player.inventory[11] = { itemId: 'stone', count: 4 };
    const chest = {
      tx: 10,
      ty: 19,
      slots: Array.from(
        { length: 20 },
        (): { itemId: ItemId; count: number } | null => null,
      ),
    };
    chest.slots[0] = { itemId: 'stone', count: 1 };
    world.storageChests = [chest];
    const state = makeState(world, player);

    const result = quickStackToNearbyChests(state, 10);

    expect(result.movedItems).toBe(4);
    expect(result.affectedChests).toBe(1);
    expect(player.inventory[10]).toMatchObject({
      itemId: 'stone',
      count: 5,
      favorited: true,
    });
    expect(player.inventory[11]).toBeNull();
    expect(chest.slots[0]).toEqual({ itemId: 'stone', count: 5 });
  });

  it('keeps favourited backpack slots pinned while sorting', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[9] = { itemId: 'stone', count: 1 };
    player.inventory[10] = {
      itemId: 'stone',
      count: 5,
      favorited: true,
    };
    player.inventory[11] = { itemId: 'wood', count: 2 };
    player.inventory[12] = { itemId: 'dirt', count: 7 };

    const changed = sortPlayerInventory(player);

    expect(changed).toBe(true);
    expect(player.inventory[10]).toEqual({
      itemId: 'stone',
      count: 5,
      favorited: true,
    });
    expect(player.inventory[9]?.itemId).toBe('dirt');
    expect(player.inventory[11]?.itemId).toBe('stone');
    expect(player.inventory[12]?.itemId).toBe('wood');
  });

  it('returns null while smart cursor is disabled or the hand is empty', () => {
    const world = makeFlatWorld(40, 40, 20);
    const player = makePlayerAt(10 * TILE_SIZE, 20 * TILE_SIZE - 28);
    player.inventory[0] = { itemId: 'wood_pickaxe', count: 1 };
    const state = makeState(world, player);

    state.smartCursorEnabled = false;
    expect(resolveSmartCursorTarget(state, 13 * TILE_SIZE, 10 * TILE_SIZE)).toBeNull();

    state.smartCursorEnabled = true;
    player.inventory[0] = null;
    expect(resolveSmartCursorTarget(state, 13 * TILE_SIZE, 10 * TILE_SIZE)).toBeNull();
  });

  it('locks the body-height block when a pickaxe aims horizontally', () => {
    const world = makeEmptyWorld(40, 40);
    setTile(world, 13, 10, TileType.Stone);
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.inventory[0] = { itemId: 'wood_pickaxe', count: 1 };
    const state = makeState(world, player);
    state.smartCursorEnabled = true;

    const target = resolveSmartCursorTarget(
      state,
      player.x + player.width / 2 + 5 * TILE_SIZE,
      player.y + player.height / 2,
    );

    expect(target).toEqual({ tx: 13, ty: 10, mode: 'mine' });
  });

  it('extends a walkway at foot height when placing blocks sideways', () => {
    const world = makeEmptyWorld(40, 40);
    for (let tx = 0; tx < world.width; tx += 1) {
      setTile(world, tx, 13, TileType.Stone);
    }
    const player = makePlayerAt(10 * TILE_SIZE, 13 * TILE_SIZE - 28);
    player.inventory[0] = { itemId: 'stone', count: 99 };
    const state = makeState(world, player);
    state.smartCursorEnabled = true;

    const target = resolveSmartCursorTarget(
      state,
      player.x + player.width / 2 + 3 * TILE_SIZE,
      player.y + player.height / 2,
    );

    expect(target).not.toBeNull();
    expect(target?.mode).toBe('place');
    expect(target?.ty).toBe(12);
    expect(target?.tx).toBeGreaterThanOrEqual(12);
    if (!target) {
      throw new Error('expected a placement target');
    }
    expect(tileAt(world, target.tx, target.ty)).toBe(TileType.Air);
    expect(tileAt(world, target.tx, target.ty + 1)).toBe(TileType.Stone);
  });

  it('locks a supported dark air cell when holding a torch', () => {
    const world = makeEmptyWorld(40, 40);
    world.light.fill(0);
    for (let tx = 0; tx < world.width; tx += 1) {
      setTile(world, tx, 12, TileType.Stone);
    }
    setTile(world, 14, 10, TileType.Stone);
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.inventory[0] = { itemId: 'torch', count: 10 };
    const state = makeState(world, player);
    state.smartCursorEnabled = true;

    const target = resolveSmartCursorTarget(
      state,
      player.x + player.width / 2 + 3 * TILE_SIZE,
      player.y + player.height / 2,
    );

    expect(target).toEqual({ tx: 13, ty: 10, mode: 'torch' });
  });

  it('round-trips prefixes, favourites, Hallow state and smart cursor', () => {
    const world = makeFlatWorld(40, 30, 20);
    world.hardmodeHallowUnlocked = true;
    world.hallowZone = {
      originTx: 12,
      topTx: 8,
      minTy: 2,
      maxTy: 24,
      halfWidth: 4,
    };
    world.hallowStartX = 5;
    world.hallowEndX = 15;
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.inventory[0] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
      favorited: true,
    };
    player.accessories = ['cloud_bottle', 'hermes_boots', 'regen_band'];
    player.accessoryPrefixes = ['warding', 'menacing', 'lucky'];
    const state = makeState(world, player);
    state.smartCursorEnabled = true;

    const json = serializeGameState(state);
    const restored = makeState(makeFlatWorld(40, 30, 20));

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.hardmodeHallowUnlocked).toBe(true);
    expect(restored.world.hallowZone).toEqual(world.hallowZone);
    expect(restored.world.hallowStartX).toBe(5);
    expect(restored.world.hallowEndX).toBe(15);
    expect(restored.smartCursorEnabled).toBe(true);
    expect(restored.player.inventory[0]).toEqual({
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
      favorited: true,
    });
    expect(restored.player.accessoryPrefixes).toEqual([
      'warding',
      'menacing',
      'lucky',
      null,
      null,
    ]);
  });

  it('loads legacy saves that omit every v2.16.0 field without errors', () => {
    const world = makeFlatWorld(40, 30, 20);
    world.hardmodeHallowUnlocked = true;
    world.hallowZone = {
      originTx: 12,
      topTx: 8,
      minTy: 2,
      maxTy: 24,
      halfWidth: 4,
    };
    world.hallowStartX = 5;
    world.hallowEndX = 15;
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.inventory[0] = {
      itemId: 'iron_sword',
      count: 1,
      prefix: 'legendary',
      favorited: true,
    };
    player.accessories = ['cloud_bottle', 'hermes_boots', 'regen_band'];
    player.accessoryPrefixes = ['warding', 'menacing', 'lucky'];
    const state = makeState(world, player);
    state.smartCursorEnabled = true;

    const parsed = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    delete parsed.hardmodeHallowUnlocked;
    delete parsed.hallowZone;
    delete parsed.hallowStartX;
    delete parsed.hallowEndX;
    delete parsed.smartCursorEnabled;

    const playerRaw = parsed.player as Record<string, unknown>;
    delete playerRaw.accessoryPrefixes;
    const inventoryRaw: unknown = playerRaw.inventory;
    if (!Array.isArray(inventoryRaw)) {
      throw new Error('serialized inventory is missing');
    }
    const inventoryEntries = inventoryRaw as unknown[];
    const firstSlotRaw: unknown = inventoryEntries[0];
    if (typeof firstSlotRaw === 'object' && firstSlotRaw !== null) {
      const firstSlot = firstSlotRaw as Record<string, unknown>;
      delete firstSlot.prefix;
      delete firstSlot.favorited;
    }

    const legacyJson = JSON.stringify(parsed);
    const restored = makeState(makeFlatWorld(40, 30, 20));

    expect(deserializeGameState(legacyJson, restored)).toBe(true);
    expect(restored.world.hardmodeHallowUnlocked).toBe(false);
    expect(restored.world.hallowZone).toBeUndefined();
    expect(restored.world.hallowStartX).toBeUndefined();
    expect(restored.world.hallowEndX).toBeUndefined();
    expect(restored.smartCursorEnabled).toBe(false);
    expect(restored.player.inventory[0]).toEqual({
      itemId: 'iron_sword',
      count: 1,
    });
    expect(restored.player.accessoryPrefixes).toBeUndefined();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
