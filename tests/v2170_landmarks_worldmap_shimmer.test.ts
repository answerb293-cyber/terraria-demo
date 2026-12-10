import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_SIZE, ITEMS, TILE_DEFS, TILE_SIZE } from '../src/constants';
import {
  TileType,
  WallType,
  type AetherShimmerData,
  type EnemyEntity,
  type GameState,
  type ItemId,
  type JungleTempleData,
  type NpcEntity,
  type PillarEntity,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  generateWorldLandmarks,
  isPointInAetherShimmer,
  isPointInJungleTemple,
} from '../src/world/LandmarksGen';
import { generateWorld } from '../src/world/WorldGen';
import {
  FOG_CELL_SIZE,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  collectMapMarkers,
  createDefaultMapViewport,
  getExplorationPercent,
  getFogDimensions,
  isFogCellExplored,
  isTileExplored,
  mapScreenToWorldTile,
  markTileExplored,
  panMapViewport,
  revealFogAroundTile,
  revealFogFullWorld,
  worldTileToMapScreen,
  zoomMapViewportAt,
} from '../src/systems/WorldMapSystem';
import {
  SHIMMER_SOAK_DURATION,
  SHIMMER_TRANSMUTATIONS,
  applyPlayerShimmerEffect,
  consumeShimmerCrystal,
  dropSelectedItem,
  getShimmerMaxManaBonus,
  getShimmerMiningSpeedMultiplier,
  getShimmerMoveSpeedMultiplier,
  getShimmerRegenBonus,
  resolveShimmerTransform,
  updateShimmerDrops,
  useRodOfHarmony,
} from '../src/systems/ShimmerSystem';
import {
  isLihzahrdWallProtected,
  tryActivateLihzahrdAltar,
  tryUnlockTempleDoor,
} from '../src/systems/LandmarksSystem';
import {
  createInitialPlantera,
  damagePlantera,
} from '../src/systems/PlanteraSystem';
import { createInitialGolem } from '../src/systems/ExtraBossesSystem';
import { getBiomeAtTile, isUndergroundBiome } from '../src/render/parallax';
import { computeWaterTileAppearance } from '../src/render/WaterVisuals';
import { BGM_TRACK_LABELS, selectBgmTrack } from '../src/audio/SoundEngine';
import {
  BIOME_MOB_STATS,
  dropBiomeMobLoot,
  isBiomeMobKind,
  pickBiomeMobForLocation,
} from '../src/systems/BiomeMobsSystem';
import {
  enqueueLiquidRegion,
  isPlayerHeadUnderwater,
  stepLiquidSimulation,
} from '../src/systems/LiquidSystem';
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
  TileType.LihzahrdBrick,
  TileType.TempleDoorLocked,
  TileType.TempleDoorOpen,
  TileType.LihzahrdAltar,
  TileType.ShimmerLiquid,
] as const;

const NEW_ITEMS = [
  'temple_key',
  'lihzahrd_brick',
  'aetherium_block',
  'vital_crystal',
  'arcane_crystal',
  'ambrosia',
  'rod_of_harmony',
] as const satisfies readonly ItemId[];

function makeEmptyWorld(
  width = 40,
  height = 40,
  seed = 2170,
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

function wallAt(world: WorldData, tx: number, ty: number): WallType {
  if (
    tx < 0 ||
    ty < 0 ||
    tx >= world.width ||
    ty >= world.height ||
    world.walls === undefined
  ) {
    return WallType.None;
  }
  return world.walls[ty * world.width + tx] as WallType;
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

function makeLandmarkWorld(): WorldData {
  const width = 240;
  const height = 260;
  const world: WorldData = {
    width,
    height,
    seed: 2026,
    tiles: new Uint8Array(width * height).fill(TileType.Stone),
    walls: new Uint8Array(width * height),
    light: new Float32Array(width * height).fill(1),
    surfaceHeights: new Int16Array(width).fill(20),
    jungleStartX: 100,
    jungleEndX: 140,
    underworldStartY: 220,
  };
  for (let ty = 0; ty < 20; ty += 1) {
    for (let tx = 0; tx < width; tx += 1) {
      setTile(world, tx, ty, TileType.Air);
    }
  }
  return world;
}

function makeTempleData(
  overrides: Partial<JungleTempleData> = {},
): JungleTempleData {
  return {
    minTx: 10,
    maxTx: 20,
    minTy: 10,
    maxTy: 20,
    doorTx: 10,
    doorTy: 12,
    unlocked: false,
    altarTx: 18,
    altarTy: 18,
    bossRoomMinTx: 14,
    bossRoomMaxTx: 19,
    bossRoomMinTy: 15,
    bossRoomMaxTy: 18,
    ...overrides,
  };
}

function makeShimmerData(
  overrides: Partial<AetherShimmerData> = {},
): AetherShimmerData {
  return {
    centerTx: 40,
    centerTy: 20,
    minTx: 32,
    maxTx: 48,
    minTy: 14,
    maxTy: 26,
    poolMinTx: 34,
    poolMaxTx: 46,
    poolSurfaceTy: 20,
    poolBottomTy: 25,
    ...overrides,
  };
}

function requireTemple(world: WorldData): JungleTempleData {
  const temple = world.templeData;
  if (!temple) {
    throw new Error('world is missing templeData');
  }
  return temple;
}

function requireShimmer(world: WorldData): AetherShimmerData {
  const shimmer = world.shimmerData;
  if (!shimmer) {
    throw new Error('world is missing shimmerData');
  }
  return shimmer;
}

function rgbaChannels(color: string): [number, number, number] {
  const match = /^rgba\((\d+), (\d+), (\d+), /.exec(color);
  if (!match) {
    throw new Error(`unexpected rgba colour: ${color}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

// One shared real world keeps generation cost out of the individual tests.
const realWorld = generateWorld(2026);
const syntheticWorld = makeLandmarkWorld();
generateWorldLandmarks(syntheticWorld, 2026);

describe('v2.17.0 manifest, tiles, walls and items', () => {
  it('advertises a semantic 2.x package version', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });

  it('registers the five new tile types with dense ids and Chinese names', () => {
    expect(NEW_TILES).toEqual([64, 65, 66, 67, 68]);
    for (const tile of NEW_TILES) {
      expect(TILE_DEFS[tile]).toBeDefined();
      expect(TILE_DEFS[tile].type).toBe(tile);
      expect(TILE_DEFS[tile].name).toMatch(/[\u3400-\u9fff]/);
    }
    expect(TILE_DEFS[TileType.LihzahrdBrick]).toMatchObject({
      solid: true,
      dropItem: 'lihzahrd_brick',
    });
    expect(TILE_DEFS[TileType.TempleDoorOpen].solid).toBe(false);
  });

  it('hard-gates Lihzahrd brick at 6 pickaxe power and the locked door at 99', () => {
    expect(TILE_DEFS[TileType.LihzahrdBrick].minPickaxePower).toBe(6);
    expect(TILE_DEFS[TileType.LihzahrdBrick].hardness).toBeGreaterThan(2);
    expect(TILE_DEFS[TileType.TempleDoorLocked].minPickaxePower).toBe(99);
    expect(TILE_DEFS[TileType.TempleDoorLocked]).toMatchObject({
      solid: true,
      dropItem: null,
    });
  });

  it('makes the Lihzahrd altar and shimmer liquid glow', () => {
    expect(TILE_DEFS[TileType.LihzahrdAltar].lightEmit).toBeGreaterThan(0);
    expect(TILE_DEFS[TileType.ShimmerLiquid].lightEmit).toBeGreaterThan(0);
    expect(TILE_DEFS[TileType.ShimmerLiquid]).toMatchObject({
      solid: false,
      dropItem: null,
    });
    expect(TILE_DEFS[TileType.LihzahrdAltar].solid).toBe(false);
  });

  it('registers wall ids 3/4 and all seven new items completely', () => {
    expect(WallType.LihzahrdWall).toBe(3);
    expect(WallType.AetherWall).toBe(4);
    expect(NEW_ITEMS).toHaveLength(7);

    for (const itemId of NEW_ITEMS) {
      expect(Object.hasOwn(ITEMS, itemId)).toBe(true);
      const item = ITEMS[itemId];
      expect(item.id).toBe(itemId);
      expect(item.name).toMatch(/[\u3400-\u9fff]/);
      expect(item.description.length).toBeGreaterThan(0);
      expect(item.maxStack).toBeGreaterThan(0);
    }

    expect(ITEMS.temple_key.category).toBe('tool');
    expect(ITEMS.rod_of_harmony.category).toBe('tool');
    expect(ITEMS.lihzahrd_brick).toMatchObject({
      category: 'block',
      tileType: TileType.LihzahrdBrick,
    });
    expect(ITEMS.aetherium_block).toMatchObject({
      category: 'block',
      tileType: TileType.Pearlstone,
    });
    for (const crystal of [
      'vital_crystal',
      'arcane_crystal',
      'ambrosia',
    ] as const) {
      expect(ITEMS[crystal].category).toBe('consumable');
    }
  });
});

describe('v2.17.0 fog of war and zoomable world map math', () => {
  it('computes the exact 4200x1200 fog bitmap dimensions', () => {
    expect(getFogDimensions({ width: 4200, height: 1200 })).toEqual({
      fogWidth: 1050,
      fogHeight: 300,
      totalCells: 315000,
      byteLength: 39375,
    });
    expect(FOG_CELL_SIZE).toBe(4);
  });

  it('marks and reads exploration strictly per 4x4 tile cell', () => {
    const world = makeEmptyWorld(40, 40);
    expect(markTileExplored(world, 3, 3)).toBe(true);
    expect(markTileExplored(world, 3, 3)).toBe(false);

    for (let tx = 0; tx < FOG_CELL_SIZE; tx += 1) {
      for (let ty = 0; ty < FOG_CELL_SIZE; ty += 1) {
        expect(isTileExplored(world, tx, ty)).toBe(true);
      }
    }
    expect(isTileExplored(world, 4, 0)).toBe(false);
    expect(isFogCellExplored(world, 0, 0)).toBe(true);
    expect(isFogCellExplored(world, 1, 0)).toBe(false);

    expect(markTileExplored(world, 4, 0)).toBe(true);
    expect(isTileExplored(world, 7, 3)).toBe(true);
  });

  it('rejects out-of-bounds and non-integer fog coordinates', () => {
    const world = makeEmptyWorld(40, 40);
    expect(isFogCellExplored(world, -1, 0)).toBe(false);
    expect(isFogCellExplored(world, 0, 10)).toBe(false);
    expect(isFogCellExplored(world, 0.5, 0)).toBe(false);
    expect(isTileExplored(world, -1, 0)).toBe(false);
    expect(markTileExplored(world, 40, 0)).toBe(false);
  });

  it('reveals a zero-radius circle as exactly one new cell, then zero', () => {
    const world = makeEmptyWorld(64, 64);
    expect(revealFogAroundTile(world, 10, 10, 0)).toBe(1);
    expect(revealFogAroundTile(world, 10, 10, 0)).toBe(0);
    expect(isTileExplored(world, 10, 10)).toBe(true);
  });

  it('reveals every fog cell inside a circular radius only once', () => {
    const world = makeEmptyWorld(64, 64);
    const first = revealFogAroundTile(world, 32, 32, 6);
    const second = revealFogAroundTile(world, 32, 32, 6);

    expect(first).toBeGreaterThan(0);
    expect(second).toBe(0);
    expect(isTileExplored(world, 32, 32)).toBe(true);
    expect(isTileExplored(world, 36, 32)).toBe(true);
    expect(isTileExplored(world, 50, 32)).toBe(false);
  });

  it('reports 100% after revealing the world and 0% for a fresh world', () => {
    const fresh = makeEmptyWorld(40, 40);
    expect(getExplorationPercent(fresh)).toBe(0);

    revealFogFullWorld(fresh);
    expect(getExplorationPercent(fresh)).toBe(100);
    expect(isTileExplored(fresh, 39, 39)).toBe(true);
  });

  it('collects player, NPC, boss, pillar, pylon and spawn markers', () => {
    const world = makeEmptyWorld(60, 40);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    const state = makeState(world, player);

    const npc: NpcEntity = {
      id: 7,
      kind: 'guide',
      name: '向导',
      x: 8 * TILE_SIZE,
      y: 5 * TILE_SIZE,
      vx: 0,
      vy: 0,
      width: 12,
      height: 28,
      facing: 1,
      onGround: true,
      homeX: 8 * TILE_SIZE,
      homeY: 5 * TILE_SIZE,
      aiTimer: 0,
      attackCooldown: 0,
      dialogueIndex: 0,
    };
    state.npcs = [npc];
    state.pylons = [{ biome: 'forest', tx: 30, ty: 8, name: '' }];

    const golem = createInitialGolem();
    golem.active = true;
    golem.name = '石巨人';
    golem.x = 15 * TILE_SIZE;
    golem.y = 15 * TILE_SIZE;
    state.golem = golem;

    const pillar: PillarEntity = {
      kind: 'solar',
      name: '日耀柱',
      x: 20 * TILE_SIZE,
      y: 20 * TILE_SIZE,
      hp: 100,
      maxHp: 100,
      shieldKills: 0,
      shieldTarget: 1,
      shieldBroken: false,
      alive: true,
      invulnTimer: 0,
      spawnTimer: 0,
      pulseTimer: 0,
    };
    state.lunarEvent = { active: true, pillars: [pillar], clearedCount: 0 };

    const markers = collectMapMarkers(state);
    const ids = markers.map((marker) => marker.id);

    expect(ids).toContain('player');
    expect(ids).toContain('npc-7');
    expect(ids).toContain('boss-golem');
    expect(ids).toContain('pillar-solar');
    expect(ids).toContain('pylon-forest');
    expect(ids).toContain('landmark-spawn');

    const spawn = markers.find((marker) => marker.id === 'landmark-spawn');
    expect(spawn?.alwaysVisible).toBe(true);
    expect(spawn?.tx).toBe(Math.floor(player.spawnX / TILE_SIZE));
  });

  it('hides temple and aether landmarks until explored, spawn always visible', () => {
    const world = makeEmptyWorld(60, 40);
    world.templeData = makeTempleData();
    world.shimmerData = makeShimmerData();
    const state = makeState(world);

    const hiddenIds = collectMapMarkers(state).map((marker) => marker.id);
    expect(hiddenIds).toContain('landmark-spawn');
    expect(hiddenIds).not.toContain('landmark-jungle-temple');
    expect(hiddenIds).not.toContain('landmark-aether');

    const temple = requireTemple(world);
    const templeTx = Math.floor((temple.doorTx + temple.altarTx) / 2);
    const templeTy = Math.floor((temple.doorTy + temple.altarTy) / 2);
    const shimmer = requireShimmer(world);

    expect(markTileExplored(world, templeTx, templeTy)).toBe(true);
    expect(markTileExplored(world, shimmer.centerTx, shimmer.centerTy)).toBe(
      true,
    );

    const revealedIds = collectMapMarkers(state).map((marker) => marker.id);
    expect(revealedIds).toContain('landmark-jungle-temple');
    expect(revealedIds).toContain('landmark-aether');
  });

  it('keeps the world tile under the cursor fixed while zooming', () => {
    const world = { width: 4200, height: 1200 };
    const viewport = createDefaultMapViewport(world, 2100, 600, 3);
    const screenX = 900;
    const screenY = 450;
    const anchor = mapScreenToWorldTile(
      viewport,
      world,
      1260,
      720,
      screenX,
      screenY,
    );

    const zoomed = zoomMapViewportAt(
      viewport,
      world,
      1260,
      720,
      screenX,
      screenY,
      2,
    );
    const after = mapScreenToWorldTile(
      zoomed,
      world,
      1260,
      720,
      screenX,
      screenY,
    );

    expect(zoomed.zoom).toBe(6);
    expect(after.tx).toBeCloseTo(anchor.tx, 6);
    expect(after.ty).toBeCloseTo(anchor.ty, 6);
  });

  it('clamps the map zoom to the 1..12 range at both extremes', () => {
    const world = { width: 4200, height: 1200 };
    expect(MAP_MIN_ZOOM).toBe(1);
    expect(MAP_MAX_ZOOM).toBe(12);

    const base = createDefaultMapViewport(world, 2100, 600, 1);
    const maxed = zoomMapViewportAt(base, world, 1260, 720, 630, 360, 100);
    expect(maxed.zoom).toBe(12);

    const mined = zoomMapViewportAt(maxed, world, 1260, 720, 630, 360, 0.001);
    expect(mined.zoom).toBe(1);

    expect(createDefaultMapViewport(world, 2100, 600, 50).zoom).toBe(12);
    expect(createDefaultMapViewport(world, 2100, 600, -5).zoom).toBe(1);
  });

  it('pans by screen pixels divided by the zoomed tile scale', () => {
    const world = { width: 4200, height: 1200 };
    const viewport = createDefaultMapViewport(world, 2100, 600, 2);

    const panned = panMapViewport(viewport, world, 1260, 720, 60, -30);
    expect(panned.zoom).toBe(2);
    expect(panned.centerTx).toBeCloseTo(2000, 6);
    expect(panned.centerTy).toBeCloseTo(650, 6);

    const clamped = panMapViewport(viewport, world, 1260, 720, 1e6, 1e6);
    expect(clamped.centerTx).toBe(0);
    expect(clamped.centerTy).toBe(0);
  });

  it('round-trips world tiles through map screen coordinates', () => {
    const world = { width: 4200, height: 1200 };
    const viewport = createDefaultMapViewport(world, 2100, 600, 4);
    const screen = worldTileToMapScreen(
      viewport,
      world,
      1260,
      720,
      1800,
      500,
    );
    const tile = mapScreenToWorldTile(
      viewport,
      world,
      1260,
      720,
      screen.x,
      screen.y,
    );

    expect(tile.tx).toBeCloseTo(1800, 6);
    expect(tile.ty).toBeCloseTo(500, 6);
  });
});

describe('v2.17.0 Lihzahrd temple, Plantera key and Golem altar', () => {
  it('generates a deterministic temple shell, walls, 3-tile door and altar', () => {
    const temple = requireTemple(syntheticWorld);

    let bricks = 0;
    let walls = 0;
    for (let ty = temple.minTy; ty <= temple.maxTy; ty += 1) {
      for (let tx = temple.minTx; tx <= temple.maxTx; tx += 1) {
        if (tileAt(syntheticWorld, tx, ty) === TileType.LihzahrdBrick) {
          bricks += 1;
        }
        if (wallAt(syntheticWorld, tx, ty) === WallType.LihzahrdWall) {
          walls += 1;
        }
      }
    }

    expect(bricks).toBeGreaterThan(100);
    expect(walls).toBeGreaterThan(100);
    expect(tileAt(syntheticWorld, temple.altarTx, temple.altarTy)).toBe(
      TileType.LihzahrdAltar,
    );
    expect(wallAt(syntheticWorld, temple.altarTx, temple.altarTy)).toBe(
      WallType.LihzahrdWall,
    );
    for (let offset = 0; offset < 3; offset += 1) {
      expect(
        tileAt(syntheticWorld, temple.doorTx, temple.doorTy - offset),
      ).toBe(TileType.TempleDoorLocked);
    }
    expect(temple.unlocked).toBe(false);
    expect(
      isPointInJungleTemple(syntheticWorld, temple.doorTx, temple.doorTy),
    ).toBe(true);
  });

  it('generates an Aether cavern and shimmer pool behind Aether walls', () => {
    const shimmer = requireShimmer(syntheticWorld);

    let aetherWalls = 0;
    let shimmerTiles = 0;
    for (let ty = shimmer.minTy; ty <= shimmer.maxTy; ty += 1) {
      for (let tx = shimmer.minTx; tx <= shimmer.maxTx; tx += 1) {
        if (wallAt(syntheticWorld, tx, ty) === WallType.AetherWall) {
          aetherWalls += 1;
        }
        if (tileAt(syntheticWorld, tx, ty) === TileType.ShimmerLiquid) {
          shimmerTiles += 1;
        }
      }
    }

    expect(aetherWalls).toBeGreaterThan(50);
    expect(shimmerTiles).toBeGreaterThan(50);
    expect(
      tileAt(syntheticWorld, shimmer.centerTx, shimmer.poolSurfaceTy),
    ).toBe(TileType.ShimmerLiquid);
    expect(wallAt(syntheticWorld, shimmer.centerTx, shimmer.centerTy)).toBe(
      WallType.AetherWall,
    );
    expect(
      isPointInAetherShimmer(syntheticWorld, shimmer.centerTx, shimmer.centerTy),
    ).toBe(true);
  });

  it('is byte-for-byte deterministic for the same seed and world', () => {
    const first = makeLandmarkWorld();
    const second = makeLandmarkWorld();

    generateWorldLandmarks(first, 2026);
    generateWorldLandmarks(second, 2026);

    expect(first.templeData).toEqual(second.templeData);
    expect(first.shimmerData).toEqual(second.shimmerData);
    expect(first.tiles).toEqual(second.tiles);
    expect(first.walls).toEqual(second.walls);
  });

  it('generates valid landmarks deep inside the real generateWorld(2026)', () => {
    const temple = requireTemple(realWorld);
    const shimmer = requireShimmer(realWorld);

    expect(temple.minTx).toBeGreaterThanOrEqual(realWorld.jungleStartX ?? 0);
    expect(temple.maxTx).toBeLessThanOrEqual(
      realWorld.jungleEndX ?? realWorld.width - 1,
    );
    expect(temple.minTy).toBeGreaterThan(100);
    expect(tileAt(realWorld, temple.altarTx, temple.altarTy)).toBe(
      TileType.LihzahrdAltar,
    );
    for (let offset = 0; offset < 3; offset += 1) {
      expect(tileAt(realWorld, temple.doorTx, temple.doorTy - offset)).toBe(
        TileType.TempleDoorLocked,
      );
    }

    let waterInAether = 0;
    for (let ty = shimmer.minTy; ty <= shimmer.maxTy; ty += 1) {
      for (let tx = shimmer.minTx; tx <= shimmer.maxTx; tx += 1) {
        if (tileAt(realWorld, tx, ty) === TileType.WaterTile) {
          waterInAether += 1;
        }
      }
    }
    expect(waterInAether).toBe(0);
    const seaLevel = realWorld.oceanData?.eastSeaLevelY ?? 0;
    expect(shimmer.poolSurfaceTy).toBeGreaterThan(seaLevel + 40);
  });

  it('guarantees a temple_key drop when Plantera dies', () => {
    const state = makeState(makeEmptyWorld());
    const plantera = createInitialPlantera();
    plantera.active = true;
    plantera.hp = 1;
    state.plantera = plantera;

    expect(damagePlantera(state, 10)).toBe(true);
    expect(plantera.defeated).toBe(true);
    expect(plantera.active).toBe(false);
    expect(state.drops.some((drop) => drop.itemId === 'temple_key')).toBe(true);
    expect(state.player.coins).toBe(450);
  });

  it('refuses the locked temple door without a key', () => {
    const world = makeEmptyWorld(30, 30);
    world.templeData = makeTempleData();
    for (let offset = 0; offset < 3; offset += 1) {
      setTile(world, 10, 12 - offset, TileType.TempleDoorLocked);
    }
    const state = makeState(world);

    const result = tryUnlockTempleDoor(state, 10, 11);

    expect(result.handled).toBe(true);
    expect(result.unlocked).toBe(false);
    expect(result.message).toContain('神庙钥匙');
    expect(tileAt(world, 10, 12)).toBe(TileType.TempleDoorLocked);
  });

  it('consumes one temple_key and opens the whole three-tile door column', () => {
    const world = makeEmptyWorld(30, 30);
    world.templeData = makeTempleData();
    for (let offset = 0; offset < 3; offset += 1) {
      setTile(world, 10, 12 - offset, TileType.TempleDoorLocked);
    }
    const player = makePlayerAt(9 * TILE_SIZE, 10 * TILE_SIZE);
    player.inventory[0] = { itemId: 'temple_key', count: 2 };
    const state = makeState(world, player);

    const result = tryUnlockTempleDoor(state, 10, 12);

    expect(result.unlocked).toBe(true);
    expect(player.inventory[0]).toMatchObject({
      itemId: 'temple_key',
      count: 1,
    });
    for (let offset = 0; offset < 3; offset += 1) {
      expect(tileAt(world, 10, 12 - offset)).toBe(TileType.TempleDoorOpen);
    }
    expect(requireTemple(world).unlocked).toBe(true);
  });

  it('refuses the altar without a Lihzahrd power cell', () => {
    const world = makeEmptyWorld(30, 30);
    setTile(world, 15, 15, TileType.LihzahrdAltar);
    const state = makeState(world);

    const result = tryActivateLihzahrdAltar(state, 15, 15);

    expect(result.handled).toBe(true);
    expect(result.summoned).toBe(false);
    expect(result.message).toContain('电池');
    expect(state.golem?.active).not.toBe(true);
  });

  it('consumes a power cell and summons the Golem at the altar', () => {
    const world = makeEmptyWorld(30, 30);
    setTile(world, 15, 15, TileType.LihzahrdAltar);
    const player = makePlayerAt(12 * TILE_SIZE, 12 * TILE_SIZE);
    player.inventory[0] = { itemId: 'lihzahrd_power_cell', count: 1 };
    const state = makeState(world, player);

    const result = tryActivateLihzahrdAltar(state, 15, 15);

    expect(result.handled).toBe(true);
    expect(result.summoned).toBe(true);
    expect(state.golem?.active).toBe(true);
    expect(player.inventory[0]).toBeNull();
  });

  it('protects Lihzahrd walls until the door opens or Plantera dies', () => {
    const world = makeEmptyWorld(30, 30);
    world.templeData = makeTempleData();
    const state = makeState(world);

    expect(isLihzahrdWallProtected(state)).toBe(true);

    const unlockedWorld = makeEmptyWorld(30, 30);
    unlockedWorld.templeData = makeTempleData({ unlocked: true });
    expect(isLihzahrdWallProtected(makeState(unlockedWorld))).toBe(false);

    const victor = makeState(makeEmptyWorld(30, 30));
    const plantera = createInitialPlantera();
    plantera.defeated = true;
    victor.plantera = plantera;
    expect(isLihzahrdWallProtected(victor)).toBe(false);
  });

  it('classifies the temple biome and paints ancient-gold water', () => {
    const temple = requireTemple(syntheticWorld);
    expect(getBiomeAtTile(syntheticWorld, temple.altarTx, temple.altarTy)).toBe(
      'jungle_temple',
    );
    expect(isUndergroundBiome('jungle_temple')).toBe(true);

    const [r, g, b] = rgbaChannels(
      computeWaterTileAppearance('jungle_temple', 1, 2, true).bodyFill,
    );
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r).toBeGreaterThan(150);
  });

  it('selects the temple BGM inside the Lihzahrd shrine', () => {
    expect(BGM_TRACK_LABELS.jungle_temple).toMatch(/[\u3400-\u9fff]/);
    const temple = requireTemple(syntheticWorld);
    const state = makeState(syntheticWorld);
    state.player.x = temple.altarTx * TILE_SIZE;
    state.player.y = temple.altarTy * TILE_SIZE;

    expect(selectBgmTrack(state)).toBe('jungle_temple');
  });

  it('defines the Lihzahrd temple roster and its power-cell drops', () => {
    expect(isBiomeMobKind('lihzahrd')).toBe(true);
    expect(isBiomeMobKind('flying_snake')).toBe(true);
    expect(BIOME_MOB_STATS.lihzahrd).toMatchObject({
      width: 18,
      height: 26,
      hp: 320,
      damage: 52,
      flying: false,
    });
    expect(BIOME_MOB_STATS.flying_snake).toMatchObject({
      width: 22,
      height: 14,
      hp: 230,
      damage: 46,
      flying: true,
    });

    const state = makeState(makeEmptyWorld());
    expect(
      pickBiomeMobForLocation(state, 10, 10, 'jungle_temple', true, 0.2),
    ).toBe('lihzahrd');
    expect(
      pickBiomeMobForLocation(state, 10, 10, 'jungle_temple', true, 0.9),
    ).toBe('flying_snake');
  });

  it('drops Lihzahrd power cells from temple guards and flying snakes', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const state = makeState(makeEmptyWorld());

    const drops: Array<{ itemId: ItemId; count: number }> = [];
    dropBiomeMobLoot(state, makeEnemy('lihzahrd'), {
      onDropItem: (_x, _y, itemId, count) => {
        drops.push({ itemId, count });
      },
    });
    expect(drops).toEqual([
      { itemId: 'lihzahrd_power_cell', count: 1 },
      { itemId: 'lihzahrd_brick', count: 2 },
    ]);

    const snakeDrops: Array<{ itemId: ItemId; count: number }> = [];
    dropBiomeMobLoot(state, makeEnemy('flying_snake'), {
      onDropItem: (_x, _y, itemId, count) => {
        snakeDrops.push({ itemId, count });
      },
    });
    expect(snakeDrops).toEqual([
      { itemId: 'lihzahrd_power_cell', count: 1 },
      { itemId: 'healing_potion', count: 1 },
    ]);
  });
});

describe('v2.17.0 Aether shimmer transmutation and permanent upgrades', () => {
  it('maps every special shimmer transmutation', () => {
    const pairs: ReadonlyArray<readonly [ItemId, ItemId]> = [
      ['life_crystal', 'vital_crystal'],
      ['gem_crystal', 'arcane_crystal'],
      ['mushroom', 'ambrosia'],
      ['glowing_mushroom', 'ambrosia'],
      ['magic_mirror', 'rod_of_harmony'],
      ['soul_of_night', 'soul_of_light'],
      ['soul_of_light', 'soul_of_night'],
      ['pearlstone', 'stone'],
      ['pearlsand', 'sand_block'],
      ['cursed_ebonstone', 'ebonstone'],
    ];
    for (const [source, target] of pairs) {
      expect(SHIMMER_TRANSMUTATIONS[source]).toBe(target);
    }
  });

  it('walks the full ore downgrade chain down to stone', () => {
    const chain: ReadonlyArray<readonly [ItemId, ItemId]> = [
      ['adamantite_ore', 'mythril_ore'],
      ['mythril_ore', 'gold_ore'],
      ['gold_ore', 'iron_ore'],
      ['iron_ore', 'copper_ore'],
      ['copper_ore', 'stone'],
    ];
    for (const [source, target] of chain) {
      expect(SHIMMER_TRANSMUTATIONS[source]).toBe(target);
    }
  });

  it('resolves special transmutations and lossless sword decrafting', () => {
    const life = resolveShimmerTransform('life_crystal', 2);
    expect(life).toEqual({
      kind: 'transmute',
      consumedCount: 2,
      outputs: [{ itemId: 'vital_crystal', count: 2 }],
      label: '微光蜕变：活力水晶',
    });

    const sword = resolveShimmerTransform('iron_sword', 1);
    expect(sword?.kind).toBe('decraft');
    expect(sword?.consumedCount).toBe(1);
    expect(sword?.outputs).toEqual([
      { itemId: 'iron_ore', count: 8 },
      { itemId: 'wood', count: 2 },
    ]);
    expect(sword?.label).toContain('微光拆解');
  });

  it('decrafts arrows in whole recipe batches without remainder loss', () => {
    const arrows = resolveShimmerTransform('arrow', 31);

    expect(arrows?.kind).toBe('decraft');
    expect(arrows?.consumedCount).toBe(30);
    expect(arrows?.outputs).toEqual([
      { itemId: 'wood', count: 4 },
      { itemId: 'stone', count: 4 },
    ]);

    expect(resolveShimmerTransform('arrow', 14)).toBeNull();
    expect(resolveShimmerTransform('dirt', 10)).toBeNull();
    expect(resolveShimmerTransform('life_crystal', 0)).toBeNull();
    expect(resolveShimmerTransform('life_crystal', Number.NaN)).toBeNull();
  });

  it('soaks a shimmer drop for the full duration, transforms and pops it up', () => {
    const world = makeEmptyWorld(20, 20);
    for (let ty = 6; ty <= 12; ty += 1) {
      setTile(world, 10, ty, TileType.ShimmerLiquid);
    }
    const state = makeState(world);
    state.drops.push({
      id: state.nextEntityId,
      x: 10 * TILE_SIZE + 8,
      y: 8 * TILE_SIZE + 8,
      vx: 0,
      vy: 0,
      itemId: 'life_crystal',
      count: 1,
      pickupDelay: 0,
      life: 120,
    });
    state.nextEntityId += 1;

    expect(updateShimmerDrops(state, SHIMMER_SOAK_DURATION * 0.5)).toBe(0);
    expect(state.drops).toHaveLength(1);
    expect(state.drops[0].itemId).toBe('life_crystal');

    expect(updateShimmerDrops(state, SHIMMER_SOAK_DURATION)).toBe(1);
    expect(state.drops).toHaveLength(1);
    expect(state.drops[0].itemId).toBe('vital_crystal');
    expect(state.drops[0].count).toBe(1);
    expect(state.drops[0].vy).toBeLessThan(0);
    expect(state.floatingTexts.length).toBeGreaterThan(0);
  });

  it('throws the selected item out of the inventory with pickup delay', () => {
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.inventory[0] = { itemId: 'stone', count: 5 };
    const state = makeState(makeEmptyWorld(), player);

    expect(dropSelectedItem(state, 20 * TILE_SIZE, 10 * TILE_SIZE, 2)).toBe(
      true,
    );
    expect(player.inventory[0]).toMatchObject({
      itemId: 'stone',
      count: 3,
    });
    expect(state.drops).toHaveLength(1);
    expect(state.drops[0]).toMatchObject({
      itemId: 'stone',
      count: 2,
    });
    expect(state.drops[0].pickupDelay).toBeGreaterThan(0);
  });

  it('refuses to throw a favourited, locked slot', () => {
    const player = makePlayerAt(10 * TILE_SIZE, 10 * TILE_SIZE);
    player.inventory[0] = {
      itemId: 'stone',
      count: 5,
      favorited: true,
    };
    const state = makeState(makeEmptyWorld(), player);

    expect(dropSelectedItem(state, 20 * TILE_SIZE, 10 * TILE_SIZE, 1)).toBe(
      false,
    );
    expect(state.drops).toHaveLength(0);
    expect(player.inventory[0]).toMatchObject({ itemId: 'stone', count: 5 });
    expect(state.statusMessage).toContain('收藏');
  });

  it('caps shimmer fall speed at 75 px/s and never misreads it as drowning', () => {
    const world = makeEmptyWorld(20, 20);
    setTile(world, 5, 5, TileType.ShimmerLiquid);
    setTile(world, 5, 6, TileType.ShimmerLiquid);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.vy = 500;
    const state = makeState(world, player);

    expect(applyPlayerShimmerEffect(state, 0.016)).toBe(true);
    expect(player.vy).toBe(75);
    expect(isPlayerHeadUnderwater(state)).toBe(false);

    setTile(world, 5, 5, TileType.WaterTile);
    expect(isPlayerHeadUnderwater(state)).toBe(true);
  });

  it('consumes the three permanent crystals exactly once each', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = { itemId: 'vital_crystal', count: 1 };
    player.inventory[1] = { itemId: 'arcane_crystal', count: 1 };
    player.inventory[2] = { itemId: 'ambrosia', count: 1 };

    expect(consumeShimmerCrystal(player, 0)).toBe(true);
    expect(consumeShimmerCrystal(player, 1)).toBe(true);
    expect(consumeShimmerCrystal(player, 2)).toBe(true);
    expect(player.shimmerPermaBuffs).toEqual({
      vitalCrystal: true,
      arcaneCrystal: true,
      ambrosia: true,
    });

    expect(getShimmerRegenBonus(player)).toBe(2.5);
    expect(getShimmerMaxManaBonus(player)).toBe(20);
    expect(getShimmerMiningSpeedMultiplier(player)).toBeCloseTo(1.15, 10);
    expect(getShimmerMoveSpeedMultiplier(player)).toBeCloseTo(1.08, 10);
  });

  it('refuses re-eating an already absorbed crystal without consuming it', () => {
    const player = makePlayerAt(0, 0);
    player.inventory[0] = { itemId: 'vital_crystal', count: 1 };
    expect(consumeShimmerCrystal(player, 0)).toBe(true);

    player.inventory[0] = { itemId: 'vital_crystal', count: 1 };
    expect(consumeShimmerCrystal(player, 0)).toBe(false);
    expect(player.inventory[0]).toMatchObject({
      itemId: 'vital_crystal',
      count: 1,
    });

    const fresh = makePlayerAt(0, 0);
    expect(getShimmerRegenBonus(fresh)).toBe(0);
    expect(getShimmerMaxManaBonus(fresh)).toBe(0);
    expect(getShimmerMiningSpeedMultiplier(fresh)).toBe(1);
    expect(getShimmerMoveSpeedMultiplier(fresh)).toBe(1);
  });

  it('teleports the player to a safe landing spot and clears velocity', () => {
    const world = makeEmptyWorld(40, 40);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.vx = 120;
    player.vy = 80;
    const state = makeState(world, player);
    const targetX = 20 * TILE_SIZE;
    const targetY = 20 * TILE_SIZE;

    expect(useRodOfHarmony(state, targetX, targetY)).toBe(true);
    expect(player.x).toBe(targetX - player.width / 2);
    expect(player.y).toBe(targetY - player.height);
    expect(player.vx).toBe(0);
    expect(player.vy).toBe(0);
    expect(player.onGround).toBe(false);
  });

  it('condenses water touching shimmer into Pearlstone and keeps the lake', () => {
    const world = makeEmptyWorld(20, 20);
    setTile(world, 5, 5, TileType.WaterTile);
    setTile(world, 6, 5, TileType.ShimmerLiquid);
    const state = makeState(world);

    enqueueLiquidRegion(world, 5, 5, 2);
    stepLiquidSimulation(state, 50);

    expect(tileAt(world, 5, 5)).toBe(TileType.Pearlstone);
    expect(tileAt(world, 6, 5)).toBe(TileType.ShimmerLiquid);
  });

  it('classifies the Aether biome and paints starry magenta water', () => {
    const shimmer = requireShimmer(syntheticWorld);
    expect(
      getBiomeAtTile(syntheticWorld, shimmer.centerTx, shimmer.centerTy),
    ).toBe('aether');
    expect(isUndergroundBiome('aether')).toBe(true);

    const [r, g, b] = rgbaChannels(
      computeWaterTileAppearance('aether', 1, 2, true).bodyFill,
    );
    expect(r).toBeGreaterThan(g + 40);
    expect(b).toBeGreaterThan(g + 40);
  });

  it('selects the aether BGM inside the shimmer cavern', () => {
    expect(BGM_TRACK_LABELS.aether).toMatch(/[\u3400-\u9fff]/);
    const shimmer = requireShimmer(syntheticWorld);
    const state = makeState(syntheticWorld);
    state.player.x = shimmer.centerTx * TILE_SIZE;
    state.player.y = shimmer.centerTy * TILE_SIZE;

    expect(selectBgmTrack(state)).toBe('aether');
  });

  it('round-trips fog, landmarks and permanent buffs through the save system', () => {
    const world = makeEmptyWorld(60, 40);
    world.templeData = makeTempleData();
    world.shimmerData = makeShimmerData();
    markTileExplored(world, 14, 15);
    markTileExplored(world, 40, 20);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.shimmerPermaBuffs = {
      vitalCrystal: true,
      arcaneCrystal: true,
      ambrosia: true,
    };
    const state = makeState(world, player);

    const json = serializeGameState(state);
    const restored = makeState(makeEmptyWorld(60, 40));

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.exploredFog).toEqual(world.exploredFog);
    expect(restored.world.templeData).toEqual(world.templeData);
    expect(restored.world.shimmerData).toEqual(world.shimmerData);
    expect(restored.player.shimmerPermaBuffs).toEqual({
      vitalCrystal: true,
      arcaneCrystal: true,
      ambrosia: true,
    });
    expect(isTileExplored(restored.world, 14, 15)).toBe(true);
  });

  it('loads legacy saves missing every v2.17.0 field without errors', () => {
    const world = makeEmptyWorld(60, 40);
    world.templeData = makeTempleData();
    world.shimmerData = makeShimmerData();
    markTileExplored(world, 14, 15);
    const player = makePlayerAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    player.shimmerPermaBuffs = { vitalCrystal: true };
    const state = makeState(world, player);

    const parsed = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    delete parsed.exploredFogB64;
    delete parsed.templeData;
    delete parsed.shimmerData;
    const playerRaw = parsed.player as Record<string, unknown>;
    delete playerRaw.shimmerPermaBuffs;

    const restored = makeState(makeEmptyWorld(60, 40));

    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);
    expect(restored.world.exploredFog).toBeUndefined();
    expect(restored.world.templeData).toBeUndefined();
    expect(restored.world.shimmerData).toBeUndefined();
    expect(restored.player.shimmerPermaBuffs).toBeUndefined();
    expect(getExplorationPercent(restored.world)).toBe(0);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
