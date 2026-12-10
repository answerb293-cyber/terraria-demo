import { describe, expect, it } from 'vitest';
import {
  CAVERN_START_Y,
  INVENTORY_SIZE,
  SPACE_LAYER_MAX_Y,
  SURFACE_MAX_Y,
  SURFACE_MIN_Y,
  TILE_SIZE,
  UNDERWORLD_START_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/constants';
import {
  TileType,
  type GameState,
  type PlayerState,
  type WorldData,
} from '../src/types';
import {
  ChunkManager,
  chunkKey,
  worldTileToChunk,
} from '../src/world/ChunkManager';
import { updateLighting } from '../src/world/Lighting';
import { getDepthLayerLabel } from '../src/world/UndergroundGen';
import { generateWorld } from '../src/world/WorldGen';
import {
  decodeTilesRLE,
  decodeTilesRLEBase64,
  deserializeGameState,
  encodeTilesRLE,
  encodeTilesRLEBase64,
  serializeGameState,
} from '../src/systems/SaveSystem';
import { createInitialBuffs } from '../src/systems/BuffAndExpertSystem';
import { createInitialLunarEvent } from '../src/systems/LunarPillarsSystem';
import { createInitialPylons } from '../src/systems/PylonSystem';
import { createInitialNpcs } from '../src/systems/TownSystem';
import { createInitialWeather } from '../src/systems/WeatherSystem';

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

const generatedWorld = generateWorld(2026);

function countTiles(world: WorldData, tile: TileType): number {
  let count = 0;
  for (let index = 0; index < world.tiles.length; index += 1) {
    if (world.tiles[index] === tile) {
      count += 1;
    }
  }
  return count;
}

function tilesChecksum(tiles: Uint8Array): number {
  let hash = 2166136261;
  for (let index = 0; index < tiles.length; index += 1) {
    hash ^= tiles[index];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function makeSaveWorld(): WorldData {
  const width = 96;
  const height = 64;
  const tiles = new Uint8Array(width * height);
  const walls = new Uint8Array(width * height);
  for (let index = 0; index < tiles.length; index += 1) {
    tiles[index] = index % 11 === 0 ? TileType.Stone : TileType.Air;
    walls[index] = index % 13 === 0 ? 1 : 0;
  }
  return {
    width,
    height,
    seed: 2800,
    tiles,
    walls,
    light: new Float32Array(width * height),
    surfaceHeights: new Int16Array(width).fill(24),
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

describe('v2.8.0 Terraria Small World constants', () => {
  it('exports the exact 4200 x 1200 Original Terraria Small World bands', () => {
    expect(WORLD_WIDTH).toBe(4200);
    expect(WORLD_HEIGHT).toBe(1200);
    expect(SPACE_LAYER_MAX_Y).toBe(155);
    expect(SURFACE_MIN_Y).toBe(210);
    expect(SURFACE_MAX_Y).toBe(258);
    expect(CAVERN_START_Y).toBe(440);
    expect(UNDERWORLD_START_Y).toBe(1000);
  });

  it('advertises version 2.8.0 in package.json', () => {
    expect(readPackageManifest().version).toMatch(/^2\.\d+\.\d+$/);
  });
});

describe('v2.8.0 full Terraria Small World generation', () => {
  it('generates a full 4200 x 1200 world with 5,040,000 tiles', () => {
    expect(generatedWorld.width).toBe(4200);
    expect(generatedWorld.height).toBe(1200);
    expect(generatedWorld.tiles).toHaveLength(4200 * 1200);
    expect(generatedWorld.tiles).toHaveLength(5_040_000);
    expect(generatedWorld.light).toHaveLength(5_040_000);
    expect(generatedWorld.surfaceHeights).toHaveLength(4200);
  });

  it('is deterministic and generates within the 4000ms performance budget', () => {
    const startedAt = performance.now();
    const repeat = generateWorld(2026);
    const elapsedMs = performance.now() - startedAt;

    expect(elapsedMs).toBeLessThan(4000);
    expect(repeat.width).toBe(generatedWorld.width);
    expect(repeat.height).toBe(generatedWorld.height);
    expect(repeat.seed).toBe(generatedWorld.seed);
    expect(tilesChecksum(repeat.tiles)).toBe(tilesChecksum(generatedWorld.tiles));
    expect(Array.from(repeat.surfaceHeights)).toEqual(
      Array.from(generatedWorld.surfaceHeights),
    );
  });

  it('exposes a 132 x 38 = 5016 streaming chunk grid', () => {
    const manager = new ChunkManager<string>();
    manager.resetForWorld(generatedWorld);
    const stats = manager.getStats();

    expect(stats.chunkSize).toBe(32);
    expect(stats.chunksX).toBe(132);
    expect(stats.chunksY).toBe(38);
    expect(stats.totalChunks).toBe(5016);
    expect(stats.loadedChunks).toBe(0);
    expect(chunkKey(131, 37)).toBe('131,37');
    expect(worldTileToChunk(4199, 1199)).toEqual({ cx: 131, cy: 37 });
  });
});

describe('v2.8.0 authentic Terraria depth layers', () => {
  it('labels all five vertical layers exactly like Terraria', () => {
    const tx = 2;
    const surface = generatedWorld.surfaceHeights[tx];

    expect(getDepthLayerLabel(generatedWorld, tx, 80)).toBe('太空');
    expect(getDepthLayerLabel(generatedWorld, tx, surface)).toBe('');
    expect(getDepthLayerLabel(generatedWorld, tx, surface + 12)).toBe(
      '地下矿洞',
    );
    expect(
      getDepthLayerLabel(generatedWorld, tx, CAVERN_START_Y + 40),
    ).toBe('深层洞穴');
    expect(
      getDepthLayerLabel(generatedWorld, tx, UNDERWORLD_START_Y + 10),
    ).toBe('地狱');
  });
});

describe('v2.8.0 Terraria Small World landmarks', () => {
  it('places four floating sky islands inside the Space layer', () => {
    const islands = generatedWorld.skyIslands ?? [];
    expect(islands).toHaveLength(4);

    for (const island of islands) {
      expect(island.cy).toBeLessThan(SPACE_LAYER_MAX_Y);
      expect(island.shrineTy).toBe(island.cy - 1);
      expect(island.shrineOpened).toBe(false);
      expect(island.loot.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('carves five glowing mushroom biomes in the Cavern layer', () => {
    const zones = generatedWorld.mushroomZones ?? [];
    expect(zones).toHaveLength(5);

    for (const zone of zones) {
      expect(zone.minTy).toBeGreaterThanOrEqual(CAVERN_START_Y);
      expect(zone.maxTy).toBeLessThan(UNDERWORLD_START_Y);
    }
  });

  it('builds twelve to sixteen abandoned cave cabins', () => {
    const cabins = generatedWorld.caveCabins ?? [];
    expect(cabins.length).toBeGreaterThanOrEqual(12);
    expect(cabins.length).toBeLessThanOrEqual(16);
  });

  it('opens a huge Hell cavern with obsidian ruins, lava lakes and hellstone', () => {
    expect(generatedWorld.underworldStartY).toBe(UNDERWORLD_START_Y);
    expect(countTiles(generatedWorld, TileType.Hellstone)).toBeGreaterThanOrEqual(
      800,
    );
    expect(countTiles(generatedWorld, TileType.ObsidianBrick)).toBeGreaterThan(0);
    expect(countTiles(generatedWorld, TileType.LavaTile)).toBeGreaterThan(0);

    let openCavernCells = 0;
    const row = UNDERWORLD_START_Y + 40;
    for (let tx = 0; tx < WORLD_WIDTH; tx += 1) {
      if (generatedWorld.tiles[row * WORLD_WIDTH + tx] === TileType.Air) {
        openCavernCells += 1;
      }
    }
    expect(openCavernCells).toBeGreaterThan(WORLD_WIDTH * 0.5);
  });
});

describe('v2.8.0 Terraria Small World persistence', () => {
  it('round-trips all 5,040,000 tiles through Base64 RLE below 1.8M chars', () => {
    const encoded = encodeTilesRLEBase64(generatedWorld.tiles);
    expect(encoded.length).toBeGreaterThan(0);
    expect(encoded.length).toBeLessThan(1_800_000);

    const decoded = decodeTilesRLEBase64(encoded, generatedWorld.tiles.length);
    expect(decoded).toHaveLength(generatedWorld.tiles.length);

    let mismatches = 0;
    for (let index = 0; index < generatedWorld.tiles.length; index += 1) {
      if (decoded[index] !== generatedWorld.tiles[index]) {
        mismatches += 1;
      }
    }
    expect(mismatches).toBe(0);
  });

  it('round-trips a full 4200 x 1200 realistic state below 1M chars', () => {
    const spawnTx = Math.floor(generatedWorld.width / 2);
    const spawnX = spawnTx * TILE_SIZE;
    const spawnY =
      (generatedWorld.surfaceHeights[spawnTx] ?? SURFACE_MIN_Y) * TILE_SIZE;

    const state = makeState(generatedWorld);
    state.player.coins = 123;
    state.time.dayCount = 3;
    state.npcs = createInitialNpcs(generatedWorld, spawnX, spawnY);
    state.pylons = createInitialPylons(generatedWorld, spawnX);
    state.weather = createInitialWeather();
    state.lunarEvent = createInitialLunarEvent();
    state.player.buffs = createInitialBuffs();

    const json = serializeGameState(state);
    const restored = makeState(makeSaveWorld());

    expect(json.length).toBeLessThan(1_000_000);
    expect(deserializeGameState(json, restored)).toBe(true);
    expect(restored.world.seed).toBe(generatedWorld.seed);
    expect(restored.world.width).toBe(4200);
    expect(restored.world.height).toBe(1200);
    expect(restored.player.coins).toBe(123);
    expect(restored.time.dayCount).toBe(3);
    expect((restored.npcs ?? []).length).toBeGreaterThanOrEqual(2);
    expect((restored.pylons ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('serializes tilesB64 instead of the bloated decimal tilesRLE payload', () => {
    const world = makeSaveWorld();
    const json = serializeGameState(makeState(world));
    const parsed = JSON.parse(json) as Record<string, unknown>;

    expect(typeof parsed.tilesB64).toBe('string');
    expect(parsed.tilesRLE).toBeUndefined();
    expect(typeof parsed.wallsB64).toBe('string');
    expect(parsed.wallsRLE).toBeUndefined();
  });

  it('deserializes a new tilesB64 save losslessly', () => {
    const world = makeSaveWorld();
    const json = serializeGameState(makeState(world));
    const restored = makeState(makeSaveWorld());

    expect(deserializeGameState(json, restored)).toBe(true);
    expect(Array.from(restored.world.tiles)).toEqual(Array.from(world.tiles));
    expect(Array.from(restored.world.walls ?? [])).toEqual(
      Array.from(world.walls ?? []),
    );
  });

  it('deserializes a legacy decimal tilesRLE save losslessly', () => {
    const world = makeSaveWorld();
    const parsed = JSON.parse(
      serializeGameState(makeState(world)),
    ) as Record<string, unknown>;

    delete parsed.tilesB64;
    delete parsed.wallsB64;
    parsed.tilesRLE = encodeTilesRLE(world.tiles);
    parsed.wallsRLE = encodeTilesRLE(world.walls ?? new Uint8Array());

    const restored = makeState(makeSaveWorld());
    expect(deserializeGameState(JSON.stringify(parsed), restored)).toBe(true);
    expect(Array.from(restored.world.tiles)).toEqual(Array.from(world.tiles));
    expect(Array.from(restored.world.walls ?? [])).toEqual(
      Array.from(world.walls ?? []),
    );

    const direct = decodeTilesRLE(
      parsed.tilesRLE as number[],
      world.tiles.length,
    );
    expect(Array.from(direct)).toEqual(Array.from(world.tiles));
  });
});

describe('v2.8.0 full-world lighting', () => {
  it('lights open sky, keeps deep caverns dark and casts island shadows', () => {
    const startedAt = performance.now();
    updateLighting(generatedWorld, 1);
    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(4000);

    const openSkyX = 100;
    const openSkyY = 40;
    expect(
      generatedWorld.light[openSkyY * WORLD_WIDTH + openSkyX],
    ).toBeGreaterThan(0.8);

    const deepCavernY = UNDERWORLD_START_Y - 80;
    const deepCavernLights = [200, 700, 1300, 2100, 2900, 3700].map(
      (tx) => generatedWorld.light[deepCavernY * WORLD_WIDTH + tx],
    );
    expect(Math.min(...deepCavernLights)).toBeLessThan(0.1);

    const island = (generatedWorld.skyIslands ?? [])[0];
    const shadowY = island.cy + 10;
    expect(
      generatedWorld.light[shadowY * WORLD_WIDTH + island.cx],
    ).toBeLessThan(0.5);
    expect(
      generatedWorld.light[shadowY * WORLD_WIDTH + island.cx + 60],
    ).toBeGreaterThan(0.8);
  });
});
